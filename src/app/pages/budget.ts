import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { MoneyPipe, MonthPipe, PctPipe, shiftMonth, thisMonth } from '../core/format';
import { BudgetMonth, BudgetRow, Category, Person } from '../core/models';
import { Session } from '../core/session';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';
import { BudgetYearView } from './budget-year';
import { categoryOptions } from './txn-form';

@Component({
  selector: 'app-budget',
  imports: [ReactiveFormsModule, MoneyPipe, MonthPipe, PctPipe, LoadState, Modal, MoneyInput, Confirm, BudgetYearView],
  template: `<div class="page">
    <div class="head"><h1>{{ yearly() ? 'Presupuesto del año' : 'Presupuesto de ' + (month() | month: true) }}</h1><div class="seg" role="group" aria-label="Vista"><button type="button" [attr.aria-pressed]="!yearly()" (click)="show(false)">Mes</button><button type="button" [attr.aria-pressed]="yearly()" (click)="show(true)">Año</button></div></div>
    @if (yearly()) { <app-budget-year /> } @else {
    <div class="actions"><button type="button" class="btn small" (click)="move(-1)">Mes anterior</button><button type="button" class="btn small" (click)="move(1)">Mes siguiente</button>
      @if (session.canEdit()) { <button type="button" class="btn primary" (click)="edit(null)">Agregar categoría</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      @if (d.rows.length) {
        <section class="panel"><div class="figures"><div class="figure"><span>Presupuestado</span><strong>{{ d.budgeted | money }}</strong></div><div class="figure"><span>Gastado</span><strong>{{ d.spent | money }}</strong></div><div class="figure"><span>{{ d.remaining < 0 ? 'Te pasaste por' : 'Te queda' }}</span><strong [class.bad]="d.remaining < 0">{{ (d.remaining < 0 ? -d.remaining : d.remaining) | money }}</strong></div><div class="figure"><span>Gasto sin presupuesto</span><strong>{{ d.unbudgeted | money }}</strong></div></div></section>
        <section class="panel flush"><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Categoría</th><th>Avance</th><th class="right">Gastado</th><th class="right">Presupuesto</th><th class="right">Queda</th><th class="right">Mes anterior</th></tr></thead><tbody>
          @for (r of d.rows; track $index) { <tr><td>@if (session.canEdit() && r.categoryId) { <button type="button" class="link" (click)="edit(r)">{{ r.category }}</button> } @else { {{ r.category }} }@if (r.userName) { <span class="sub">{{ r.userName }}</span> }@if (r.includes.length) { <span class="sub">Recurrentes: {{ r.includes.join(', ') }}</span> }@if (r.own !== null && r.fixed > r.own) { <span class="sub warn">Definiste {{ r.own | money }}, pero tus recurrentes suman más</span> }@if (r.advice) { <span class="sub">{{ r.advice }}</span> }</td>
            <td class="prog"><div class="meter" [class.warn]="r.status === 'WARNING'" [class.bad]="r.status === 'EXCEEDED'"><i [style.width.%]="(r.percent ?? 0) > 100 ? 100 : r.percent"></i></div><span class="small" [class.bad]="r.status === 'EXCEEDED'">{{ r.status === 'EXCEEDED' ? 'Excedido, ' : '' }}{{ r.percent | pct }}</span></td>
            <td class="right num">{{ r.spent | money }}</td><td class="right num">{{ r.amount | money }}</td><td class="right num" [class.bad]="r.remaining < 0">{{ r.remaining | money }}</td><td class="right num">{{ r.previousSpent | money }}</td></tr> }</tbody></table></div></section> }
      @else { <div class="panel empty"><h2>Este mes no tiene presupuesto</h2><p>Tus recurrentes aparecen aquí solos. Define cuánto quieres gastar en lo demás y te avisaremos al llegar al 80 %.</p></div> }
      @if (session.canEdit()) { <div class="actions"><button type="button" class="btn" (click)="copy()">Copiar el presupuesto del mes anterior</button></div> }
    } }
    @if (open()) { <app-modal heading="Presupuesto por categoría" (closed)="open.set(false)"><form [formGroup]="form" (ngSubmit)="save()" class="grid">
      <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Elige una categoría</option>@for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label><label class="field">Valor del mes<input appMoney formControlName="amount"></label>
      @if (people().length > 1) { <label class="field">Para<select formControlName="userId"><option [ngValue]="null">Todo el hogar</option>@for (p of people(); track p.userId) { <option [ngValue]="p.userId">{{ p.fullName }}</option> }</select></label> }
      <div class="actions wide"><button class="btn primary">Guardar</button>@if (row(); as r) { @if (r.id) { <app-confirm (confirmed)="remove(r)" /> } }</div></form></app-modal> }
  </div>`,
  styles: `.prog{min-width:150px}`,
})
export class BudgetPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly month = signal(thisMonth());
  readonly yearly = signal(false);
  readonly open = signal(false);
  readonly row = signal<BudgetRow | null>(null);
  readonly data = new Loader(() => this.api.get<BudgetMonth>('/budgets', { month: this.month() }));
  private readonly cats = new Loader(() => this.api.get<Category[]>('/categories'));
  private readonly members = new Loader(() => this.api.get<Person[]>('/members'));
  readonly people = computed(() => this.members.data() ?? []);
  readonly categories = computed(() => categoryOptions(this.cats.data() ?? [], 'EXPENSE'));
  readonly form = new FormGroup({ categoryId: new FormControl<string | null>(null), userId: new FormControl<string | null>(null), amount: new FormControl<number | null>(null) });
  show(yearly: boolean) { this.yearly.set(yearly); if (!yearly) void this.data.reload(); }
  move(by: number) { this.month.set(shiftMonth(this.month(), by)); void this.data.reload(); }
  edit(r: BudgetRow | null) {
    this.row.set(r);
    this.form.reset({ categoryId: r?.categoryId ?? null, userId: r?.userId ?? null, amount: r?.own ?? r?.amount ?? null });
    // La categoría identifica el presupuesto: al editar solo cambia el valor.
    for (const c of [this.form.controls.categoryId, this.form.controls.userId]) if (r) c.disable(); else c.enable();
    this.open.set(true);
  }
  async save() {
    const v = this.form.getRawValue();
    if (!v.categoryId || v.amount === null) { this.toasts.show('Elige la categoría y escribe el valor', true); return; }
    if (await this.toasts.run(() => this.api.put('/budgets', { ...v, month: this.month() }), 'Presupuesto guardado')) { this.open.set(false); void this.data.reload(); }
  }
  async remove(r: BudgetRow) { if (await this.toasts.run(() => this.api.delete(`/budgets/${r.id}`), 'Presupuesto eliminado')) { this.open.set(false); void this.data.reload(); } }
  async copy() { await this.toasts.run(async () => { const n = await this.api.post<number>('/budgets/copy', { from: shiftMonth(this.month(), -1), to: this.month() }); this.toasts.show(n ? `Copiamos ${n} categorías` : 'No había nada nuevo para copiar'); await this.data.reload(); }); }
}

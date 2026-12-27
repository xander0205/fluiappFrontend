import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, today } from '../core/format';
import { FREQUENCIES, RECURRING_KINDS, options } from '../core/labels';
import { Account, Category, Due, Recurring, RecurringKind, TxnResult } from '../core/models';
import { Session } from '../core/session';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';
import { categoryOptions } from './txn-form';

@Component({
  selector: 'app-recurring',
  imports: [ReactiveFormsModule, MoneyPipe, DayPipe, LabelPipe, LoadState, Modal, MoneyInput, Confirm],
  template: `<div class="page">
    <div class="head"><div><h1>Recurrentes y vencimientos</h1><p>Lo que esperas recibir y pagar. Solo afecta tus saldos cuando lo confirmas.</p></div>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="edit(null)">Agregar recurrente</button> }</div>
    <app-state [error]="due.error() ?? data.error()" [loading]="due.loading() && !due.data()" (retry)="reload()" />
    @if (due.data(); as list) { <section class="panel flush"><header><h2>Pendientes hasta en 35 días</h2></header>
      @if (list.length) { <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="right">Valor</th><th></th></tr></thead><tbody>@for (d of list; track d.recurringId + d.dueDate) { <tr><td class="num">{{ d.dueDate | day }}@if (d.overdue) { <span class="sub bad">Vencido</span> }</td><td>{{ d.name }}<span class="sub">{{ d.kind | label: kinds }}</span></td><td class="right num">{{ d.amount | money }}</td>
        <td class="right">@if (session.canEdit()) { <button type="button" class="btn small" (click)="start(d)">{{ d.kind === 'INCOME' ? 'Lo recibí' : 'Lo pagué' }}</button> <button type="button" class="link small" (click)="skip(d)">Omitir</button> }</td></tr> }</tbody></table></div> }
      @else { <p class="muted pad">No hay nada pendiente.</p> }</section> }
    @if (data.data(); as list) { @if (list.length) { <section class="panel flush"><header><h2>Todos los recurrentes</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Nombre</th><th>Frecuencia</th><th>Cuenta</th><th class="right">Valor</th></tr></thead><tbody>
      @for (r of list; track r.id) { <tr><td><button type="button" class="link" (click)="edit(r)" [disabled]="!session.canEdit()">{{ r.name }}</button><span class="sub">{{ r.category ?? (r.kind | label: kinds) }}{{ r.debtAccount ? ' de ' + r.debtAccount : '' }}{{ r.active ? '' : ' · Inactivo' }}</span>@if (r.needsReview) { <span class="tag warn">Por confirmar</span> }@if (r.kind === 'OBLIGATION' && !r.debtAccountId) { <span class="tag warn">Sin deuda vinculada</span> }</td><td>{{ r.frequency | label: frequencies }}</td><td>{{ r.account ?? 'Sin definir' }}</td><td class="right num">{{ r.amount | money }}</td></tr> }</tbody></table></div></section> } }
    @if (open()) { <app-modal [heading]="current() ? 'Editar ' + current()!.name : 'Agregar recurrente'" (closed)="open.set(false)"><form [formGroup]="form" (ngSubmit)="save()" class="grid">
      <label class="field">Tipo<select formControlName="kind">@for (k of kindOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label><label class="field">Nombre<input formControlName="name" maxlength="120"></label><label class="field">Valor<input appMoney formControlName="amount"></label>
      <label class="field">Frecuencia<select formControlName="frequency">@for (k of frequencyOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label><label class="field">Primera fecha<input type="date" formControlName="startDate"></label><label class="field">Termina<input type="date" formControlName="endDate"></label>
      @if (form.value.kind === 'OBLIGATION') { <label class="field">Deuda que paga<select formControlName="debtAccountId"><option [ngValue]="null">Sin vincular</option>@for (a of debts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label> }
      @else { <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Sin definir</option>@for (c of categories(form.value.kind!); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
      <label class="field">Cuenta<select formControlName="accountId"><option [ngValue]="null">Sin definir</option>@for (a of sources(form.value.kind!); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label><label class="field">Avisar con días de anticipación<input type="number" min="0" max="60" formControlName="reminderDays"></label>
      <label class="check"><input type="checkbox" formControlName="active"><span>Activo</span></label><label class="check"><input type="checkbox" formControlName="needsReview"><span>El valor está por confirmar</span></label><label class="check"><input type="checkbox" formControlName="isPrivate"><span>Privado</span></label>
      <div class="actions wide"><button class="btn primary">Guardar</button>@if (current(); as r) { <app-confirm (confirmed)="remove(r)" /> }</div></form></app-modal> }
    @if (paying(); as d) { <app-modal [heading]="(d.kind === 'INCOME' ? 'Recibí ' : 'Pagué ') + d.name" (closed)="paying.set(null)"><form [formGroup]="pay" (ngSubmit)="confirm()" class="grid">
      <label class="field">Valor<input appMoney formControlName="amount"></label><label class="field">Fecha<input type="date" formControlName="date" [max]="today"></label><label class="field">{{ d.kind === 'INCOME' ? 'Entró a' : 'Pagado con' }}<select formControlName="accountId"><option [ngValue]="null">Elige una cuenta</option>@for (a of sources(d.kind); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label>
      @if (d.kind === 'OBLIGATION') { <label class="field">Deuda que pagas<select formControlName="debtAccountId"><option [ngValue]="null">Elige tarjeta o crédito</option>@for (a of debts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label>
        @if (!debts().length) { <p class="note warn wide">Primero registra la tarjeta o el crédito para saber cuánto baja la deuda.</p> }
        @if (isLoan(pay.value.debtAccountId)) { <label class="field">Intereses<input appMoney formControlName="interest"></label><label class="field">Seguros<input appMoney formControlName="insurance"></label><label class="field">Otros cargos<input appMoney formControlName="fees"></label> } }
      @else { <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Elige una categoría</option>@for (c of categories(d.kind); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
      <div class="actions wide"><button class="btn primary">Registrar</button></div></form></app-modal> }
  </div>`,
  styles: `.pad{padding:0 1.25rem 1.1rem}`,
})
export class RecurringPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly kinds = RECURRING_KINDS;
  readonly frequencies = FREQUENCIES;
  readonly kindOptions = options(RECURRING_KINDS);
  readonly frequencyOptions = options(FREQUENCIES);
  readonly data = new Loader(() => this.api.get<Recurring[]>('/recurring'));
  readonly due = new Loader(() => this.api.get<Due[]>('/recurring/due', { days: 35 }));
  private readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  private readonly cats = new Loader(() => this.api.get<Category[]>('/categories'));
  private readonly usable = computed(() => (this.accounts.data() ?? []).filter(a => !a.archived));
  readonly debts = computed(() => this.usable().filter(a => a.type === 'LOAN' || a.type === 'CREDIT_CARD'));
  readonly open = signal(false);
  readonly current = signal<Recurring | null>(null);
  readonly paying = signal<Due | null>(null);
  readonly form = new FormGroup({
    kind: new FormControl<RecurringKind>('EXPENSE', { nonNullable: true }), name: new FormControl('', { nonNullable: true }), amount: new FormControl<number | null>(null), frequency: new FormControl('MONTHLY', { nonNullable: true }), startDate: new FormControl(this.today, { nonNullable: true }), endDate: new FormControl('', { nonNullable: true }),
    categoryId: new FormControl<string | null>(null), accountId: new FormControl<string | null>(null), debtAccountId: new FormControl<string | null>(null), reminderDays: new FormControl(3, { nonNullable: true }), active: new FormControl(true, { nonNullable: true }), needsReview: new FormControl(false, { nonNullable: true }), isPrivate: new FormControl(false, { nonNullable: true }),
  });
  readonly pay = new FormGroup({ amount: new FormControl<number | null>(null), date: new FormControl(this.today, { nonNullable: true }), accountId: new FormControl<string | null>(null), debtAccountId: new FormControl<string | null>(null), categoryId: new FormControl<string | null>(null), interest: new FormControl<number | null>(null), insurance: new FormControl<number | null>(null), fees: new FormControl<number | null>(null) });

  constructor() { this.form.controls.kind.valueChanges.subscribe(() => this.form.patchValue({ categoryId: null, debtAccountId: null }, { emitEvent: false })); }
  categories(kind: RecurringKind) { return categoryOptions(this.cats.data() ?? [], kind === 'INCOME' ? 'INCOME' : 'EXPENSE'); }
  sources(kind: RecurringKind) { return this.usable().filter(a => a.type !== 'LOAN' && (kind === 'EXPENSE' || a.type !== 'CREDIT_CARD')); }
  isLoan(id: string | null | undefined) { return this.debts().find(a => a.id === id)?.type === 'LOAN'; }
  reload() { void this.data.reload(); void this.due.reload(); }
  edit(r: Recurring | null) {
    this.current.set(r);
    this.form.reset(undefined, { emitEvent: false });
    if (r) this.form.patchValue({ ...r, endDate: r.endDate ?? '' }, { emitEvent: false });
    this.open.set(true);
  }
  async save() {
    const v = this.form.getRawValue(), r = this.current();
    if (!v.name.trim() || v.amount === null || !v.startDate) { this.toasts.show('Completa el nombre, el valor y la primera fecha', true); return; }
    const body = { ...v, endDate: v.endDate || null };
    if (await this.toasts.run(() => r ? this.api.put(`/recurring/${r.id}`, body) : this.api.post('/recurring', body), 'Guardado')) { this.open.set(false); this.reload(); }
  }
  async remove(r: Recurring) { if (await this.toasts.run(() => this.api.delete(`/recurring/${r.id}`), 'Listo. Los movimientos ya registrados se conservan.')) { this.open.set(false); this.reload(); } }
  start(d: Due) {
    // Un pago vencido se propone en su fecha, salvo que la cuenta se haya registrado después.
    const opened = (this.accounts.data() ?? []).filter(a => a.id === d.accountId || a.id === d.debtAccountId).map(a => a.openingDate);
    const date = d.dueDate < this.today && opened.every(o => o <= d.dueDate) ? d.dueDate : this.today;
    this.pay.reset({ amount: d.amount || null, date, accountId: d.accountId, debtAccountId: d.debtAccountId, categoryId: d.categoryId, interest: null, insurance: null, fees: null });
    this.paying.set(d);
  }
  async confirm() {
    const d = this.paying()!, v = this.pay.getRawValue(), loan = this.isLoan(v.debtAccountId);
    if (!v.amount || !v.accountId || (d.kind === 'OBLIGATION' ? !v.debtAccountId : !v.categoryId)) { this.toasts.show('Completa los datos del pago', true); return; }
    const body = { ...v, interest: loan ? v.interest : null, insurance: loan ? v.insurance : null, fees: loan ? v.fees : null };
    await this.toasts.run(async () => {
      const r = await this.api.post<TxnResult>(`/recurring/${d.recurringId}/occurrences/${d.dueDate}/confirm`, body);
      this.toasts.show(['Movimiento registrado', ...r.warnings].join('. '));
      this.paying.set(null);
      this.reload();
      void this.accounts.reload();
    });
  }
  async skip(d: Due) { if (await this.toasts.run(() => this.api.post(`/recurring/${d.recurringId}/occurrences/${d.dueDate}/skip`), 'Vencimiento omitido')) void this.due.reload(); }
}

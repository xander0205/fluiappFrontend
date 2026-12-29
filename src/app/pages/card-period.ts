import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, isoDay, parseDay, today } from '../core/format';
import { STATEMENT_STATUS } from '../core/labels';
import { Account, CardStatement, CardStatements } from '../core/models';
import { Session } from '../core/session';
import { FieldError, dueAfter, focusField, statementError } from './statement';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';

/** Período abierto de una tarjeta, lo que se ha cobrado en él y los extractos ya facturados. */
@Component({
  selector: 'app-card-period',
  imports: [ReactiveFormsModule, RouterLink, MoneyPipe, DayPipe, LabelPipe, LoadState, Modal, MoneyInput, Confirm],
  template: `<app-modal [heading]="'Período de ' + card().name" (closed)="closed.emit()">
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      @if (d.current; as p) {
        <p class="muted">Período abierto: del {{ p.from | day }} al {{ p.to | day }}. @if (p.dueDate) { Se paga hasta el {{ p.dueDate | day }}. }</p>
        <div class="figures"><div class="figure"><span>Cobrado en este período</span><strong>{{ d.charged | money }}</strong></div><div class="figure"><span>Falta por cobrarse</span><strong>{{ coming() | money }}</strong><small>Gastos fijos de esta tarjeta</small></div></div>
        @if (d.charges.length || d.upcoming.length) { <div class="scroll" tabindex="0" role="group" aria-label="Cobros del período"><table><thead><tr><th>Fecha</th><th>Cobro</th><th class="right">Valor</th></tr></thead><tbody>
          @for (u of d.upcoming; track u.recurringId + u.date) { <tr><td class="num">{{ u.date | day }}</td><td>{{ u.name }}<span class="sub">{{ u.autoPost && u.date >= today ? 'Se registra solo ese día' : 'Pendiente de confirmar en Recurrentes' }}</span></td><td class="right num">{{ u.amount | money }}</td></tr> }
          @for (c of d.charges; track c.id) { <tr><td class="num">{{ c.date | day }}</td><td>{{ c.description }}@if (c.installments > 1) { <span class="sub">{{ c.installments }} cuotas</span> }</td><td class="right num">{{ c.amount | money }}</td></tr> }</tbody></table></div> }
        @else { <p class="muted">Aún no hay cobros en este período.</p> }
      } @else { <p class="note warn">Registra el último extracto para que FLUIA sepa cuándo cierra cada período.</p> }
      @if (session.canEdit()) { <div class="actions"><button type="button" class="btn small primary" (click)="use.emit()">Registrar un uso</button><a class="btn small" routerLink="/recurrentes" [queryParams]="{ tarjeta: card().id }">Agregar cobro mensual</a></div> }

      <h3>Extractos</h3>
      @if (d.missing; as m) { <p class="note warn">Ya cerró el período del {{ m.from | day }} al {{ m.to | day }}. Registra el valor de ese extracto.</p> }
      @if (d.statements.length) { <ul>@for (s of d.statements; track s.cutDate) { <li>
        <div><b>{{ s.periodStart | day }} a {{ s.cutDate | day }}</b><span class="sub">Pagar hasta el {{ s.dueDate | day }}</span><span class="sub">Compras en FLUIA: {{ s.charges | money }}</span></div>
        <div class="right num"><span class="tag" [class.bad]="s.status === 'OVERDUE'">{{ s.status | label: labels }}</span><b class="due">{{ s.pending | money }}</b><span class="sub">De {{ s.total | money }}</span>@if (s.minimum !== null) { <span class="sub">Mínimo {{ s.minimum | money }}</span> }</div>
        @if (session.canEdit()) { <div class="actions">@if ($first && s.pending > 0) { <button type="button" class="btn small" (click)="pay.emit(s.pending)">Registrar pago</button> }<button type="button" class="link small" (click)="edit(s)" [attr.aria-label]="'Editar el extracto del ' + (s.cutDate | day)">Editar</button></div> }</li> }</ul> }
      @else if (!d.missing) { <p class="muted">No hay extractos registrados.</p> }
      @if (session.canEdit()) {
        @if (editing()) { <form [formGroup]="form" (ngSubmit)="save()" (input)="wrong.set(null)" class="grid" novalidate>
          <label class="field">Fecha de corte<input type="date" formControlName="cutDate" [max]="today" [readonly]="!!current()" [attr.aria-invalid]="wrong()?.field === 'cutDate' || null">@if (wrong()?.field === 'cutDate') { <em class="bad" role="alert">{{ wrong()!.message }}</em> }</label><label class="field">El período empezó<input type="date" formControlName="periodStart" [attr.aria-invalid]="wrong()?.field === 'periodStart' || null"><em>Vacío: el día siguiente al corte anterior</em>@if (wrong()?.field === 'periodStart') { <em class="bad" role="alert">{{ wrong()!.message }}</em> }</label><label class="field">Pagar hasta<input type="date" formControlName="dueDate" [attr.aria-invalid]="wrong()?.field === 'dueDate' || null">@if (wrong()?.field === 'dueDate') { <em class="bad" role="alert">{{ wrong()!.message }}</em> }</label>
          <label class="field">Pago total<input appMoney formControlName="total"><em>Si abonaste antes de registrar la tarjeta, escribe lo que falta</em></label><label class="field">Pago mínimo<input appMoney formControlName="minimum" [attr.aria-invalid]="wrong()?.field === 'minimum' || null">@if (wrong()?.field === 'minimum') { <em class="bad" role="alert">{{ wrong()!.message }}</em> }</label>
          @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
          <div class="actions wide"><button class="btn primary">Guardar extracto</button><button type="button" class="btn" (click)="editing.set(false)">Cancelar</button>@if (current(); as s) { <app-confirm (confirmed)="remove(s)" /> }</div></form> }
        @else { <div class="actions"><button type="button" class="btn small" (click)="edit(null)">Registrar extracto</button></div> } }
    }</app-modal>`,
  styles: `ul{list-style:none;margin:0;padding:0} li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:.5rem 1rem;padding:.8rem 0;border-top:1px solid var(--line)} li .actions{grid-column:1/-1} li .sub,.due{display:block} li .sub{font-size:.82rem;color:var(--muted)}`,
})
export class CardPeriod {
  readonly card = input.required<Account>();
  readonly closed = output<void>();
  readonly changed = output<void>();
  readonly use = output<void>();
  readonly pay = output<number>();
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly labels = STATEMENT_STATUS;
  readonly data = new Loader(() => this.api.get<CardStatements>(this.path()), false);
  readonly coming = computed(() => (this.data.data()?.upcoming ?? []).reduce((s, u) => s + u.amount, 0));
  readonly editing = signal(false);
  readonly current = signal<CardStatement | null>(null);
  readonly error = signal<string | null>(null);
  readonly wrong = signal<FieldError | null>(null);
  readonly form = new FormGroup({ cutDate: new FormControl('', { nonNullable: true }), periodStart: new FormControl('', { nonNullable: true }), dueDate: new FormControl('', { nonNullable: true }), total: new FormControl<number | null>(null), minimum: new FormControl<number | null>(null) });

  ngOnInit() {
    void this.data.reload();
    // Propone la fecha límite mientras la persona no la escriba.
    const { cutDate, dueDate } = this.form.controls;
    cutDate.valueChanges.subscribe(cut => { if (dueDate.pristine) dueDate.setValue(dueAfter(cut, this.card().card?.dueDay ?? null)); });
  }
  private path() { return `/accounts/${this.card().id}/statements`; }
  edit(s: CardStatement | null) {
    const d = this.data.data();
    this.error.set(null); this.wrong.set(null);
    this.current.set(s);
    this.form.reset();
    if (s) this.form.patchValue(s);
    else if (d?.missing) this.form.patchValue({ cutDate: d.missing.to, periodStart: d.missing.from, dueDate: d.missing.dueDate ?? '' });
    else if (d?.current && !d.statements.length) { const c = parseDay(d.current.from); c.setDate(c.getDate() - 1); this.form.patchValue({ cutDate: isoDay(c) }); }
    this.editing.set(true);
  }
  async save() {
    const v = this.form.getRawValue();
    this.error.set(!v.cutDate || !v.dueDate || v.total === null ? 'Completa la fecha de corte, la fecha límite y el pago total' : null);
    if (this.error()) return;
    const wrong = statementError(v, this.card().card?.dueDay ?? null);
    this.wrong.set(wrong);
    if (wrong) { focusField(wrong.field); return; }
    if (await this.toasts.run(() => this.api.post(this.path(), { ...v, periodStart: v.periodStart || null }), 'Extracto guardado')) this.refresh();
  }
  async remove(s: CardStatement) { if (await this.toasts.run(() => this.api.delete(`${this.path()}/${s.cutDate}`), 'Extracto eliminado')) this.refresh(); }
  private refresh() { this.editing.set(false); void this.data.reload(); this.changed.emit(); }
}

import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, today } from '../core/format';
import { FREQUENCIES, RECURRING_KINDS, options } from '../core/labels';
import { Account, AmortPlan, Category, Due, Recurring, RecurringKind, TxnResult } from '../core/models';
import { Session } from '../core/session';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';
import { categoryOptions, sum } from './txn-form';

@Component({
  selector: 'app-recurring',
  imports: [ReactiveFormsModule, MoneyPipe, DayPipe, LabelPipe, LoadState, Modal, MoneyInput, Confirm],
  template: `<div class="page">
    <div class="head"><div><h1>Recurrentes y vencimientos</h1><p>Lo que esperas recibir y pagar. Solo afecta tus saldos cuando lo confirmas.</p></div>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="edit(null)">Agregar recurrente</button> }</div>
    <app-state [error]="due.error() ?? data.error()" [loading]="due.loading() && !due.data()" (retry)="reload()" />
    @if (due.data(); as list) { <section class="panel flush"><header><h2>Pendientes hasta en 35 días</h2></header>
      @if (list.length) { <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="right">Valor</th><th></th></tr></thead><tbody>@for (d of list; track d.recurringId + d.dueDate) { <tr><td class="num">{{ d.dueDate | day }}@if (d.overdue) { <span class="sub bad">Vencido</span> }</td><td>{{ d.name }}<span class="sub">{{ d.kind | label: kinds }}</span>@if (d.periodStart) { <span class="sub">Factura del {{ d.periodStart | day }} al {{ d.periodEnd! | day }}</span> }</td><td class="right num">{{ d.amount | money }}</td>
        <td class="right">@if (d.autoPost && !d.overdue) { <span class="small muted">Se registra solo</span> } @else if (session.canEdit()) { <button type="button" class="btn small" (click)="start(d)">{{ d.kind === 'INCOME' ? 'Lo recibí' : 'Lo pagué' }}</button> <button type="button" class="link small" (click)="skip(d)">Omitir</button> }</td></tr> }</tbody></table></div> }
      @else { <p class="muted pad">No hay nada pendiente.</p> }</section> }
    @if (data.data(); as list) { @if (list.length) { <section class="panel flush"><header><h2>Todos los recurrentes</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Nombre</th><th>Frecuencia</th><th>Cuenta</th><th class="right">Valor</th></tr></thead><tbody>
      @for (r of list; track r.id) { <tr><td><button type="button" class="link" (click)="edit(r)" [disabled]="!session.canEdit()">{{ r.name }}</button><span class="sub">{{ r.category ?? (r.kind | label: kinds) }}{{ r.debtAccount ? ' de ' + r.debtAccount : '' }}{{ r.active ? '' : ' · Inactivo' }}</span>@if (r.needsReview) { <span class="tag warn">Por confirmar</span> }@if (r.autoSince && r.active) { <span class="tag">Automático</span> }@if (r.kind === 'OBLIGATION' && !r.debtAccountId) { <span class="tag warn">Sin deuda vinculada</span> }</td><td>{{ r.frequency | label: frequencies }}</td><td>{{ r.account ?? 'Sin definir' }}</td><td class="right num">{{ r.amount | money }}</td></tr> }</tbody></table></div></section> } }
    @if (open()) { <app-modal [heading]="current() ? 'Editar ' + current()!.name : 'Agregar recurrente'" (closed)="open.set(false)"><form [formGroup]="form" (ngSubmit)="save()" class="grid">
      <label class="field">Tipo<select formControlName="kind">@for (k of kindOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label><label class="field">Nombre<input formControlName="name" maxlength="120"></label><label class="field">Valor<input appMoney formControlName="amount"></label>
      <label class="field">Frecuencia<select formControlName="frequency">@for (k of frequencyOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label>@if (form.value.kind === 'EXPENSE') { <label class="field">Factura desde<input type="date" formControlName="periodStart"><em>Opcional. Período que te cobran</em></label><label class="field">Factura hasta<input type="date" formControlName="periodEnd"></label> }
      <label class="field">{{ form.value.kind === 'EXPENSE' ? 'Fecha límite de pago' : 'Primera fecha' }}<input type="date" formControlName="startDate">@if (form.value.kind === 'EXPENSE') { <em>De la próxima factura o cobro. Las demás se calculan solas</em> }</label><label class="field">Deja de repetirse<input type="date" formControlName="endDate"><em>Vacío: sigue sin fecha final</em></label>
      @if (form.value.kind === 'OBLIGATION') { <label class="field">Deuda que paga<select formControlName="debtAccountId"><option [ngValue]="null">Sin vincular</option>@for (a of debts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label> }
      @else { <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Sin definir</option>@for (c of categories(form.value.kind!); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
      <label class="field">Cuenta<select formControlName="accountId"><option [ngValue]="null">Sin definir</option>@for (a of sources(form.value.kind!); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label><label class="field">Avisar con días de anticipación<input type="number" min="0" max="60" formControlName="reminderDays"></label>
      @if (canAuto()) { <label class="check wide"><input type="checkbox" formControlName="autoPost"><span>Se cobra solo a la tarjeta: FLUIA registra el gasto en cada fecha, desde hoy</span></label> }
      <label class="check"><input type="checkbox" formControlName="active"><span>Activo</span></label><label class="check"><input type="checkbox" formControlName="needsReview"><span>El valor está por confirmar</span></label><label class="check"><input type="checkbox" formControlName="isPrivate"><span>Privado</span></label>
      <div class="actions wide"><button class="btn primary">Guardar</button>@if (current(); as r) { <app-confirm (confirmed)="remove(r)" /> }</div></form></app-modal> }
    @if (paying(); as d) { <app-modal [heading]="(d.kind === 'INCOME' ? 'Recibí ' : 'Pagué ') + d.name" (closed)="paying.set(null)"><form [formGroup]="pay" (ngSubmit)="confirm()" class="grid">
      <label class="field">Valor<input appMoney formControlName="amount"></label><label class="field">Fecha<input type="date" formControlName="date" [max]="today"></label><label class="field">{{ d.kind === 'INCOME' ? 'Entró a' : 'Pagado con' }}<select formControlName="accountId"><option [ngValue]="null">Elige una cuenta</option>@for (a of sources(d.kind); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label>
      @if (d.kind === 'OBLIGATION') { <label class="field">Deuda que pagas<select formControlName="debtAccountId" (change)="estimate()"><option [ngValue]="null">Elige tarjeta o crédito</option>@for (a of debts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label>
        @if (!debts().length) { <p class="note warn wide">Primero registra la tarjeta o el crédito para saber cuánto baja la deuda.</p> }
        @if (isLoan(pay.value.debtAccountId)) { <p class="small muted wide">De este pago, <b class="num">{{ principal() | money }}</b> bajan la deuda.</p>
          <details class="wide"><summary>Desglose del extracto (opcional)</summary><div class="grid more"><label class="field">Interés corriente<input appMoney formControlName="interest"></label><label class="field">Interés de mora<input appMoney formControlName="lateInterest"></label><label class="field">Seguros<input appMoney formControlName="insurance"></label><label class="field">Honorarios y otros cargos<input appMoney formControlName="fees"></label>@if (estimated()) { <p class="small muted wide">Los calculó FLUIA. Cámbialos si tu extracto dice otra cosa.</p> }</div></details> } }
      @else { <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Elige una categoría</option>@for (c of categories(d.kind); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
      <div class="actions wide"><button class="btn primary">Registrar</button></div></form></app-modal> }
  </div>`,
  styles: `.pad{padding:0 1.25rem 1.1rem} summary{cursor:pointer;font-weight:600;font-size:.92rem} .more{margin-top:.9rem}`,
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
    kind: new FormControl<RecurringKind>('EXPENSE', { nonNullable: true }), name: new FormControl('', { nonNullable: true }), amount: new FormControl<number | null>(null), frequency: new FormControl('MONTHLY', { nonNullable: true }), startDate: new FormControl(this.today, { nonNullable: true }), endDate: new FormControl('', { nonNullable: true }), periodStart: new FormControl('', { nonNullable: true }), periodEnd: new FormControl('', { nonNullable: true }),
    categoryId: new FormControl<string | null>(null), accountId: new FormControl<string | null>(null), debtAccountId: new FormControl<string | null>(null), reminderDays: new FormControl(3, { nonNullable: true }), active: new FormControl(true, { nonNullable: true }), needsReview: new FormControl(false, { nonNullable: true }), isPrivate: new FormControl(false, { nonNullable: true }), autoPost: new FormControl(false, { nonNullable: true }),
  });
  /** El desglose que se muestra lo calculó FLUIA y falta confirmarlo con el extracto. */
  readonly estimated = signal(false);
  readonly pay = new FormGroup({ lateInterest: new FormControl<number | null>(null), amount: new FormControl<number | null>(null), date: new FormControl(this.today, { nonNullable: true }), accountId: new FormControl<string | null>(null), debtAccountId: new FormControl<string | null>(null), categoryId: new FormControl<string | null>(null), interest: new FormControl<number | null>(null), insurance: new FormControl<number | null>(null), fees: new FormControl<number | null>(null) });

  constructor() {
    const card = inject(ActivatedRoute).snapshot.queryParamMap.get('tarjeta');
    if (card && this.session.canEdit()) { this.edit(null); this.form.patchValue({ accountId: card, autoPost: true }); }
    const loan = inject(ActivatedRoute).snapshot.queryParamMap.get('credito');
    if (loan && this.session.canEdit()) void this.fromLoan(loan);
    const pay = inject(ActivatedRoute).snapshot.queryParamMap.get('pagar');
    if (pay && this.session.canEdit()) void this.payLoan(pay);
    this.form.controls.kind.valueChanges.subscribe(() => this.form.patchValue({ categoryId: null, debtAccountId: null }, { emitEvent: false }));
  }
  /** Abre el pago mensual de un crédito ya lleno: cuota con seguros y próximo vencimiento. */
  private async fromLoan(id: string) {
    await this.toasts.run(async () => {
      const a = await this.api.get<Account>(`/accounts/${id}`);
      this.edit(null);
      this.form.patchValue({ kind: 'OBLIGATION' });
      this.form.patchValue({ name: `Cuota ${a.name}`, debtAccountId: id, amount: a.loan?.installment ? sum(a.loan.installment, a.loan.insurance) : null, startDate: a.loan?.nextDue ?? this.today, isPrivate: a.isPrivate }, { emitEvent: false });
    });
  }
  /** Abre la cuota pendiente más antigua de un crédito. */
  private async payLoan(id: string) {
    await Promise.all([this.due.reload(), this.accounts.reload()]);
    const d = (this.due.data() ?? []).find(x => x.debtAccountId === id);
    if (d) this.start(d); else this.toasts.show('Este crédito no tiene cuotas pendientes en los próximos 35 días');
  }
  canAuto() { const v = this.form.value; return v.kind === 'EXPENSE' && this.usable().some(a => a.id === v.accountId && a.type === 'CREDIT_CARD'); }
  categories(kind: RecurringKind) { return categoryOptions(this.cats.data() ?? [], kind === 'INCOME' ? 'INCOME' : 'EXPENSE'); }
  sources(kind: RecurringKind) { return this.usable().filter(a => a.type !== 'LOAN' && (kind === 'EXPENSE' || a.type !== 'CREDIT_CARD')); }
  isLoan(id: string | null | undefined) { return this.debts().find(a => a.id === id)?.type === 'LOAN'; }
  reload() { void this.data.reload(); void this.due.reload(); }
  edit(r: Recurring | null) {
    this.current.set(r);
    this.form.reset(undefined, { emitEvent: false });
    if (r) this.form.patchValue({ ...r, endDate: r.endDate ?? '', periodStart: r.periodStart ?? '', periodEnd: r.periodEnd ?? '', autoPost: !!r.autoSince }, { emitEvent: false });
    this.open.set(true);
  }
  async save() {
    const v = this.form.getRawValue(), r = this.current();
    if (!v.name.trim() || v.amount === null || !v.startDate) { this.toasts.show(v.kind === 'EXPENSE' ? 'Completa el nombre, el valor y la fecha límite de pago' : 'Completa el nombre, el valor y la primera fecha', true); return; }
    const billed = v.kind === 'EXPENSE';
    if (billed && !v.periodStart !== !v.periodEnd) { this.toasts.show('Escribe desde y hasta cuándo va la factura, o deja ambas fechas vacías', true); return; }
    const autoPost = v.autoPost && this.canAuto();
    if (autoPost && (!v.categoryId || !v.amount || v.needsReview)) { this.toasts.show('Para que se registre solo, elige la categoría y confirma el valor', true); return; }
    const body = { ...v, autoPost, endDate: v.endDate || null, periodStart: billed && v.periodStart || null, periodEnd: billed && v.periodEnd || null };
    if (await this.toasts.run(() => r ? this.api.put(`/recurring/${r.id}`, body) : this.api.post('/recurring', body), 'Guardado')) { this.open.set(false); this.reload(); }
  }
  async remove(r: Recurring) { if (await this.toasts.run(() => this.api.delete(`/recurring/${r.id}`), 'Listo. Los movimientos ya registrados se conservan.')) { this.open.set(false); this.reload(); } }
  start(d: Due) {
    // Un pago vencido se propone en su fecha, salvo que la cuenta se haya registrado después.
    const opened = (this.accounts.data() ?? []).filter(a => a.id === d.accountId || a.id === d.debtAccountId).map(a => a.openingDate);
    const date = d.dueDate < this.today && opened.every(o => o <= d.dueDate) ? d.dueDate : this.today;
    this.pay.reset({ amount: d.amount || null, date, accountId: d.accountId, debtAccountId: d.debtAccountId, categoryId: d.categoryId, interest: null, lateInterest: null, insurance: null, fees: null });
    this.paying.set(d);
    void this.estimate();
  }
  principal() { const v = this.pay.value; return sum(v.amount ?? null, -sum(v.interest ?? null, v.lateInterest ?? null, v.insurance ?? null, v.fees ?? null)); }
  /** Propone el desglose de la próxima cuota sin tocar lo que la persona ya escribió. */
  async estimate() {
    this.estimated.set(false);
    const id = this.pay.value.debtAccountId, loan = this.debts().find(a => a.id === id)?.loan, c = this.pay.controls;
    for (const x of [c.interest, c.insurance]) if (x.pristine) x.setValue(null);
    if (!loan || loan.problem) return;
    const row = await this.api.get<AmortPlan>(`/accounts/${id}/schedule`).then(p => p.rows[0], () => null);
    if (!row || this.pay.value.debtAccountId !== id || !this.paying()) return;
    // El campo donde la persona está escribiendo no se toca.
    const busy = document.activeElement?.getAttribute('formcontrolname');
    if (c.amount.pristine && busy !== 'amount' && !c.amount.value) c.amount.setValue(row.totalPaid);
    if (c.interest.pristine && busy !== 'interest') { c.interest.setValue(row.interest); this.estimated.set(true); }
    if (c.insurance.pristine && busy !== 'insurance') c.insurance.setValue(row.insurance);
  }
  async confirm() {
    const d = this.paying()!, v = this.pay.getRawValue(), loan = this.isLoan(v.debtAccountId);
    if (!v.amount || !v.accountId || (d.kind === 'OBLIGATION' ? !v.debtAccountId : !v.categoryId)) { this.toasts.show('Completa los datos del pago', true); return; }
    // Si pagó menos que el desglose calculado, los seguros y los intereses se cubren hasta donde alcance.
    if (loan && this.estimated() && this.principal() < 0) { v.insurance = Math.min(v.insurance ?? 0, v.amount); v.interest = Math.max(0, sum(v.amount, -v.insurance, -(v.lateInterest ?? 0), -(v.fees ?? 0))); }
    const body = { ...v, interest: loan ? sum(v.interest, v.lateInterest) : null, lateInterest: loan ? v.lateInterest : null, insurance: loan ? v.insurance : null, fees: loan ? v.fees : null };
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

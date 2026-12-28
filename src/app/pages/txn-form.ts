import { Component, computed, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Api, Loader, newKey } from '../core/api';
import { MoneyPipe, formatMoney, today } from '../core/format';
import { NATURES, options } from '../core/labels';
import { Account, Category, Person, Txn, TxnResult, TxnType } from '../core/models';
import { Session } from '../core/session';
import { Modal, MoneyInput, Toasts } from '../ui/ui';

/** Categorías con sus subcategorías debajo, listas para un selector. */
export function categoryOptions(all: Category[], kind: 'INCOME' | 'EXPENSE'): { id: string; label: string }[] {
  const list = all.filter(c => c.kind === kind && !c.archived);
  return list.filter(c => !c.parentId).flatMap(p => [{ id: p.id, label: p.name }, ...list.filter(c => c.parentId === p.id).map(c => ({ id: c.id, label: `${p.name} › ${c.name}` }))]);
}

/** Suma en centavos para no arrastrar decimales. */
export const sum = (...v: (number | null)[]) => v.reduce<number>((s, x) => s + Math.round((x ?? 0) * 100), 0) / 100;

@Component({
  selector: 'app-txn-form',
  imports: [ReactiveFormsModule, Modal, MoneyInput, MoneyPipe],
  template: `<app-modal [heading]="txn() ? 'Editar movimiento' : preset()?.extraPayment ? 'Abono extra' : 'Registrar movimiento'" (closed)="closed.emit()">
    @if (!preset()?.extraPayment) { <div class="seg" role="group" aria-label="Tipo de movimiento">@for (t of types; track t.value) { <button type="button" [attr.aria-pressed]="type() === t.value" (click)="setType(t.value)">{{ t.label }}</button> }</div> }
    <p class="small muted">{{ form.value.extraPayment ? 'Todo el valor baja la deuda del crédito. No reemplaza la cuota del mes.' : hint() }}</p>
    <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
      <label class="field">Valor<input appMoney formControlName="amount" placeholder="0"></label>
      <label class="field">Fecha<input type="date" formControlName="date" [max]="today"></label>
      <label class="field wide">Descripción<input formControlName="description" maxlength="200"></label>
      @if (type() !== 'INCOME') { <label class="field">{{ type() === 'EXPENSE' ? 'Pagado con' : 'Sale de' }}<select formControlName="fromAccountId"><option [ngValue]="null">Elige una cuenta</option>@for (a of sources(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label> }
      @if (type() !== 'EXPENSE') { <label class="field">{{ type() === 'DEBT_PAYMENT' ? 'Deuda que pagas' : 'Entra a' }}<select formControlName="toAccountId"><option [ngValue]="null">{{ type() === 'DEBT_PAYMENT' ? 'Elige tarjeta o crédito' : 'Elige una cuenta' }}</option>@for (a of targets(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label> }
      @if (type() === 'EXPENSE' || type() === 'INCOME') { <label class="field">Categoría<select formControlName="categoryId"><option [ngValue]="null">Elige una categoría</option>@for (c of categories(); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
      @if (type() === 'EXPENSE' && isCard(form.value.fromAccountId)) { <label class="field">Cuotas<input type="number" min="1" max="60" formControlName="installments"></label> }
      @if (type() === 'DEBT_PAYMENT' && isLoan(form.value.toAccountId) && !preset()?.extraPayment) { <label class="check wide"><input type="checkbox" formControlName="extraPayment"><span>Es un abono extra: todo va a capital</span></label> }
      @if (type() === 'DEBT_PAYMENT' && isLoan(form.value.toAccountId) && !form.value.extraPayment) {
        @if (!txn()) { <p class="small muted wide">Para la cuota del mes usa «Pagar cuota» en Créditos: así se compara con tu presupuesto.</p> }
        <label class="field">Interés corriente<input appMoney formControlName="interest"></label><label class="field">Interés de mora<input appMoney formControlName="lateInterest"></label><label class="field">Seguros<input appMoney formControlName="insurance"></label><label class="field">Honorarios y otros cargos<input appMoney formControlName="fees"></label>
        <p class="note wide">Abono a capital: <b class="num">{{ principal() | money }}</b>. Solo intereses, seguros y cargos cuentan como gasto. @if (suggested(); as s) { <button type="button" class="link" (click)="useSuggested()">Usar la próxima cuota calculada</button> }</p> }
      @if (type() !== 'INCOME' && source()?.gmfApplies) { <label class="field">4x1000<select formControlName="gmf"><option value="auto">Según la regla</option><option value="yes">Cobrar</option><option value="no">No cobrar</option></select></label> }
      <details class="wide"><summary>Más datos</summary><div class="grid more">
        <label class="field">Fecha efectiva<input type="date" formControlName="effectiveDate" [max]="today"><em>Si el banco lo aplicó otro día</em></label>
        @if (type() === 'EXPENSE') { <label class="field">Tipo de gasto<select formControlName="nature"><option [ngValue]="null">Sin definir</option>@for (n of natures; track n.value) { <option [ngValue]="n.value">{{ n.label }}</option> }</select></label> }
        @if (people().length > 1) { <label class="field">{{ type() === 'INCOME' ? 'Quién lo recibió' : 'Quién pagó' }}<select formControlName="responsibleId">@for (p of people(); track p.userId) { <option [ngValue]="p.userId">{{ p.fullName }}</option> }</select></label>
          @if (type() === 'EXPENSE' && !txn()?.shared) { <label class="check"><input type="checkbox" formControlName="split"><span>Repartir en partes iguales entre {{ people().length }} integrantes</span></label> } }
        <label class="field">Etiquetas<input formControlName="tags" placeholder="viaje, trabajo"></label><label class="field wide">Observaciones<textarea rows="2" formControlName="notes" maxlength="1000"></textarea></label></div></details>
      @if (txn()?.shared) { <p class="note warn wide">Este gasto está repartido. Al guardar se repartirá de nuevo en partes iguales.</p> }
      @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
      <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="closed.emit()">Cancelar</button></div>
    </form></app-modal>`,
  styles: `summary{cursor:pointer;font-weight:600;font-size:.92rem} .more{margin-top:.9rem}`,
})
export class TxnForm {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  private readonly session = inject(Session);
  readonly txn = input<Txn | null>(null);
  /** Valores con los que se abre un movimiento nuevo. */
  readonly preset = input<{ type: TxnType; fromAccountId?: string; toAccountId?: string; amount?: number; description?: string; extraPayment?: boolean } | null>(null);
  readonly closed = output<void>();
  readonly saved = output<void>();
  readonly today = today();
  readonly natures = options(NATURES);
  readonly types: { value: TxnType; label: string }[] = [{ value: 'EXPENSE', label: 'Gasto' }, { value: 'INCOME', label: 'Ingreso' }, { value: 'TRANSFER', label: 'Transferencia' }, { value: 'DEBT_PAYMENT', label: 'Pago de deuda' }];
  readonly type = signal<TxnType>('EXPENSE');
  readonly busy = signal(false);
  readonly error = signal<string | null>(null);
  private readonly key = newKey();
  private readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  private readonly allCategories = new Loader(() => this.api.get<Category[]>('/categories'));
  private readonly members = new Loader(() => this.api.get<Person[]>('/members'));
  readonly people = computed(() => this.members.data() ?? []);
  readonly categories = computed(() => categoryOptions(this.allCategories.data() ?? [], this.type() === 'INCOME' ? 'INCOME' : 'EXPENSE'));
  private readonly usable = computed(() => (this.accounts.data() ?? []).filter(a => !a.archived));
  readonly sources = computed(() => this.usable().filter(a => a.type !== 'LOAN' || this.type() === 'TRANSFER' || this.type() === 'DEBT_PAYMENT'));
  readonly targets = computed(() => this.usable().filter(a => (a.type === 'LOAN' || a.type === 'CREDIT_CARD') === (this.type() === 'DEBT_PAYMENT')));
  readonly hint = computed(() => ({ EXPENSE: 'Una compra con tarjeta es un gasto desde hoy y aumenta la deuda de la tarjeta.', INCOME: 'Dinero nuevo que entra a una de tus cuentas.', TRANSFER: 'Mover dinero entre tus cuentas no es ingreso ni gasto.', DEBT_PAYMENT: 'Pagar una tarjeta o un crédito baja la deuda. El capital no se cuenta como gasto.', ADJUSTMENT: '' })[this.type()]);

  readonly form = new FormGroup({
    amount: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]), date: new FormControl(this.today, { nonNullable: true }), effectiveDate: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }), fromAccountId: new FormControl<string | null>(null), toAccountId: new FormControl<string | null>(null), categoryId: new FormControl<string | null>(null),
    installments: new FormControl(1, { nonNullable: true }), interest: new FormControl<number | null>(null), lateInterest: new FormControl<number | null>(null), insurance: new FormControl<number | null>(null), fees: new FormControl<number | null>(null),
    gmf: new FormControl('auto', { nonNullable: true }), nature: new FormControl<string | null>(null), responsibleId: new FormControl<string | null>(this.session.me()?.id ?? null), split: new FormControl(false, { nonNullable: true }),
    extraPayment: new FormControl(false, { nonNullable: true }), tags: new FormControl('', { nonNullable: true }), notes: new FormControl('', { nonNullable: true }),
  });
  private readonly value = signal(this.form.getRawValue());

  constructor() { this.form.valueChanges.subscribe(() => this.value.set(this.form.getRawValue())); }
  ngOnInit() {
    const t = this.txn(), p = this.preset();
    if (p) { this.type.set(p.type); this.form.patchValue(p); }
    if (!t) return;
    this.type.set(t.type);
    this.form.patchValue({ ...t, date: t.txnDate, effectiveDate: t.effectiveDate === t.txnDate ? '' : t.effectiveDate, notes: t.notes ?? '', split: t.shared, interest: t.interest - t.lateInterest });
  }

  private find(id: string | null | undefined) { return this.usable().find(a => a.id === id); }
  isCard(id: string | null | undefined) { return this.find(id)?.type === 'CREDIT_CARD'; }
  isLoan(id: string | null | undefined) { return this.find(id)?.type === 'LOAN'; }
  readonly source = computed(() => this.find(this.value().fromAccountId));
  readonly principal = computed(() => { const v = this.value(); return (v.amount ?? 0) - (v.interest ?? 0) - (v.lateInterest ?? 0) - (v.insurance ?? 0) - (v.fees ?? 0); });
  readonly suggested = computed(() => this.find(this.value().toAccountId)?.loan?.installment ?? null);
  async useSuggested() {
    await this.toasts.run(async () => {
      const row = (await this.api.get<{ rows: { totalPaid: number; interest: number; insurance: number }[] }>(`/accounts/${this.value().toAccountId}/schedule`)).rows[0];
      this.form.patchValue({ amount: row.totalPaid, interest: row.interest, lateInterest: 0, insurance: row.insurance, fees: 0 });
    });
  }
  setType(t: TxnType) { this.type.set(t); this.form.patchValue({ categoryId: null, fromAccountId: t === 'INCOME' ? null : this.value().fromAccountId, toAccountId: null }); }

  private shares(total: number) {
    if (this.type() !== 'EXPENSE' || !this.value().split || this.people().length < 2) return null;
    const cents = Math.round(total * 100), n = this.people().length, base = Math.floor(cents / n);
    return this.people().map((p, i) => ({ userId: p.userId, amount: (base + (i < cents % n ? 1 : 0)) / 100 }));
  }

  async save() {
    const v = this.form.getRawValue(), t = this.type();
    const problem = !v.amount || v.amount <= 0 ? 'Escribe un valor mayor que cero' : !v.date ? 'Elige la fecha' : !v.description.trim() ? 'Escribe una descripción'
      : t !== 'INCOME' && !v.fromAccountId ? 'Elige de dónde sale el dinero' : t !== 'EXPENSE' && !v.toAccountId ? 'Elige a dónde llega' : (t === 'EXPENSE' || t === 'INCOME') && !v.categoryId ? 'Elige una categoría' : null;
    this.error.set(problem);
    if (problem || this.busy()) return;
    const debt = t === 'DEBT_PAYMENT' && this.isLoan(v.toAccountId), loan = debt && !v.extraPayment;
    const body = {
      type: t, amount: v.amount, date: v.date, effectiveDate: v.effectiveDate || null, description: v.description, notes: v.notes || null, tags: v.tags.split(',').map(s => s.trim()).filter(Boolean),
      fromAccountId: t === 'INCOME' ? null : v.fromAccountId, toAccountId: t === 'EXPENSE' ? null : v.toAccountId, categoryId: t === 'EXPENSE' || t === 'INCOME' ? v.categoryId : null,
      extraPayment: debt && v.extraPayment, interest: loan ? sum(v.interest, v.lateInterest) : null, lateInterest: loan ? v.lateInterest : null, insurance: loan ? v.insurance : null, fees: loan ? v.fees : null, nature: t === 'EXPENSE' ? v.nature : null, installments: v.installments || 1, responsibleId: v.responsibleId,
      applyGmf: v.gmf === 'auto' ? null : v.gmf === 'yes', shares: this.shares(v.amount!),
    };
    this.busy.set(true);
    const old = this.txn();
    let result: TxnResult | undefined;
    const ok = await this.toasts.run(async () => { result = old ? await this.api.put<TxnResult>(`/transactions/${old.id}`, body) : await this.api.post<TxnResult>('/transactions', body, { 'Idempotency-Key': this.key }); });
    this.busy.set(false);
    if (!ok || !result) return;
    this.toasts.show(['Movimiento guardado.', result.gmf > 0 ? `4x1000: ${formatMoney(result.gmf)}.` : '', ...result.warnings.map(w => w + '.')].filter(Boolean).join(' '));
    this.saved.emit();
    this.closed.emit();
  }
}

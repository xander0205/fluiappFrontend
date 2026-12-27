import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, PctPipe, formatMoney, today } from '../core/format';
import { ACCOUNT_TYPES, LOAN_TYPES, RATE_TYPES, options } from '../core/labels';
import { Account, AccountType, AmortPlan, RateType } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';

type Kind = 'money' | 'card' | 'loan';
const TEXT = {
  money: { title: 'Cuentas', add: 'Agregar cuenta', empty: 'Aún no tienes cuentas', help: 'Agrega tus bancos, ahorros, billeteras y efectivo con el saldo que tienen hoy.' },
  card: { title: 'Tarjetas de crédito', add: 'Agregar tarjeta', empty: 'Aún no tienes tarjetas', help: 'Con el corte y la fecha de pago, FLUIA proyecta cuándo pagas cada compra.' },
  loan: { title: 'Créditos y obligaciones', add: 'Agregar crédito', empty: 'Aún no tienes créditos', help: 'Registra lo que debes hoy para ver la tabla de pagos y cuánto se va en intereses.' },
};

@Component({
  selector: 'app-accounts',
  imports: [ReactiveFormsModule, MoneyPipe, DayPipe, PctPipe, LabelPipe, LoadState, Modal, MoneyInput],
  template: `<div class="page">
    <div class="head"><h1>{{ text().title }}</h1>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="create()">{{ text().add }}</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data()) {
      @if (!list().length) { <div class="panel empty"><h2>{{ text().empty }}</h2><p>{{ text().help }}</p></div> }
      @else {
        <p class="muted">@if (kind() === 'money') { En total <b class="num">{{ total() | money }}</b>, disponible <b class="num">{{ available() | money }}</b>. } @else { Debes <b class="num">{{ total() | money }}</b> en total. }</p>
        <div class="cols">@for (a of list(); track a.id) { <section class="panel" [class.off]="a.archived">
          <header><div><h2>{{ a.name }}</h2><p class="small muted">{{ a.institution ?? (a.loan ? (a.loan.loanType | label: loanLabels) : (a.type | label: types)) }}{{ a.isPrivate ? ' · Privada' : '' }}{{ a.gmfApplies ? ' · Cobra 4x1000' : '' }}{{ a.archived ? ' · Archivada' : '' }}</p></div></header>
          <div class="figures"><div class="figure"><span>{{ kind() === 'money' ? 'Saldo' : 'Debes' }}</span><strong [class.bad]="kind() === 'money' && a.balance < 0">{{ (kind() === 'money' ? a.balance : a.debt) | money }}</strong>@if (kind() !== 'money' && a.balance > 0) { <small>A favor {{ a.balance | money }}</small> }</div>
            @if (kind() === 'money') { <div class="figure"><span>Disponible</span><strong>{{ a.available | money }}</strong>@if (a.reserved > 0) { <small>Reservado {{ a.reserved | money }}</small> }</div> }
            @if (a.card; as c) { <div class="figure"><span>Cupo disponible</span><strong>{{ c.available | money }}</strong><small>De {{ c.creditLimit | money }}</small></div> }
            @if (a.loan; as l) { <div class="figure"><span>Cuota mensual</span><strong>{{ l.installment === null ? 'Sin dato' : (l.installment + l.insurance | money) }}</strong><small>{{ l.insurance > 0 ? 'Con seguros. ' : '' }}Faltan {{ l.installmentsLeft }}</small></div> }</div>
          @if (a.card; as c) { <div class="meter" role="img" [attr.aria-label]="'Uso del cupo ' + (c.utilization | pct)" [class.warn]="(c.utilization ?? 0) >= 50" [class.bad]="(c.utilization ?? 0) >= 80"><i [style.width.%]="(c.utilization ?? 0) > 100 ? 100 : c.utilization"></i></div>
            <p class="small">Usas el {{ c.utilization | pct }} del cupo. @if (c.nextDue) { Próximo pago el {{ c.nextDue | day }}. } @if (c.nextCut) { Corte el {{ c.nextCut | day }}. }</p>
            @if (!c.dueDay || c.annualRate === null) { <p class="note warn">Completa la fecha de pago y la tasa para proyectar los pagos.</p> } }
          @if (a.loan; as l) { @if (l.problem) { <p class="note bad">{{ l.problem }}</p> } @else if (a.debt > 0) { <p class="small">Tasa {{ l.effectiveAnnualRate | pct }} EA. Próximo pago el {{ l.nextDue | day }}. Terminas el {{ l.endDate | day }} y aún pagarías {{ l.pendingInterest | money }} de intereses.</p> } }
          <div class="actions">@if (a.loan && a.debt > 0 && !a.loan.problem) { <button type="button" class="btn small" (click)="showSchedule(a)">Tabla de pagos</button> }
            @if (session.canEdit()) { @if (!a.archived) { <button type="button" class="btn small" (click)="edit(a)">Editar</button><button type="button" class="btn small" (click)="startReconcile(a)">Conciliar</button> }
              <button type="button" class="btn small" (click)="archive(a)">{{ a.archived ? 'Restaurar' : 'Archivar' }}</button> }</div></section> }</div>
      } }
    @if (editing() !== undefined) { <app-modal [heading]="editing() ? 'Editar ' + editing()!.name : text().add" (closed)="editing.set(undefined)">
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
        <label class="field">Nombre<input formControlName="name" maxlength="80"></label><label class="field">Entidad<input formControlName="institution" maxlength="80"></label>
        @if (kind() === 'money' && !editing()) { <label class="field">Tipo<select formControlName="type">@for (t of moneyTypes; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label> }
        <label class="field">{{ kind() === 'money' ? 'Saldo inicial' : 'Deuda inicial' }}<input appMoney formControlName="openingAmount"></label><label class="field">Fecha de ese saldo<input type="date" formControlName="openingDate" [max]="today"><em>Los movimientos anteriores ya están incluidos</em></label>
        @if (kind() === 'card') { <label class="field">Cupo total<input appMoney formControlName="creditLimit"></label><label class="field">Día de corte<input type="number" min="1" max="31" formControlName="cutDay"></label><label class="field">Día límite de pago<input type="number" min="1" max="31" formControlName="dueDay"></label>
          <label class="field">Tasa efectiva anual (%)<input type="number" step="0.01" min="0" formControlName="annualRate"></label><label class="field">Cuota de manejo mensual<input appMoney formControlName="monthlyFee"></label><label class="field">Pago mensual previsto<input appMoney formControlName="plannedPayment"><em>Vacío: se proyecta según las cuotas</em></label> }
        @if (kind() === 'loan') { <label class="field">Tipo de crédito<select formControlName="loanType">@for (t of loanTypes; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label><label class="field">Tasa (%)<input type="number" step="0.0001" min="0" formControlName="rate"></label>
          <label class="field">Modalidad de la tasa<select formControlName="rateType">@for (t of rateTypes; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label><label class="field">Cuotas que faltan<input type="number" min="1" max="600" formControlName="remainingInstallments"><em>A la fecha del saldo inicial</em></label>
          <label class="field">Cuota sin seguros<input appMoney formControlName="installment"><em>Vacío: se calcula</em></label><label class="field">Seguros por mes<input appMoney formControlName="insurance"></label><label class="field">Día de pago<input type="number" min="1" max="31" formControlName="paymentDay"></label>
          <label class="field">Monto original<input appMoney formControlName="originalAmount"></label> }
        @if (kind() === 'money') { <label class="check wide"><input type="checkbox" formControlName="gmfApplies"><span>El banco cobra 4x1000 en esta cuenta. Déjalo sin marcar si la tienes marcada como exenta.</span></label> }
        <label class="check wide"><input type="checkbox" formControlName="isPrivate"><span>Privada: los demás integrantes del hogar no la ven</span></label>
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="editing.set(undefined)">Cancelar</button></div></form></app-modal> }
    @if (plan(); as p) { <app-modal [heading]="'Tabla de pagos de ' + p.name" (closed)="plan.set(null)"><p class="small muted">Proyección con la deuda actual. Los valores del banco pueden variar por días exactos y redondeos.</p>
      <div class="figures"><div class="figure"><span>Intereses</span><strong>{{ p.data.totalInterest | money }}</strong></div><div class="figure"><span>Seguros</span><strong>{{ p.data.totalInsurance | money }}</strong></div><div class="figure"><span>Total por pagar</span><strong>{{ p.data.totalPaid | money }}</strong></div></div>
      <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>N.º</th><th>Fecha</th><th class="right">Pago</th><th class="right">Capital</th><th class="right">Intereses</th><th class="right">Seguros</th><th class="right">Saldo</th></tr></thead><tbody>@for (r of p.data.rows; track r.number) { <tr><td>{{ r.number }}</td><td class="num">{{ r.dueDate | day }}</td><td class="right num">{{ r.totalPaid | money }}</td><td class="right num">{{ r.principal | money }}</td><td class="right num">{{ r.interest | money }}</td><td class="right num">{{ r.insurance | money }}</td><td class="right num">{{ r.closing | money }}</td></tr> }</tbody></table></div></app-modal> }
    @if (reconciling(); as a) { <app-modal [heading]="'Conciliar ' + a.name" (closed)="reconciling.set(null)"><p class="muted">Compara con tu extracto. FLUIA tiene <b class="num">{{ (kind() === 'money' ? a.balance : a.debt) | money }}</b> a hoy.</p>
      <form [formGroup]="rec" (ngSubmit)="reconcile(false)" class="grid"><label class="field">Fecha del extracto<input type="date" formControlName="date" [max]="today" [min]="a.openingDate"></label><label class="field">{{ kind() === 'money' ? 'Saldo del extracto' : 'Deuda del extracto' }}<input appMoney formControlName="statementBalance"></label>
        @if (difference() !== null) { <p class="note warn wide">Hay una diferencia de <b class="num">{{ difference() | money }}</b>. Revisa si falta un movimiento. Si no lo encuentras, puedes registrar un ajuste, que no cuenta como ingreso ni gasto.</p> }
        <div class="actions wide"><button class="btn primary">Comparar</button>@if (difference() !== null) { <button type="button" class="btn" (click)="reconcile(true)">Registrar ajuste</button> }</div></form></app-modal> }
  </div>`,
  styles: `.off{opacity:.65}`,
})
export class AccountsPage {
  readonly kind = input.required<Kind>();
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly types = ACCOUNT_TYPES;
  readonly loanLabels = LOAN_TYPES;
  readonly moneyTypes = options(ACCOUNT_TYPES).slice(0, 4);
  readonly loanTypes = options(LOAN_TYPES);
  readonly rateTypes = options(RATE_TYPES);
  readonly text = computed(() => TEXT[this.kind()]);
  readonly data = new Loader(() => this.api.get<Account[]>('/accounts'));
  readonly list = computed(() => (this.data.data() ?? []).filter(a => (a.type === 'CREDIT_CARD' ? 'card' : a.type === 'LOAN' ? 'loan' : 'money') === this.kind()));
  readonly total = computed(() => this.list().reduce((s, a) => s + (this.kind() === 'money' ? a.balance : a.debt), 0));
  readonly available = computed(() => this.list().reduce((s, a) => s + a.available, 0));
  /** undefined: cerrado; null: cuenta nueva. */
  readonly editing = signal<Account | null | undefined>(undefined);
  readonly plan = signal<{ name: string; data: AmortPlan } | null>(null);
  readonly reconciling = signal<Account | null>(null);
  readonly difference = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly rec = new FormGroup({ date: new FormControl(this.today, { nonNullable: true }), statementBalance: new FormControl<number | null>(null) });
  private readonly blank = { name: '', institution: '', type: 'BANK' as AccountType, openingAmount: null as number | null, openingDate: this.today, isPrivate: false, gmfApplies: false, creditLimit: null as number | null, cutDay: null as number | null, dueDay: null as number | null, annualRate: null as number | null, monthlyFee: null as number | null, plannedPayment: null as number | null, loanType: 'PERSONAL', rate: null as number | null, rateType: 'EA' as RateType, remainingInstallments: null as number | null, installment: null as number | null, insurance: null as number | null, paymentDay: null as number | null, originalAmount: null as number | null };
  readonly form = new FormGroup(Object.fromEntries(Object.entries(this.blank).map(([k, v]) => [k, new FormControl(v)])) as { [K in keyof AccountsPage['blank']]: FormControl<AccountsPage['blank'][K]> });

  constructor() { effect(() => { this.kind(); untracked(() => { this.editing.set(undefined); this.plan.set(null); this.reconciling.set(null); }); }); }
  create() { this.error.set(null); this.form.reset(this.blank); this.editing.set(null); }
  edit(a: Account) {
    this.error.set(null);
    this.form.reset({ ...this.blank, ...a, ...a.card, ...a.loan, institution: a.institution ?? '', loanType: a.loan?.loanType ?? 'PERSONAL', rateType: a.loan?.rateType ?? 'EA', remainingInstallments: a.loan?.declaredInstallments ?? null, installment: a.loan?.declaredInstallment ?? null } as AccountsPage['blank']);
    this.editing.set(a);
  }
  async save() {
    const v = this.form.getRawValue(), k = this.kind();
    const problem = !v.name?.trim() ? 'Escribe un nombre' : v.openingAmount === null ? (k === 'money' ? 'Escribe el saldo inicial' : 'Escribe cuánto debes; puede ser 0') : k === 'card' && v.creditLimit === null ? 'Escribe el cupo total'
      : k === 'loan' && (v.rate === null || !v.remainingInstallments || !v.paymentDay) ? 'Completa la tasa, las cuotas que faltan y el día de pago' : null;
    this.error.set(problem);
    if (problem || this.busy()) return;
    const body = {
      name: v.name, institution: v.institution, type: k === 'card' ? 'CREDIT_CARD' : k === 'loan' ? 'LOAN' : v.type, openingAmount: v.openingAmount, openingDate: v.openingDate, isPrivate: v.isPrivate, gmfApplies: k === 'money' && v.gmfApplies,
      card: k === 'card' ? { creditLimit: v.creditLimit, cutDay: v.cutDay, dueDay: v.dueDay, annualRate: v.annualRate, monthlyFee: v.monthlyFee, plannedPayment: v.plannedPayment } : null,
      loan: k === 'loan' ? { loanType: v.loanType, rate: v.rate, rateType: v.rateType, remainingInstallments: v.remainingInstallments, installment: v.installment, insurance: v.insurance, paymentDay: v.paymentDay, originalAmount: v.originalAmount || null, startDate: this.editing()?.loan?.startDate ?? null } : null,
    };
    const old = this.editing();
    this.busy.set(true);
    if (await this.toasts.run(() => old ? this.api.put(`/accounts/${old.id}`, body) : this.api.post('/accounts', body), 'Guardado')) { this.editing.set(undefined); void this.data.reload(); }
    this.busy.set(false);
  }
  async archive(a: Account) { if (await this.toasts.run(() => this.api.post(`/accounts/${a.id}/archive`, { archived: !a.archived }))) void this.data.reload(); }
  showSchedule(a: Account) { return this.toasts.run(async () => this.plan.set({ name: a.name, data: await this.api.get<AmortPlan>(`/accounts/${a.id}/schedule`) })); }
  startReconcile(a: Account) { this.difference.set(null); this.rec.reset({ date: this.today, statementBalance: null }); this.reconciling.set(a); }
  async reconcile(adjust: boolean) {
    const a = this.reconciling()!, v = this.rec.getRawValue();
    if (v.statementBalance === null) { this.toasts.show('Escribe el valor del extracto', true); return; }
    await this.toasts.run(async () => {
      const r = await this.api.post<{ difference: number; reconciled: boolean }>(`/accounts/${a.id}/reconcile`, { ...v, adjust });
      if (!r.reconciled) { this.difference.set(r.difference); return; }
      this.toasts.show(r.difference === 0 ? 'Todo coincide. La cuenta quedó conciliada.' : `Conciliada con un ajuste de ${formatMoney(r.difference)}`);
      this.reconciling.set(null);
      void this.data.reload();
    });
  }
}

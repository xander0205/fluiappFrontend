import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, PctPipe, formatMoney, today } from '../core/format';
import { ACCOUNT_TYPES, DAY_COUNTS, RATE_BEHAVIORS, RATE_TYPES, options } from '../core/labels';
import { Account, AccountType, AmortPlan, DayCount, Institution, LoanType, RateType, Recurring, TxnType } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';
import { CardPeriod } from './card-period';
import { FieldError, dueAfter, focusField, statementError } from './statement';
import { TxnForm, sum } from './txn-form';

type Kind = 'money' | 'card' | 'loan';
const TEXT = {
  money: { title: 'Cuentas', add: 'Agregar cuenta', empty: 'Aún no tienes cuentas', help: 'Agrega tus bancos, ahorros, billeteras y efectivo con el saldo que tienen hoy.' },
  card: { title: 'Tarjetas de crédito', add: 'Agregar tarjeta', empty: 'Aún no tienes tarjetas', help: 'Con el corte y la fecha de pago, FLUIA proyecta cuándo pagas cada compra.' },
  loan: { title: 'Créditos y obligaciones', add: 'Agregar crédito', empty: 'Aún no tienes créditos', help: 'Escribe cuánto debes y tu cuota. FLUIA la lleva al presupuesto y al flujo de caja.' },
};

@Component({
  selector: 'app-accounts',
  imports: [ReactiveFormsModule, RouterLink, MoneyPipe, DayPipe, PctPipe, LabelPipe, LoadState, Modal, MoneyInput, CardPeriod, TxnForm],
  template: `<div class="page">
    <div class="head"><h1>{{ text().title }}</h1>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="create()">{{ text().add }}</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data()) {
      @if (!list().length) { <div class="panel empty"><h2>{{ text().empty }}</h2><p>{{ text().help }}</p></div> }
      @else {
        <p class="muted">@if (kind() === 'money') { En total <b class="num">{{ total() | money }}</b>, disponible <b class="num">{{ available() | money }}</b>. } @else { Debes <b class="num">{{ total() | money }}</b> en total. }</p>
        <div class="cols">@for (a of list(); track a.id) { <section class="panel" [class.off]="a.archived">
          <header><div><h2>{{ a.name }}</h2><p class="small muted">{{ a.loan ? (a.institution ? a.institution + ' · ' : '') + a.loan.loanTypeName + (a.loan.lastDigits ? ' · Termina en ' + a.loan.lastDigits : '') : (a.institution ?? (a.type | label: types)) }}{{ a.isPrivate ? ' · Privada' : '' }}{{ a.gmfApplies ? ' · Cobra 4x1000' : '' }}{{ a.archived ? ' · Archivada' : '' }}</p></div></header>
          <div class="figures"><div class="figure"><span>{{ kind() === 'money' ? 'Saldo' : 'Debes' }}</span><strong [class.bad]="kind() === 'money' && a.balance < 0">{{ (kind() === 'money' ? a.balance : a.debt) | money }}</strong>@if (kind() !== 'money' && a.balance > 0) { <small>A favor {{ a.balance | money }}</small> }</div>
            @if (kind() === 'money') { <div class="figure"><span>Disponible</span><strong>{{ a.available | money }}</strong>@if (a.reserved > 0) { <small>Reservado {{ a.reserved | money }}</small> }</div> }
            @if (a.card; as c) { <div class="figure"><span>Cupo disponible</span><strong>{{ c.available | money }}</strong><small>De {{ c.creditLimit | money }}</small></div> }
            @if (a.loan; as l) { <div class="figure"><span>Cuota mensual</span><strong>{{ l.installment === null ? 'Sin dato' : (l.installment + l.insurance | money) }}</strong><small>{{ a.debt > 0 ? 'Faltan ' + (l.projectedInstallments ?? l.installmentsLeft) + ' cuotas' : 'Pagado' }}</small></div> }</div>
          @if (a.card; as c) { <div class="meter" role="img" [attr.aria-label]="'Uso del cupo ' + (c.utilization | pct)" [class.warn]="(c.utilization ?? 0) >= 50" [class.bad]="(c.utilization ?? 0) >= 80"><i [style.width.%]="(c.utilization ?? 0) > 100 ? 100 : c.utilization"></i></div>
            <p class="small">Usas el {{ c.utilization | pct }} del cupo. @if (c.statementOpen) { {{ c.nextDue! < today ? 'Venció el' : 'Paga hasta el' }} {{ c.nextDue | day }}: <b class="num">{{ c.statementPending | money }}</b> del extracto. } @else if (c.nextDue) { Próximo pago el {{ c.nextDue | day }}. } @if (c.nextCut) { Corte el {{ c.nextCut | day }}. }</p>
            @if (!c.cutDay || !c.dueDay) { <p class="note warn">Registra el corte y la fecha de pago en «Período y cobros».</p> } @else if (c.missingCut) { <p class="note warn">Cerró el {{ c.missingCut | day }}. Registra el valor de ese extracto.</p> } @else if (c.annualRate === null) { <p class="note warn">Completa la tasa para calcular los intereses de compras a cuotas.</p> } }
          @if (a.loan; as l) { @if (l.problem) { <p class="note bad">{{ l.problem }}</p> } @else if (a.debt > 0) { <p class="small">Tasa {{ l.effectiveAnnualRate | pct }} EA. Próximo pago el {{ l.nextDue | day }}. Terminas el {{ l.endDate | day }} y aún pagarías {{ l.pendingInterest | money }} de intereses.</p>
            @if (l.projectedInstallments && l.projectedInstallments > l.installmentsLeft + 1) { <p class="small muted">El banco habla de {{ l.installmentsLeft }} cuotas. Con tu cuota y tu tasa salen {{ l.projectedInstallments }}.</p> }
            @if (l.rateBehavior === 'VARIABLE') { <p class="small muted">La tasa o el saldo pueden cambiar: actualízalos con cada extracto.</p> } } }
          <div class="actions">@if (a.card && !a.archived) { <button type="button" class="btn small" (click)="period.set(a)">Período y cobros</button> }
            @if (a.loan && a.debt > 0 && !a.loan.problem) { <button type="button" class="btn small" (click)="showSchedule(a)">Tabla de pagos</button> }
            @if (a.loan && a.debt > 0 && !a.archived && session.canEdit()) { @if (scheduled().has(a.id)) { <a class="btn small primary" routerLink="/recurrentes" [queryParams]="{ pagar: a.id }">Pagar cuota</a> }<button type="button" class="btn small" (click)="prepay(a)">Abono extra</button> }
            @if (a.loan && a.debt > 0 && !a.archived && session.canEdit() && !scheduled().has(a.id)) { <a class="btn small" routerLink="/recurrentes" [queryParams]="{ credito: a.id }">Programar el pago</a> }
            @if (session.canEdit()) { @if (!a.archived) { <button type="button" class="btn small" (click)="edit(a)">Editar</button><button type="button" class="btn small" (click)="startReconcile(a)">Conciliar</button> }
              <button type="button" class="btn small" (click)="archive(a)">{{ a.archived ? 'Restaurar' : 'Archivar' }}</button> }</div></section> }</div>
      } }
    @if (editing() !== undefined) { <app-modal [heading]="editing() ? 'Editar ' + editing()!.name : text().add" (closed)="editing.set(undefined)">
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
        <label class="field">Nombre<input formControlName="name" maxlength="80"></label><label class="field">Entidad<input formControlName="institution" maxlength="80" list="entidades" autocomplete="off"><em>Elige de la lista o escribe otra</em></label><datalist id="entidades">@for (i of institutions(); track i.key) { <option [value]="i.name"></option> }</datalist>
        @if (kind() === 'money' && !editing()) { <label class="field">Tipo<select formControlName="type">@for (t of moneyTypes; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label> }
        @if (kind() !== 'loan') { <label class="field">{{ kind() === 'money' ? 'Saldo inicial' : 'Deuda inicial' }}<input appMoney formControlName="openingAmount"></label><label class="field">Fecha de ese saldo<input type="date" formControlName="openingDate" [max]="today"><em>Los movimientos anteriores ya están incluidos</em></label> }
        @if (kind() === 'card') { <label class="field">Cupo total<input appMoney formControlName="creditLimit"></label><label class="field">Día de corte<input type="number" min="1" max="31" formControlName="cutDay"></label><label class="field">Día límite de pago<input type="number" min="1" max="31" formControlName="dueDay"></label>
          <label class="field">Tasa efectiva anual (%)<input type="number" step="0.01" min="0" formControlName="annualRate"></label><label class="field">Cuota de manejo mensual<input appMoney formControlName="monthlyFee"></label><label class="field">Pago mensual previsto<input appMoney formControlName="plannedPayment"><em>Vacío: se proyecta según las cuotas</em></label>
          @if (!editing()) { <fieldset class="wide" (input)="stError.set(null)"><legend>Último extracto (opcional)</legend><div class="grid"><label class="field">Fecha de corte del extracto<input type="date" formControlName="stCut" [max]="today" [attr.aria-invalid]="stError()?.field === 'cutDate' || null">@if (stError()?.field === 'cutDate') { <em class="bad" role="alert">{{ stError()!.message }}</em> }</label><label class="field">El período empezó<input type="date" formControlName="stStart" [attr.aria-invalid]="stError()?.field === 'periodStart' || null"><em>Vacío: el día siguiente al corte anterior</em>@if (stError()?.field === 'periodStart') { <em class="bad" role="alert">{{ stError()!.message }}</em> }</label><label class="field">Pagar hasta<input type="date" formControlName="stDue" [attr.aria-invalid]="stError()?.field === 'dueDate' || null">@if (stError()?.field === 'dueDate') { <em class="bad" role="alert">{{ stError()!.message }}</em> }</label>
            <label class="field">Pago total<input appMoney formControlName="stTotal"><em>Si ya abonaste, escribe lo que falta</em></label><label class="field">Pago mínimo<input appMoney formControlName="stMinimum" [attr.aria-invalid]="stError()?.field === 'minimum' || null">@if (stError()?.field === 'minimum') { <em class="bad" role="alert">{{ stError()!.message }}</em> }</label></div></fieldset> } }
        @if (kind() === 'loan') { <label class="field">Tipo de crédito<select formControlName="loanType">@for (t of loanTypes(); track t.key) { <option [value]="t.key">{{ t.name }}</option> }</select></label>
          <label class="field">{{ editing() ? 'Deuda al registrarlo' : 'Cuánto debes hoy' }}<input appMoney formControlName="openingAmount"><em>En el extracto: «saldo capital»</em></label><label class="field">Cuota mensual<input appMoney formControlName="quota"><em>Lo que pagas cada mes, con seguros</em></label><label class="field">Día de pago<input type="number" min="1" max="31" formControlName="paymentDay"></label>
          <label class="field">Tasa (%)<input type="number" step="0.0001" min="0" formControlName="rate"><em>Si no te cobran intereses, 0</em></label><label class="field">Modalidad de la tasa<select formControlName="rateType">@for (t of rateTypes; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label>
          @if (!editing()) { <label class="field">Pagas desde<select formControlName="payFrom"><option value="">Lo decido después</option>@for (a of moneyAccounts(); track a.id) { <option [value]="a.id">{{ a.name }}</option> }</select></label> }
          <details class="wide"><summary>Más datos (opcional)</summary><div class="grid more"><label class="field">Fecha de ese saldo<input type="date" formControlName="openingDate" [max]="today"></label><label class="field">Seguros por mes<input appMoney formControlName="insurance"><em>Ya incluidos en la cuota</em></label><label class="field">Cuotas que faltan<input type="number" min="1" max="600" formControlName="remainingInstallments"><em>Vacío: se calculan con tu cuota</em></label>
            <label class="field">Monto desembolsado<input appMoney formControlName="originalAmount"></label><label class="field">Fecha de desembolso<input type="date" formControlName="startDate" [max]="today"></label><label class="field">Cuotas pactadas<input type="number" min="1" max="600" formControlName="agreedInstallments"></label>
            <label class="field">Últimos 4 dígitos<input formControlName="lastDigits" maxlength="4" inputmode="numeric" autocomplete="off"><em>Del número del crédito</em></label><label class="field">La tasa es<select formControlName="rateBehavior"><option value="">No lo sé</option>@for (t of behaviors; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label>
            <label class="field">El banco cobra intereses por<select formControlName="dayCount">@for (t of dayCounts; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label>
            <fieldset class="wide"><legend>Ajustar con el último extracto</legend><p class="small muted">Copia el desglose del pago hecho en la fecha del saldo. FLUIA reconoce cómo cobra intereses el banco. No se registra como movimiento.</p><div class="grid"><label class="field">Abono a capital<input appMoney formControlName="payPrincipal"></label><label class="field">Interés corriente<input appMoney formControlName="payInterest"></label><label class="field">Seguros del pago<input appMoney formControlName="payInsurance"></label>
            <div class="actions wide"><button type="button" class="btn small" (click)="check()">Completar con este pago</button></div>@if (checked(); as c) { <p class="note wide" role="status" [class.warn]="!c.ok" [class.good]="c.ok">{{ c.text }}</p> }</div></fieldset></div></details> }
        @if (kind() === 'money') { <label class="check wide"><input type="checkbox" formControlName="gmfApplies"><span>El banco cobra 4x1000 en esta cuenta. Déjalo sin marcar si la tienes marcada como exenta.</span></label> }
        <label class="check wide"><input type="checkbox" formControlName="isPrivate"><span>Privada: los demás integrantes del hogar no la ven</span></label>
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="editing.set(undefined)">Cancelar</button></div></form></app-modal> }
    @if (period(); as a) { <app-card-period [card]="a" (closed)="period.set(null)" (changed)="data.reload()" (use)="move(a)" (pay)="move(a, $event)" /> }
    @if (moving(); as p) { <app-txn-form [preset]="p" (closed)="moving.set(null)" (saved)="data.reload()" /> }
    @if (plan(); as p) { <app-modal [heading]="'Tabla de pagos de ' + p.name" (closed)="plan.set(null)"><p class="small muted">Proyección con la deuda actual. Los valores del banco pueden variar por días exactos y redondeos.</p>
      <div class="figures"><div class="figure"><span>Intereses</span><strong>{{ p.data.totalInterest | money }}</strong></div><div class="figure"><span>Seguros</span><strong>{{ p.data.totalInsurance | money }}</strong></div><div class="figure"><span>Total por pagar</span><strong>{{ p.data.totalPaid | money }}</strong></div></div>
      <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>N.º</th><th>Fecha</th><th class="right">Pago</th><th class="right">Capital</th><th class="right">Intereses</th><th class="right">Seguros</th><th class="right">Saldo</th></tr></thead><tbody>@for (r of p.data.rows; track r.number) { <tr><td>{{ r.number }}</td><td class="num">{{ r.dueDate | day }}</td><td class="right num">{{ r.totalPaid | money }}</td><td class="right num">{{ r.principal | money }}</td><td class="right num">{{ r.interest | money }}</td><td class="right num">{{ r.insurance | money }}</td><td class="right num">{{ r.closing | money }}</td></tr> }</tbody></table></div></app-modal> }
    @if (reconciling(); as a) { <app-modal [heading]="'Conciliar ' + a.name" (closed)="reconciling.set(null)"><p class="muted">Compara con tu extracto. FLUIA tiene <b class="num">{{ (kind() === 'money' ? a.balance : a.debt) | money }}</b> a hoy.</p>
      <form [formGroup]="rec" (ngSubmit)="reconcile(false)" class="grid"><label class="field">Fecha del extracto<input type="date" formControlName="date" [max]="today" [min]="a.openingDate"></label><label class="field">{{ kind() === 'money' ? 'Saldo del extracto' : 'Deuda del extracto' }}<input appMoney formControlName="statementBalance"></label>
        @if (difference() !== null) { <p class="note warn wide">Hay una diferencia de <b class="num">{{ difference() | money }}</b>. Revisa si falta un movimiento. Si no lo encuentras, puedes registrar un ajuste, que no cuenta como ingreso ni gasto.</p> }
        <div class="actions wide"><button class="btn primary">Comparar</button>@if (difference() !== null) { <button type="button" class="btn" (click)="reconcile(true)">Registrar ajuste</button> }</div></form></app-modal> }
  </div>`,
  styles: `.off{opacity:.65} fieldset{border:1px solid var(--line);border-radius:10px;padding:1rem;margin:0;min-width:0} legend{font-weight:600;padding:0 .4rem} summary{cursor:pointer;font-weight:600;font-size:.92rem} .more{margin-top:.9rem}`,
})
export class AccountsPage {
  readonly kind = input.required<Kind>();
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly types = ACCOUNT_TYPES;
  readonly moneyTypes = options(ACCOUNT_TYPES).slice(0, 4);
  readonly dayCounts = options(DAY_COUNTS);
  readonly behaviors = options(RATE_BEHAVIORS);
  readonly rateTypes = options(RATE_TYPES);
  readonly text = computed(() => TEXT[this.kind()]);
  readonly data = new Loader(() => this.api.get<Account[]>('/accounts'));
  /** Si no carga, el campo sigue aceptando texto. */
  private readonly known = new Loader(() => this.api.get<Institution[]>('/institutions'));
  readonly institutions = computed(() => (this.known.data() ?? []).filter(i => !i.hidden));
  private readonly types$ = new Loader(async () => this.kind() === 'loan' ? this.api.get<LoanType[]>('/loan-types') : [], false);
  /** Un tipo oculto solo aparece si el crédito ya lo usa. */
  readonly loanTypes = computed(() => (this.types$.data() ?? []).filter(t => !t.hidden || t.key === this.editing()?.loan?.loanType));
  private readonly recurring = new Loader(async () => this.kind() === 'loan' ? this.api.get<Recurring[]>('/recurring') : [], false);
  readonly scheduled = computed(() => new Set((this.recurring.data() ?? []).filter(r => r.active).map(r => r.debtAccountId)));
  readonly moneyAccounts = computed(() => (this.data.data() ?? []).filter(a => !a.archived && a.type !== 'LOAN' && a.type !== 'CREDIT_CARD'));
  readonly checked = signal<{ ok: boolean; text: string } | null>(null);
  readonly list = computed(() => (this.data.data() ?? []).filter(a => (a.type === 'CREDIT_CARD' ? 'card' : a.type === 'LOAN' ? 'loan' : 'money') === this.kind()));
  readonly total = computed(() => this.list().reduce((s, a) => s + (this.kind() === 'money' ? a.balance : a.debt), 0));
  readonly available = computed(() => this.list().reduce((s, a) => s + a.available, 0));
  /** undefined: cerrado; null: cuenta nueva. */
  readonly editing = signal<Account | null | undefined>(undefined);
  readonly plan = signal<{ name: string; data: AmortPlan } | null>(null);
  readonly reconciling = signal<Account | null>(null);
  readonly period = signal<Account | null>(null);
  readonly moving = signal<{ type: TxnType; fromAccountId?: string; toAccountId?: string; amount?: number; description?: string; extraPayment?: boolean } | null>(null);
  readonly difference = signal<number | null>(null);
  readonly error = signal<string | null>(null);
  readonly stError = signal<FieldError | null>(null);
  readonly busy = signal(false);
  readonly rec = new FormGroup({ date: new FormControl(this.today, { nonNullable: true }), statementBalance: new FormControl<number | null>(null) });
  private readonly blank = { name: '', institution: '', type: 'BANK' as AccountType, openingAmount: null as number | null, openingDate: this.today, isPrivate: false, gmfApplies: false, creditLimit: null as number | null, cutDay: null as number | null, dueDay: null as number | null, annualRate: null as number | null, monthlyFee: null as number | null, plannedPayment: null as number | null, loanType: 'PERSONAL', rate: null as number | null, rateType: 'EA' as RateType, remainingInstallments: null as number | null, quota: null as number | null, payFrom: '', insurance: null as number | null, paymentDay: null as number | null, originalAmount: null as number | null, startDate: '', agreedInstallments: null as number | null, lastDigits: '', rateBehavior: '', dayCount: 'MONTH' as DayCount, payPrincipal: null as number | null, payInterest: null as number | null, payInsurance: null as number | null, stCut: '', stStart: '', stDue: '', stTotal: null as number | null, stMinimum: null as number | null };
  readonly form = new FormGroup(Object.fromEntries(Object.entries(this.blank).map(([k, v]) => [k, new FormControl(v)])) as { [K in keyof AccountsPage['blank']]: FormControl<AccountsPage['blank'][K]> });

  constructor() {
    effect(() => { this.kind(); untracked(() => { void this.types$.reload(); void this.recurring.reload(); this.editing.set(undefined); this.plan.set(null); this.reconciling.set(null); this.period.set(null); this.moving.set(null); }); });
    // Propone la fecha límite del extracto mientras la persona no la escriba.
    const { stCut, dueDay, stDue } = this.form.controls;
    const suggest = () => { if (stDue.pristine) stDue.setValue(dueAfter(stCut.value, dueDay.value)); };
    stCut.valueChanges.subscribe(suggest);
    dueDay.valueChanges.subscribe(suggest);
  }
  /** Sin valor es una compra con la tarjeta; con valor, el pago de su extracto. */
  move(a: Account, amount?: number) {
    this.period.set(null);
    this.moving.set(amount === undefined ? { type: 'EXPENSE', fromAccountId: a.id } : { type: 'DEBT_PAYMENT', toAccountId: a.id, amount, description: `Pago ${a.name}` });
  }
  /** Deduce la cuota y la forma de contar intereses con un pago real del extracto. */
  async check() {
    const v = this.form.getRawValue();
    if (v.openingAmount === null || v.rate === null || !v.paymentDay || v.payPrincipal === null || !v.payInterest) { this.checked.set({ ok: false, text: 'Completa el saldo de capital, la tasa, el día de pago, el abono a capital y el interés corriente' }); return; }
    await this.toasts.run(async () => {
      const r = await this.api.post<{ installment: number; matches: DayCount[] }>('/accounts/loan-check', { balance: v.openingAmount, principal: v.payPrincipal, interest: v.payInterest, rate: v.rate, rateType: v.rateType, paidOn: v.openingDate, paymentDay: v.paymentDay });
      this.form.patchValue({ quota: sum(r.installment, v.payInsurance ?? v.insurance), ...(v.payInsurance !== null ? { insurance: v.payInsurance } : {}), ...(r.matches.length === 1 ? { dayCount: r.matches[0] } : {}) });
      const quota = `Tu cuota sin seguros es ${formatMoney(r.installment)}. `;
      this.checked.set(r.matches.length === 1 ? { ok: true, text: `${quota}El interés coincide con la tasa. Forma de cobro: ${DAY_COUNTS[r.matches[0]].toLowerCase()}.` }
        : r.matches.length ? { ok: true, text: `${quota}El interés coincide con la tasa. Como pasaron 30 días desde el pago anterior, no se distingue si cobran por días: prueba con el pago de otro mes.` }
        : { ok: false, text: `${quota}El interés no coincide con la tasa. Revisa la tasa, su modalidad, el saldo y la fecha del pago.` });
    });
  }
  prepay(a: Account) { this.moving.set({ type: 'DEBT_PAYMENT', toAccountId: a.id, description: `Abono extra ${a.name}`, extraPayment: true }); }
  create() { this.checked.set(null); this.error.set(null); this.stError.set(null); this.form.reset(this.blank); this.editing.set(null); }
  edit(a: Account) {
    this.checked.set(null);
    this.error.set(null);
    this.form.reset({ ...this.blank, ...a, ...a.card, ...a.loan, institution: a.institution ?? '', loanType: a.loan?.loanType ?? 'PERSONAL', rateType: a.loan?.rateType ?? 'EA', remainingInstallments: a.loan?.declaredInstallments ?? null, quota: a.loan?.declaredInstallment ? sum(a.loan.declaredInstallment, a.loan.insurance) : null, startDate: a.loan?.startDate ?? '', lastDigits: a.loan?.lastDigits ?? '', rateBehavior: a.loan?.rateBehavior ?? '', dayCount: a.loan?.dayCount ?? 'MONTH' } as AccountsPage['blank']);
    this.editing.set(a);
  }
  async save() {
    const v = this.form.getRawValue(), k = this.kind();
    const problem = !v.name?.trim() ? 'Escribe un nombre' : v.openingAmount === null ? (k === 'money' ? 'Escribe el saldo inicial' : 'Escribe cuánto debes; puede ser 0') : k === 'card' && v.creditLimit === null ? 'Escribe el cupo total'
      : k === 'loan' && !v.quota && !v.remainingInstallments ? 'Escribe la cuota mensual'
      : k === 'loan' && !v.paymentDay ? 'Escribe el día de pago' : k === 'loan' && v.rate === null ? 'Escribe la tasa; si no te cobran intereses, 0'
      : k === 'loan' && v.quota && v.quota <= (v.insurance ?? 0) ? 'La cuota debe ser mayor que los seguros'
      : k === 'card' && (v.stCut || v.stStart || v.stDue || v.stTotal !== null || v.stMinimum !== null) && (!v.stCut || !v.stDue || v.stTotal === null) ? 'Completa el corte, la fecha límite y el pago total del extracto, o deja vacío ese bloque' : null;
    this.error.set(problem);
    this.stError.set(!problem && k === 'card' && v.stCut ? statementError({ cutDate: v.stCut, periodStart: v.stStart, dueDate: v.stDue, total: v.stTotal, minimum: v.stMinimum }, v.dueDay) : null);
    const wrong = this.stError();
    if (wrong) focusField(({ cutDate: 'stCut', periodStart: 'stStart', dueDate: 'stDue', total: 'stTotal', minimum: 'stMinimum' })[wrong.field]);
    if (problem || wrong || this.busy()) return;
    const body = {
      name: v.name, institution: v.institution, type: k === 'card' ? 'CREDIT_CARD' : k === 'loan' ? 'LOAN' : v.type, openingAmount: v.openingAmount, openingDate: v.openingDate, isPrivate: v.isPrivate, gmfApplies: k === 'money' && v.gmfApplies,
      card: k === 'card' ? { creditLimit: v.creditLimit, cutDay: v.cutDay, dueDay: v.dueDay, annualRate: v.annualRate, monthlyFee: v.monthlyFee, plannedPayment: v.plannedPayment, statement: v.stCut ? { cutDate: v.stCut, periodStart: v.stStart || null, dueDate: v.stDue, total: v.stTotal, minimum: v.stMinimum } : null } : null,
      loan: k === 'loan' ? { loanType: v.loanType, rate: v.rate, rateType: v.rateType, remainingInstallments: v.remainingInstallments, installment: v.quota ? sum(v.quota, -(v.insurance ?? 0)) : null, insurance: v.insurance, paymentDay: v.paymentDay, originalAmount: v.originalAmount || null, startDate: v.startDate || null, agreedInstallments: v.agreedInstallments, lastDigits: v.lastDigits || null, rateBehavior: v.rateBehavior || null, dayCount: v.dayCount, schedulePayment: !this.editing(), payFromAccountId: this.editing() ? null : v.payFrom || null } : null,
    };
    const old = this.editing();
    this.busy.set(true);
    if (await this.toasts.run(() => old ? this.api.put(`/accounts/${old.id}`, body) : this.api.post('/accounts', body), k === 'loan' && !old && v.openingAmount ? 'Crédito guardado. Su cuota ya está en Recurrentes, el presupuesto y el flujo de caja' : 'Guardado')) { this.editing.set(undefined); void this.data.reload(); if (k === 'loan') void this.recurring.reload(); }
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

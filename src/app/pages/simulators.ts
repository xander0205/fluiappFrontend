import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { formatDay, formatMoney, formatPlain } from '../core/format';
import { DAY_COUNTS, RATE_TYPES, options } from '../core/labels';
import { Account, Projection } from '../core/models';
import { Session } from '../core/session';
import { MoneyInput, Toasts } from '../ui/ui';

interface Field { key: string; label: string; kind: 'money' | 'number' | 'text' | 'rate' | 'days'; value?: unknown; optional?: boolean; hint?: string }
interface Output { figures: { label: string; value: string; note?: string; bad?: boolean }[]; table?: { head: string[]; rows: string[][] }; notes?: string[] }
type Values = Record<string, any>;
interface Tool { id: string; title: string; help: string; fields: Field[]; repeat?: { key: string; label: string; start: number; min: number; max: number; fields: Field[] }; path: string; body: (v: Values) => unknown; show: (r: any, v: Values) => Output }

const RATE: Field[] = [{ key: 'rate', label: 'Tasa (%)', kind: 'number' }, { key: 'rateType', label: 'Modalidad de la tasa', kind: 'rate', value: 'EA' }];
const rate = (v: Values) => ({ value: v['rate'], type: v['rateType'] });
const pct = (v: number | null) => v === null ? 'Sin base' : formatPlain(v) + ' %';
const m = formatMoney;

export const TOOLS: Tool[] = [
  {
    id: 'abonos', title: 'Abonos a un crédito', help: 'Compara pagar antes el crédito o bajar la cuota.', path: '/api/simulators/prepayment',
    fields: [{ key: 'balance', label: 'Saldo de la deuda', kind: 'money' }, ...RATE, { key: 'months', label: 'Cuotas que faltan', kind: 'number' }, { key: 'installment', label: 'Cuota actual sin seguros', kind: 'money', optional: true, hint: 'Vacío: se calcula' }, { key: 'insurance', label: 'Seguros por mes', kind: 'money', optional: true }, { key: 'dayCount', label: 'El banco cobra intereses por', kind: 'days', value: 'MONTH' }, { key: 'monthlyExtra', label: 'Abono extra cada mes', kind: 'money', optional: true }],
    repeat: { key: 'extras', label: 'abono único', start: 1, min: 0, max: 12, fields: [{ key: 'month', label: 'En la cuota número', kind: 'number', optional: true }, { key: 'amount', label: 'Valor del abono', kind: 'money', optional: true }] },
    body: v => ({ balance: v['balance'], rate: rate(v), months: v['months'], installment: v['installment'] || null, insurance: v['insurance'], dayCount: v['dayCount'], paymentDay: v['paymentDay'] ?? null, monthlyExtra: v['monthlyExtra'], extras: v['extras'].filter((e: Values) => e['month'] && e['amount']) }),
    show: r => ({
      figures: [{ label: 'Ahorro si reduces el plazo', value: m(r.reduceTerm.interestSaved), note: `Terminas ${r.reduceTerm.monthsSaved} meses antes` }, { label: 'Ahorro si reduces la cuota', value: m(r.reduceInstallment.interestSaved), note: `Última cuota de ${m(r.installmentRows.at(-1)?.installment ?? 0)}` }],
      table: { head: ['Opción', 'Primera cuota', 'Meses', 'Intereses', 'Total', 'Termina'], rows: [['Sin abonos', r.base], ['Reducir plazo', r.reduceTerm], ['Reducir cuota', r.reduceInstallment]].map(([n, s]) => [n, m(s.installment), String(s.months), m(s.totalInterest), m(s.totalPaid), formatDay(s.endDate)]) },
      notes: [`Tasa mensual equivalente: ${formatPlain(r.monthlyRatePercent)} %. El banco puede aplicar redondeos distintos.`],
    }),
  },
  {
    id: 'compra', title: 'Compra con tarjeta', help: 'Mira cuánto cuesta diferir una compra.', path: '/api/simulators/card-purchase',
    fields: [{ key: 'amount', label: 'Valor de la compra', kind: 'money' }, ...RATE], repeat: { key: 'installments', label: 'plazo', start: 3, min: 1, max: 6, fields: [{ key: 'n', label: 'Cuotas', kind: 'number' }] },
    body: v => ({ amount: v['amount'], rate: rate(v), installments: v['installments'].map((i: Values) => i['n']) }),
    show: (r: any[]) => ({ figures: [], table: { head: ['Cuotas', 'Primera cuota', 'Intereses', 'Total'], rows: r.map(o => [String(o.installments), m(o.firstQuota), m(o.totalInterest), m(o.totalPaid)]) }, notes: ['A una cuota no hay intereses si pagas el total antes de la fecha límite. No incluye cuota de manejo.'] }),
  },
  {
    id: 'comparar', title: 'Comparar créditos', help: 'Pon varias ofertas en la misma medida.', path: '/api/simulators/compare-rates',
    fields: [{ key: 'amount', label: 'Valor que necesitas', kind: 'money' }], repeat: { key: 'options', label: 'oferta', start: 2, min: 1, max: 6, fields: [{ key: 'name', label: 'Entidad', kind: 'text' }, ...RATE, { key: 'months', label: 'Meses', kind: 'number' }, { key: 'costs', label: 'Seguros y costos totales', kind: 'money', optional: true }] },
    body: v => ({ amount: v['amount'], options: v['options'].map((o: Values) => ({ name: o['name'], rate: rate(o), months: o['months'], costs: o['costs'] })) }),
    show: (r: any[]) => ({ figures: [], table: { head: ['Entidad', 'Tasa EA', 'Cuota', 'Intereses', 'Costos', 'Total'], rows: r.map(o => [o.name, pct(o.effectiveAnnual), m(o.installment), m(o.totalInterest), m(o.costs), m(o.total)]) } }),
  },
  {
    id: 'unificar', title: 'Unificar deudas', help: 'Revisa si un solo crédito te conviene más que los actuales.', path: '/api/simulators/consolidation',
    fields: [...RATE.map(f => f.key === 'rate' ? { ...f, label: 'Tasa del crédito nuevo (%)' } : f), { key: 'months', label: 'Meses del crédito nuevo', kind: 'number' }, { key: 'costs', label: 'Costos del crédito nuevo', kind: 'money', optional: true }],
    repeat: { key: 'debts', label: 'deuda', start: 2, min: 1, max: 20, fields: [{ key: 'balance', label: 'Saldo', kind: 'money' }, ...RATE, { key: 'installment', label: 'Cuota actual', kind: 'money' }] },
    body: v => ({ rate: rate(v), months: v['months'], costs: v['costs'], debts: v['debts'].map((d: Values) => ({ balance: d['balance'], rate: rate(d), installment: d['installment'] })) }),
    show: r => ({
      figures: [{ label: r.monthlyRelief >= 0 ? 'Pagas menos cada mes' : 'Pagas más cada mes', value: m(Math.abs(r.monthlyRelief)) }, { label: r.totalSavings >= 0 ? 'Ahorro total' : 'Costo adicional total', value: m(Math.abs(r.totalSavings)), bad: r.totalSavings < 0 }],
      table: { head: ['', 'Cuota mensual', 'Intereses', 'Total'], rows: [['Hoy', m(r.currentInstallments), m(r.currentInterest), m(r.currentTotal)], ['Crédito nuevo', m(r.newInstallment), m(r.newInterest), m(r.newTotal)]] },
      notes: r.monthlyRelief > 0 && r.totalSavings < 0 ? ['La cuota baja, pero terminas pagando más por el plazo más largo.'] : [],
    }),
  },
  {
    id: 'capacidad', title: 'Capacidad de endeudamiento', help: 'Estima qué cuota nueva podrías asumir.', path: '/api/simulators/debt-capacity',
    fields: [{ key: 'income', label: 'Ingresos al mes', kind: 'money' }, { key: 'debtPayments', label: 'Cuotas de deuda actuales', kind: 'money', value: 0 }, { key: 'commitments', label: 'Otros gastos necesarios', kind: 'money', value: 0 }, { key: 'limitPercent', label: 'Tope para deudas (%)', kind: 'number', value: 30, hint: 'Parte del ingreso que aceptas destinar' }, ...RATE, { key: 'months', label: 'Meses', kind: 'number' }],
    body: v => ({ ...v, rate: rate(v) }),
    show: r => ({ figures: [{ label: 'Cuota nueva posible', value: m(r.availableInstallment) }, { label: 'Crédito aproximado', value: m(r.maxLoan) }, { label: 'Hoy destinas a deudas', value: pct(r.debtRatioPercent), bad: r.debtRatioPercent > r.limitPercent }], notes: [`Por el tope caben ${m(r.byLimit)} y por tu liquidez ${m(r.byLiquidity)}. Usamos el menor. No es una aprobación de crédito.`] }),
  },
  {
    id: 'ahorro', title: 'Ahorro', help: 'Calcula cuánto tendrás o cuánto guardar para una meta.', path: '/api/simulators/savings',
    fields: [{ key: 'initial', label: 'Ya tienes', kind: 'money', value: 0 }, { key: 'monthly', label: 'Aporte cada mes', kind: 'money' }, { key: 'rate', label: 'Rendimiento (%)', kind: 'number', value: 0 }, RATE[1], { key: 'months', label: 'Meses', kind: 'number' }, { key: 'target', label: 'Meta', kind: 'money', optional: true }],
    body: v => ({ ...v, rate: rate(v), target: v['target'] || null }),
    show: (r, v) => ({ figures: [{ label: 'Tendrías', value: m(r.savings.finalAmount) }, { label: 'De tus aportes', value: m(r.savings.contributed) }, { label: 'De rendimientos', value: m(r.savings.returns) }, ...(v['target'] ? [{ label: 'Llegas a la meta', value: r.monthsToGoal === null ? 'No llegas' : `En ${r.monthsToGoal} meses` }, { label: 'Aporte necesario', value: m(r.requiredMonthly), note: `Para lograrla en ${v['months']} meses` }] : [])], notes: ['Los rendimientos son un supuesto tuyo. No descuentan impuestos ni inflación.'] }),
  },
  {
    id: 'escenario', title: 'Cambio de ingresos o gastos', help: 'Aplica un cambio a tu propio flujo de caja.', path: '/simulators/scenario',
    fields: [{ key: 'incomePercent', label: 'Cambio en ingresos (%)', kind: 'number', value: 0, hint: 'Usa negativos para bajar' }, { key: 'expensePercent', label: 'Cambio en gastos (%)', kind: 'number', value: 0 }, { key: 'oneTimeExpense', label: 'Gasto único', kind: 'money', optional: true }, { key: 'days', label: 'Días', kind: 'number', value: 90 }],
    body: v => v,
    show: (r: { base: Projection; scenario: Projection }) => ({ figures: [], table: { head: ['', 'Entra', 'Sale', 'Saldo final', 'Punto más bajo'], rows: [['Como vas', r.base], ['Con el cambio', r.scenario]].map(([n, p]) => { const x = p as Projection; return [n as string, m(x.inflow), m(x.outflow), m(x.closing), m(x.lowest)]; }) }, notes: r.scenario.deficits.map(d => `Con el cambio te faltaría dinero desde el ${formatDay(d.from)}: hasta ${m(-d.lowest)}.`) }),
  },
];

const group = (fields: Field[]) => new FormGroup(Object.fromEntries(fields.map(f => [f.key, new FormControl<any>(f.value ?? (f.kind === 'text' ? '' : null))])));

@Component({
  selector: 'app-simulators',
  imports: [ReactiveFormsModule, MoneyInput],
  template: `<div class="page"><div class="head"><div><h1>Simuladores</h1><p>Prueba decisiones sin cambiar tus datos.</p></div></div>
    <div class="filters"><label class="field">Simulador<select (change)="choose($any($event.target).value)">@for (t of tools; track t.id) { <option [value]="t.id" [selected]="t.id === tool().id">{{ t.title }}</option> }</select></label>
      @if (tool().id === 'abonos' && loans().length) { <label class="field">Usar un crédito mío<select (change)="fill($any($event.target).value)"><option value="">Escribir los datos</option>@for (a of loans(); track a.id) { <option [value]="a.id">{{ a.name }}</option> }</select></label> }</div>
    <section class="panel"><h2>{{ tool().title }}</h2><p class="muted">{{ tool().help }}</p>
      <form [formGroup]="form()" (ngSubmit)="run()" class="grid" novalidate>
        @for (f of tool().fields; track f.key) { <ng-container [formGroup]="form()"><label class="field">{{ f.label }}
          @switch (f.kind) { @case ('days') { <select [formControlName]="f.key">@for (r of dayCounts; track r.value) { <option [value]="r.value">{{ r.label }}</option> }</select> } @case ('money') { <input appMoney [formControlName]="f.key"> } @case ('rate') { <select [formControlName]="f.key">@for (r of rates; track r.value) { <option [value]="r.value">{{ r.label }}</option> }</select> } @case ('text') { <input [formControlName]="f.key" maxlength="60"> } @default { <input type="number" step="any" [formControlName]="f.key"> } }
          @if (f.hint) { <em>{{ f.hint }}</em> }</label></ng-container> }
        @if (tool().repeat; as rep) { @for (g of rows(); track g; let i = $index) { <fieldset class="wide" [formGroup]="g"><legend>{{ rep.label[0].toUpperCase() + rep.label.slice(1) }} {{ i + 1 }}</legend><div class="grid">
          @for (f of rep.fields; track f.key) { <label class="field">{{ f.label }}@switch (f.kind) { @case ('money') { <input appMoney [formControlName]="f.key"> } @case ('rate') { <select [formControlName]="f.key">@for (r of rates; track r.value) { <option [value]="r.value">{{ r.label }}</option> }</select> } @case ('text') { <input [formControlName]="f.key" maxlength="60"> } @default { <input type="number" step="any" [formControlName]="f.key"> } }</label> }
          </div>@if (rows().length > rep.min) { <button type="button" class="link small" (click)="drop(i)">Quitar</button> }</fieldset> }
          @if (rows().length < rep.max) { <div class="wide"><button type="button" class="btn small" (click)="add()">Agregar {{ rep.label }}</button></div> } }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Calcular</button></div></form></section>
    @if (result(); as r) { <section class="panel" aria-live="polite"><h2>Resultado</h2>
      @if (r.figures.length) { <div class="figures">@for (f of r.figures; track f.label) { <div class="figure"><span>{{ f.label }}</span><strong [class.bad]="f.bad">{{ f.value }}</strong>@if (f.note) { <small>{{ f.note }}</small> }</div> }</div> }
      @if (r.table; as t) { <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr>@for (h of t.head; track $index) { <th [class.right]="$index > 0">{{ h }}</th> }</tr></thead><tbody>@for (row of t.rows; track $index) { <tr>@for (c of row; track $index) { <td [class.right]="$index > 0" [class.num]="$index > 0">{{ c }}</td> }</tr> }</tbody></table></div> }
      @for (n of r.notes ?? []; track n) { <p class="small muted">{{ n }}</p> }</section> }</div>`,
  styles: `fieldset{border:1px solid var(--line);border-radius:10px;padding:.75rem 1rem 1rem;margin:0} legend{font-weight:600;font-size:.88rem;padding:0 .35rem}`,
})
export class SimulatorsPage {
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly session = inject(Session);
  readonly tools = TOOLS;
  readonly rates = options(RATE_TYPES);
  readonly dayCounts = options(DAY_COUNTS);
  /** Día de pago del crédito elegido; cuenta para los intereses por días. */
  private payDay: number | null = null;
  readonly tool = signal(TOOLS[0]);
  readonly form = signal(group(TOOLS[0].fields));
  readonly rows = signal<FormGroup[]>([]);
  readonly result = signal<Output | null>(null);
  readonly busy = signal(false);
  private readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  readonly loans = computed(() => (this.accounts.data() ?? []).filter(a => a.loan && a.debt > 0 && !a.archived));
  constructor() { this.choose(TOOLS[0].id); }
  choose(id: string) {
    this.payDay = null;
    const t = TOOLS.find(x => x.id === id)!;
    this.tool.set(t); this.form.set(group(t.fields)); this.result.set(null);
    this.rows.set(Array.from({ length: t.repeat?.start ?? 0 }, () => group(t.repeat!.fields)));
  }
  add() { this.rows.update(r => [...r, group(this.tool().repeat!.fields)]); }
  drop(i: number) { this.rows.update(r => r.filter((_, x) => x !== i)); }
  fill(id: string) { const a = this.loans().find(x => x.id === id); this.payDay = a?.loan?.paymentDay ?? null; if (a?.loan) this.form().patchValue({ balance: a.debt, rate: a.loan.rate, rateType: a.loan.rateType, months: a.loan.installmentsLeft, installment: a.loan.installment, insurance: a.loan.insurance, dayCount: a.loan.dayCount }); }
  async run() {
    const t = this.tool(), v: Values = { ...this.form().getRawValue(), paymentDay: this.payDay };
    const missing = (fields: Field[], x: Values) => fields.find(f => !f.optional && (x[f.key] === null || x[f.key] === ''));
    const list = this.rows().map(g => g.getRawValue() as Values);
    const lack = missing(t.fields, v) ?? list.map(x => missing(t.repeat!.fields, x)).find(Boolean);
    if (lack) { this.toasts.show(`Falta el dato «${lack.label}»`, true); return; }
    if (t.repeat) v[t.repeat.key] = list;
    this.busy.set(true);
    await this.toasts.run(async () => this.result.set(t.show(await this.api.post(t.path, t.body(v)), v)));
    this.busy.set(false);
  }
}

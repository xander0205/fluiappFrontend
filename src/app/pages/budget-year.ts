import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe, PctPipe, formatMoney } from '../core/format';
import { PLAN_STATUS, RECURRING_KINDS } from '../core/labels';
import { BudgetYear, Category, YearCategory, YearCommitment, YearMonth } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';
import { categoryOptions } from './txn-form';

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
type Detail = { kind: 'month'; id: number } | { kind: 'recurring'; id: string } | { kind: 'category'; id: string | null };

@Component({
  selector: 'app-budget-year',
  imports: [ReactiveFormsModule, RouterLink, DayPipe, MoneyPipe, LoadState, Modal, MoneyInput],
  template: `<div class="page">
    <div class="actions bar"><h2>{{ year() }}</h2><button type="button" class="btn small" (click)="move(-1)">Año anterior</button><button type="button" class="btn small" (click)="move(1)">Año siguiente</button>
      @if (session.canEdit()) { <button type="button" class="btn" (click)="open({ kind: 'category', id: null })">Presupuestar categoría</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      @if (d.staleLoans > 0) { <div class="note"><p>Tus créditos cambiaron desde que armaste este presupuesto. Puedes volver a calcularlos con la cuota y la deuda de hoy.</p>@if (session.canEdit()) { <button type="button" class="btn primary refresh" (click)="refreshLoans()">Actualizar mis créditos</button> }</div> }
      @if (!d.commitments.length && !d.categories.length && !total('expenseActual') && !total('incomeActual') && !total('debtActual')) { <div class="panel empty"><h2>{{ d.year }} no tiene presupuesto</h2><p>Agrega en Recurrentes lo que recibes y pagas cada mes. Aparecerá aquí solo, en los meses que corresponda.</p><div class="actions"><a class="btn primary" routerLink="/recurrentes">Ir a Recurrentes</a>@if (session.canEdit()) { <button type="button" class="btn" (click)="copy()">Copiar categorías de {{ d.year - 1 }}</button> }</div></div> }
      @else {
        <section class="panel"><div class="figures">
          <div class="figure"><span>Ingresos previstos</span><strong>{{ total('incomeBudget') | money }}</strong><small>Recibido {{ total('incomeActual') | money }}</small></div>
          <div class="figure"><span>Gastos previstos</span><strong>{{ total('expenseBudget') | money }}</strong><small>Gastado {{ total('expenseActual') | money }}</small></div>
          <div class="figure"><span>Cuotas de créditos previstas</span><strong>{{ total('debtBudget') | money }}</strong><small>Pagado {{ total('debtActual') | money }}@if (d.loanDebt) {<br>Al 31 dic {{ d.year }} deberías {{ d.loanDebt | money }}}</small></div>
          <div class="figure"><span>Total previsto del año</span><strong>{{ total('expenseBudget') + total('debtBudget') | money }}</strong><small>Pagado {{ total('expenseActual') + total('debtActual') | money }}</small></div></div>
          @if (d.currentMonth > 0 && total('expenseBudget') > 0) { <p class="note" [class.bad]="d.expenseDifference > 0">{{ progress(d) }} Cuenta completo el presupuesto de ese mes.</p> }</section>

        <section class="panel flush"><header><h2>Mes a mes</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Meses del año"><table><thead><tr><th>Mes</th><th class="right">Ingresos</th><th class="right">Gastos</th><th class="right">Créditos</th><th class="right">Total previsto</th><th class="right">Pagado</th><th class="right">Te queda</th></tr></thead><tbody>
          @for (m of d.months; track m.month) { <tr><td><button type="button" class="link" (click)="open({ kind: 'month', id: m.month })">{{ names[m.month - 1] }}</button></td><td class="right num">{{ m.incomeBudget | money }}</td><td class="right num">{{ m.expenseBudget | money }}</td><td class="right num">{{ m.debtBudget | money }}</td><td class="right num"><strong>{{ planned(m) | money }}</strong></td><td class="right num">{{ started(m) ? (paid(m) | money) : '' }}</td><td class="right num" [class.bad]="paid(m) > planned(m)">{{ started(m) ? (planned(m) - paid(m) | money) : '' }}</td></tr> }</tbody></table></div></section>

        @if (d.commitments.length) { <section class="panel flush"><header><h2>Cada compromiso</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Compromisos del año"><table><thead><tr><th>Compromiso</th><th>Frente a lo presupuestado</th><th>Último pago</th><th class="right">Presupuesto</th><th class="right">Pagado</th><th class="right">Al cierre</th></tr></thead><tbody>
          @for (c of d.commitments; track c.id) { <tr><td><button type="button" class="link" (click)="open({ kind: 'recurring', id: c.id })">{{ c.name }}</button><span class="sub">{{ c.detail ?? kinds[c.kind] }}</span>@if (c.endDate && c.endDate <= d.year + '-12-31') { <span class="sub warn">Deja de repetirse el {{ c.endDate | day }}</span> }</td><td [class.bad]="worse(c, c.difference)" [class.good]="better(c, c.difference)">{{ versus(c) }}</td><td [class.bad]="worse(c, c.change)">{{ trend(c) }}</td>
            <td class="right num">{{ c.budgeted | money }}</td><td class="right num">{{ c.actual | money }}</td><td class="right num">{{ c.estimated | money }}</td></tr> }</tbody></table></div></section> }

        @if (d.categories.length) { <section class="panel flush"><header><h2>Gastos por categoría</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Categorías del año"><table><thead><tr><th>Categoría</th><th>A la fecha</th><th class="right">Presupuesto</th><th class="right">Gastado</th><th class="right">Al cierre</th></tr></thead><tbody>
          @for (c of d.categories; track c.id) { <tr><td>@if (c.id) { <button type="button" class="link" (click)="open({ kind: 'category', id: c.id })">{{ c.name }}</button> } @else { {{ c.name }} }@if (short(c)) { <span class="sub warn">Tus recurrentes suman más de lo que definiste</span> }</td><td [class.bad]="c.difference > 0">{{ d.currentMonth === 0 ? 'No ha empezado' : c.difference > 0 ? 'Te pasaste por ' + show(c.difference) : c.difference < 0 ? 'Te quedan ' + show(-c.difference) : 'En lo presupuestado' }}</td>
            <td class="right num">{{ c.budgeted | money }}</td><td class="right num">{{ c.actual | money }}</td><td class="right num">{{ c.estimated | money }}</td></tr> }</tbody></table></div></section> }

        <p class="small muted">Tus recurrentes entran solos. Si cambias uno antes de su primer pago del año, lo previsto cambia también. Después queda fijo, para comparar.@if (total('cardBudget') > 0) { Además planeas pagar {{ total('cardBudget') | money }} a tus tarjetas: no se suma porque cubre compras que ya cuentan como gasto. } Para que un pago aparezca en su compromiso, regístralo en Recurrentes con «Lo pagué».</p> }
    }
    @if (detail(); as v) { <app-modal [heading]="title()" (closed)="detail.set(null)">
      @if (month(); as m) { <div class="scroll" tabindex="0" role="group" aria-label="Qué compone el mes"><table><thead><tr><th>Concepto</th><th class="right">Previsto</th><th class="right">Pagado</th></tr></thead>
          @for (g of groups(m); track g.name) { <tbody><tr><td><strong>{{ g.name }}</strong></td><td class="right num"><strong>{{ g.budget | money }}</strong></td><td class="right num"><strong>{{ g.actual | money }}</strong></td></tr>
            @for (l of g.lines; track $index) { <tr><td>{{ l.name }}@if (l.includes.length) { <span class="sub">{{ l.includes.join(', ') }}</span> }</td><td class="right num">{{ l.budget | money }}</td><td class="right num" [class.bad]="l.kind !== 'INCOME' && l.actual > l.budget">{{ l.actual | money }}</td></tr> }</tbody> }</table></div>
        <p><strong>Total previsto {{ planned(m) | money }}.</strong> @if (m.incomeBudget > 0) { {{ m.incomeBudget >= planned(m) ? 'De tus ingresos te quedarían' : 'Tus ingresos no alcanzan: faltarían' }} {{ show(m.incomeBudget >= planned(m) ? m.incomeBudget - planned(m) : planned(m) - m.incomeBudget) }}. }</p> }
      @if (commitment(); as c) { <p [class.bad]="worse(c, c.difference)">{{ versus(c) }}. {{ trend(c) }}.</p>
        <div class="scroll" tabindex="0" role="group" aria-label="Detalle por mes"><table><thead><tr><th>Mes</th><th class="right">Presupuesto</th><th class="right">Pagado</th></tr></thead><tbody>
          @for (m of c.cells; track m.month) { @if (m.status !== 'NONE' || m.budget !== null) { <tr><td>{{ names[m.month - 1] }}<span class="sub" [class.bad]="m.status === 'LATE'">{{ status[m.status] }}</span></td><td class="right num">{{ m.budget === null ? 'Sin definir' : (m.budget | money) }}</td><td class="right num">@if (m.actual !== null) { {{ m.actual | money }}@if (m.budget !== null && m.actual !== m.budget) { <span class="sub" [class.bad]="worse(c, m.actual - m.budget)">{{ show(m.actual > m.budget ? m.actual - m.budget : m.budget - m.actual) }} {{ m.actual > m.budget ? 'más' : 'menos' }}</span> }@if (m.interest > 0) { <span class="sub">Intereses {{ m.interest | money }}</span> } }</td></tr> } }</tbody></table></div> }
      @if (category(); as c) { <div class="scroll" tabindex="0" role="group" aria-label="Detalle por mes"><table><thead><tr><th>Mes</th><th class="right">Presupuesto</th><th class="right">Gastado</th><th class="right">Recurrentes incluidos</th></tr></thead><tbody>
          @for (m of c.cells; track m.month) { <tr><td>{{ names[m.month - 1] }}</td><td class="right num">{{ m.budget | money }}</td><td class="right num" [class.bad]="m.actual > m.budget">{{ m.actual | money }}</td><td class="right num" [class.warn]="m.own !== null && m.fixed > m.own">{{ m.fixed | money }}</td></tr> }</tbody></table></div> }
      @if (session.canEdit() && v.kind !== 'month') { <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate><h3 class="wide">{{ v.kind === 'category' && !v.id ? 'Valor para el año' : 'Cambiar lo presupuestado' }}</h3>
        @if (v.kind === 'category' && !v.id) { <label class="field wide">Categoría<select formControlName="categoryId"><option [ngValue]="null">Elige una categoría</option>@for (c of options(); track c.id) { <option [ngValue]="c.id">{{ c.label }}</option> }</select></label> }
        <label class="field">Valor por mes<input appMoney formControlName="amount">@if (v.kind === 'category') { <em>Total de la categoría, con sus recurrentes incluidos. Si ellos suman más, cuenta lo que sumen</em> }</label>
        <label class="field">Desde<select formControlName="fromMonth">@for (n of names; track n) { <option [ngValue]="$index + 1">{{ n }}</option> }</select></label><label class="field">Hasta<select formControlName="toMonth">@for (n of names; track n) { <option [ngValue]="$index + 1">{{ n }}</option> }</select></label>
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary">Guardar</button></div></form> }</app-modal> }
  </div>`,
  styles: `.refresh{margin-top:.6rem} .bar{align-items:center} .bar h2{font-size:1.35rem;margin-right:.5rem} .num .sub{white-space:normal}`,
})
export class BudgetYearView {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly names = MONTHS;
  readonly kinds = RECURRING_KINDS;
  readonly status = PLAN_STATUS;
  readonly show = formatMoney;
  /** En diciembre lo normal es planear el año que viene. */
  readonly year = signal(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0));
  readonly data = new Loader(() => this.api.get<BudgetYear>(`/budgets/years/${this.year()}`));
  private readonly cats = new Loader(() => this.api.get<Category[]>('/categories'));
  readonly options = computed(() => categoryOptions(this.cats.data() ?? [], 'EXPENSE'));
  readonly detail = signal<Detail | null>(null);
  readonly error = signal<string | null>(null);
  readonly commitment = computed(() => { const v = this.detail(); return v?.kind === 'recurring' ? this.data.data()?.commitments.find(c => c.id === v.id) ?? null : null; });
  readonly category = computed(() => { const v = this.detail(); return v?.kind === 'category' ? this.data.data()?.categories.find(c => c.id === v.id) ?? null : null; });
  readonly month = computed(() => { const v = this.detail(); return v?.kind === 'month' ? this.data.data()?.months.find(m => m.month === v.id) ?? null : null; });
  readonly title = computed(() => this.month() ? `${MONTHS[this.month()!.month - 1]} de ${this.year()}` : `${this.commitment()?.name ?? this.category()?.name ?? 'Presupuestar categoría'} en ${this.year()}`);
  readonly form = new FormGroup({ categoryId: new FormControl<string | null>(null), amount: new FormControl<number | null>(null), fromMonth: new FormControl(1, { nonNullable: true }), toMonth: new FormControl(12, { nonNullable: true }) });

  planned(m: YearMonth) { return m.expenseBudget + m.debtBudget; }
  paid(m: YearMonth) { return m.expenseActual + m.debtActual; }
  /** Un mes futuro solo muestra pagos si ya adelantaste alguno. */
  started(m: YearMonth) { return m.month <= (this.data.data()?.currentMonth ?? 0) || this.paid(m) > 0; }
  groups(m: YearMonth) {
    return ([['Ingresos', 'INCOME', m.incomeBudget, m.incomeActual], ['Gastos', 'EXPENSE', m.expenseBudget, m.expenseActual], ['Créditos', 'OBLIGATION', m.debtBudget, m.debtActual]] as const)
      .map(([name, kind, budget, actual]) => ({ name, budget, actual, lines: m.lines.filter(l => l.kind === kind) })).filter(g => g.lines.length);
  }
  total(key: 'incomeBudget' | 'incomeActual' | 'expenseBudget' | 'expenseActual' | 'debtBudget' | 'debtActual' | 'cardBudget') { return (this.data.data()?.months ?? []).reduce((s, m) => s + m[key], 0); }
  progress(d: BudgetYear) {
    const until = MONTHS[d.currentMonth - 1].toLowerCase(), v = d.expenseDifference;
    return v > 0 ? `Hasta ${until} has gastado ${formatMoney(v)} más de lo presupuestado.` : v < 0 ? `Hasta ${until} tus gastos van ${formatMoney(-v)} por debajo del presupuesto.` : `Hasta ${until} has gastado justo lo presupuestado.`;
  }
  /** En un gasto o una deuda, más es peor. En un ingreso, menos. */
  worse(c: YearCommitment, v: number | null) { return v !== null && (c.kind === 'INCOME' ? v < 0 : v > 0); }
  better(c: YearCommitment, v: number | null) { return v !== null && v !== 0 && !this.worse(c, v); }
  versus(c: YearCommitment) {
    const v = c.difference;
    if (v === null) return c.budgeted > 0 ? 'Aún sin pagos para comparar' : 'Sin presupuesto';
    if (c.actual === 0 && v < 0) return `Omitiste ${formatMoney(-v)}`;
    const what = c.kind === 'INCOME' ? 'Recibes' : 'Pagas';
    return v === 0 ? `${what} lo presupuestado` : `${what} ${formatMoney(Math.abs(v))} ${v > 0 ? 'más' : 'menos'}`;
  }
  trend(c: YearCommitment) {
    if (c.change === null) return c.actual > 0 ? 'Es el primer pago' : 'Sin pagos aún';
    if (c.change === 0) return 'Igual que el anterior';
    return `${c.change > 0 ? 'Subió' : 'Bajó'} ${formatMoney(Math.abs(c.change))}${c.changePercent === null ? '' : ` (${new PctPipe().transform(Math.abs(c.changePercent))})`}`;
  }
  short(c: YearCategory) { return c.cells.some(m => m.own !== null && m.fixed > m.own); }

  move(by: number) { this.year.update(y => y + by); void this.data.reload(); }
  open(v: Detail) {
    this.error.set(null);
    this.detail.set(v);
    if (v.kind === 'month') return;
    const current = Math.max(1, this.data.data()?.currentMonth ?? 1), value = this.commitment()?.cells.find(m => m.month >= current && m.budget !== null)?.budget ?? this.category()?.cells.find(m => m.month >= current)?.budget;
    this.form.reset({ categoryId: v.id, amount: value ?? null, fromMonth: v.id ? current : 1, toMonth: 12 });
  }
  async save() {
    const d = this.detail()!, v = this.form.getRawValue(), id = d.id ?? v.categoryId;
    this.error.set(!id ? 'Elige una categoría' : v.amount === null ? 'Escribe el valor por mes' : v.toMonth < v.fromMonth ? 'El mes final es anterior al inicial' : null);
    if (this.error()) return;
    if (await this.toasts.run(() => this.api.put(`/budgets/years/${this.year()}/${d.kind}`, { id, fromMonth: v.fromMonth, toMonth: v.toMonth, amount: v.amount }), 'Presupuesto guardado')) { this.detail.set(null); void this.data.reload(); }
  }
  async refreshLoans() { if (await this.toasts.run(() => this.api.post(`/budgets/years/${this.year()}/refresh-loans`), 'Créditos actualizados en el presupuesto')) void this.data.reload(); }
  async copy() { await this.toasts.run(async () => { const n = await this.api.post<number>(`/budgets/years/${this.year()}/copy-categories`); this.toasts.show(n ? 'Categorías copiadas' : `${this.year() - 1} no tiene presupuesto para copiar`); await this.data.reload(); }); }
}

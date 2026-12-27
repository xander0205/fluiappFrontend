import { Component, computed, inject, signal } from '@angular/core';
import { Api, Loader } from '../core/api';
import { MoneyPipe, MonthPipe, PctPipe, monthRange, shiftMonth, thisMonth } from '../core/format';
import { Report } from '../core/models';
import { CategoryBars, FlowBars } from '../ui/charts';
import { LoadState } from '../ui/ui';

@Component({
  selector: 'app-reports',
  imports: [MoneyPipe, MonthPipe, PctPipe, FlowBars, CategoryBars, LoadState],
  template: `<div class="page"><div class="head"><h1>Reportes</h1></div>
    <div class="filters"><label class="field">Desde<input type="month" [value]="from()" [max]="to()" (change)="set('from', $any($event.target).value)"></label><label class="field">Hasta<input type="month" [value]="to()" [min]="from()" (change)="set('to', $any($event.target).value)"></label></div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      <section class="panel"><h2>Ingresos y gastos por mes</h2><app-flow-bars [rows]="d.monthly" /><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Mes</th><th class="right">Ingresos</th><th class="right">Gastos</th><th class="right">Balance</th></tr></thead><tbody>@for (m of d.monthly; track m.month) { <tr><td>{{ m.month | month }}</td><td class="right num">{{ m.income | money }}</td><td class="right num">{{ m.expense | money }}</td><td class="right num" [class.bad]="m.balance < 0">{{ m.balance | money }}</td></tr> }
        <tr><th>Total</th><td class="right num"><b>{{ total().income | money }}</b></td><td class="right num"><b>{{ total().expense | money }}</b></td><td class="right num" [class.bad]="total().balance < 0"><b>{{ total().balance | money }}</b></td></tr></tbody></table></div></section>
      <div class="cols">@for (g of groups(); track g.title) { <section class="panel"><h2>{{ g.title }}</h2>@if (g.rows.length) { <app-category-bars [rows]="g.rows" [class.incomes]="g.income" /><details><summary>Comparar con el periodo anterior</summary><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Categoría</th><th class="right">Valor</th><th class="right">Parte</th><th class="right">Anterior</th></tr></thead><tbody>@for (c of g.rows; track c.category) { <tr><td>{{ c.category }}</td><td class="right num">{{ c.amount | money }}</td><td class="right num">{{ c.percent | pct }}</td><td class="right num">{{ c.previous | money }}</td></tr> }</tbody></table></div></details> } @else { <p class="muted">Sin datos en este periodo.</p> }</section> }</div>
      <section class="panel"><h2>Pagos de deuda</h2>@if (d.debts.length) { <div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Mes</th><th class="right">Capital</th><th class="right">Intereses</th><th class="right">Seguros</th><th class="right">Cargos</th></tr></thead><tbody>@for (m of d.debts; track m.month) { <tr><td>{{ m.month | month }}</td><td class="right num">{{ m.principal | money }}</td><td class="right num">{{ m.interest | money }}</td><td class="right num">{{ m.insurance | money }}</td><td class="right num">{{ m.fees | money }}</td></tr> }</tbody></table></div> } @else { <p class="muted">No registraste pagos de deuda en este periodo.</p> }</section>
      <section class="panel"><h2>Exportar</h2><p class="muted">Usa el periodo elegido arriba. El archivo contiene tu información financiera: guárdalo en un lugar seguro.</p><div class="actions">@for (e of exports; track e.path) { <a class="btn" [href]="link(e.path, 'xlsx')" download>{{ e.label }} (Excel)</a> }<a class="btn" [href]="link('movimientos', 'csv')" download>Movimientos (CSV)</a></div></section>
    }</div>`,
  styles: `summary{cursor:pointer;font-weight:600;font-size:.9rem}`,
})
export class ReportsPage {
  private readonly api = inject(Api);
  readonly to = signal(thisMonth());
  readonly from = signal(shiftMonth(thisMonth(), -5));
  readonly exports = [{ path: 'movimientos', label: 'Movimientos' }, { path: 'presupuestos', label: 'Presupuestos' }, { path: 'obligaciones', label: 'Obligaciones' }];
  readonly data = new Loader(() => this.api.get<Report>('/reports', { from: this.from(), to: this.to() }));
  readonly groups = computed(() => { const d = this.data.data()!; return [{ title: 'Gastos por categoría', rows: d.expenses, income: false }, { title: 'Ingresos por categoría', rows: d.incomes, income: true }]; });
  readonly total = computed(() => this.data.data()!.monthly.reduce((s, m) => ({ income: s.income + m.income, expense: s.expense + m.expense, balance: s.balance + m.balance }), { income: 0, expense: 0, balance: 0 }));
  set(which: 'from' | 'to', value: string) { if (!value) return; this[which].set(value); void this.data.reload(); }
  link(path: string, format: string) { return this.api.url(`/export/${path}?format=${format}&from=${monthRange(this.from()).from}&to=${monthRange(this.to()).to}`); }
}

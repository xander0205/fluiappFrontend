import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe, monthRange, thisMonth } from '../core/format';
import { BudgetMonth, CashFlow, Dashboard } from '../core/models';
import { LineChart } from '../ui/charts';
import { LoadState } from '../ui/ui';

@Component({
  selector: 'app-cashflow',
  imports: [RouterLink, MoneyPipe, DayPipe, LineChart, LoadState],
  template: `<div class="page">
    <div class="head"><div><h1>Flujo de caja</h1><p>Parte de tu saldo disponible y suma lo programado. Los gastos que registras ya están descontados.</p></div>
      <div class="seg" role="group" aria-label="Plazo">@for (d of ranges; track d) { <button type="button" [attr.aria-pressed]="days() === d" (click)="choose(d)">{{ d }} días</button> }</div></div>
    <label class="check"><input type="checkbox" [checked]="budget()" (change)="toggle()"><span>Incluir lo que queda del presupuesto, repartido por semanas</span></label>
    @if (month.data(); as m) { <section class="panel"><header><h2>Este mes</h2><a routerLink="/movimientos" class="small">Ver movimientos</a></header><div class="figures"><div class="figure"><span>Ingresos registrados</span><strong>{{ m.flow.current.income | money }}</strong></div><div class="figure"><span>Gastos registrados</span><strong>{{ m.flow.current.expense | money }}</strong></div>
      @if (m.budget.rows.length) { <div class="figure"><span>Presupuesto del mes</span><strong>{{ m.budget.budgeted | money }}</strong></div><div class="figure"><span>{{ m.budget.remaining < 0 ? 'Te pasaste por' : 'Te queda del presupuesto' }}</span><strong [class.bad]="m.budget.remaining < 0">{{ (m.budget.remaining < 0 ? -m.budget.remaining : m.budget.remaining) | money }}</strong></div> }
      @else { <div class="figure"><span>Presupuesto del mes</span><strong>Sin definir</strong><small><a routerLink="/presupuesto">Definir presupuesto</a></small></div> }</div></section> }
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      @for (x of d.projection.deficits; track x.from) { <p class="note bad">Entre el {{ x.from | day }} y el {{ x.to | day }} podrían faltarte hasta <b class="num">{{ -x.lowest | money }}</b>.</p> }
      <section class="panel"><div class="figures"><div class="figure"><span>Disponible hoy</span><strong>{{ d.projection.opening | money }}</strong></div><div class="figure"><span>Entra</span><strong>{{ d.projection.inflow | money }}</strong></div><div class="figure"><span>Sale</span><strong>{{ d.projection.outflow | money }}</strong></div><div class="figure"><span>Al {{ d.projection.to | day }}</span><strong [class.bad]="d.projection.closing < 0">{{ d.projection.closing | money }}</strong></div><div class="figure"><span>Punto más bajo</span><strong [class.bad]="d.projection.lowest < 0">{{ d.projection.lowest | money }}</strong><small>{{ d.projection.lowestDate | day }}</small></div></div>
        @if (d.projection.steps.length) { <app-line [points]="points()" [step]="true" name="Saldo disponible proyectado" /> }</section>
      @if (d.notes.length) { <div class="note warn"><ul>@for (n of d.notes; track n) { <li>{{ n }}</li> }</ul></div> }
      @if (d.projection.steps.length) { <section class="panel flush"><header><h2>Detalle</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="right">Valor</th><th class="right">Saldo</th></tr></thead><tbody>@for (s of d.projection.steps; track $index) { <tr><td class="num">{{ s.date | day }}</td><td>{{ s.name }}@if (s.assumption) { <span class="sub">{{ s.assumption }}</span> }</td><td class="right num" [class.good]="s.amount > 0">{{ s.amount | money }}</td><td class="right num" [class.bad]="s.balance < 0">{{ s.balance | money }}</td></tr> }</tbody></table></div></section> }
      @else { <div class="panel empty"><h2>No hay nada programado en este plazo</h2><p>Agrega tus ingresos y gastos en Recurrentes, o un presupuesto, para proyectar tu saldo.</p></div> }
    }</div>`,
})
export class CashFlowPage {
  private readonly api = inject(Api);
  readonly ranges = [15, 30, 60, 90, 365];
  readonly days = signal(30);
  readonly budget = signal(true);
  readonly data = new Loader(() => this.api.get<CashFlow>('/cashflow', { days: this.days(), budget: this.budget() }));
  readonly month = new Loader(async () => { const [flow, budget] = await Promise.all([this.api.get<Dashboard>('/dashboard', monthRange(thisMonth())), this.api.get<BudgetMonth>('/budgets', { month: thisMonth() })]); return { flow, budget }; });
  readonly points = computed(() => { const p = this.data.data()!.projection; return [{ date: p.from, value: p.opening, label: 'Hoy' }, ...p.steps.map(s => ({ date: s.date, value: s.balance, label: s.name })), { date: p.to, value: p.closing, label: 'Cierre' }]; });
  toggle() { this.budget.update(b => !b); void this.data.reload(); }
  choose(d: number) { this.days.set(d); void this.data.reload(); }
}

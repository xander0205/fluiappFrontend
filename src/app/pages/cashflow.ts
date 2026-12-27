import { Component, computed, inject, signal } from '@angular/core';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe } from '../core/format';
import { CashFlow } from '../core/models';
import { LineChart } from '../ui/charts';
import { LoadState } from '../ui/ui';

@Component({
  selector: 'app-cashflow',
  imports: [MoneyPipe, DayPipe, LineChart, LoadState],
  template: `<div class="page">
    <div class="head"><div><h1>Flujo de caja</h1><p>Parte de tu saldo disponible y suma lo programado. No incluye gastos que no estén registrados como recurrentes.</p></div>
      <div class="seg" role="group" aria-label="Plazo">@for (d of ranges; track d) { <button type="button" [attr.aria-pressed]="days() === d" (click)="choose(d)">{{ d }} días</button> }</div></div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      @for (x of d.projection.deficits; track x.from) { <p class="note bad">Entre el {{ x.from | day }} y el {{ x.to | day }} podrían faltarte hasta <b class="num">{{ -x.lowest | money }}</b>.</p> }
      <section class="panel"><div class="figures"><div class="figure"><span>Disponible hoy</span><strong>{{ d.projection.opening | money }}</strong></div><div class="figure"><span>Entra</span><strong>{{ d.projection.inflow | money }}</strong></div><div class="figure"><span>Sale</span><strong>{{ d.projection.outflow | money }}</strong></div><div class="figure"><span>Al {{ d.projection.to | day }}</span><strong [class.bad]="d.projection.closing < 0">{{ d.projection.closing | money }}</strong></div><div class="figure"><span>Punto más bajo</span><strong [class.bad]="d.projection.lowest < 0">{{ d.projection.lowest | money }}</strong><small>{{ d.projection.lowestDate | day }}</small></div></div>
        @if (d.projection.steps.length) { <app-line [points]="points()" [step]="true" name="Saldo disponible proyectado" /> }</section>
      @if (d.notes.length) { <div class="note warn"><ul>@for (n of d.notes; track n) { <li>{{ n }}</li> }</ul></div> }
      @if (d.projection.steps.length) { <section class="panel flush"><header><h2>Detalle</h2></header><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Fecha</th><th>Concepto</th><th class="right">Valor</th><th class="right">Saldo</th></tr></thead><tbody>@for (s of d.projection.steps; track $index) { <tr><td class="num">{{ s.date | day }}</td><td>{{ s.name }}@if (s.assumption) { <span class="sub">{{ s.assumption }}</span> }</td><td class="right num" [class.good]="s.amount > 0">{{ s.amount | money }}</td><td class="right num" [class.bad]="s.balance < 0">{{ s.balance | money }}</td></tr> }</tbody></table></div></section> }
      @else { <div class="panel empty"><h2>No hay nada programado en este plazo</h2><p>Agrega tus ingresos y gastos recurrentes para proyectar tu saldo.</p></div> }
    }</div>`,
})
export class CashFlowPage {
  private readonly api = inject(Api);
  readonly ranges = [15, 30, 60, 90, 365];
  readonly days = signal(30);
  readonly data = new Loader(() => this.api.get<CashFlow>('/cashflow', { days: this.days() }));
  readonly points = computed(() => { const p = this.data.data()!.projection; return [{ date: p.from, value: p.opening, label: 'Hoy' }, ...p.steps.map(s => ({ date: s.date, value: s.balance, label: s.name })), { date: p.to, value: p.closing, label: 'Cierre' }]; });
  choose(d: number) { this.days.set(d); void this.data.reload(); }
}

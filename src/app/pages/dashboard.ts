import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe, MonthPipe, PctPipe, isoDay, monthRange, shiftMonth, thisMonth } from '../core/format';
import { Account, BudgetMonth, Dashboard, Due, Pocket } from '../core/models';
import { Session } from '../core/session';
import { CategoryBars, FlowBars } from '../ui/charts';
import { LoadState } from '../ui/ui';
import { TxnForm } from './txn-form';

@Component({
  selector: 'app-dashboard',
  imports: [RouterLink, MoneyPipe, DayPipe, MonthPipe, PctPipe, FlowBars, CategoryBars, LoadState, TxnForm],
  template: `<div class="page">
    <div class="head"><h1>{{ month() | month }}</h1><div class="actions">
      <button type="button" class="btn small" (click)="move(-1)">Mes anterior</button><button type="button" class="btn small" (click)="move(1)" [disabled]="month() >= current">Mes siguiente</button>
      @if (session.canEdit() && accounts.data()?.length) { <button type="button" class="btn primary" (click)="adding.set(true)">Registrar movimiento</button> }</div></div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="reload()" />
    @if (data.data(); as d) {
      @if (accounts.data()?.length === 0) { <section class="panel empty"><h2>Empieza por tus cuentas</h2><p>Con el saldo de tus cuentas y tarjetas, FLUIA calcula cuánto tienes disponible y qué viene en camino.</p><div class="actions"><a class="btn primary" routerLink="/cuentas">Crear una cuenta</a><a class="btn" routerLink="/importar">Importar un Excel</a></div></section> }
      <section class="answer" [class.short]="d.outlook.firstDeficit">
        <div><span>Disponible hoy</span><strong class="num">{{ d.liquidity.available | money }}</strong>@if (d.liquidity.reserved > 0) { <small>Tienes {{ d.liquidity.reserved | money }} más reservado en bolsillos</small> }</div>
        <p>@if (d.outlook.firstDeficit; as f) { Desde el {{ f.from | day }} podrían faltarte hasta <b class="num">{{ -f.lowest | money }}</b>. } @else { En 30 días tendrías <b class="num">{{ d.outlook.closing | money }}</b> con lo que está programado. } <a routerLink="/flujo">Ver flujo de caja</a></p>
      </section>
      <section class="panel"><div class="figures">
        <div class="figure"><span>Ingresos</span><strong>{{ d.current.income | money }}</strong><small>Mes anterior {{ d.previous.income | money }}</small></div>
        <div class="figure"><span>Gastos</span><strong>{{ d.current.expense | money }}</strong><small>Mes anterior {{ d.previous.expense | money }}</small></div>
        <div class="figure"><span>Balance del mes</span><strong [class.bad]="d.current.balance < 0">{{ d.current.balance | money }}</strong><small>Mes anterior {{ d.previous.balance | money }}</small></div>
        <div class="figure"><span>Deudas</span><strong>{{ d.debt | money }}</strong><small>{{ d.cardDebt | money }} en tarjetas</small></div>
        <div class="figure"><span>Ingreso comprometido</span><strong>{{ d.outlook.committedPercent | pct }}</strong><small>Próximos 30 días</small></div>
        <div class="figure"><span>Patrimonio neto</span><strong>{{ d.netWorth.net | money }}</strong><small><a routerLink="/patrimonio">Ver evolución</a></small></div>
      </div></section>
      <div class="cols">
        <section class="panel"><header><h2>Ingresos y gastos, seis meses</h2><a routerLink="/reportes" class="small">Ver tabla</a></header><app-flow-bars [rows]="d.trend" /></section>
        <section class="panel"><header><h2>En qué gastaste</h2><a routerLink="/movimientos" class="small">Ver movimientos</a></header>@if (d.current.expense > 0) { <app-category-bars [rows]="d.categories" [limit]="6" /> } @else { <p class="muted">Aún no hay gastos registrados en este mes.</p> }</section>
      </div>
      <div class="cols">
        <section class="panel"><header><h2>Próximos vencimientos</h2><a routerLink="/recurrentes" class="small">Ver todos</a></header>
          <ul class="rows">@for (u of upcoming(); track $index) { <li><div>{{ u.name }}<span class="sub small" [class.bad]="u.late" [class.muted]="!u.late">{{ u.late ? 'Venció el' : '' }} {{ u.date | day }}</span></div><b class="num">{{ u.amount | money }}</b></li> } @empty { <li class="muted">No hay pagos programados en los próximos 15 días.</li> }</ul></section>
        <section class="panel"><header><h2>Presupuesto</h2><a routerLink="/presupuesto" class="small">Ver detalle</a></header>
          @for (b of budgets(); track $index) { <div><div class="line"><span>{{ b.category }}</span><span class="num">{{ b.spent | money }} de {{ b.amount | money }}</span></div><div class="meter" [class.warn]="b.status === 'WARNING'" [class.bad]="b.status === 'EXCEEDED'"><i [style.width.%]="b.percent === null ? 0 : b.percent > 100 ? 100 : b.percent"></i></div></div> } @empty { <p class="muted">No hay presupuesto para este mes.</p> }</section>
        <section class="panel"><header><h2>Tarjetas y metas</h2></header>
          @for (c of cards(); track c.id) { <div><div class="line"><a routerLink="/tarjetas">{{ c.name }}</a><span class="num">{{ c.debt | money }} · {{ c.card!.utilization | pct }}</span></div><div class="meter" [class.warn]="(c.card!.utilization ?? 0) >= 50" [class.bad]="(c.card!.utilization ?? 0) >= 80"><i [style.width.%]="(c.card!.utilization ?? 0) > 100 ? 100 : c.card!.utilization"></i></div></div> }
          @for (g of goals(); track g.id) { <div><div class="line"><a routerLink="/metas">{{ g.name }}</a><span class="num">{{ g.percent | pct }}</span></div><div class="meter"><i [style.width.%]="(g.percent ?? 0) > 100 ? 100 : g.percent"></i></div></div> }
          @if (!cards().length && !goals().length) { <p class="muted">Agrega una tarjeta o una meta para seguirla desde aquí.</p> }</section>
      </div>
      @if (d.outlook.notes.length) { <div class="note"><ul>@for (n of d.outlook.notes; track n) { <li>{{ n }}</li> }</ul></div> }
    }
    @if (adding()) { <app-txn-form (closed)="adding.set(false)" (saved)="reload()" /> }
  </div>`,
  styles: `.answer{display:flex;flex-wrap:wrap;gap:1rem 3rem;align-items:center;padding:1.4rem 1.5rem;border-radius:var(--radius);background:#0f5e59;color:#fff} .answer span,.answer small{display:block;opacity:.9} .answer strong{display:block;font-size:clamp(1.8rem,5vw,2.6rem);letter-spacing:-.03em;line-height:1.15}
    .answer p{flex:1 1 260px;max-width:48ch} .answer a{color:#fff} .answer.short{background:#7d2a12} .line{display:flex;justify-content:space-between;gap:.75rem;font-size:.92rem;margin-bottom:.3rem} .sub{display:block}`,
})
export class DashboardPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  readonly current = thisMonth();
  readonly month = signal(this.current);
  readonly adding = signal(false);
  readonly data = new Loader(() => this.api.get<Dashboard>('/dashboard', monthRange(this.month())));
  readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  private readonly due = new Loader(() => this.api.get<Due[]>('/recurring/due', { days: 15 }));
  private readonly budget = new Loader(() => this.api.get<BudgetMonth>('/budgets', { month: this.month() }));
  private readonly pockets = new Loader(() => this.api.get<Pocket[]>('/pockets'));
  readonly budgets = computed(() => [...(this.budget.data()?.rows ?? [])].sort((a, b) => (b.percent ?? 0) - (a.percent ?? 0)).slice(0, 5));
  readonly cards = computed(() => (this.accounts.data() ?? []).filter(a => a.type === 'CREDIT_CARD' && !a.archived));
  readonly goals = computed(() => (this.pockets.data() ?? []).filter(p => p.kind === 'GOAL').slice(0, 4));
  readonly upcoming = computed(() => {
    const now = new Date(), today = isoDay(now), limit = isoDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 15));
    const linked = new Set((this.due.data() ?? []).map(d => d.debtAccountId));
    const debts = (this.accounts.data() ?? []).filter(a => !a.archived && !linked.has(a.id) && a.debt > 0).map(a => ({ name: 'Pago ' + a.name, date: a.loan?.nextDue ?? a.card?.nextDue ?? null, amount: a.loan ? (a.loan.installment ?? 0) + a.loan.insurance : (a.card?.statementOpen ? a.card.statementPending : a.card?.plannedPayment ?? a.debt) }));
    return [...(this.due.data() ?? []).filter(d => d.kind !== 'INCOME').map(d => ({ name: d.name, date: d.dueDate as string | null, amount: d.amount })), ...debts]
      .filter((x): x is { name: string; date: string; amount: number } => !!x.date && x.date <= limit).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 7).map(x => ({ ...x, late: x.date < today }));
  });
  move(by: number) { this.month.set(shiftMonth(this.month(), by)); void this.data.reload(); void this.budget.reload(); }
  reload() { for (const l of [this.data, this.accounts, this.due, this.budget, this.pockets]) void l.reload(); }
}

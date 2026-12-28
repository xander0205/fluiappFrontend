import { Component, computed, inject, signal } from '@angular/core';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, monthRange, thisMonth } from '../core/format';
import { TXN_TYPES, options } from '../core/labels';
import { Account, Attachment, Category, Txn, TxnPage } from '../core/models';
import { Session } from '../core/session';
import { Confirm, LoadState, Modal, Toasts } from '../ui/ui';
import { TxnForm, categoryOptions } from './txn-form';

@Component({
  selector: 'app-transactions',
  imports: [MoneyPipe, DayPipe, LabelPipe, LoadState, Modal, Confirm, TxnForm],
  template: `<div class="page">
    <div class="head"><h1>Movimientos</h1>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="editing.set(null); form.set(true)">Registrar movimiento</button> }</div>
    <div class="filters">
      <label class="field">Desde<input type="date" [value]="f().from" (change)="set('from', $any($event.target).value)"></label><label class="field">Hasta<input type="date" [value]="f().to" (change)="set('to', $any($event.target).value)"></label>
      <label class="field">Tipo<select (change)="set('type', $any($event.target).value)"><option value="">Todos</option>@for (t of types; track t.value) { <option [value]="t.value">{{ t.label }}</option> }</select></label>
      <label class="field">Cuenta<select (change)="set('accountId', $any($event.target).value)"><option value="">Todas</option>@for (a of accounts.data() ?? []; track a.id) { <option [value]="a.id">{{ a.name }}</option> }</select></label>
      <label class="field">Categoría<select (change)="set('categoryId', $any($event.target).value)"><option value="">Todas</option>@for (c of categories(); track c.id) { <option [value]="c.id">{{ c.label }}</option> }</select></label>
      <label class="field">Buscar<input type="search" [value]="f().q" (change)="set('q', $any($event.target).value)" placeholder="Descripción o etiqueta"></label></div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as d) {
      <p class="muted">{{ d.total }} {{ d.total === 1 ? 'movimiento' : 'movimientos' }}. Ingresos <b class="num">{{ d.income | money }}</b>, gastos <b class="num">{{ d.expense | money }}</b>.</p>
      @if (d.items.length) { <section class="panel flush"><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table>
        <thead><tr><th>Fecha</th><th>Descripción</th><th class="opt">Cuenta</th><th class="right">Valor</th></tr></thead>
        <tbody>@for (t of d.items; track t.id) { <tr>
          <td class="num">{{ t.effectiveDate | day }}</td><td><button type="button" class="link" (click)="open(t)">{{ t.description }}</button><span class="sub">{{ t.category ?? (t.extraPayment ? 'Abono extra' : (t.type | label: labels)) }}{{ t.installments > 1 ? ' · ' + t.installments + ' cuotas' : '' }}{{ t.shared ? ' · Compartido' : '' }}{{ t.attachments ? ' · Con soporte' : '' }}</span></td>
          <td class="opt">{{ t.fromAccount && t.toAccount ? t.fromAccount + ' a ' + t.toAccount : (t.fromAccount ?? t.toAccount) }}</td>
          <td class="right num" [class.good]="t.type === 'INCOME'">{{ t.type === 'INCOME' ? '+' : t.type === 'EXPENSE' ? '−' : '' }}{{ t.amount | money }}@if (t.type === 'DEBT_PAYMENT' && t.interest + t.insurance + t.fees > 0) { <span class="sub">Costo {{ t.interest + t.insurance + t.fees | money }}</span> }</td></tr> }</tbody></table></div></section>
        @if (d.total > size) { <div class="actions"><button type="button" class="btn small" [disabled]="page() === 0" (click)="go(-1)">Anteriores</button><span class="small muted">Página {{ page() + 1 }} de {{ pages() }}</span><button type="button" class="btn small" [disabled]="page() + 1 >= pages()" (click)="go(1)">Siguientes</button></div> } }
      @else { <div class="panel empty"><h2>No hay movimientos con estos filtros</h2><p>Cambia las fechas o registra uno nuevo.</p></div> }
    }
    @if (selected(); as t) { <app-modal [heading]="t.description" (closed)="selected.set(null)">
      <div class="figures"><div class="figure"><span>{{ t.extraPayment ? 'Abono extra' : (t.type | label: labels) }}</span><strong>{{ t.amount | money }}</strong></div><div class="figure"><span>Fecha</span><strong>{{ t.txnDate | day }}</strong>@if (t.effectiveDate !== t.txnDate) { <small>Efectiva el {{ t.effectiveDate | day }}</small> }</div>
        @if (t.type === 'DEBT_PAYMENT') { <div class="figure"><span>Capital</span><strong>{{ t.amount - t.interest - t.insurance - t.fees | money }}</strong></div><div class="figure"><span>Intereses</span><strong>{{ t.interest | money }}</strong>@if (t.lateInterest > 0) { <small>Mora {{ t.lateInterest | money }}</small> }</div><div class="figure"><span>Seguros y cargos</span><strong>{{ t.insurance + t.fees | money }}</strong></div> }</div>
      <p class="small muted">Registrado el {{ t.createdAt | day }}. {{ t.responsible ? 'Responsable: ' + t.responsible + '.' : '' }} {{ t.tags ? 'Etiquetas: ' + t.tags + '.' : '' }} {{ t.notes }}</p>
      @if (t.parentId) { <p class="note">Este cobro de 4x1000 se creó junto con otro movimiento. Cámbialo desde allí.</p> }
      @if (t.reconciled) { <p class="note">Ya está conciliado. @if (session.canEdit()) { <button type="button" class="link" (click)="unreconcile(t)">Quitar conciliación</button> }</p> }
      <h3>Soportes</h3><ul class="rows">@for (a of files(); track a.id) { <li><a [href]="api.url('/transactions/' + t.id + '/attachments/' + a.id)" download>{{ a.fileName }}</a>@if (session.canEdit()) { <app-confirm label="Quitar" (confirmed)="detach(t, a)" /> }</li> } @empty { <li class="muted">Sin soportes.</li> }</ul>
      @if (session.canEdit()) { <label class="field">Adjuntar PDF, JPG o PNG<input type="file" accept=".pdf,.jpg,.jpeg,.png" (change)="attach(t, $any($event.target))"></label>
        @if (!t.parentId && !t.reconciled) { <div class="actions">@if (t.type !== 'ADJUSTMENT') { <button type="button" class="btn" (click)="edit(t)">Editar</button> }<app-confirm label="Anular" question="El saldo volverá a como estaba antes." (confirmed)="cancel(t)" /></div> } }
    </app-modal> }
    @if (form()) { <app-txn-form [txn]="editing()" (closed)="form.set(false)" (saved)="data.reload()" /> }
  </div>`,
})
export class TransactionsPage {
  readonly api = inject(Api);
  readonly session = inject(Session);
  private readonly toasts = inject(Toasts);
  readonly labels = TXN_TYPES;
  readonly types = options(TXN_TYPES);
  readonly size = 50;
  readonly f = signal({ ...monthRange(thisMonth()), type: '', accountId: '', categoryId: '', q: '' });
  readonly page = signal(0);
  readonly data = new Loader(() => this.api.get<TxnPage>('/transactions', { ...this.f(), page: this.page(), size: this.size }));
  readonly accounts = new Loader(() => this.api.get<Account[]>('/accounts'));
  private readonly cats = new Loader(() => this.api.get<Category[]>('/categories'));
  readonly categories = computed(() => [...categoryOptions(this.cats.data() ?? [], 'EXPENSE'), ...categoryOptions(this.cats.data() ?? [], 'INCOME')]);
  readonly pages = computed(() => Math.ceil((this.data.data()?.total ?? 0) / this.size));
  readonly form = signal(false);
  readonly editing = signal<Txn | null>(null);
  readonly selected = signal<Txn | null>(null);
  readonly files = signal<Attachment[]>([]);

  set(key: 'from' | 'to' | 'type' | 'accountId' | 'categoryId' | 'q', value: string) { this.f.update(f => ({ ...f, [key]: value })); this.page.set(0); void this.data.reload(); }
  go(by: number) { this.page.update(p => p + by); void this.data.reload(); }
  async open(t: Txn) { this.files.set([]); this.selected.set(t); await this.loadFiles(t); }
  private loadFiles(t: Txn) { return this.toasts.run(async () => this.files.set(await this.api.get<Attachment[]>(`/transactions/${t.id}/attachments`))); }
  edit(t: Txn) { this.selected.set(null); this.editing.set(t); this.form.set(true); }
  async cancel(t: Txn) { if (await this.toasts.run(() => this.api.delete(`/transactions/${t.id}`), 'Movimiento anulado')) { this.selected.set(null); void this.data.reload(); } }
  async unreconcile(t: Txn) { if (await this.toasts.run(() => this.api.post(`/transactions/${t.id}/unreconcile`), 'Conciliación retirada')) { this.selected.set({ ...t, reconciled: false }); void this.data.reload(); } }
  async attach(t: Txn, input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    if (await this.toasts.run(() => this.api.upload(`/transactions/${t.id}/attachments`, file), 'Soporte guardado')) { await this.loadFiles(t); void this.data.reload(); }
    input.value = '';
  }
  async detach(t: Txn, a: Attachment) { if (await this.toasts.run(() => this.api.delete(`/transactions/${t.id}/attachments/${a.id}`))) { await this.loadFiles(t); void this.data.reload(); } }
}

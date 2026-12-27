import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, MoneyPipe, MonthPipe, PctPipe, today } from '../core/format';
import { Account, Pocket, PocketMove } from '../core/models';
import { Session } from '../core/session';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';

const STATUS: Record<string, string> = { REACHED: 'Completa', ON_TRACK: 'A tiempo', BEHIND: 'Atrasada', OVERDUE: 'Fecha vencida' };

@Component({
  selector: 'app-pockets',
  imports: [ReactiveFormsModule, MoneyPipe, MonthPipe, DayPipe, PctPipe, LoadState, Modal, MoneyInput, Confirm],
  template: `<div class="page">
    <div class="head"><div><h1>Bolsillos y metas</h1><p>Aparta dinero sin moverlo de la cuenta. Lo reservado deja de verse como disponible, pero no es un gasto.</p></div>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="edit(null)">Crear bolsillo o meta</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data(); as list) { @if (!list.length) { <div class="panel empty"><h2>Aún no apartas dinero</h2><p>Crea una meta con valor y fecha, y calcularemos cuánto guardar cada mes.</p></div> }
      <div class="cols">@for (p of list; track p.id) { <section class="panel"><header><div><h2>{{ p.name }}</h2><p class="small muted">{{ p.kind === 'GOAL' ? 'Meta' : 'Bolsillo' }} en {{ p.account }}</p></div>@if (p.status) { <span class="tag" [class.warn]="p.status === 'BEHIND'" [class.bad]="p.status === 'OVERDUE'">{{ status[p.status] }}</span> }</header>
        <div class="figure"><strong>{{ p.balance | money }}</strong>@if (p.targetAmount) { <small>De {{ p.targetAmount | money }}{{ p.targetDate ? ' para el ' : '' }}{{ p.targetDate ? (p.targetDate | day) : '' }}</small> }</div>
        @if (p.targetAmount) { <div class="meter" role="img" [attr.aria-label]="'Avance ' + (p.percent | pct)"><i [style.width.%]="(p.percent ?? 0) > 100 ? 100 : p.percent"></i></div>
          <p class="small">{{ p.percent | pct }}. @if (p.status !== 'REACHED') { @if (p.requiredMonthly !== null) { Necesitas {{ p.requiredMonthly | money }} al mes. } @if (p.projected) { A tu ritmo, {{ p.monthlyAverage | money }} al mes, la completas en {{ p.projected | month: true }}. } @else { Aún no hay aportes para estimar cuándo la completas. } }</p> }
        <div class="actions">@if (session.canEdit()) { <button type="button" class="btn small" (click)="start(p, 'IN')">Aportar</button><button type="button" class="btn small" (click)="start(p, 'OUT')" [disabled]="p.balance <= 0">Retirar</button><button type="button" class="btn small" (click)="edit(p)">Editar</button> }<button type="button" class="btn small" (click)="history(p)">Historial</button></div></section> }</div> }
    @if (open()) { <app-modal [heading]="current() ? 'Editar ' + current()!.name : 'Crear bolsillo o meta'" (closed)="open.set(false)"><form [formGroup]="form" (ngSubmit)="save()" class="grid">
      <label class="field">Tipo<select formControlName="kind"><option value="GOAL">Meta con valor objetivo</option><option value="POCKET">Bolsillo libre</option></select></label><label class="field">Nombre<input formControlName="name" maxlength="80"></label>
      <label class="field">Cuenta donde está el dinero<select formControlName="accountId"><option [ngValue]="null">Elige una cuenta</option>@for (a of accounts(); track a.id) { <option [ngValue]="a.id">{{ a.name }}</option> }</select></label>
      <label class="field">Valor objetivo<input appMoney formControlName="targetAmount"></label><label class="field">Fecha esperada<input type="date" formControlName="targetDate"></label>
      <div class="actions wide"><button class="btn primary">Guardar</button>@if (current(); as p) { <app-confirm label="Archivar" [disabled]="p.balance !== 0" (confirmed)="archive(p)" /> }</div></form></app-modal> }
    @if (moving(); as m) { <app-modal [heading]="(m.dir === 'IN' ? 'Aportar a ' : 'Retirar de ') + m.pocket.name" (closed)="moving.set(null)"><form [formGroup]="move" (ngSubmit)="saveMove()" class="grid"><p class="wide muted">{{ m.dir === 'IN' ? 'Disponible en ' + m.pocket.account + ': ' : 'Reservado: ' }}<b class="num">{{ (m.dir === 'IN' ? availableIn(m.pocket.accountId) : m.pocket.balance) | money }}</b></p>
      <label class="field">Valor<input appMoney formControlName="amount"></label><label class="field">Nota<input formControlName="note" maxlength="200"></label><div class="actions wide"><button class="btn primary">{{ m.dir === 'IN' ? 'Aportar' : 'Retirar' }}</button></div></form></app-modal> }
    @if (moves(); as h) { <app-modal [heading]="'Historial de ' + h.name" (closed)="moves.set(null)"><ul class="rows">@for (m of h.items; track m.id) { <li><div>{{ m.movedOn | day }}<span class="small muted"> {{ m.author }}{{ m.note ? ' · ' + m.note : '' }}</span></div><b class="num">{{ m.amount | money }}</b></li> } @empty { <li class="muted">Sin aportes.</li> }</ul></app-modal> }
  </div>`,
})
export class PocketsPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly status = STATUS;
  readonly data = new Loader(() => this.api.get<Pocket[]>('/pockets'));
  private readonly all = new Loader(() => this.api.get<Account[]>('/accounts'));
  readonly accounts = computed(() => (this.all.data() ?? []).filter(a => !a.archived && a.type !== 'LOAN' && a.type !== 'CREDIT_CARD'));
  readonly open = signal(false);
  readonly current = signal<Pocket | null>(null);
  readonly moving = signal<{ pocket: Pocket; dir: 'IN' | 'OUT' } | null>(null);
  readonly moves = signal<{ name: string; items: PocketMove[] } | null>(null);
  readonly form = new FormGroup({ kind: new FormControl('GOAL', { nonNullable: true }), name: new FormControl('', { nonNullable: true }), accountId: new FormControl<string | null>(null), targetAmount: new FormControl<number | null>(null), targetDate: new FormControl('', { nonNullable: true }) });
  readonly move = new FormGroup({ amount: new FormControl<number | null>(null), note: new FormControl('', { nonNullable: true }) });
  readonly today = today();
  availableIn(id: string) { return this.accounts().find(a => a.id === id)?.available ?? 0; }
  edit(p: Pocket | null) { this.current.set(p); this.form.reset({ kind: p?.kind ?? 'GOAL', name: p?.name ?? '', accountId: p?.accountId ?? null, targetAmount: p?.targetAmount ?? null, targetDate: p?.targetDate ?? '' }); this.open.set(true); }
  async save() {
    const v = this.form.getRawValue(), p = this.current();
    if (!v.name.trim() || !v.accountId || (v.kind === 'GOAL' && !v.targetAmount)) { this.toasts.show('Completa el nombre, la cuenta y, si es una meta, el valor objetivo', true); return; }
    const body = { ...v, targetDate: v.targetDate || null };
    if (await this.toasts.run(() => p ? this.api.put(`/pockets/${p.id}`, body) : this.api.post('/pockets', body), 'Guardado')) { this.open.set(false); void this.data.reload(); }
  }
  async archive(p: Pocket) { if (await this.toasts.run(() => this.api.post(`/pockets/${p.id}/archive`), 'Archivado')) { this.open.set(false); void this.data.reload(); } }
  start(pocket: Pocket, dir: 'IN' | 'OUT') { this.move.reset({ amount: null, note: '' }); this.moving.set({ pocket, dir }); }
  async saveMove() {
    const m = this.moving()!, v = this.move.getRawValue();
    if (!v.amount) { this.toasts.show('Escribe el valor', true); return; }
    if (await this.toasts.run(() => this.api.post(`/pockets/${m.pocket.id}/movements`, { ...v, direction: m.dir }), m.dir === 'IN' ? 'Aporte guardado' : 'Retiro guardado')) { this.moving.set(null); void this.data.reload(); void this.all.reload(); }
  }
  history(p: Pocket) { return this.toasts.run(async () => this.moves.set({ name: p.name, items: await this.api.get<PocketMove[]>(`/pockets/${p.id}/movements`) })); }
}

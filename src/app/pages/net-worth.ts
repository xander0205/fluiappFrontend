import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, today } from '../core/format';
import { ASSET_KINDS, options } from '../core/labels';
import { Asset, NetWorth } from '../core/models';
import { Session } from '../core/session';
import { LineChart } from '../ui/charts';
import { Confirm, LoadState, Modal, MoneyInput, Toasts } from '../ui/ui';

@Component({
  selector: 'app-net-worth',
  imports: [ReactiveFormsModule, MoneyPipe, DayPipe, LabelPipe, LineChart, LoadState, Modal, MoneyInput, Confirm],
  template: `<div class="page"><div class="head"><div><h1>Patrimonio</h1><p>Lo que tienes menos lo que debes.</p></div>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="edit(null)">Agregar bien o inversión</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="reload()" />
    @if (last(); as n) { <section class="panel"><div class="figures"><div class="figure"><span>Patrimonio neto</span><strong [class.bad]="n.net < 0">{{ n.net | money }}</strong></div><div class="figure"><span>Dinero en cuentas</span><strong>{{ n.cash | money }}</strong></div><div class="figure"><span>Bienes e inversiones</span><strong>{{ n.assets | money }}</strong></div><div class="figure"><span>Deudas</span><strong>{{ n.debts | money }}</strong></div></div>
      @if (points().length > 1) { <app-line [points]="points()" name="Patrimonio neto" /> }<details><summary>Ver como tabla</summary><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Fecha</th><th class="right">Cuentas</th><th class="right">Bienes</th><th class="right">Deudas</th><th class="right">Neto</th></tr></thead><tbody>@for (r of data.data(); track r.date) { <tr><td class="num">{{ r.date | day }}</td><td class="right num">{{ r.cash | money }}</td><td class="right num">{{ r.assets | money }}</td><td class="right num">{{ r.debts | money }}</td><td class="right num">{{ r.net | money }}</td></tr> }</tbody></table></div></details></section> }
    <section class="panel"><h2>Bienes e inversiones</h2><ul class="rows">@for (a of assets.data() ?? []; track a.id) { <li><div><b>{{ a.name }}</b><p class="small muted">{{ a.kind | label: kinds }}. Valorado el {{ a.valuedOn | day }}{{ a.isPrivate ? '. Privado' : '' }}</p></div><div class="actions"><b class="num">{{ a.value | money }}</b>@if (session.canEdit()) { <button type="button" class="btn small" (click)="edit(a)">Actualizar valor</button><app-confirm label="Quitar" (confirmed)="remove(a)" /> }</div></li> } @empty { <li class="muted">Agrega tu vivienda, vehículo o inversiones con su valor actual.</li> }</ul></section>
    @if (open()) { <app-modal [heading]="current() ? 'Valor de ' + current()!.name : 'Agregar bien o inversión'" (closed)="open.set(false)"><form [formGroup]="form" (ngSubmit)="save()" class="grid">
      @if (!current()) { <label class="field">Nombre<input formControlName="name" maxlength="80"></label><label class="field">Tipo<select formControlName="kind">@for (k of kindOptions; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label> }
      <label class="field">Valor<input appMoney formControlName="value"></label><label class="field">Fecha del valor<input type="date" formControlName="valuedOn" [max]="today"></label>@if (!current()) { <label class="check wide"><input type="checkbox" formControlName="isPrivate"><span>Privado</span></label> }
      <div class="actions wide"><button class="btn primary">Guardar</button></div></form></app-modal> }</div>`,
  styles: `summary{cursor:pointer;font-weight:600;font-size:.9rem}`,
})
export class NetWorthPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly kinds = ASSET_KINDS;
  readonly kindOptions = options(ASSET_KINDS);
  /** Los meses anteriores a la primera cuenta no se conocen; mostrarlos en cero sugeriría un cambio que no ocurrió. */
  readonly data = new Loader(async () => { const all = await this.api.get<NetWorth[]>('/net-worth', { months: 12 }), i = all.findIndex(n => n.cash || n.assets || n.debts); return i < 0 ? all.slice(-1) : all.slice(i); });
  readonly assets = new Loader(() => this.api.get<Asset[]>('/assets'));
  readonly last = computed(() => this.data.data()?.at(-1) ?? null);
  readonly points = computed(() => (this.data.data() ?? []).map(n => ({ date: n.date, value: n.net })));
  readonly open = signal(false);
  readonly current = signal<Asset | null>(null);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true }), kind: new FormControl('PROPERTY', { nonNullable: true }), value: new FormControl<number | null>(null), valuedOn: new FormControl(this.today, { nonNullable: true }), isPrivate: new FormControl(false, { nonNullable: true }) });
  reload() { void this.data.reload(); void this.assets.reload(); }
  edit(a: Asset | null) { this.current.set(a); this.form.reset(); if (a) this.form.patchValue({ value: a.value }); this.open.set(true); }
  async save() {
    const v = this.form.getRawValue(), a = this.current();
    if (v.value === null || (!a && !v.name.trim())) { this.toasts.show('Completa el nombre y el valor', true); return; }
    if (await this.toasts.run(() => a ? this.api.post(`/assets/${a.id}/valuations`, { value: v.value, valuedOn: v.valuedOn }) : this.api.post('/assets', v), 'Guardado')) { this.open.set(false); this.reload(); }
  }
  async remove(a: Asset) { if (await this.toasts.run(() => this.api.delete(`/assets/${a.id}`), 'Bien retirado')) this.reload(); }
}

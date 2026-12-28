import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { INSTITUTION_KINDS, options } from '../core/labels';
import { Institution } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, Toasts } from '../ui/ui';

const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

@Component({
  selector: 'app-institutions',
  imports: [ReactiveFormsModule, LoadState, Modal],
  template: `<div class="page">
    <div class="head"><div><h1>Entidades financieras</h1><p>Elige una para completar o corregir sus datos. Tus cambios solo se ven en {{ session.household()?.name }}.</p></div>@if (session.canEdit()) { <button type="button" class="btn primary" (click)="open(null)">Agregar entidad</button> }</div>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    @if (data.data()) {
      <form [formGroup]="filter" class="filters" (ngSubmit)="(0)"><label class="field">Buscar<input type="search" formControlName="q" placeholder="Nombre o NIT" (input)="sync()"></label>
        <label class="field">Tipo<select formControlName="kind" (change)="sync()"><option value="">Todos</option>@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label>
        <label class="field">Mostrar<select formControlName="show" (change)="sync()"><option value="active">Visibles</option><option value="mine">Editadas o agregadas</option><option value="hidden">Ocultas</option></select></label></form>
      <p class="small muted" role="status">{{ rows().length }} {{ rows().length === 1 ? 'entidad' : 'entidades' }}</p>
      @if (rows().length) { <section class="panel flush"><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Entidad</th><th class="kind">Tipo</th><th>NIT</th><th>Contacto</th></tr></thead><tbody>
        @for (i of rows(); track i.key) { <tr><td>@if (session.canEdit()) { <button type="button" class="link" [attr.aria-label]="'Editar ' + i.name" (click)="open(i)">{{ i.name }}</button> } @else { <b>{{ i.name }}</b> }@if (i.own) { <span class="tag">Agregada</span> } @else if (i.edited) { <span class="tag">Editada</span> }@if (i.legalName) { <span class="sub">{{ i.legalName }}</span> }@if (i.notes) { <span class="sub notes">{{ i.notes }}</span> }</td>
          <td class="kind">{{ labels[i.kind] }}</td><td class="num">{{ i.taxId ?? 'Sin dato' }}</td>
          <td>@if (i.website) { <a [href]="i.website" target="_blank" rel="noopener noreferrer">{{ host(i.website) }}<span class="sr"> (se abre en otra pestaña)</span></a> }@if (i.phone) { <span class="sub">{{ i.phone }}</span> }@if (!i.website && !i.phone) { <span class="muted">Sin dato</span> }</td></tr> }</tbody></table></div></section> }
      @else { <div class="panel empty"><h2>No hay entidades con ese filtro</h2><p>Cambia la búsqueda o agrega la entidad que te falta.</p></div> }
      <p class="small muted">Lista inicial: Superintendencia Financiera de Colombia, <a href="https://www.datos.gov.co/d/sr9n-792w" target="_blank" rel="noopener noreferrer">datos abiertos</a> (CC BY-SA 4.0), actualizados el 25 de diciembre de 2026. Incluye entidades vigiladas que captan o prestan dinero. No incluye las cooperativas de ahorro y crédito que vigila la Superintendencia de la Economía Solidaria; puedes agregar la tuya.</p>
    }
    @if (editing() !== undefined) { <app-modal [heading]="editing() ? 'Editar ' + editing()!.name : 'Agregar entidad'" (closed)="editing.set(undefined)">
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
        <label class="field">Nombre<input formControlName="name" maxlength="80"></label><label class="field">Tipo<select formControlName="kind">@for (k of kinds; track k.value) { <option [value]="k.value">{{ k.label }}</option> }</select></label>
        <label class="field">Razón social<input formControlName="legalName" maxlength="200"></label><label class="field">NIT<input formControlName="taxId" maxlength="20"></label>
        <label class="field">Sitio web<input formControlName="website" maxlength="200" inputmode="url"></label><label class="field">Teléfono<input formControlName="phone" maxlength="40" inputmode="tel"></label>
        <label class="field wide">Notas<textarea formControlName="notes" maxlength="500" rows="3"></textarea><em>Oficina, asesor u horario. No escribas claves ni números de tarjeta.</em></label>
        <label class="check wide"><input type="checkbox" formControlName="hidden"><span>Ocultarla al agregar cuentas, tarjetas y créditos</span></label>
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="editing.set(undefined)">Cancelar</button>
          @if (editing()?.edited) { <button type="button" class="btn" (click)="undo()">{{ confirming() ? 'Confirmar: borrar mis cambios' : 'Restablecer' }}</button> }
          @if (editing()?.own) { <button type="button" class="btn" (click)="undo()">{{ confirming() ? 'Confirmar: eliminar' : 'Eliminar' }}</button> }</div></form></app-modal> }
  </div>`,
  styles: `.sub{display:block} .notes{white-space:pre-line} .tag{margin-left:.4rem} .link{text-align:left;font-weight:650} @media (max-width:600px){.kind{display:none}}`,
})
export class InstitutionsPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly labels = INSTITUTION_KINDS;
  readonly kinds = options(INSTITUTION_KINDS);
  readonly data = new Loader(() => this.api.get<Institution[]>('/institutions'));
  readonly filter = new FormGroup({ q: new FormControl('', { nonNullable: true }), kind: new FormControl('', { nonNullable: true }), show: new FormControl('active', { nonNullable: true }) });
  private readonly view = signal(this.filter.getRawValue());
  readonly rows = computed(() => {
    const { q, kind, show } = this.view(), text = plain(q.trim()), digits = q.replace(/[\s.-]/g, '');
    return (this.data.data() ?? []).filter(i => (show === 'hidden' ? i.hidden : show === 'mine' ? i.own || i.edited : !i.hidden) && (!kind || i.kind === kind)
      && (!text || plain(`${i.name} ${i.legalName ?? ''}`).includes(text) || (/^\d+$/.test(digits) && (i.taxId ?? '').replace(/\D/g, '').includes(digits))));
  });
  /** undefined: cerrado; null: entidad nueva. */
  readonly editing = signal<Institution | null | undefined>(undefined);
  readonly confirming = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  private readonly blank = { name: '', kind: 'BANK', legalName: '', taxId: '', website: '', phone: '', notes: '', hidden: false };
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true }), kind: new FormControl('BANK', { nonNullable: true }), legalName: new FormControl('', { nonNullable: true }), taxId: new FormControl('', { nonNullable: true }), website: new FormControl('', { nonNullable: true }), phone: new FormControl('', { nonNullable: true }), notes: new FormControl('', { nonNullable: true }), hidden: new FormControl(false, { nonNullable: true }) });

  sync() { this.view.set(this.filter.getRawValue()); }
  host(url: string) { return url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''); }
  open(i: Institution | null) {
    this.error.set(null); this.confirming.set(false);
    this.form.reset(i ? { name: i.name, kind: i.kind, legalName: i.legalName ?? '', taxId: i.taxId ?? '', website: i.website ?? '', phone: i.phone ?? '', notes: i.notes ?? '', hidden: i.hidden } : this.blank);
    this.editing.set(i);
  }
  async save() {
    const v = this.form.getRawValue(), old = this.editing();
    this.error.set(v.name.trim() ? null : 'Escribe el nombre de la entidad');
    if (this.error() || this.busy()) return;
    this.busy.set(true);
    if (await this.toasts.run(() => old ? this.api.put(`/institutions/${old.key}`, v) : this.api.post('/institutions', v), 'Guardado')) this.done();
    this.busy.set(false);
  }
  async undo() {
    const i = this.editing()!;
    if (!this.confirming()) { this.confirming.set(true); return; }
    if (await this.toasts.run(() => i.own ? this.api.delete(`/institutions/${i.key}`) : this.api.post(`/institutions/${i.key}/reset`), i.own ? 'Entidad eliminada' : 'Datos originales restablecidos')) this.done();
  }
  private done() { this.editing.set(undefined); void this.data.reload(); }
}

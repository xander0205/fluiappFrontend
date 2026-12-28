import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Api, Loader } from '../core/api';
import { Category } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, Toasts } from '../ui/ui';

type Kind = Category['kind'];
const byName = (a: Category, b: Category) => a.name.localeCompare(b.name, 'es');

@Component({
  selector: 'app-categories',
  imports: [ReactiveFormsModule, RouterLink, LoadState, Modal],
  template: `<section class="panel"><header><div><h2>Categorías</h2><p class="muted">Pulsa un nombre para editarlo. También puedes cargarlas con la plantilla de <a routerLink="/importar">Importar</a>.</p></div>@if (session.canEdit()) { <button type="button" class="btn" (click)="open(null)">Agregar categoría</button> }</header>
    <app-state [error]="all.error()" [loading]="all.loading() && !all.data()" (retry)="all.reload()" />
    <div class="cols">@for (g of groups(); track g.kind) { <div><h3>{{ g.title }}</h3><ul class="rows">@for (p of g.rows; track p.id) { <li><div class="tree">
      <div class="line">@if (session.canEdit()) { <button type="button" class="link" [class.muted]="p.archived" [attr.aria-label]="'Editar ' + p.name" (click)="open(p)">{{ p.name }}</button> } @else { <b>{{ p.name }}</b> }@if (p.archived) { <span class="tag">Oculta</span> } @else if (session.canEdit()) { <button type="button" class="link small add" [attr.aria-label]="'Agregar subcategoría a ' + p.name" (click)="open(null, p)">Agregar subcategoría</button> }</div>
      @if (p.children.length) { <ul [attr.aria-label]="'Subcategorías de ' + p.name">@for (c of p.children; track c.id) { <li>@if (session.canEdit()) { <button type="button" class="link sub" [class.muted]="c.archived" [attr.aria-label]="'Editar ' + c.name + ', de ' + p.name" (click)="open(c)">{{ c.name }}</button> } @else { {{ c.name }} }@if (c.archived) { <span class="tag">Oculta</span> }</li> }</ul> }</div></li> }</ul></div> }</div></section>
    @if (editing() !== undefined) { <app-modal [heading]="editing() ? 'Editar ' + editing()!.name : form.value.parentId ? 'Agregar subcategoría' : 'Agregar categoría'" (closed)="editing.set(undefined)">
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
        <label class="field wide">Nombre<input formControlName="name" maxlength="60"></label>
        @if (!editing()) { <label class="field">Tipo<select formControlName="kind" (change)="form.controls.parentId.setValue(null)"><option value="EXPENSE">Gasto</option><option value="INCOME">Ingreso</option></select></label> }
        @if (hasChildren()) { <p class="small muted wide">Tiene subcategorías, por eso no puede ir dentro de otra.</p> }
        @else { <label class="field">Dentro de<select formControlName="parentId"><option [ngValue]="null">Ninguna, es principal</option>@for (p of parents(); track p.id) { <option [ngValue]="p.id">{{ p.name }}</option> }</select></label> }
        @if (editing()) { <label class="check wide"><input type="checkbox" formControlName="archived"><span>Ocultarla al registrar. Tu historial se conserva{{ hasChildren() ? ' y también se ocultan sus subcategorías' : '' }}.</span></label> }
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="editing.set(undefined)">Cancelar</button>
          @if (editing() && !editing()!.systemCode) { <button type="button" class="btn" (click)="remove()">{{ confirming() ? 'Confirmar: eliminar' : 'Eliminar' }}</button> }</div></form></app-modal> }`,
  styles: `.tree{width:100%} .line{display:flex;justify-content:space-between;align-items:center;gap:.75rem} .line .link:first-child{text-align:left;font-weight:650} .add{white-space:nowrap} .tree ul{list-style:none;margin:.15rem 0 0;padding:0 0 0 .9rem;border-left:2px solid var(--line)} .tree li{display:flex;align-items:center;gap:.5rem;padding:.15rem 0;border:0} .sub{text-align:left}`,
})
export class CategoriesSettings {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly all = new Loader(() => this.api.get<Category[]>('/categories'));
  readonly groups = computed(() => {
    const list = [...(this.all.data() ?? [])].sort(byName);
    return (['EXPENSE', 'INCOME'] as Kind[]).map(kind => ({ kind, title: kind === 'EXPENSE' ? 'Gastos' : 'Ingresos', rows: list.filter(c => c.kind === kind && !c.parentId).map(p => ({ ...p, children: list.filter(c => c.parentId === p.id) })) }));
  });
  /** undefined: cerrado; null: categoría nueva. */
  readonly editing = signal<Category | null | undefined>(undefined);
  readonly hasChildren = computed(() => { const e = this.editing(); return !!e && (this.all.data() ?? []).some(c => c.parentId === e.id); });
  readonly confirming = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true }), kind: new FormControl<Kind>('EXPENSE', { nonNullable: true }), parentId: new FormControl<string | null>(null), archived: new FormControl(false, { nonNullable: true }) });

  parents() { const v = this.form.getRawValue(); return (this.all.data() ?? []).filter(c => !c.parentId && c.kind === v.kind && c.id !== this.editing()?.id && (!c.archived || c.id === v.parentId)).sort(byName); }
  open(c: Category | null, parent?: Category) {
    this.error.set(null); this.confirming.set(false);
    this.form.reset(c ? { name: c.name, kind: c.kind, parentId: c.parentId, archived: c.archived } : { kind: parent?.kind ?? 'EXPENSE', parentId: parent?.id ?? null });
    this.editing.set(c);
  }
  async save() {
    const { name, kind, parentId, archived } = this.form.getRawValue(), old = this.editing();
    this.error.set(name.trim() ? null : 'Escribe el nombre de la categoría');
    if (this.error() || this.busy()) return;
    this.busy.set(true);
    if (await this.toasts.run(() => old ? this.api.put(`/categories/${old.id}`, { name, parentId, archived }) : this.api.post('/categories', { name, kind, parentId }), 'Guardado')) this.done();
    this.busy.set(false);
  }
  async remove() {
    if (!this.confirming()) { this.confirming.set(true); return; }
    if (await this.toasts.run(() => this.api.delete(`/categories/${this.editing()!.id}`), 'Categoría eliminada')) this.done();
  }
  private done() { this.editing.set(undefined); void this.all.reload(); }
}

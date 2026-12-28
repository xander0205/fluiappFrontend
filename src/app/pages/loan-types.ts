import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { LoanType } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Modal, Toasts } from '../ui/ui';

@Component({
  selector: 'app-loan-types',
  imports: [ReactiveFormsModule, LoadState, Modal],
  template: `<section class="panel" id="tipos-de-credito"><header><div><h2>Tipos de crédito</h2><p class="muted">Son los que eliges al registrar un crédito. Tus cambios solo se ven en {{ session.household()?.name }}.</p></div>@if (session.canEdit()) { <button type="button" class="btn" (click)="open(null)">Agregar tipo</button> }</header>
    <app-state [error]="data.error()" [loading]="data.loading() && !data.data()" (retry)="data.reload()" />
    <ul class="rows two">@for (t of data.data() ?? []; track t.key) { <li [class.muted]="t.hidden"><div>@if (session.canEdit()) { <button type="button" class="link" [attr.aria-label]="'Editar ' + t.name" (click)="open(t)">{{ t.name }}</button> } @else { <b>{{ t.name }}</b> }@if (t.hidden) { <span class="tag">Oculto</span> } @else if (t.own) { <span class="tag">Agregado</span> } @else if (t.edited) { <span class="tag">Editado</span> }@if (t.description) { <span class="small muted note-line">{{ t.description }}</span> }</div></li> }</ul></section>
    @if (editing() !== undefined) { <app-modal [heading]="editing() ? 'Editar ' + editing()!.name : 'Agregar tipo de crédito'" (closed)="editing.set(undefined)">
      <form [formGroup]="form" (ngSubmit)="save()" class="grid" novalidate>
        <label class="field wide">Nombre<input formControlName="name" maxlength="60"></label><label class="field wide">Descripción<input formControlName="description" maxlength="200"><em>Opcional. Aparece al elegir el tipo.</em></label>
        <label class="check wide"><input type="checkbox" formControlName="hidden"><span>Ocultarlo al agregar créditos</span></label>
        @if (error(); as e) { <p class="note bad wide" role="alert">{{ e }}</p> }
        <div class="actions wide"><button class="btn primary" [disabled]="busy()">Guardar</button><button type="button" class="btn" (click)="editing.set(undefined)">Cancelar</button>
          @if (undoLabel(); as u) { <button type="button" class="btn" (click)="undo()">{{ confirming() ? 'Confirmar: ' + u.toLowerCase() : u }}</button> }</div></form></app-modal> }`,
  styles: `.two{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));column-gap:1.5rem} .note-line{display:block} .link{text-align:left;font-weight:650} .tag{margin-left:.4rem}`,
})
export class LoanTypes {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly data = new Loader(() => this.api.get<LoanType[]>('/loan-types'));
  /** undefined: cerrado; null: tipo nuevo. */
  readonly editing = signal<LoanType | null | undefined>(undefined);
  readonly undoLabel = computed(() => { const t = this.editing(); return t?.own ? 'Eliminar' : t?.edited ? 'Restablecer' : null; });
  readonly confirming = signal(false);
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true }), description: new FormControl('', { nonNullable: true }), hidden: new FormControl(false, { nonNullable: true }) });

  open(t: LoanType | null) {
    this.error.set(null); this.confirming.set(false);
    this.form.reset(t ? { name: t.name, description: t.description ?? '', hidden: t.hidden } : undefined);
    this.editing.set(t);
  }
  async save() {
    const v = this.form.getRawValue(), old = this.editing();
    this.error.set(v.name.trim() ? null : 'Escribe el nombre del tipo de crédito');
    if (this.error() || this.busy()) return;
    this.busy.set(true);
    if (await this.toasts.run(() => old ? this.api.put(`/loan-types/${old.key}`, v) : this.api.post('/loan-types', v), 'Guardado')) this.done();
    this.busy.set(false);
  }
  async undo() {
    const t = this.editing()!;
    if (!this.confirming()) { this.confirming.set(true); return; }
    if (await this.toasts.run(() => t.own ? this.api.delete(`/loan-types/${t.key}`) : this.api.post(`/loan-types/${t.key}/reset`), t.own ? 'Tipo eliminado' : 'Datos originales restablecidos')) this.done();
  }
  private done() { this.editing.set(undefined); void this.data.reload(); }
}

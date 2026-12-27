import { Component, computed, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, PctPipe } from '../core/format';
import { Category, Me, TaxRule } from '../core/models';
import { Session } from '../core/session';
import { Toasts } from '../ui/ui';

@Component({
  selector: 'app-settings',
  imports: [ReactiveFormsModule, DayPipe, PctPipe],
  template: `<div class="page"><div class="head"><h1>Ajustes</h1></div><div class="cols">
    <section class="panel"><h2>Perfil</h2><p class="muted">{{ session.me()?.email }}</p><form [formGroup]="profile" (ngSubmit)="saveProfile()" class="grid"><label class="field">Nombre<input formControlName="fullName" maxlength="120" autocomplete="name"></label><label class="field">Zona horaria<select formControlName="timeZone">@for (z of zones; track z) { <option [value]="z">{{ z }}</option> }</select></label><div class="actions wide"><button class="btn primary">Guardar</button></div></form></section>
    <section class="panel"><h2>Contraseña</h2><form [formGroup]="password" (ngSubmit)="savePassword()" class="grid"><label class="field">Contraseña actual<input type="password" formControlName="current" autocomplete="current-password"></label><label class="field">Contraseña nueva<input type="password" formControlName="password" autocomplete="new-password"><em>Mínimo 10 caracteres</em></label><div class="actions wide"><button class="btn primary">Cambiar contraseña</button></div></form><p class="small muted">Al cambiarla se cierran tus otras sesiones.</p></section>
    <section class="panel"><h2>Plan</h2>@if (session.household(); as h) { <p><b>{{ h.planName }}</b>. Hasta {{ h.maxMembers }} {{ h.maxMembers === 1 ? 'integrante' : 'integrantes' }} y {{ h.maxAccounts }} cuentas en {{ h.name }}.</p> }<p class="small muted">Esta instalación no cobra ni procesa pagos.</p></section></div>
    <section class="panel"><h2>Categorías</h2>@if (session.canEdit()) { <form [formGroup]="category" (ngSubmit)="addCategory()" class="filters"><label class="field">Nueva categoría<input formControlName="name" maxlength="60"></label><label class="field">Tipo<select formControlName="kind"><option value="EXPENSE">Gasto</option><option value="INCOME">Ingreso</option></select></label><label class="field">Dentro de<select formControlName="parentId"><option [ngValue]="null">Ninguna</option>@for (c of parents(); track c.id) { <option [ngValue]="c.id">{{ c.name }}</option> }</select></label><button class="btn">Agregar</button></form> }
      <div class="cols">@for (g of groups(); track g.title) { <div><h3>{{ g.title }}</h3><ul class="rows">@for (c of g.rows; track c.id) { <li><span [class.muted]="c.archived">{{ c.label }}{{ c.archived ? ' (oculta)' : '' }}</span>@if (session.canEdit()) { <button type="button" class="link small" [attr.aria-label]="(c.archived ? 'Mostrar ' : 'Ocultar ') + c.label" (click)="toggle(c)">{{ c.archived ? 'Mostrar' : 'Ocultar' }}</button> }</li> }</ul></div> }</div></section>
    <section class="panel"><h2>Reglas tributarias</h2><p class="muted">Se aplican según la fecha de cada movimiento. Son informativas y no reemplazan la asesoría de un contador.</p><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Regla</th><th class="right">Tarifa</th><th>Vigencia</th><th>Fuente</th></tr></thead><tbody>@for (r of rules.data() ?? []; track r.code + r.validFrom) { <tr><td>{{ r.code === 'GMF' ? '4x1000 (GMF)' : r.code }}</td><td class="right num">{{ r.rate * 100 | pct }}</td><td>Desde {{ r.validFrom | day }}{{ r.validTo ? ' hasta ' : '' }}{{ r.validTo ? (r.validTo | day) : '' }}</td><td class="small">{{ r.source }}</td></tr> }</tbody></table></div></section></div>`,
})
export class SettingsPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly zones = Array.from(new Set([this.session.me()!.timeZone, 'America/Bogota', 'America/Mexico_City', 'America/New_York', 'America/Lima', 'Europe/Madrid']));
  readonly profile = new FormGroup({ fullName: new FormControl(this.session.me()!.fullName, { nonNullable: true }), locale: new FormControl(this.session.me()!.locale, { nonNullable: true }), timeZone: new FormControl(this.session.me()!.timeZone, { nonNullable: true }) });
  readonly password = new FormGroup({ current: new FormControl('', { nonNullable: true }), password: new FormControl('', { nonNullable: true }) });
  readonly category = new FormGroup({ name: new FormControl('', { nonNullable: true }), kind: new FormControl<'EXPENSE' | 'INCOME'>('EXPENSE', { nonNullable: true }), parentId: new FormControl<string | null>(null) });
  private readonly all = new Loader(() => this.api.get<Category[]>('/categories'));
  readonly rules = new Loader(() => this.api.get<TaxRule[]>('/tax-rules'));
  readonly groups = computed(() => { const list = this.all.data() ?? [], names = new Map(list.map(c => [c.id, c.name])); return (['EXPENSE', 'INCOME'] as const).map(k => ({ title: k === 'EXPENSE' ? 'Gastos' : 'Ingresos', rows: list.filter(c => c.kind === k).map(c => ({ ...c, label: c.parentId ? `${names.get(c.parentId)}: ${c.name}` : c.name })).sort((a, b) => a.label.localeCompare(b.label, 'es')) })); });
  parents() { return (this.all.data() ?? []).filter(c => !c.parentId && !c.archived && c.kind === this.category.value.kind); }
  async saveProfile() { await this.toasts.run(async () => this.session.me.set(await this.api.put<Me>('/api/auth/me', this.profile.getRawValue())), 'Perfil actualizado'); }
  async savePassword() { if (await this.toasts.run(() => this.api.post('/api/auth/password', this.password.getRawValue()), 'Contraseña actualizada')) this.password.reset(); }
  async addCategory() { if (await this.toasts.run(() => this.api.post('/categories', this.category.getRawValue()), 'Categoría agregada')) { this.category.reset(); void this.all.reload(); } }
  async toggle(c: Category) { if (await this.toasts.run(() => this.api.post(`/categories/${c.id}/archive`, { archived: !c.archived }))) void this.all.reload(); }
}

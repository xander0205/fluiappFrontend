import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api, Loader } from '../core/api';
import { DayPipe, PctPipe } from '../core/format';
import { Me, Plan, TaxRule } from '../core/models';
import { Session } from '../core/session';
import { LoadState, Toasts } from '../ui/ui';

@Component({
  selector: 'app-settings',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `<div class="page"><div class="head"><h1>Ajustes</h1></div>
    <nav class="seg" aria-label="Secciones de Ajustes">@for (l of links; track l.path) { <a [routerLink]="l.path" routerLinkActive="on" ariaCurrentWhenActive="page">{{ l.label }}</a> }</nav><router-outlet /></div>`,
  styles: `router-outlet{display:none} .seg{justify-self:start} .seg a{display:flex;align-items:center;min-height:36px;padding:.2rem .9rem;border-radius:6px;font-weight:600;font-size:.92rem;color:var(--muted);text-decoration:none} .seg a.on{background:var(--brand-soft);color:var(--ink)}`,
})
export class SettingsPage {
  readonly links = [{ path: 'categorias', label: 'Categorías' }, { path: 'tipos-de-credito', label: 'Tipos de crédito' }, { path: 'reglas-tributarias', label: 'Reglas tributarias' }, { path: 'perfil', label: 'Perfil' }, { path: 'planes', label: 'Planes' }];
}

@Component({
  selector: 'app-profile-settings',
  imports: [ReactiveFormsModule],
  template: `<div class="cols">
    <section class="panel"><h2>Perfil</h2><p class="muted">{{ session.me()?.email }}</p><form [formGroup]="profile" (ngSubmit)="saveProfile()" class="grid"><label class="field">Nombre<input formControlName="fullName" maxlength="120" autocomplete="name"></label><label class="field">Zona horaria<select formControlName="timeZone">@for (z of zones; track z) { <option [value]="z">{{ z }}</option> }</select></label><div class="actions wide"><button class="btn primary">Guardar</button></div></form></section>
    <section class="panel"><h2>Contraseña</h2><form [formGroup]="password" (ngSubmit)="savePassword()" class="grid"><label class="field">Contraseña actual<input type="password" formControlName="current" autocomplete="current-password"></label><label class="field">Contraseña nueva<input type="password" formControlName="password" autocomplete="new-password"><em>Mínimo 10 caracteres</em></label><div class="actions wide"><button class="btn primary">Cambiar contraseña</button></div></form><p class="small muted">Al cambiarla se cierran tus otras sesiones.</p></section></div>`,
})
export class ProfileSettings {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly zones = Array.from(new Set([this.session.me()!.timeZone, 'America/Bogota', 'America/Mexico_City', 'America/New_York', 'America/Lima', 'Europe/Madrid']));
  readonly profile = new FormGroup({ fullName: new FormControl(this.session.me()!.fullName, { nonNullable: true }), locale: new FormControl(this.session.me()!.locale, { nonNullable: true }), timeZone: new FormControl(this.session.me()!.timeZone, { nonNullable: true }) });
  readonly password = new FormGroup({ current: new FormControl('', { nonNullable: true }), password: new FormControl('', { nonNullable: true }) });
  async saveProfile() { await this.toasts.run(async () => this.session.me.set(await this.api.put<Me>('/api/auth/me', this.profile.getRawValue())), 'Perfil actualizado'); }
  async savePassword() { if (await this.toasts.run(() => this.api.post('/api/auth/password', this.password.getRawValue()), 'Contraseña actualizada')) this.password.reset(); }
}

@Component({
  selector: 'app-tax-settings',
  imports: [DayPipe, PctPipe, LoadState],
  template: `<section class="panel"><h2>Reglas tributarias</h2><p class="muted">Se aplican según la fecha de cada movimiento. Son informativas y no reemplazan la asesoría de un contador.</p><app-state [error]="rules.error()" [loading]="rules.loading() && !rules.data()" (retry)="rules.reload()" /><div class="scroll" tabindex="0" role="group" aria-label="Tabla"><table><thead><tr><th>Regla</th><th class="right">Tarifa</th><th>Vigencia</th><th>Fuente</th></tr></thead><tbody>@for (r of rules.data() ?? []; track r.code + r.validFrom) { <tr><td>{{ r.code === 'GMF' ? '4x1000 (GMF)' : r.code }}</td><td class="right num">{{ r.rate * 100 | pct }}</td><td>Desde {{ r.validFrom | day }}{{ r.validTo ? ' hasta ' : '' }}{{ r.validTo ? (r.validTo | day) : '' }}</td><td class="small">{{ r.source }}</td></tr> }</tbody></table></div></section>`,
})
export class TaxSettings {
  private readonly api = inject(Api);
  readonly rules = new Loader(() => this.api.get<TaxRule[]>('/tax-rules'));
}

@Component({
  selector: 'app-plan-settings',
  imports: [LoadState],
  template: `<section class="panel"><h2>Planes</h2><p class="muted">Esta instalación no cobra ni procesa pagos. Por ahora el plan no se cambia desde aquí.</p>
    <app-state [error]="plans.error()" [loading]="plans.loading() && !plans.data()" (retry)="plans.reload()" />
    <ul class="rows">@for (p of plans.data() ?? []; track p.code) { <li><div><b>{{ p.name }}</b><p class="small muted">Hasta {{ p.maxMembers }} {{ p.maxMembers === 1 ? 'integrante' : 'integrantes' }} y {{ p.maxAccounts }} cuentas</p></div>@if (p.code === session.household()?.planCode) { <span class="tag">Plan de {{ session.household()?.name }}</span> }</li> }</ul></section>`,
})
export class PlanSettings {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  readonly plans = new Loader(() => this.api.get<Plan[]>('/api/plans'));
}

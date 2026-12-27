import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Api, Loader } from '../core/api';
import { DayPipe, LabelPipe, MoneyPipe, today } from '../core/format';
import { AUDIT, ROLES, options } from '../core/labels';
import { Invite, Person, SharedBalance } from '../core/models';
import { Session } from '../core/session';
import { Confirm, MoneyInput, Toasts } from '../ui/ui';

@Component({
  selector: 'app-household',
  imports: [ReactiveFormsModule, DayPipe, LabelPipe, MoneyPipe, MoneyInput, Confirm],
  template: `<div class="page"><div class="head"><div><h1>Hogar</h1><p>{{ session.household()?.name }}. Los integrantes ven las cuentas que no son privadas.</p></div></div>
    @for (i of mine.data() ?? []; track i.id) { <div class="note"><b>{{ i.householdName }}</b> te invitó como {{ i.role | label: roles }}. <div class="actions"><button type="button" class="btn small primary" (click)="answer(i, 'accept')">Aceptar</button><button type="button" class="btn small" (click)="answer(i, 'decline')">Rechazar</button></div></div> }
    <section class="panel"><h2>Integrantes</h2><ul class="rows">@for (p of members.data() ?? []; track p.userId) { <li><div><b>{{ p.fullName }}</b><p class="small muted">{{ p.email }}</p></div><div class="actions">
      @if (session.isAdmin() && p.role !== 'OWNER') { <select [attr.aria-label]="'Rol de ' + p.fullName" (change)="role(p, $any($event.target).value)">@for (r of assignable; track r.value) { <option [value]="r.value" [selected]="r.value === p.role">{{ r.label }}</option> }</select> } @else { <span class="tag">{{ p.role | label: roles }}</span> }
      @if (p.role !== 'OWNER' && (session.isAdmin() || p.userId === session.me()?.id)) { <app-confirm [label]="p.userId === session.me()?.id ? 'Salir' : 'Retirar'" (confirmed)="remove(p)" /> }</div></li> }</ul>
      @if (session.isAdmin()) { <h3>Invitar</h3><form [formGroup]="invite" (ngSubmit)="send()" class="filters"><label class="field">Correo<input type="email" formControlName="email"></label><label class="field">Rol<select formControlName="role">@for (r of assignable; track r.value) { <option [value]="r.value">{{ r.label }}</option> }</select></label><button class="btn primary">Invitar</button></form>
        <p class="small muted">La persona verá la invitación al entrar a FLUIA con ese correo. No enviamos un mensaje automático.</p>
        @if (pending.data()?.length) { <ul class="rows">@for (i of pending.data(); track i.id) { <li><div>{{ i.email }}<p class="small muted">{{ i.role | label: roles }}. Vence el {{ i.expiresAt | day }}</p></div><app-confirm label="Cancelar invitación" (confirmed)="revoke(i)" /></li> }</ul> } }</section>
    @if ((members.data()?.length ?? 0) > 1) { <section class="panel"><h2>Gastos compartidos</h2><p class="muted">Quién ha puesto de más y quién debe.</p><ul class="rows">@for (b of balances.data() ?? []; track b.userId) { <li><div><b>{{ b.fullName }}</b><p class="small muted">Pagó {{ b.paid | money }}, le corresponde {{ b.share | money }}</p></div><b class="num" [class.good]="b.balance > 0" [class.bad]="b.balance < 0">{{ b.balance > 0 ? 'Le deben ' : b.balance < 0 ? 'Debe ' : 'Al día ' }}{{ abs(b.balance) | money }}</b></li> }</ul>
      @if (session.canEdit()) { <h3>Registrar un pago entre ustedes</h3><form [formGroup]="settle" (ngSubmit)="pay()" class="grid"><label class="field">Quién paga<select formControlName="fromUserId">@for (p of members.data(); track p.userId) { <option [ngValue]="p.userId">{{ p.fullName }}</option> }</select></label><label class="field">Quién recibe<select formControlName="toUserId">@for (p of members.data(); track p.userId) { <option [ngValue]="p.userId">{{ p.fullName }}</option> }</select></label><label class="field">Valor<input appMoney formControlName="amount"></label><label class="field">Fecha<input type="date" formControlName="settledOn" [max]="today"></label><div class="actions wide"><button class="btn">Registrar pago</button></div></form><p class="small muted">Esto solo cuadra las cuentas entre ustedes. Si salió dinero de una cuenta, regístralo también en Movimientos.</p> }</section> }
    <section class="panel"><h2>Espacios</h2><form [formGroup]="names" class="grid">@if (session.isAdmin()) { <label class="field">Nombre de este espacio<input formControlName="rename" maxlength="80"></label> }<label class="field">Crear otro espacio<input formControlName="create" maxlength="80" placeholder="Por ejemplo, Casa de la playa"></label><div class="actions wide">@if (session.isAdmin()) { <button type="button" class="btn" (click)="rename()">Cambiar nombre</button> }<button type="button" class="btn" (click)="create()">Crear espacio</button></div></form></section>
    @if (session.isAdmin()) { <section class="panel"><h2>Actividad reciente</h2><ul class="rows">@for (a of audit.data() ?? []; track $index) { <li><span>{{ a.fullName ?? 'Sistema' }} {{ a.action | label: actions }}</span><span class="small muted">{{ time(a.createdAt) }}</span></li> } @empty { <li class="muted">Sin actividad.</li> }</ul></section> }</div>`,
})
export class HouseholdPage {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly toasts = inject(Toasts);
  readonly today = today();
  readonly roles = ROLES;
  readonly actions = AUDIT;
  readonly assignable = options(ROLES).slice(1);
  readonly members = new Loader(() => this.api.get<Person[]>('/members'));
  readonly balances = new Loader(() => this.api.get<SharedBalance[]>('/shared-balance'));
  readonly mine = new Loader(() => this.api.get<Invite[]>('/api/invites'));
  readonly pending = new Loader(() => this.api.get<Invite[]>('/invites'), this.session.isAdmin());
  readonly audit = new Loader(() => this.api.get<{ createdAt: string; fullName: string | null; action: string; entity: string }[]>('/audit'), this.session.isAdmin());
  readonly invite = new FormGroup({ email: new FormControl('', { nonNullable: true }), role: new FormControl('MEMBER', { nonNullable: true }) });
  readonly settle = new FormGroup({ fromUserId: new FormControl<string | null>(null), toUserId: new FormControl<string | null>(null), amount: new FormControl<number | null>(null), settledOn: new FormControl(this.today, { nonNullable: true }) });
  readonly names = new FormGroup({ rename: new FormControl(this.session.household()?.name ?? '', { nonNullable: true }), create: new FormControl('', { nonNullable: true }) });
  abs(v: number) { return Math.abs(v); }
  time(v: string) { return new Date(v).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }); }
  async role(p: Person, role: string) { await this.toasts.run(() => this.api.put(`/members/${p.userId}`, { role }), 'Rol actualizado'); void this.members.reload(); }
  async remove(p: Person) {
    if (!await this.toasts.run(() => this.api.delete(`/members/${p.userId}`), 'Listo')) return;
    if (p.userId === this.session.me()?.id) location.assign('/'); else void this.members.reload();
  }
  async send() { if (await this.toasts.run(() => this.api.post('/invites', this.invite.getRawValue()), 'Invitación creada')) { this.invite.reset(); void this.pending.reload(); } }
  async revoke(i: Invite) { if (await this.toasts.run(() => this.api.delete(`/invites/${i.id}`))) void this.pending.reload(); }
  async answer(i: Invite, what: 'accept' | 'decline') { if (await this.toasts.run(() => this.api.post(`/api/invites/${i.id}/${what}`), what === 'accept' ? 'Ya haces parte. Cambia de espacio en el menú.' : 'Invitación rechazada')) { void this.mine.reload(); await this.session.refreshHouseholds(); } }
  async pay() {
    const v = this.settle.getRawValue();
    if (!v.fromUserId || !v.toUserId || v.fromUserId === v.toUserId || !v.amount) { this.toasts.show('Elige dos personas distintas y escribe el valor', true); return; }
    if (await this.toasts.run(() => this.api.post('/settlements', v), 'Pago registrado')) { this.settle.reset(); void this.balances.reload(); }
  }
  async rename() { const name = this.names.value.rename!; if (await this.toasts.run(() => this.api.put('/api/households/' + this.session.household()!.id, { name }), 'Nombre actualizado')) await this.session.refreshHouseholds(); }
  async create() { const name = this.names.value.create!; if (await this.toasts.run(() => this.api.post('/api/households', { name }), 'Espacio creado. Cámbialo en el menú.')) { this.names.patchValue({ create: '' }); await this.session.refreshHouseholds(); } }
}

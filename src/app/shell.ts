import { Component, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Api } from './core/api';
import { DayPipe } from './core/format';
import { Notice } from './core/models';
import { Session } from './core/session';
import { Modal, Toasts } from './ui/ui';

@Component({
  selector: 'app-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Modal, DayPipe],
  template: `
    <a class="skip" href="#contenido" (click)="$event.preventDefault(); main.focus()">Ir al contenido</a>
    <div class="bar"><button type="button" class="btn small" (click)="open.set(!open())" [attr.aria-expanded]="open()" aria-controls="menu">Menú</button><a routerLink="/" class="brand"><img src="favicon.svg" alt="" width="28" height="28">FLUIA</a>
      <button type="button" class="btn small" (click)="showNotices()">Avisos{{ unread() ? ' (' + unread() + ')' : '' }}</button></div>
    <nav id="menu" [class.open]="open()" aria-label="Principal">
      <a routerLink="/" class="brand"><img src="favicon.svg" alt="" width="30" height="30">FLUIA</a>
      @if (session.households().length > 1) { <label class="home"><span class="sr">Hogar activo</span><select (change)="change($any($event.target).value)">@for (h of session.households(); track h.id) { <option [value]="h.id" [selected]="h.id === session.household()?.id">{{ h.name }}</option> }</select></label> }
      @else { <p class="home small muted">{{ session.household()?.name }}</p> }
      @for (g of groups; track g.name) { <div class="group"><p>{{ g.name }}</p>@for (l of g.links; track l.path) { <a [routerLink]="l.path" routerLinkActive="on" [routerLinkActiveOptions]="{ exact: l.path === '/' }" ariaCurrentWhenActive="page">{{ l.label }}</a> }</div> }
      <div class="foot"><button type="button" class="link desk" (click)="showNotices()">Avisos{{ unread() ? ' (' + unread() + ')' : '' }}</button><button type="button" class="link" (click)="logout()">Cerrar sesión</button></div>
    </nav>
    <main id="contenido" tabindex="-1" #main>
      @if (!session.canEdit()) { <p class="note warn role">Tienes acceso de solo consulta en este hogar.</p> }
      <router-outlet />
    </main>
    @if (panel()) { <app-modal heading="Avisos" (closed)="panel.set(false)">
      @if (notices().length === 0) { <p class="muted">No tienes avisos. Aquí verás vencimientos, presupuestos excedidos y alertas de liquidez.</p> }
      <ul class="rows">@for (n of notices(); track n.id) { <li><div><strong>{{ n.title }}</strong><p class="small muted">{{ n.body }} {{ n.createdAt | day }}</p></div>
        @if (n.severity !== 'INFO') { <span class="tag" [class.bad]="n.severity === 'DANGER'" [class.warn]="n.severity === 'WARNING'">{{ n.severity === 'DANGER' ? 'Urgente' : 'Atención' }}</span> }</li> }</ul>
    </app-modal> }`,
  styles: `
    :host{display:grid;grid-template-columns:232px minmax(0,1fr);min-height:100dvh}
    nav{position:sticky;top:0;height:100dvh;overflow-y:auto;padding:1.25rem .9rem;background:var(--surface);border-right:1px solid var(--line);display:flex;flex-direction:column;gap:1rem}
    .brand{display:flex;align-items:center;gap:.6rem;font-weight:750;letter-spacing:.06em;color:var(--ink);text-decoration:none;font-size:1.1rem;padding:0 .4rem} .home{padding:0 .4rem}
    .group{display:grid;gap:1px} .group p{font-size:.78rem;color:var(--muted);padding:.2rem .65rem;font-weight:600} .group a{color:var(--ink);text-decoration:none;padding:.42rem .65rem;border-radius:8px;font-weight:500;font-size:.95rem}
    .group a:hover{background:var(--sunken)} .group a.on{background:var(--brand-soft);font-weight:650} .foot{margin-top:auto;display:grid;padding:0 .4rem}
    main{padding:1.75rem clamp(1rem,3vw,2.5rem) 4rem;max-width:1240px;width:100%;min-width:0;outline:none} .bar{display:none} .role{margin-bottom:1rem}
    .skip{position:absolute;left:-999px} .skip:focus{left:1rem;top:1rem;z-index:20;background:var(--surface);padding:.5rem 1rem}
    @media (max-width:860px){:host{display:block} .bar{position:sticky;top:0;z-index:10;display:flex;justify-content:space-between;align-items:center;padding:.6rem 1rem;background:var(--surface);border-bottom:1px solid var(--line)}
      nav{display:none;position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)} nav.open{display:flex} nav>.brand,.desk{display:none} .group{grid-template-columns:1fr 1fr} .group p{grid-column:1/-1} .group a{padding:.65rem} main{padding-top:1.1rem}}`,
})
export class Shell {
  readonly session = inject(Session);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toasts = inject(Toasts);
  readonly open = signal(false);
  readonly panel = signal(false);
  readonly notices = signal<Notice[]>([]);
  readonly unread = computed(() => this.notices().filter(n => !n.readAt).length);
  readonly groups = [
    { name: 'Día a día', links: [{ path: '/', label: 'Resumen' }, { path: '/movimientos', label: 'Movimientos' }, { path: '/recurrentes', label: 'Recurrentes' }] },
    { name: 'Lo que tienes y debes', links: [{ path: '/cuentas', label: 'Cuentas' }, { path: '/tarjetas', label: 'Tarjetas' }, { path: '/creditos', label: 'Créditos' }, { path: '/patrimonio', label: 'Patrimonio' }] },
    { name: 'Planear', links: [{ path: '/presupuesto', label: 'Presupuesto' }, { path: '/metas', label: 'Bolsillos y metas' }, { path: '/flujo', label: 'Flujo de caja' }, { path: '/simuladores', label: 'Simuladores' }] },
    { name: 'Administrar', links: [{ path: '/reportes', label: 'Reportes' }, { path: '/importar', label: 'Importar' }, { path: '/entidades', label: 'Entidades' }, { path: '/hogar', label: 'Hogar' }, { path: '/ajustes', label: 'Ajustes' }] },
  ];

  constructor() {
    this.router.events.subscribe(e => { if (e instanceof NavigationEnd) this.open.set(false); });
    void this.refresh();
  }
  private async refresh() { try { this.notices.set(await this.api.post<Notice[]>('/notifications/refresh')); } catch { /* los avisos no deben impedir usar la aplicación */ } }
  async showNotices() { await this.refresh(); this.panel.set(true); if (this.unread()) await this.toasts.run(() => this.api.post('/notifications/read')); }
  /** Recarga para que ninguna pantalla conserve datos del hogar anterior. */
  change(id: string) { this.session.select(id); location.assign('/'); }
  async logout() { if (await this.toasts.run(() => this.session.logout())) void this.router.navigateByUrl('/entrar'); }
}

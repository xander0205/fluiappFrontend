import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { errorText } from '../core/api';
import { Session } from '../core/session';

type Mode = 'login' | 'register' | 'forgot' | 'reset';

@Component({
  selector: 'app-auth',
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <section class="intro"><p class="brand"><img src="favicon.svg" alt="" width="36" height="36">FLUIA</p><div><h1>Tus finanzas, en equilibrio.</h1><p>Organiza tu dinero. Planifica tus metas. Decide con claridad.</p></div>
      <svg viewBox="0 0 400 120" aria-hidden="true"><path d="M0 45c50-45 90-45 133 0s90 45 134 0 90-45 133 0" /><path class="b" d="M0 85c50-45 90-45 133 0s90 45 134 0 90-45 133 0" /></svg></section>
    <main><form [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <h2>{{ heading() }}</h2>
      @if (done(); as d) { <p class="note" role="status">{{ d }}</p> }
      @if (error(); as e) { <p class="note bad" role="alert">{{ e }}</p> }
      @if (mode() === 'register') { <label class="field">Nombre<input formControlName="fullName" autocomplete="name"></label> }
      @if (mode() !== 'reset') { <label class="field">Correo<input type="email" formControlName="email" autocomplete="username"></label> }
      @if (mode() !== 'forgot') { <label class="field">Contraseña<input type="password" formControlName="password" [autocomplete]="mode() === 'login' ? 'current-password' : 'new-password'">@if (mode() !== 'login') { <em>Mínimo 10 caracteres</em> }</label> }
      @if (mode() === 'register') { <label class="check"><input type="checkbox" formControlName="acceptPrivacy"><span>Autorizo que esta instalación de FLUIA guarde mis datos personales y financieros para mostrarme mis finanzas. Puedo pedir su corrección o eliminación a quien la administra.</span></label> }
      <button class="btn primary" [disabled]="busy()">{{ action() }}</button>
      <p class="small">@switch (mode()) {
        @case ('login') { <a routerLink="/recuperar">Olvidé mi contraseña</a> · <a routerLink="/crear-cuenta">Crear cuenta</a> }
        @default { <a routerLink="/entrar">Volver a entrar</a> } }</p>
    </form></main>`,
  styles: `:host{display:grid;grid-template-columns:1.1fr 1fr;min-height:100dvh} .intro{background:#0f5e59;color:#fff;padding:clamp(1.5rem,5vw,4rem);display:flex;flex-direction:column;justify-content:space-between;gap:2rem;overflow:hidden}
    .intro h1{font-size:clamp(1.9rem,4.2vw,3.2rem);max-width:12ch;margin-bottom:.75rem} .intro div p{font-size:1.1rem;opacity:.9} .brand{display:flex;align-items:center;gap:.7rem;font-weight:750;letter-spacing:.06em;font-size:1.3rem}
    svg path{fill:none;stroke:#ffffffb0;stroke-width:5;stroke-linecap:round} svg .b{stroke:#f0a25f} main{display:grid;place-items:center;padding:2rem 1.25rem;background:var(--surface)} form{display:grid;gap:1rem;width:min(380px,100%)} form h2{font-size:1.4rem}
    @media (max-width:800px){:host{grid-template-columns:1fr;grid-template-rows:auto 1fr} .intro{padding:1.5rem;gap:1rem} .intro svg{display:none}}`,
})
export class AuthPage {
  private readonly session = inject(Session);
  private readonly router = inject(Router);
  readonly mode = input.required<Mode>();
  readonly error = signal<string | null>(null);
  readonly done = signal<string | null>(null);
  readonly busy = signal(false);
  readonly heading = computed(() => ({ login: 'Entra a tu cuenta', register: 'Crea tu cuenta', forgot: 'Recupera tu contraseña', reset: 'Crea una contraseña nueva' })[this.mode()]);
  readonly action = computed(() => ({ login: 'Entrar', register: 'Crear cuenta', forgot: 'Enviar enlace', reset: 'Guardar contraseña' })[this.mode()]);
  readonly form = new FormGroup({
    fullName: new FormControl('', { nonNullable: true }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.email] }),
    password: new FormControl('', { nonNullable: true }),
    acceptPrivacy: new FormControl(false, { nonNullable: true }),
  });

  private problem(): string | null {
    const v = this.form.getRawValue(), m = this.mode();
    if (m === 'register' && !v.fullName.trim()) return 'Escribe tu nombre';
    if (m !== 'reset' && (!v.email || this.form.controls.email.invalid)) return 'Escribe un correo válido';
    if (m === 'login' && !v.password) return 'Escribe tu contraseña';
    if ((m === 'register' || m === 'reset') && v.password.length < 10) return 'La contraseña debe tener al menos 10 caracteres';
    if (m === 'register' && !v.acceptPrivacy) return 'Para crear la cuenta debes autorizar el tratamiento de tus datos';
    return null;
  }

  async submit(): Promise<void> {
    this.error.set(this.problem());
    this.done.set(null);
    if (this.error() || this.busy()) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    try {
      switch (this.mode()) {
        case 'login': await this.session.enter('login', { email: v.email, password: v.password }); await this.router.navigateByUrl('/'); break;
        case 'register': await this.session.enter('register', v); await this.router.navigateByUrl('/'); break;
        case 'forgot': await this.session.send('forgot', { email: v.email }); this.done.set('Si el correo tiene una cuenta, recibirás un enlace que vence en 30 minutos.'); break;
        case 'reset': {
          const token = new URLSearchParams(location.hash.slice(1)).get('token');
          if (!token) { this.error.set('El enlace está incompleto. Pide uno nuevo.'); break; }
          await this.session.send('reset', { token, password: v.password });
          this.done.set('Tu contraseña cambió. Ya puedes entrar.');
        }
      }
    } catch (e) { this.error.set(errorText(e)); } finally { this.busy.set(false); }
  }
}

import { HttpClient, HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, firstValueFrom, throwError } from 'rxjs';
import { Household, Me } from './models';

const KEY = 'fluia.household';

@Injectable({ providedIn: 'root' })
export class Session {
  private readonly http = inject(HttpClient);
  readonly me = signal<Me | null>(null);
  readonly households = signal<Household[]>([]);
  private readonly selected = signal(localStorage.getItem(KEY));
  readonly household = computed(() => this.households().find(h => h.id === this.selected()) ?? this.households()[0] ?? null);
  readonly canEdit = computed(() => this.household()?.role !== 'VIEWER');
  readonly isAdmin = computed(() => ['OWNER', 'ADMIN'].includes(this.household()?.role ?? ''));

  async load(): Promise<boolean> {
    if (this.me()) return true;
    try {
      const me = await firstValueFrom(this.http.get<Me>('/api/auth/me'));
      await this.refreshHouseholds();
      this.me.set(me);
      return true;
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 401) return false;
      throw e;
    }
  }
  async refreshHouseholds(): Promise<void> { this.households.set(await firstValueFrom(this.http.get<Household[]>('/api/households'))); }
  select(id: string): void { localStorage.setItem(KEY, id); this.selected.set(id); }

  /** El servidor entrega la cookie XSRF en la primera respuesta; sin ella un POST se rechaza. */
  private async csrf() { await firstValueFrom(this.http.get('/api/auth/csrf')); }
  async enter(path: 'login' | 'register', body: unknown): Promise<void> { await this.csrf(); await firstValueFrom(this.http.post(`/api/auth/${path}`, body)); await this.load(); }
  async send(path: 'forgot' | 'reset', body: unknown): Promise<void> { await this.csrf(); await firstValueFrom(this.http.post(`/api/auth/${path}`, body)); }
  async logout(): Promise<void> { await firstValueFrom(this.http.post('/api/auth/logout', null)); this.clear(); }
  clear(): void { this.me.set(null); this.households.set([]); }
}

export const requireSession: CanActivateFn = async () => { const router = inject(Router); return (await inject(Session).load()) || router.parseUrl('/entrar'); };

/** Si la sesión vence durante el uso, vuelve a la entrada. */
export const expiredSession: HttpInterceptorFn = (req, next) => {
  const session = inject(Session), router = inject(Router);
  return next(req).pipe(catchError(e => {
    if (e.status === 401 && session.me()) { session.clear(); void router.navigateByUrl('/entrar'); }
    return throwError(() => e);
  }));
};

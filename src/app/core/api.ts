import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Session } from './session';

export type Query = Record<string, string | number | boolean | null | undefined>;

/** Mensaje que se le puede mostrar a la persona. */
export function errorText(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 0) return 'No hay conexión con FLUIA. Revisa que esté en ejecución.';
    const fields = e.error?.fields as Record<string, string> | undefined;
    if (fields) return Object.values(fields).filter(Boolean).join('. ') || 'Revisa los datos del formulario';
    if (typeof e.error?.detail === 'string') return e.error.detail;
    if (e.status === 413) return 'El archivo supera el tamaño permitido (5 MB)';
  }
  return 'No pudimos completar la acción. Intenta de nuevo.';
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly http = inject(HttpClient);
  private readonly session = inject(Session);

  /** Las rutas que no empiezan por /api son relativas al hogar activo. */
  url(path: string): string { return path.startsWith('/api') ? path : `/api/households/${this.session.household()!.id}${path}`; }

  private params(q?: Query): Record<string, string | number | boolean> {
    return Object.fromEntries(Object.entries(q ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '')) as Record<string, string | number | boolean>;
  }
  get<T>(path: string, query?: Query) { return firstValueFrom(this.http.get<T>(this.url(path), { params: this.params(query) })); }
  post<T>(path: string, body: unknown = null, headers: Record<string, string> = {}) { return firstValueFrom(this.http.post<T>(this.url(path), body, { headers })); }
  put<T>(path: string, body: unknown) { return firstValueFrom(this.http.put<T>(this.url(path), body)); }
  delete(path: string) { return firstValueFrom(this.http.delete(this.url(path))); }
  upload<T>(path: string, file: File) { const data = new FormData(); data.append('file', file); return this.post<T>(path, data); }
}

/** Estado de una consulta: datos, carga y error. */
export class Loader<T> {
  readonly data = signal<T | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(false);
  private turn = 0;
  constructor(private readonly fetch: () => Promise<T>, start = true) { if (start) void this.reload(); }
  async reload(): Promise<void> {
    const turn = ++this.turn;
    this.loading.set(true);
    try { const value = await this.fetch(); if (turn === this.turn) { this.data.set(value); this.error.set(null); } }
    catch (e) { if (turn === this.turn) this.error.set(errorText(e)); }
    finally { if (turn === this.turn) this.loading.set(false); }
  }
}

export function newKey(): string { return Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join(''); }

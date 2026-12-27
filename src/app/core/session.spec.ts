import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { Api, Loader } from './api';
import { Household } from './models';
import { Session, expiredSession, requireSession } from './session';

const ME = { id: 'u1', email: 'demo@fluia.test', fullName: 'Demo', currency: 'COP', locale: 'es-CO', timeZone: 'America/Bogota', mfaEnabled: false };
const home = (id: string, role: string) => ({ id, name: id, role }) as Household;

describe('sesión y acceso a datos', () => {
  let http: HttpTestingController, session: Session, api: Api;
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: 'entrar', children: [] }]), provideHttpClient(withInterceptors([expiredSession])), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController); session = TestBed.inject(Session); api = TestBed.inject(Api);
  });
  afterEach(() => http.verify());
  const guard = () => TestBed.runInInjectionContext(() => requireSession({} as never, {} as never)) as Promise<boolean | UrlTree>;

  it('la guarda envía a la entrada si no hay sesión', async () => {
    const result = guard();
    http.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'No autorizado' });
    expect(String(await result)).toBe('/entrar');
  });
  it('la guarda deja pasar con sesión y carga los hogares', async () => {
    const result = guard();
    http.expectOne('/api/auth/me').flush(ME);
    await Promise.resolve(); await new Promise(r => setTimeout(r));
    http.expectOne('/api/households').flush([home('a', 'OWNER')]);
    expect(await result).toBe(true);
    expect(session.household()?.id).toBe('a');
  });
  it('consulta dentro del hogar elegido y omite filtros vacíos', async () => {
    session.households.set([home('a', 'OWNER'), home('b', 'VIEWER')]);
    session.select('b');
    expect(session.canEdit()).toBe(false);
    const result = api.get('/transactions', { q: '', page: 0, type: null });
    http.expectOne('/api/households/b/transactions?page=0').flush([]);
    expect(await result).toEqual([]);
  });
  it('una sesión vencida vuelve a la entrada', async () => {
    session.me.set(ME); session.households.set([home('a', 'OWNER')]);
    const go = vi.spyOn(TestBed.inject(Router), 'navigateByUrl');
    const result = api.get('/accounts');
    http.expectOne('/api/households/a/accounts').flush(null, { status: 401, statusText: 'No autorizado' });
    await expect(result).rejects.toBeTruthy();
    expect(session.me()).toBeNull();
    expect(go).toHaveBeenCalledWith('/entrar');
  });
  it('muestra el mensaje del servidor y se recupera al reintentar', async () => {
    session.households.set([home('a', 'OWNER')]);
    const loader = new Loader(() => api.get<number[]>('/accounts'), false);
    let run = loader.reload();
    http.expectOne('/api/households/a/accounts').flush({ detail: 'La cuenta no existe' }, { status: 404, statusText: 'No' });
    await run;
    expect(loader.error()).toBe('La cuenta no existe');
    run = loader.reload();
    http.expectOne('/api/households/a/accounts').flush([1]);
    await run;
    expect(loader.error()).toBeNull();
    expect(loader.data()).toEqual([1]);
  });
  it('ignora una respuesta vieja que llega después de la nueva', async () => {
    const waiting: ((v: string) => void)[] = [];
    const loader = new Loader(() => new Promise<string>(r => waiting.push(r)), false);
    const first = loader.reload(), second = loader.reload();
    waiting[1]('nueva'); await second; waiting[0]('vieja'); await first;
    expect(loader.data()).toBe('nueva');
  });
});

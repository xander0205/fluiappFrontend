import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Api } from '../core/api';
import { Category, Household } from '../core/models';
import { Session } from '../core/session';
import { Toasts } from '../ui/ui';
import { AccountsPage } from './accounts';
import { SimulatorsPage, TOOLS } from './simulators';
import { TxnForm, categoryOptions } from './txn-form';

const account = (id: string, type: string, more = {}) => ({ id, name: id, type, balance: 100, available: 100, reserved: 0, debt: 0, archived: false, card: null, loan: null, ...more });
const ACCOUNTS = [account('banco', 'BANK'), account('visa', 'CREDIT_CARD'), account('hipoteca', 'LOAN', { debt: 1000 })];
const CATEGORIES = [{ id: 'c1', parentId: null, kind: 'EXPENSE', name: 'Hogar', systemCode: null, archived: false }, { id: 'c2', parentId: 'c1', kind: 'EXPENSE', name: 'Arriendo', systemCode: null, archived: false }, { id: 'c3', parentId: null, kind: 'INCOME', name: 'Salario', systemCode: null, archived: false }] as Category[];
const PEOPLE = [{ userId: 'u1', fullName: 'Ana' }, { userId: 'u2', fullName: 'Luis' }, { userId: 'u3', fullName: 'Eva' }];

describe('pantallas', () => {
  const post = vi.fn();
  beforeEach(() => {
    post.mockReset().mockResolvedValue({ id: 't1', gmf: 0, warnings: [] });
    const get = async (path: string) => path === '/accounts' ? ACCOUNTS : path === '/categories' ? CATEGORIES : path === '/members' ? PEOPLE : [];
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: Api, useValue: { get, post, url: (p: string) => p } }] });
    TestBed.inject(Session).households.set([{ id: 'h', name: 'Casa', role: 'OWNER' } as Household]);
  });
  const render = async <T>(type: Type<T>, inputs: Record<string, unknown> = {}) => {
    const f = TestBed.createComponent(type);
    for (const [k, v] of Object.entries(inputs)) f.componentRef.setInput(k, v);
    await f.whenStable(); await f.whenStable();
    return f;
  };

  it('no envía un movimiento incompleto', async () => {
    const f = await render(TxnForm);
    await f.componentInstance.save();
    expect(f.componentInstance.error()).toContain('mayor que cero');
    expect(post).not.toHaveBeenCalled();
  });
  it('reparte un gasto compartido sin perder centavos y con clave de idempotencia', async () => {
    const f = await render(TxnForm);
    f.componentInstance.form.patchValue({ amount: 100, description: 'Mercado', fromAccountId: 'banco', categoryId: 'c2', split: true });
    await f.componentInstance.save();
    const [path, body, headers] = post.mock.calls[0];
    expect(path).toBe('/transactions');
    expect(body.shares.map((s: { amount: number }) => s.amount)).toEqual([33.34, 33.33, 33.33]);
    expect(headers['Idempotency-Key']).toHaveLength(32);
  });
  it('una transferencia no lleva categoría', async () => {
    const f = await render(TxnForm);
    f.componentInstance.setType('TRANSFER');
    f.componentInstance.form.patchValue({ amount: 10, description: 'Paso', fromAccountId: 'banco', toAccountId: 'banco', categoryId: 'c2' });
    await f.componentInstance.save();
    expect(post.mock.calls[0][1]).toMatchObject({ type: 'TRANSFER', categoryId: null });
  });
  it('las subcategorías muestran su grupo', () => expect(categoryOptions(CATEGORIES, 'EXPENSE').map(c => c.label).join('|')).toMatch(/Hogar.*Arriendo/));
  it.each([['money', 'banco'], ['card', 'visa'], ['loan', 'hipoteca']])('la vista %s solo lista lo suyo', async (kind, name) => {
    const f = await render(AccountsPage, { kind });
    expect(f.componentInstance.list().map(a => a.id)).toEqual([name]);
    expect(f.nativeElement.textContent).toContain(name);
  });
  it('el simulador avisa qué dato falta', async () => {
    const f = await render(SimulatorsPage), show = vi.spyOn(TestBed.inject(Toasts), 'show');
    await f.componentInstance.run();
    expect(show).toHaveBeenCalledWith('Falta el dato «Saldo de la deuda»', true);
    expect(post).not.toHaveBeenCalled();
  });
  it.each(TOOLS.map(t => t.id))('el simulador %s dibuja sus campos', async id => {
    const f = await render(SimulatorsPage);
    f.componentInstance.choose(id);
    await f.whenStable();
    expect(f.nativeElement.querySelectorAll('form input, form select').length).toBeGreaterThanOrEqual(TOOLS.find(t => t.id === id)!.fields.length);
  });
});

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Confirm, MoneyInput } from './ui';

@Component({ imports: [ReactiveFormsModule, MoneyInput], template: `<input appMoney [formControl]="c">` })
class Host { c = new FormControl<number | null>(null); }

describe('campo de dinero', () => {
  const setup = async () => { const f = TestBed.createComponent(Host); await f.whenStable(); return { host: f.componentInstance, el: f.nativeElement.querySelector('input') as HTMLInputElement }; };
  const type = (el: HTMLInputElement, text: string) => { el.value = text; el.setSelectionRange(text.length, text.length); el.dispatchEvent(new Event('input')); };
  it('agrupa miles y entrega un número', async () => {
    const { host, el } = await setup();
    type(el, '1500000,5');
    expect(el.value).toBe('1.500.000,5');
    expect(host.c.value).toBe(1500000.5);
  });
  it('borrar un dígito no convierte los miles en decimales', async () => {
    const { host, el } = await setup();
    type(el, '12.34');
    expect(host.c.value).toBe(1234);
    expect(el.value).toBe('1.234');
  });
  it('un texto inválido queda como vacío', async () => { const { host, el } = await setup(); type(el, 'mil'); expect(host.c.value).toBeNull(); });
  it('muestra el valor del formulario', async () => { const { host, el } = await setup(); host.c.setValue(98765.4); expect(el.value).toBe('98.765,4'); });
});

describe('confirmación', () => {
  it('solo actúa con la segunda pulsación', async () => {
    const f = TestBed.createComponent(Confirm), done = vi.fn();
    f.componentInstance.confirmed.subscribe(done);
    await f.whenStable();
    f.nativeElement.querySelector('button').click();
    await f.whenStable();
    expect(done).not.toHaveBeenCalled();
    f.nativeElement.querySelector('.danger').click();
    expect(done).toHaveBeenCalledOnce();
  });
});

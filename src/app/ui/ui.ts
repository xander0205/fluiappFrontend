import { Component, DestroyRef, Directive, ElementRef, Injectable, booleanAttribute, effect, forwardRef, inject, input, output, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { errorText } from '../core/api';
import { PASTED, formatPlain, parseMoney } from '../core/format';

@Injectable({ providedIn: 'root' })
export class Toasts {
  readonly items = signal<{ id: number; text: string; bad: boolean }[]>([]);
  private next = 0;
  show(text: string, bad = false): void {
    const id = this.next++;
    this.items.update(l => [...l.slice(-2), { id, text, bad }]);
    setTimeout(() => this.close(id), bad ? 9000 : 5000);
  }
  close(id: number): void { this.items.update(l => l.filter(t => t.id !== id)); }
  /** Ejecuta una acción, avisa el resultado y responde si salió bien. */
  async run(action: () => Promise<unknown>, done?: string): Promise<boolean> {
    try { await action(); if (done) this.show(done); return true; } catch (e) { this.show(errorText(e), true); return false; }
  }
}

@Component({
  selector: 'app-toasts',
  template: `<div class="box" role="status" aria-live="polite">@for (t of toasts.items(); track t.id) {
    <div class="toast" [class.isbad]="t.bad"><span>{{ t.text }}</span><button type="button" (click)="toasts.close(t.id)" aria-label="Cerrar aviso">×</button></div> }</div>`,
  styles: `.box{position:fixed;z-index:60;right:1rem;bottom:1rem;left:1rem;display:grid;gap:.5rem;justify-items:end;pointer-events:none}
    .toast{pointer-events:auto;display:flex;gap:1rem;align-items:start;max-width:440px;padding:.75rem 1rem;border-radius:10px;background:light-dark(#13302d,#e4efec);color:light-dark(#fff,#0d1615);box-shadow:0 8px 24px #0003}
    .isbad{background:#8f1d17;color:#fff} button{border:0;background:none;color:inherit;font-size:1.2rem;line-height:1;cursor:pointer}`,
})
export class ToastsView { readonly toasts = inject(Toasts); }

/** Ventana sobre <dialog>: el navegador se encarga del foco y de la tecla Escape. */
@Component({
  selector: 'app-modal',
  template: `<dialog #d (close)="closed.emit()" (cancel)="closed.emit()" [attr.aria-label]="heading()">
    <header><h2>{{ heading() }}</h2><button type="button" class="x" (click)="d.close()" aria-label="Cerrar">×</button></header><div class="body"><ng-content /></div></dialog>`,
  styles: `dialog{width:min(720px,calc(100vw - 1.5rem));max-height:calc(100dvh - 2rem);border:1px solid var(--line);border-radius:14px;padding:0;background:var(--surface);color:var(--ink);overflow:auto}
    dialog::backdrop{background:#07201dA6} header{position:sticky;top:0;z-index:1;display:flex;justify-content:space-between;align-items:center;padding:1rem 1.25rem;background:var(--surface);border-bottom:1px solid var(--line)}
    .body{padding:1.25rem;display:grid;gap:1rem} .x{border:0;background:none;font-size:1.6rem;line-height:1;cursor:pointer;min-width:36px;min-height:36px}`,
})
export class Modal {
  readonly heading = input.required<string>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('d');
  constructor() { effect(() => { const el = this.dialog().nativeElement; if (!el.open) el.showModal?.(); }); }
}

/** Campo de dinero con separadores colombianos. El valor del formulario siempre es un número o null. */
@Directive({
  selector: 'input[appMoney]',
  host: { inputmode: 'decimal', autocomplete: 'off', '(input)': 'typed()', '(blur)': 'left()' },
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => MoneyInput), multi: true }],
})
export class MoneyInput implements ControlValueAccessor {
  private readonly el = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;
  private change: (v: number | null) => void = () => {};
  private touch: () => void = () => {};
  private readonly toasts = inject(Toasts);
  constructor() {
    // Un valor ilegible nunca se guarda como si estuviera vacío: se detiene el envío y se señala el campo.
    const check = (e: Event) => {
      if (e.target !== this.el.form || !this.el.value.trim() || parseMoney(this.el.value) !== null) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const box = this.el.closest('details');
      if (box) box.open = true;
      this.el.focus();
      this.toasts.show(`«${this.el.value}» no es un valor válido. Escríbelo así: 1.234.567,89`, true);
    };
    document.addEventListener('submit', check, true);
    inject(DestroyRef).onDestroy(() => document.removeEventListener('submit', check, true));
  }
  typed(): void {
    const before = this.el.value, right = before.length - (this.el.selectionStart ?? before.length);
    this.change(parseMoney(before));
    // Agrupa miles mientras se escribe, sin tocar los decimales en curso ni mover el cursor.
    const m = /^(-?)([\d.]+)(,\d*)?$/.exec(before);
    if (m && !PASTED.test(before)) {
      this.el.value = m[1] + m[2].replace(/\D/g, '').replace(/\B(?=(\d{3})+$)/g, '.') + (m[3] ?? '');
      const at = Math.max(0, this.el.value.length - right);
      this.el.setSelectionRange(at, at);
    }
  }
  left(): void { const v = parseMoney(this.el.value); if (v !== null) this.el.value = formatPlain(v); this.touch(); }
  writeValue(v: number | null): void { this.el.value = v == null ? '' : formatPlain(v); }
  registerOnChange(fn: (v: number | null) => void): void { this.change = fn; }
  registerOnTouched(fn: () => void): void { this.touch = fn; }
  setDisabledState(d: boolean): void { this.el.disabled = d; }
}

/** Botón que pide una segunda pulsación para acciones sensibles. */
@Component({
  selector: 'app-confirm',
  template: `@if (armed()) { <span class="ask"><span class="small">{{ question() }}</span><button type="button" class="btn small danger" (click)="armed.set(false); confirmed.emit()">Sí, {{ label().toLowerCase() }}</button>
    <button type="button" class="btn small" (click)="armed.set(false)">No</button></span> } @else { <button type="button" class="btn small danger" [disabled]="disabled()" (click)="armed.set(true)">{{ label() }}</button> }`,
  styles: `.ask{display:inline-flex;flex-wrap:wrap;gap:.4rem;align-items:center}`,
})
export class Confirm {
  readonly label = input('Eliminar');
  readonly question = input('¿Seguro?');
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly confirmed = output<void>();
  readonly armed = signal(false);
}

@Component({
  selector: 'app-state',
  template: `@if (error()) { <div class="note bad" role="alert">{{ error() }} <button type="button" class="link" (click)="retry.emit()">Reintentar</button></div> }
    @else if (loading()) { <p class="muted" role="status">Cargando…</p> }`,
})
export class LoadState { readonly error = input<string | null>(null); readonly loading = input(false); readonly retry = output<void>(); }

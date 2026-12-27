import { Component, DestroyRef, Directive, ElementRef, computed, inject, input, signal } from '@angular/core';
import { formatCompact, formatDay, formatMoney, formatMonth, parseDay } from '../core/format';
import { CategoryTotal, MonthFlow } from '../core/models';

/** Divide el rango en pasos redondos que siempre incluyen el cero. */
export function ticks(min: number, max: number, count = 4): number[] {
  const lo = Math.min(0, min), hi = Math.max(0, max), raw = (hi - lo || 1) / count, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(f => f * power).find(s => s >= raw)!;
  const result: number[] = [];
  for (let i = Math.floor(lo / step + 1e-9); i * step < hi + step * 0.999; i++) result.push(i * step);
  return result;
}

const H = 230, L = 62, B = 26, T = 10;

/** El dibujo mide lo mismo que su espacio: así el texto conserva su tamaño en el celular. */
@Directive()
abstract class Sized {
  readonly w = signal(640);
  constructor() {
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(([e]) => { const w = Math.round(e.contentRect.width); if (w > 0) this.w.set(w); });
    watch.observe(inject<ElementRef<HTMLElement>>(ElementRef).nativeElement);
    inject(DestroyRef).onDestroy(() => watch.disconnect());
  }
}

@Component({
  selector: 'app-flow-bars',
  template: `<div class="legend"><span><i class="in"></i>Ingresos</span><span><i class="out"></i>Gastos</span></div>
    <div class="plot"><svg height="${H}" [attr.viewBox]="'0 0 ' + w() + ' ${H}'" role="img" [attr.aria-label]="summary()">
      @for (t of axis(); track t.v) { <line x1="${L}" [attr.x2]="w()" [attr.y1]="t.y" [attr.y2]="t.y" class="gridline" /><text x="${L - 8}" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text> }
      @for (b of bars(); track b.month) { <g (pointerenter)="at.set(b.i)" (pointerleave)="at.set(null)"><rect [attr.x]="b.x" y="${T}" [attr.width]="b.w" height="${H - T - B}" [class.hot]="at() === b.i" class="hit" />
        <path [attr.d]="b.inPath" class="in" /><path [attr.d]="b.outPath" class="out" /><text [attr.x]="b.x + b.w / 2" y="${H - 6}" text-anchor="middle">{{ b.label }}</text></g> }
    </svg>
    @if (tip(); as t) { <div class="tip" [style.left.%]="t.left"><strong>{{ t.title }}</strong><span>Ingresos {{ t.income }}</span><span>Gastos {{ t.expense }}</span><span>Balance {{ t.balance }}</span></div> }</div>`,
  styleUrl: './charts.css',
})
export class FlowBars extends Sized {
  readonly rows = input.required<MonthFlow[]>();
  readonly at = signal<number | null>(null);
  private readonly scale = computed(() => ticks(0, Math.max(...this.rows().flatMap(r => [r.income, r.expense]), 1)));
  private y(v: number): number { return H - B - (v / this.scale().at(-1)!) * (H - B - T); }
  readonly axis = computed(() => this.scale().map(v => ({ v, y: this.y(v), label: formatCompact(v) })));
  readonly bars = computed(() => {
    const slot = (this.w() - L) / this.rows().length, w = Math.min(24, slot * 0.32);
    return this.rows().map((r, i) => { const x = L + i * slot, mid = x + slot / 2; return { i, month: r.month, x, w: slot, label: formatMonth(r.month, 'short'), inPath: this.bar(mid - w - 1, w, r.income), outPath: this.bar(mid + 1, w, r.expense) }; });
  });
  /** Barra anclada a la base con las esquinas superiores redondeadas. */
  private bar(x: number, w: number, v: number): string { const y = this.y(v), base = H - B, r = Math.min(4, base - y); return v <= 0 ? '' : `M${x},${base}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${base}Z`; }
  readonly tip = computed(() => { const i = this.at(); if (i === null) return null; const r = this.rows()[i], b = this.bars()[i]; return { left: Math.min(82, Math.max(14, ((b.x + b.w / 2) / this.w()) * 100)), title: formatMonth(r.month), income: formatMoney(r.income), expense: formatMoney(r.expense), balance: formatMoney(r.balance) }; });
  readonly summary = computed(() => 'Ingresos y gastos por mes. ' + this.rows().map(r => `${formatMonth(r.month)}: ingresos ${formatMoney(r.income)}, gastos ${formatMoney(r.expense)}`).join('. '));
}

export interface Point { date: string; value: number; label?: string }

@Component({
  selector: 'app-line',
  template: `<div class="plot"><svg height="${H}" [attr.viewBox]="'0 0 ' + w() + ' ${H}'" role="img" [attr.aria-label]="summary()" (pointermove)="move($event)" (pointerleave)="at.set(null)">
      @for (t of axis(); track t.v) { <line x1="${L}" [attr.x2]="w()" [attr.y1]="t.y" [attr.y2]="t.y" class="gridline" [class.zero]="t.v === 0" /><text x="${L - 8}" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text> }
      <path [attr.d]="path()" class="line" />
      @for (e of ends(); track $index) { <text [attr.x]="e.x" y="${H - 6}" [attr.text-anchor]="e.anchor">{{ e.label }}</text> }
      @if (hover(); as h) { <line [attr.x1]="h.x" [attr.x2]="h.x" y1="${T}" y2="${H - B}" class="cross" /><circle [attr.cx]="h.x" [attr.cy]="h.y" r="5" class="dot" /> }
    </svg>
    @if (hover(); as h) { <div class="tip" [style.left.%]="h.left"><strong>{{ h.title }}</strong><span>{{ h.value }}</span>@if (h.label) { <span>{{ h.label }}</span> }</div> }</div>`,
  styleUrl: './charts.css',
})
export class LineChart extends Sized {
  readonly points = input.required<Point[]>();
  readonly name = input('Evolución');
  /** El saldo cambia de golpe en cada evento; una línea inclinada sugeriría valores intermedios que no existen. */
  readonly step = input(false);
  readonly at = signal<number | null>(null);
  private readonly scale = computed(() => { const v = this.points().map(p => p.value); return ticks(Math.min(...v), Math.max(...v)); });
  private readonly spots = computed(() => {
    const p = this.points(), s = this.scale(), lo = s[0], hi = s.at(-1)!, t0 = +parseDay(p[0].date), t1 = +parseDay(p.at(-1)!.date);
    return p.map(q => ({ ...q, x: L + ((+parseDay(q.date) - t0) / (t1 - t0 || 1)) * (this.w() - L - 8), y: H - B - ((q.value - lo) / (hi - lo)) * (H - B - T) }));
  });
  readonly axis = computed(() => { const s = this.scale(), lo = s[0], hi = s.at(-1)!; return s.map(v => ({ v, y: H - B - ((v - lo) / (hi - lo)) * (H - B - T), label: formatCompact(v) })); });
  readonly path = computed(() => this.spots().map((p, i) => i === 0 ? `M${p.x},${p.y}` : this.step() ? `H${p.x}V${p.y}` : `L${p.x},${p.y}`).join(''));
  readonly ends = computed(() => { const s = this.spots(); return [{ x: L, anchor: 'start', label: formatDay(s[0].date) }, { x: this.w() - 4, anchor: 'end', label: formatDay(s.at(-1)!.date) }]; });
  readonly hover = computed(() => { const i = this.at(); const p = i === null ? null : this.spots()[i]; return p ? { x: p.x, y: p.y, left: Math.min(82, Math.max(16, (p.x / this.w()) * 100)), title: formatDay(p.date), value: formatMoney(p.value), label: p.label } : null; });
  move(e: PointerEvent): void {
    const box = (e.currentTarget as SVGElement).getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * this.w(), s = this.spots();
    let best = 0;
    s.forEach((p, i) => { if (Math.abs(p.x - x) <= Math.abs(s[best].x - x)) best = i; });
    this.at.set(best);
  }
  readonly summary = computed(() => { const p = this.points(); return `${this.name()}: de ${formatMoney(p[0].value)} el ${formatDay(p[0].date)} a ${formatMoney(p.at(-1)!.value)} el ${formatDay(p.at(-1)!.date)}. Mínimo ${formatMoney(Math.min(...p.map(q => q.value)))}.`; });
}

@Component({
  selector: 'app-category-bars',
  template: `<ul>@for (r of shown(); track r.category) { <li [title]="r.hint"><span class="name">{{ r.category }}</span><span class="value num">{{ r.text }}</span><span class="track"><i [style.width.%]="r.width"></i></span></li> }</ul>`,
  styles: `ul{list-style:none;margin:0;padding:0;display:grid;gap:.7rem} li{display:grid;grid-template-columns:1fr auto;gap:.15rem .75rem;font-size:.9rem} .name{overflow-wrap:anywhere} .value{font-weight:600}
    .track{grid-column:1/-1;height:10px} i{display:block;height:100%;min-width:2px;background:var(--expense);border-radius:0 4px 4px 0} :host(.incomes) i{background:var(--income)}`,
})
export class CategoryBars {
  readonly rows = input.required<CategoryTotal[]>();
  readonly limit = input(8);
  readonly shown = computed(() => {
    const all = this.rows().filter(r => r.amount > 0), top = all.slice(0, this.limit()), rest = all.slice(this.limit());
    const list = rest.length ? [...top, { category: `Otras ${rest.length} categorías`, amount: rest.reduce((s, r) => s + r.amount, 0), percent: rest.reduce((s, r) => s + (r.percent ?? 0), 0), previous: 0 }] : top;
    const max = Math.max(...list.map(r => r.amount), 1);
    return list.map(r => ({ category: r.category, width: (r.amount / max) * 100, text: formatMoney(r.amount), hint: `${r.category}: ${formatMoney(r.amount)}, ${(r.percent ?? 0).toFixed(1).replace('.', ',')} % del total` }));
  });
}

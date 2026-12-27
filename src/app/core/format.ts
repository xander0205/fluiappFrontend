import { Pipe, PipeTransform } from '@angular/core';

const money = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('es-CO', { notation: 'compact', maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

export const formatMoney = (v: number) => money.format(v);
export const formatCompact = (v: number) => (v < 0 ? '-$' : '$') + compact.format(Math.abs(v));
export const formatPlain = (v: number) => plain.format(v);

/** Las fechas del servidor son días sin hora: se leen por partes para que la zona horaria no las corra. */
export function parseDay(value: string): Date {
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d || 1);
}
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function formatDay(value: string): string { const d = parseDay(value); return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
export function formatMonth(value: string, style: 'short' | 'long' = 'long'): string {
  const text = parseDay(value).toLocaleDateString('es-CO', { month: style, year: style === 'long' ? 'numeric' : undefined });
  return text.charAt(0).toUpperCase() + text.slice(1);
}
const two = (n: number) => String(n).padStart(2, '0');
export const isoDay = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const today = () => isoDay(new Date());
export const thisMonth = () => today().slice(0, 7);
export function shiftMonth(month: string, by: number): string { const d = parseDay(month); return isoDay(new Date(d.getFullYear(), d.getMonth() + by, 1)).slice(0, 7); }
export function monthRange(month: string): { from: string; to: string } { const d = parseDay(month); return { from: month + '-01', to: isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0)) }; }

/**
 * Lee lo que la persona escribe. El punto separa miles y la coma, decimales (1.234.567,89).
 * También acepta un valor pegado sin miles, como 1234567.89. Devuelve null si no es un número.
 */
export const PASTED = /^-?\d{4,}\.\d{1,2}$/;
export function parseMoney(text: string): number | null {
  let s = text.replace(/[\s$]/g, '');
  if (!PASTED.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  return /^-?\d+(\.\d{0,2})?$/.test(s) ? Number(s) : null;
}

@Pipe({ name: 'money' }) export class MoneyPipe implements PipeTransform { transform(v: number | null | undefined): string { return v == null ? 'Sin dato' : formatMoney(v); } }
@Pipe({ name: 'day' }) export class DayPipe implements PipeTransform { transform(v: string | null | undefined): string { return v ? formatDay(v) : 'Sin fecha'; } }
@Pipe({ name: 'month' }) export class MonthPipe implements PipeTransform { transform(v: string | null | undefined, lower = false): string { const s = v ? formatMonth(v) : 'Sin fecha'; return lower ? s.toLowerCase() : s; } }
@Pipe({ name: 'pct' }) export class PctPipe implements PipeTransform { transform(v: number | null | undefined): string { return v == null ? 'Sin base' : formatPlain(v) + ' %'; } }
@Pipe({ name: 'label' }) export class LabelPipe implements PipeTransform { transform(v: string | null | undefined, map: Record<string, string>): string { return v ? map[v] ?? v : ''; } }

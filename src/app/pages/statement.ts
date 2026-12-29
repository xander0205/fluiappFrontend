import { formatDay, isoDay, parseDay, today } from '../core/format';

export interface StatementDraft { cutDate: string; periodStart: string; dueDate: string; total: number | null; minimum: number | null }
export interface FieldError { field: keyof StatementDraft; message: string }

const plus = (day: string, days: number) => { const d = parseDay(day); d.setDate(d.getDate() + days); return isoDay(d); };

/** Primera fecha límite después del corte, según el día habitual de pago. Vacía si falta un dato o la fecha está a medio escribir. */
export function dueAfter(cut: string, dueDay: number | null): string {
  if (!cut || cut < '2000' || !dueDay || dueDay < 1 || dueDay > 31) return '';
  const c = parseDay(cut);
  const on = (month: number) => isoDay(new Date(c.getFullYear(), month, Math.min(dueDay, new Date(c.getFullYear(), month + 1, 0).getDate())));
  const same = on(c.getMonth());
  return same > cut ? same : on(c.getMonth() + 1);
}

/** Las mismas reglas del servidor, para señalar el campo que hay que corregir. */
export function statementError(v: StatementDraft, dueDay: number | null): FieldError | null {
  if (v.cutDate > today()) return { field: 'cutDate', message: 'El corte todavía no ha pasado. Usa el del último extracto que recibiste.' };
  if (v.periodStart && (v.periodStart > v.cutDate || v.periodStart < plus(v.cutDate, -70))) return { field: 'periodStart', message: 'Debe ser antes del corte, hasta 70 días.' };
  if (v.dueDate <= v.cutDate || v.dueDate > plus(v.cutDate, 60)) {
    const expected = dueAfter(v.cutDate, dueDay);
    return { field: 'dueDate', message: `Debe ser después del corte, hasta 60 días.${expected ? ` Con tu día límite de pago sería el ${formatDay(expected)}.` : ''}` };
  }
  if (v.minimum !== null && v.total !== null && v.minimum > v.total) return { field: 'minimum', message: 'No puede superar el pago total.' };
  return null;
}

/** Lleva a la persona al campo por corregir, también si quedó fuera de la vista. */
export const focusField = (name: string) => document.querySelector<HTMLElement>(`dialog [formcontrolname="${name}"]`)?.focus();

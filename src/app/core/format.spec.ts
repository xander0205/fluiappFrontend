import { formatDay, formatMoney, monthRange, parseMoney, shiftMonth } from './format';

describe('formato colombiano', () => {
  it.each([['1.234.567,89', 1234567.89], ['$ 50.000', 50000], ['1234567.89', 1234567.89], ['12.34', 1234], ['-5.000', -5000], ['0', 0]])('lee %s', (text, value) => expect(parseMoney(text)).toBe(value));
  it.each(['', 'abc', '1,234,567', '12,345', '--3'])('rechaza «%s»', text => expect(parseMoney(text)).toBeNull());
  it('escribe pesos con punto de miles', () => expect(formatMoney(1234567).replace(/\s/g, ' ')).toBe('$ 1.234.567'));
  it('no corre las fechas por la zona horaria', () => expect(formatDay('2027-01-01')).toContain('2027'));
  it('calcula meses y rangos en los bordes del año', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(monthRange('2028-02')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });
});

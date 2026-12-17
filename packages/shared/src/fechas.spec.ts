import {
  diaDeSemana,
  esFechaContable,
  fechaContable,
  fechaContableADate,
  formatearFechaContable,
  hoyContable,
  hoyContableDate,
  lunesDeSemana,
  sumarDias,
} from './fechas';

describe('hoyContable (hora de Córdoba, UTC-3)', () => {
  it('a las 22 hs de Córdoba sigue siendo el mismo día (en UTC ya es mañana)', () => {
    // 17/12 22:30 en Córdoba = 18/12 01:30 UTC
    expect(hoyContable(new Date('2026-12-18T01:30:00Z'))).toBe('2026-12-17');
  });
  it('a las 00:05 de Córdoba ya es el día nuevo', () => {
    expect(hoyContable(new Date('2026-12-18T03:05:00Z'))).toBe('2026-12-18');
  });
  it('a las 02:00 de Córdoba todavía no cambió el día en UTC pero sí acá', () => {
    expect(hoyContable(new Date('2026-12-18T05:00:00Z'))).toBe('2026-12-18');
  });
  it('hoyContableDate devuelve medianoche UTC del día de Córdoba', () => {
    expect(hoyContableDate(new Date('2026-12-18T01:30:00Z')).toISOString()).toBe(
      '2026-12-17T00:00:00.000Z',
    );
  });
});

describe('fechaContable / formatearFechaContable', () => {
  it('no corre el día de una fecha guardada (medianoche UTC)', () => {
    expect(formatearFechaContable('2026-12-11T00:00:00.000Z')).toBe('11/12/2026');
    expect(formatearFechaContable(new Date('2026-12-11T00:00:00.000Z'))).toBe('11/12/2026');
    expect(formatearFechaContable('2026-12-11')).toBe('11/12/2026');
  });
  it('sin año', () => {
    expect(formatearFechaContable('2026-01-02', false)).toBe('02/01');
  });
  it('un timestamp con hora toma el día de Córdoba', () => {
    expect(fechaContable('2026-12-18T01:30:00.000Z')).toBe('2026-12-17');
  });
  it('reconoce fechas de calendario', () => {
    expect(esFechaContable('2026-12-11')).toBe(true);
    expect(esFechaContable('2026-12-11T00:00:00.000Z')).toBe(true);
    expect(esFechaContable('2026-12-11T15:20:00.000Z')).toBe(false);
  });
  it('rechaza fechas inválidas', () => {
    expect(() => fechaContable('cualquier cosa')).toThrow();
  });
  it('fechaContableADate da medianoche UTC', () => {
    expect(fechaContableADate('2026-03-05').toISOString()).toBe('2026-03-05T00:00:00.000Z');
  });
});

describe('aritmética de días', () => {
  it('suma y resta cruzando meses y años', () => {
    expect(sumarDias('2026-12-30', 3)).toBe('2027-01-02');
    expect(sumarDias('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('día de la semana', () => {
    expect(diaDeSemana('2026-12-17')).toBe(4); // jueves
  });
  it('lunes de la semana', () => {
    expect(lunesDeSemana('2026-12-17')).toBe('2026-12-14'); // jueves → lunes
    expect(lunesDeSemana('2026-12-14')).toBe('2026-12-14'); // lunes
    expect(lunesDeSemana('2026-12-20')).toBe('2026-12-14'); // domingo → lunes anterior
  });
});

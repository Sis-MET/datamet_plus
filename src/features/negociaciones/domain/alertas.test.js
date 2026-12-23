import { describe, expect, it } from 'vitest';
import { cuerpoDeRegla, describirRegla, problemaRegla, reglaVacia, textoSimulacion } from './alertas';

const catalogo = { embudos: [{ id: 1, nombre: 'Ventas', etapas: [{ id: 4, nombre: 'Aceptado' }] }], personal: [{ id: 7, nombre: 'Ana' }] };

describe('reglas de alertas', () => {
  it('se describen en una línea', () => {
    const regla = { ...reglaVacia(), embudoId: 1, etapaId: 4, destinatarios: [{ tipo: 'GRUPO', area: 'Calibración', cargo: 'jefe de area' }, { tipo: 'PERSONA', usuarioId: 7 }] };
    expect(describirRegla(regla, catalogo)).toBe('Llega a «Aceptado» (Ventas) → el jefe de Calibración, Ana');
    expect(describirRegla({ ...reglaVacia(), evento: 'FECHA', dias: 1 }, catalogo)).toBe('Fecha prevista en cualquier embudo, 1 día antes → el responsable');
    expect(describirRegla({ ...regla, destinatarios: [{ tipo: 'GRUPO', area: null, cargo: 'jefe de area' }, { tipo: 'PERSONA', usuarioId: 9 }] }, catalogo)).toMatch(/todos los jefes de área, una persona desactivada$/);
  });

  it('no se guardan sin nombre ni destinatario', () => {
    expect(problemaRegla(reglaVacia())).toMatch(/nombre/);
    expect(problemaRegla({ ...reglaVacia(), nombre: 'Regla', destinatarios: [] })).toMatch(/a quién/);
    expect(problemaRegla({ ...reglaVacia(), nombre: 'Regla' })).toBeNull();
    expect(cuerpoDeRegla({ id: 3, nombre: 'x', version: 2 })).toEqual({ nombre: 'x', version: 2 });
  });

  it('la prueba dice cuántas alertas habría', () => {
    expect(textoSimulacion({ periodo: '30 días', alertas: 0 })).toMatch(/ninguna/);
    expect(textoSimulacion({ periodo: '30 días', alertas: 12, personas: 1 })).toBe('En los últimos 30 días habría dado 12 alertas a 1 persona.');
    expect(textoSimulacion({ periodo: 'hoy', alertas: 2, personas: 2, fichas: 30 })).toBe('Hoy daría 2 alertas, una por persona, por 30 negociaciones detenidas.');
  });
});

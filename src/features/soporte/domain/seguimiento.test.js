import { describe, expect, it } from 'vitest';
import {
  cuerpoEntrega, descripcionInforme, detalleInforme, diaLocal, informesPorEntregar, paraEntrega, pasosDeInforme,
} from './seguimiento';

const informe = (extra = {}) => ({
  tipo: 'MPR', codigo: '26-0285-51-S01-MPR_STIL-0285-51-001', numero: '26-0285-51-S01-001', codMetrica: '0285-51-001',
  cliente: 'CBN', estado: 'EMITIDO', etapa: 'EMITIDO', revision: 0, validacionEstado: 'APROBADO',
  emitidoEn: '2026-12-01T15:30:00.000Z', entrega: null, ...extra,
});

describe('seguimiento de los informes de soporte', () => {
  it('dice lo que falta y la revisión vigente', () => {
    expect(detalleInforme(informe({ estado: 'PENDIENTE', etapa: 'PENDIENTE' }))).toBe('Sin empezar');
    expect(detalleInforme(informe({ estado: 'BORRADOR', etapa: 'PENDIENTE' }))).toBe('En elaboración');
    expect(detalleInforme(informe({ estado: 'BORRADOR', etapa: 'APROBADO' }))).toBe('Por emitir');
    expect(detalleInforme(informe())).toBe('emitido el 01/12/2026');
    expect(detalleInforme(informe({ revision: 2 }))).toBe('Rev. 2');
    expect(detalleInforme(informe({ etapa: 'ENTREGADO', entrega: { fecha: '2026-12-03' } }))).toBe('entregado el 03/12/2026');
    // Con una revisión abierta: la siguiente y su validación.
    expect(detalleInforme(informe({ estado: 'EN_REVISION', revision: 1, validacionEstado: 'PENDIENTE' })))
      .toBe('Rev. 2 en validación · vigente la Rev. 1');
    expect(pasosDeInforme(informe({ estado: 'EN_REVISION' })).reemision).toBe(true);
  });

  it('describe la etapa del informe abierto', () => {
    expect(descripcionInforme(informe({ estado: 'PENDIENTE', etapa: 'PENDIENTE' }))).toMatch(/ServiceMET/);
    expect(descripcionInforme(informe({ entregas: true }))).toMatch(/falta registrar la entrega/);
    expect(descripcionInforme(informe({ entregas: false }))).toBe('Emitido.');
    expect(descripcionInforme(informe({ etapa: 'ENTREGADO', estado: 'EN_REVISION', revision: 1 })))
      .toBe('El cliente recibió la Rev. 1; la Rev. 2 está en preparación.');
  });

  it('prepara los emitidos sin entrega para registrarla juntos', () => {
    const lista = [informe(), informe({ etapa: 'ENTREGADO' }), informe({ codigo: 'X-2', revision: 1 })];
    const porEntregar = informesPorEntregar(lista);
    expect(porEntregar).toHaveLength(2);
    const [primero, segundo] = porEntregar.map(paraEntrega);
    expect(primero).toMatchObject({ codigo: 'MPR:26-0285-51-S01-MPR_STIL-0285-51-001', titulo: 'Preventivo regular · 0285-51-001', firmaFecha: diaLocal('2026-12-01T15:30:00.000Z') });
    // De una revisión posterior no se sabe la fecha: la valida el servidor.
    expect(segundo.firmaFecha).toBeNull();
    expect(cuerpoEntrega({ codigos: [primero.codigo], fecha: '2026-12-05', medio: 'CORREO' })).toEqual({
      fecha: '2026-12-05', medio: 'CORREO', informes: [{ tipo: 'MPR', codigo: '26-0285-51-S01-MPR_STIL-0285-51-001' }],
    });
  });

  it('el día local de una fecha con hora', () => {
    expect(diaLocal('2026-12-01')).toBe('2026-12-01');
    expect(diaLocal(null)).toBeNull();
    expect(diaLocal('no')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import {
  contarEtapas, cuentaDe, descripcionEtapa, detalleEtapa, etapaDelRegistro, filtrarPorEtapa, hitosDe, porEntregar, porcentaje,
  textoEmitidos, tramosDe,
} from './seguimiento';

const servicio = (etapa, extra = {}) => ({ codigo: `${etapa}-${Math.random()}`, etapa, ...extra });

describe('seguimiento de los certificados', () => {
  const lista = [
    servicio('PENDIENTE'), servicio('PENDIENTE', { estado: 'BORRADOR' }), servicio('EN_REVISION'),
    servicio('DEVUELTO'), servicio('APROBADO', { estado: 'AUTORIZADO' }),
    servicio('EMITIDO'), servicio('EMITIDO'), servicio('ENTREGADO'), servicio('ENTREGADO'), servicio('ENTREGADO'),
  ];

  it('cuenta las etapas, los emitidos y los entregados', () => {
    const cuenta = contarEtapas(lista);
    expect(cuenta.total).toBe(10);
    expect(cuenta.porEtapa).toEqual({ PENDIENTE: 2, EN_REVISION: 1, DEVUELTO: 1, APROBADO: 1, EMITIDO: 2, ENTREGADO: 3 });
    expect(cuenta.emitidos).toBe(5);
    expect(cuenta.entregados).toBe(3);
    expect(cuenta.porEntregar).toBe(2);
    expect(textoEmitidos(cuenta)).toBe('5 de 10 emitidos');
    expect(textoEmitidos(contarEtapas([servicio('EMITIDO')]))).toBe('1 de 1 emitido');
  });

  it('una etapa desconocida o vacía cuenta como pendiente', () => {
    expect(contarEtapas([{ codigo: 'x' }, { codigo: 'y', etapa: 'RARA' }]).porEtapa.PENDIENTE).toBe(2);
  });

  it('los tramos siguen el orden de las etapas y omiten las vacías', () => {
    const tramos = tramosDe(contarEtapas([servicio('ENTREGADO'), servicio('PENDIENTE'), servicio('PENDIENTE'), servicio('ENTREGADO')]));
    expect(tramos).toEqual([
      { etapa: 'PENDIENTE', cantidad: 2, fraccion: 0.5, inicio: 0 },
      { etapa: 'ENTREGADO', cantidad: 2, fraccion: 0.5, inicio: 0.5 },
    ]);
  });

  it('el porcentaje no llega a 100 sin estar completo ni a 0 con algo hecho', () => {
    expect(porcentaje(0)).toBe('0 %');
    expect(porcentaje(0.001)).toBe('1 %');
    expect(porcentaje(0.996)).toBe('99 %');
    expect(porcentaje(1)).toBe('100 %');
    expect(porcentaje(0.61)).toBe('61 %');
  });

  it('marca los hitos hechos, el actual y el devuelto', () => {
    const estados = s => hitosDe(s).map(h => h.estado);
    expect(estados(servicio('PENDIENTE'))).toEqual(['actual', 'pendiente', 'pendiente', 'pendiente']);
    expect(estados(servicio('EN_REVISION'))).toEqual(['hecho', 'actual', 'pendiente', 'pendiente']);
    expect(estados(servicio('DEVUELTO'))).toEqual(['devuelto', 'pendiente', 'pendiente', 'pendiente']);
    expect(estados(servicio('APROBADO'))).toEqual(['hecho', 'hecho', 'actual', 'pendiente']);
    expect(estados(servicio('EMITIDO'))).toEqual(['hecho', 'hecho', 'hecho', 'actual']);
    expect(estados(servicio('ENTREGADO'))).toEqual(['hecho', 'hecho', 'hecho', 'hecho']);
    // Sin la migración de entregas, el último hito no existe.
    expect(hitosDe(servicio('EMITIDO'), { entregas: false }).map(h => h.estado)).toEqual(['hecho', 'hecho', 'hecho']);
  });

  it('dice lo que falta dentro de la etapa', () => {
    expect(detalleEtapa(servicio('APROBADO', { estado: 'APROBADO' }))).toBe('Por autorizar');
    expect(detalleEtapa(servicio('APROBADO', { estado: 'AUTORIZADO' }))).toBe('Por firmar');
    expect(detalleEtapa(servicio('PENDIENTE', { estado: 'BORRADOR' }))).toBe('En elaboración');
    expect(detalleEtapa(servicio('PENDIENTE', { estado: 'PENDIENTE' }))).toBe('Sin empezar');
    expect(detalleEtapa(servicio('EMITIDO', { reemision: true }))).toBe('Reemisión en curso');
    expect(detalleEtapa(servicio('EN_REVISION'))).toBeNull();
  });

  it('filtra por etapa y encuentra los emitidos por entregar', () => {
    expect(filtrarPorEtapa(lista, 'ENTREGADO')).toHaveLength(3);
    expect(filtrarPorEtapa(lista, '')).toHaveLength(10);
    expect(porEntregar(lista)).toHaveLength(2);
  });

  it('calcula la etapa de un registro abierto como el servidor', () => {
    expect(etapaDelRegistro({ estado: 'BORRADOR' })).toBe('PENDIENTE');
    expect(etapaDelRegistro({ estado: 'OBSERVADO' })).toBe('DEVUELTO');
    expect(etapaDelRegistro({ estado: 'AUTORIZADO', emisiones: [{ estado: 'AUTORIZADO' }] })).toBe('APROBADO');
    expect(etapaDelRegistro({ estado: 'EMITIDO', emisiones: [{ estado: 'EMITIDO' }] })).toBe('EMITIDO');
    expect(etapaDelRegistro({ estado: 'EMITIDO', emisiones: [{ estado: 'EMITIDO', entrega: { fecha: '2026-12-01' } }] })).toBe('ENTREGADO');
    // Reemisión: el registro vuelve a borrador pero la emisión vigente sigue entregada.
    expect(etapaDelRegistro({ estado: 'BORRADOR', emisiones: [{ estado: 'EMITIDO', entrega: { fecha: '2026-12-01' } }] })).toBe('ENTREGADO');
  });

  it('cuenta igual a partir de los conteos del servidor', () => {
    expect(cuentaDe({ PENDIENTE: 2, EMITIDO: '3', ENTREGADO: 5, OTRA: 9 })).toEqual(contarEtapas([
      servicio('PENDIENTE'), servicio('PENDIENTE'), servicio('EMITIDO'), servicio('EMITIDO'), servicio('EMITIDO'),
      ...Array.from({ length: 5 }, () => servicio('ENTREGADO')),
    ]));
    expect(cuentaDe().total).toBe(0);
  });

  it('usa los textos de cada módulo en los hitos y las etapas', () => {
    const textos = { hitos: { firmado: 'Emitido' }, descripciones: { EMITIDO: 'Falta entregarlo.' } };
    expect(hitosDe(servicio('EMITIDO'), { textos }).map(h => h.label)).toEqual(['Enviado a revisión', 'Aprobado', 'Emitido', 'Entregado']);
    expect(descripcionEtapa('EMITIDO', textos)).toBe('Falta entregarlo.');
    expect(descripcionEtapa('APROBADO', textos)).toMatch(/autorizar/);
  });
});

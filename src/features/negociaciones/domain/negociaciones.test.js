import { describe, expect, it } from 'vitest';
import {
  borradorDeEmbudo, cambiarPide, cuerpoDeEmbudo, cuerpoDeFormulario, embudoVacio, formularioDeFicha, formularioVacio, importe, iniciales,
  moverElemento, nombreEmpresa, problemaEmbudo, textoDias, totales,
} from './negociaciones';

const sinEspacioFino = (texto) => texto.replace(/\u00a0/g, ' ');

describe('textos del tablero', () => {
  it('muestra importes y totales por moneda, con los bolivianos primero', () => {
    expect(sinEspacioFino(importe(1234.5))).toBe('Bs 1.234,50');
    expect(importe(null)).toBeNull();
    expect(totales([{ moneda: 'USD', monto: 4000 }, { moneda: 'BOB', monto: 12300.4 }])).toBe('Bs 12.300 · US$ 4.000');
    expect(totales()).toBe('');
  });

  it('nombra a la empresa por el cliente de DataMET y, si no, por lo escrito', () => {
    expect(nombreEmpresa({ clienteNombre: 'Cliente S.A.', empresa: 'cliente' })).toBe('Cliente S.A.');
    expect(nombreEmpresa({ clienteNombre: null, empresa: 'Prospecto' })).toBe('Prospecto');
    expect(iniciales('Carla  Comercial Soto')).toBe('CC');
    expect([0, 1, 9].map(textoDias)).toEqual(['hoy', '1 día', '9 días']);
  });
});

describe('formulario de la ficha', () => {
  it('va y vuelve sin perder datos ni enviar el nombre del cliente', () => {
    const form = formularioDeFicha({ titulo: 'X', monto: 1500, moneda: 'USD', clienteCodigo: '9001', clienteNombre: 'Cliente', responsableId: 3, incluyeCal: true, contacto: null });
    expect(form).toMatchObject({ titulo: 'X', monto: '1.500,00', contacto: '', responsableId: 3, incluyeCal: true, incluyeSt: false });
    expect(cuerpoDeFormulario(form)).not.toHaveProperty('clienteNombre');
    expect(formularioVacio({ responsableId: 2 }).responsableId).toBe(2);
  });
});

describe('edición de un embudo', () => {
  const embudo = { id: 1, version: 3, nombre: 'Ventas', descripcion: null, activo: true, etapas: [
    { id: 10, nombre: 'Solicitud', ayuda: null, color: '#3b82f6', resultado: 'ABIERTA', diasAviso: null, pide: [], activo: true, fichas: 4 },
    { id: 11, nombre: 'Cotizado', ayuda: 'x', color: '#eab308', resultado: 'ABIERTA', diasAviso: 5, pide: [{ campo: 'monto', modo: 'AVISA' }], activo: true, fichas: 0 },
  ] };

  it('conserva la versión y no envía datos de pantalla', () => {
    const cuerpo = cuerpoDeEmbudo(borradorDeEmbudo(embudo));
    expect(cuerpo.version).toBe(3);
    expect(cuerpo.etapas[1]).toEqual({ id: 11, nombre: 'Cotizado', ayuda: 'x', color: '#eab308', resultado: 'ABIERTA', diasAviso: 5, pide: [{ campo: 'monto', modo: 'AVISA' }], activo: true, moverA: null });
  });

  it('explica qué falta para guardar', () => {
    const borrador = borradorDeEmbudo(embudo);
    const con = (indice, cambios) => ({ ...borrador, etapas: borrador.etapas.map((etapa, i) => (i === indice ? { ...etapa, ...cambios } : etapa)) });
    expect(problemaEmbudo(borrador)).toBeNull();
    expect(problemaEmbudo(embudoVacio())).toMatch(/nombre del embudo/);
    expect(problemaEmbudo(con(1, { nombre: ' SOLICITUD ' }))).toMatch(/dos etapas/);
    expect(problemaEmbudo(con(0, { activo: false }))).toMatch(/a qué etapa pasan/);
    expect(problemaEmbudo(con(0, { activo: false, moverA: 11 }))).toBeNull();
    expect(problemaEmbudo({ ...borrador, etapas: borrador.etapas.map(etapa => ({ ...etapa, resultado: 'GANADA' })) })).toMatch(/etapa abierta/);
  });

  it('ordena etapas y cambia lo que piden', () => {
    expect(moverElemento(['a', 'b', 'c'], 2, 0)).toEqual(['c', 'a', 'b']);
    expect(moverElemento(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(cambiarPide([{ campo: 'monto', modo: 'AVISA' }], 'monto', 'OBLIGA')).toEqual([{ campo: 'monto', modo: 'OBLIGA' }]);
    expect(cambiarPide([{ campo: 'monto', modo: 'AVISA' }], 'monto', '')).toEqual([]);
  });
});

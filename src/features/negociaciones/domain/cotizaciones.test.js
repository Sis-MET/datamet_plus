import { describe, expect, it } from 'vitest';
import {
  borradorDeTarifa, calcularTotales, cuerpoDeCotizacion, cuerpoDeTarifa, describirLinea, esFeriado, indicePrecios, leerNumero, lineaNueva, precioSugerido, problemaCotizacion, problemaTarifa, semanaDe, textoCupo, textoFechas,
} from './cotizaciones';

describe('cálculo de una cotización', () => {
  const tabla = { precios: indicePrecios([{ servicioId: 1, categoriaId: 2, precio: 490 }, { servicioId: 3, categoriaId: null, precio: 200 }]), factores: [{ id: 9, factor: 1.5 }] };

  it('sugiere el precio de la tarifa con sus recargos y en la moneda elegida', () => {
    expect(precioSugerido({ servicioId: 1, categoriaId: 2, factores: [9] }, tabla)).toBe(735);
    expect(precioSugerido({ servicioId: 3, categoriaId: null }, tabla, { moneda: 'USD', tipoCambio: '6,96' })).toBe(28.74);
    expect(precioSugerido({ servicioId: 3 }, tabla, { moneda: 'USD', tipoCambio: '' })).toBeNull();
    expect(precioSugerido({ servicioId: 1, categoriaId: 5 }, tabla)).toBeNull();
  });

  it('descuenta solo de los servicios', () => {
    const lineas = [{ area: 'CAL', cantidad: '3', precio: '650' }, { area: 'ST', cantidad: '1', precio: '700,00' }, { area: 'LOG', cantidad: '2', precio: '200' }];
    expect(calcularTotales(lineas, '10')).toEqual({ subtotal: 3050, descuento: 265, total: 2785 });
    expect(calcularTotales([], '')).toEqual({ subtotal: 0, descuento: 0, total: 0 });
  });

  it('lee números como se escriben aquí', () => {
    expect(['1.234,50', '2.400', '12.5', '', 'x', 7].map(leerNumero)).toEqual([1234.5, 2400, 12.5, null, null, 7]);
  });

  it('explica qué falta y no envía datos de pantalla', () => {
    const linea = { ...lineaNueva(), descripcion: 'Calibración', precio: '10' };
    const base = { moneda: 'BOB', tipoCambio: '', lineas: [linea] };
    expect(problemaCotizacion(base)).toBeNull();
    expect(problemaCotizacion({ ...base, lineas: [{ ...linea, precio: '' }] })).toMatch(/línea 1 no tiene precio/);
    expect(problemaCotizacion({ ...base, lineas: [{ ...linea, equipos: [{}, {}] }] })).toMatch(/más balanzas/);
    expect(problemaCotizacion({ ...base, moneda: 'USD' })).toMatch(/tipo de cambio/);
    expect(cuerpoDeCotizacion(base).lineas[0]).not.toHaveProperty('clave');
    expect(describirLinea({ servicio: { nombre: 'Diagnóstico' }, categoria: { nombre: 'Piso' }, factores: [{ nombre: 'Emergencia' }] })).toBe('Diagnóstico, piso (emergencia)');
    expect(describirLinea({ servicio: { nombre: 'Calibración' }, categoria: { nombre: 'Rango B' } })).toBe('Calibración, rango B');
  });
});

describe('tarifas y agenda', () => {
  it('una tarifa va y vuelve con sus precios', () => {
    const tarifa = { version: 2, servicios: [{ id: 1, codigo: 'X', nombre: 'A', porCategoria: true, activo: true }, { id: 3, codigo: null, nombre: 'B', porCategoria: false, activo: true }], categorias: [{ id: 2, nombre: 'C', detalle: null, activo: true }] };
    const borrador = borradorDeTarifa(tarifa, [{ servicioId: 1, categoriaId: 2, precio: 10.5 }, { servicioId: 3, categoriaId: null, precio: 5 }, { servicioId: 99, categoriaId: null, precio: 1 }]);
    expect(borrador.precios).toEqual({ 's1|c2': '10,5', 's3|': '5' });
    expect(cuerpoDeTarifa(borrador, true)).toMatchObject({ version: 2, confirmar: true, precios: [{ servicio: 's1', categoria: 'c2', precio: 10.5 }, { servicio: 's3', categoria: null, precio: 5 }] });
    expect(problemaTarifa({ ...borrador, precios: { 's1|c2': 'abc' } })).toMatch(/no es un número/);
  });

  it('describe fechas, semanas y cupo', () => {
    expect(textoFechas({ desde: '2027-01-15', hasta: '2027-01-18' })).toBe('15/01 al 18/01');
    expect(textoFechas({ desde: null })).toBeNull();
    expect(semanaDe('2027-01-17')).toEqual(['2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14', '2027-01-15', '2027-01-16', '2027-01-17']);
    expect(textoCupo({ ocupados: 2, total: 4 })).toBe('2 de 4 técnicos ocupados');
    expect(['2026-12-25', '2026-12-24', '2026-12-27'].map(esFeriado)).toEqual([true, false, false]);
  });
});

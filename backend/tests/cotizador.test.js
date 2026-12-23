const test = require('node:test');
const assert = require('node:assert/strict');
const dom = require('../src/services/cotizador.domain');

const linea = (datos) => ({ area: 'CAL', cantidad: 1, precio: 100, ...datos });
const es409 = (error) => (error.status || error.statusCode) === 409;

test('los códigos salen como se escriben hoy en cada área', () => {
  const base = { cliente: '0726', secuencia: 1, gestion: 2026, revision: 2 };
  assert.equal(dom.codigoCotizacion({ ...base, letra: 'C' }), '0726-C01-26 2');
  assert.equal(dom.codigoCotizacion({ ...base, letra: 'S' }), '0726-S01-2-26');
  assert.equal(dom.codigoOrden({ planta: '0726-11', letra: 'C', secuencia: 3, gestion: 2026 }), '0726-11-C03-26');
  assert.equal(dom.codigoOrden({ planta: '0726-11', letra: 'S', secuencia: 3, gestion: 2026 }), '26-0726-11-S03');
});

test('cualquiera de esos códigos se vuelve a leer, también dentro de un texto', () => {
  const c = { cliente: '0726', letra: 'C', secuencia: 1, gestion: 2026 };
  const s = { ...c, letra: 'S' };
  for (const texto of ['0726-C01-26 1', '0726-11-C01-26', 'Cotización 0726-c01-26 enviada']) assert.deepEqual(dom.leerCodigo(texto), c, texto);
  for (const texto of ['0726-S01-1-26', '26-0726-11-S01']) assert.deepEqual(dom.leerCodigo(texto), s, texto);
  for (const texto of ['', null, 'sin código', '0726', '10726-C01-26']) assert.equal(dom.leerCodigo(texto), null, String(texto));
});

test('el número siguiente cuenta solo ese cliente, esa letra y ese año', () => {
  const usados = ['0726-C04-26 1', '26-0726-11-S09', '0726-C12-25 1', '0800-C20-26 1', 'nada', null];
  assert.equal(dom.siguienteSecuencia(usados, { cliente: '0726', letra: 'C', gestion: 2026 }), 5);
  assert.equal(dom.siguienteSecuencia(usados, { cliente: '0726', letra: 'S', gestion: 2026 }), 10);
  assert.equal(dom.siguienteSecuencia(usados, { cliente: '0726', letra: 'C', gestion: 2027 }), 1);
  assert.equal(dom.siguienteSecuencia([], { cliente: '0000', letra: 'S', gestion: 2026 }), 1);
});

test('lleva C solo cuando es calibración sin soporte ni repuestos', () => {
  assert.equal(dom.letraDe([linea(), linea({ area: 'LOG' })]), 'C');
  assert.equal(dom.letraDe([linea(), linea({ area: 'ST' })]), 'S');
  assert.equal(dom.letraDe([linea(), linea({ area: 'COM' })]), 'S');
  assert.equal(dom.letraDe([linea({ area: 'LOG' })]), 'S');
});

test('el precio sugerido aplica recargos y tipo de cambio; sin tarifa no inventa uno', () => {
  const tarifa = { precios: new Map([['1|2', 385], ['3|', 100], ['4|', null]]), factores: new Map([[7, 1.5], [8, 1.1]]) };
  assert.equal(dom.precioSugerido({ servicioId: 1, categoriaId: 2 }, tarifa), 385);
  assert.equal(dom.precioSugerido({ servicioId: 1, categoriaId: 2, factores: [7, 8] }, tarifa), 635.25);
  assert.equal(dom.precioSugerido({ servicioId: 3, categoriaId: null }, tarifa, { moneda: 'USD', tipoCambio: 6.96 }), 14.37);
  assert.equal(dom.precioSugerido({ servicioId: 3, categoriaId: null }, tarifa, { moneda: 'USD' }), null);
  assert.equal(dom.precioSugerido({ servicioId: 1, categoriaId: 9 }, tarifa), null);
  assert.equal(dom.precioSugerido({ servicioId: 4, categoriaId: null }, tarifa), null);
});

test('el descuento no toca la logística ni los repuestos', () => {
  const lineas = [linea({ cantidad: 3, precio: 650 }), linea({ area: 'ST', precio: 700 }), linea({ area: 'LOG', cantidad: 2, precio: 200 }), linea({ area: 'COM', precio: 50 })];
  assert.deepEqual(dom.calcularTotales(lineas, 10), { subtotal: 3100, descuento: 265, total: 2835 });
  assert.deepEqual(dom.calcularTotales(lineas), { subtotal: 3100, descuento: 0, total: 3100 });
  assert.deepEqual(dom.calcularTotales([linea({ cantidad: 3, precio: 0.1 })]), { subtotal: 0.3, descuento: 0, total: 0.3 });
  assert.deepEqual(dom.calcularTotales([]), { subtotal: 0, descuento: 0, total: 0 });
});

test('entran las condiciones activas y predeterminadas de lo cotizado', () => {
  const condicion = (titulo, area, datos) => ({ titulo, texto: 't', area, activo: true, predeterminada: true, ...datos });
  const todas = [condicion('Pago', 'TODAS'), condicion('Cal', 'CAL'), condicion('Soporte', 'ST'), condicion('Vieja', 'CAL', { activo: false }), condicion('A mano', 'CAL', { predeterminada: false })];
  assert.deepEqual(dom.condicionesDe(todas, [linea()]).map(item => item.titulo), ['Pago', 'Cal']);
});

test('cada estado admite solo sus pasos', () => {
  assert.deepEqual(dom.pasosDe('BORRADOR'), ['editar', 'pedirRevision', 'enviar', 'anular']);
  assert.deepEqual(dom.pasosDe('ENVIADA'), ['responder', 'revisar', 'anular']);
  for (const estado of ['ACEPTADA', 'REEMPLAZADA', 'ANULADA']) assert.deepEqual(dom.pasosDe(estado), [], estado);
  assert.throws(() => dom.exigirPaso('ENVIADA', 'editar'), es409);
  assert.doesNotThrow(() => dom.exigirPaso('OBSERVADA', 'editar'));
});

test('dice qué falta para enviar y exige la revisión solo donde el ajuste la pide', () => {
  const cotizacion = { lineas: [linea(), linea({ area: 'ST' })], revisiones: [{ area: 'CAL', estado: 'APROBADA' }], moneda: 'BOB', tipoCambio: null };
  assert.deepEqual(dom.faltaParaEnviar(cotizacion, { revisionCal: true, revisionSt: false }), []);
  assert.deepEqual(dom.faltaParaEnviar(cotizacion, { revisionCal: true, revisionSt: true }), ['la revisión de Soporte técnico']);
  assert.deepEqual(dom.faltaParaEnviar({ ...cotizacion, lineas: [] }, {}), ['agregar al menos un servicio']);
  assert.deepEqual(dom.faltaParaEnviar({ ...cotizacion, lineas: [linea({ precio: null })], moneda: 'USD' }, {}), ['poner precio a todas las líneas', 'escribir el tipo de cambio']);
  assert.deepEqual(dom.faltaParaEnviar({ ...cotizacion, lineas: [linea(), linea({ area: 'LOG', precio: 0 })] }, {}), []);
});

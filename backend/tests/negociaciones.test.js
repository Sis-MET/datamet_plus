const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { modulosEnPruebas, nivelDeArea, mensajeSinAcceso } = require('../src/services/access.areas');
const domain = require('../src/services/negociaciones.domain');
const { parse } = require('../src/services/negociaciones.validation');

const etapa = (datos) => ({ id: null, nombre: 'Etapa', ayuda: null, color: '#3b82f6', resultado: 'ABIERTA', diasAviso: null, pide: [], activo: true, moverA: null, ...datos });
const falla = (statusCode, message) => (error) => error.statusCode === statusCode && message.test(error.message);

test('una etapa separa lo que solo avisa de lo que impide entrar', () => {
  const destino = etapa({ pide: [{ campo: 'monto', modo: 'OBLIGA' }, { campo: 'contacto', modo: 'AVISA' }, { campo: 'telefono', modo: 'OBLIGA' }] });
  const nada = domain.faltantes(destino, { monto: 0, contacto: ' ', correo: 'a@example.com' });
  assert.deepEqual(nada.obliga.map(item => item.campo), ['monto']);
  assert.deepEqual(nada.avisa.map(item => item.campo), ['contacto']);
  assert.deepEqual(domain.faltantes(etapa({}), {}), { avisa: [], obliga: [] });
});

test('una ficha está detenida al cumplir los días de su etapa, solo si está abierta', () => {
  const ahora = new Date('2026-12-23T12:00:00Z');
  const hace = (dias) => new Date(ahora - dias * 86400000);
  assert.equal(domain.estaDetenida({ resultado: 'ABIERTA', diasAviso: 5 }, hace(5), ahora), true);
  assert.equal(domain.estaDetenida({ resultado: 'ABIERTA', diasAviso: 5 }, hace(4.9), ahora), false);
  assert.equal(domain.estaDetenida({ resultado: 'ABIERTA', diasAviso: null }, hace(500), ahora), false);
  assert.equal(domain.estaDetenida({ resultado: 'GANADA', diasAviso: 5 }, hace(50), ahora), false);
});

test('un embudo se puede guardar solo si las negociaciones no quedan sin etapa', () => {
  const actuales = [{ id: 1, nombre: 'Solicitud', fichas: 3 }, { id: 2, nombre: 'Cotizado', fichas: 0 }];
  const con = (...etapas) => () => domain.validarEmbudo({ etapas }, actuales);
  assert.doesNotThrow(con(etapa({ id: 1, nombre: 'Pedido' }), etapa({ id: 2, nombre: 'Cotizado' }), etapa({ nombre: 'Nueva' })));
  assert.doesNotThrow(con(etapa({ id: 1, nombre: 'A', activo: false, moverA: 2 }), etapa({ id: 2, nombre: 'B' })));
  assert.throws(con(etapa({ id: 1, nombre: 'A', activo: false }), etapa({ id: 2, nombre: 'B' })), falla(409, /3 negociaciones: elige/));
  assert.throws(con(etapa({ id: 1, nombre: 'A', activo: false, moverA: 9 }), etapa({ id: 2, nombre: 'B' })), falla(400, /debe estar activa/));
  assert.throws(con(etapa({ id: 1, nombre: 'Cotización' }), etapa({ id: 2, nombre: ' cotizacion ' })), falla(400, /dos etapas/));
  assert.throws(con(etapa({ id: 1, nombre: 'A' })), falla(409, /Falta la etapa «Cotizado»/));
  assert.throws(con(etapa({ id: 1, nombre: 'A' }), etapa({ id: 2, nombre: 'B' }), etapa({ id: 7, nombre: 'C' })), falla(400, /no es de este embudo/));
  assert.throws(con(etapa({ id: 1, nombre: 'A', resultado: 'GANADA' }), etapa({ id: 2, nombre: 'B', resultado: 'PERDIDA' })), falla(400, /etapa abierta/));
});

test('el historial guarda solo lo que cambió', () => {
  const antes = { titulo: 'A', monto: 100, contacto: null, incluyeCal: false };
  assert.equal(domain.cambiosFicha(antes, { titulo: 'A', monto: 100, contacto: '', incluyeCal: false }), null);
  const cambios = domain.cambiosFicha(antes, { titulo: 'A', monto: 150, incluyeCal: true });
  assert.deepEqual(cambios.antes, { incluyeCal: false, monto: 100 });
  assert.deepEqual(cambios.despues, { incluyeCal: true, monto: 150 });
  assert.match(cambios.detalle, /incluye calibración, monto/);
});

test('lo que pide una etapa se lee aunque el texto guardado esté dañado', () => {
  assert.deepEqual(domain.leerPide('[{"campo":"monto","modo":"AVISA"},{"campo":"otro","modo":"AVISA"},{"campo":"planta","modo":"X"}]'), [{ campo: 'monto', modo: 'AVISA' }]);
  assert.deepEqual(domain.leerPide('{mal'), []);
  assert.deepEqual(domain.leerPide(null), []);
});

test('la validación acepta montos con formato boliviano y rechaza lo inválido', () => {
  const ficha = { titulo: 'Prueba', moneda: 'BOB', embudoId: 1 };
  assert.equal(parse('crear', { ...ficha, monto: '1.234,50' }).monto, 1234.5);
  assert.equal(parse('crear', { ...ficha, monto: '2.400' }).monto, 2400);
  assert.equal(parse('crear', { ...ficha, monto: '' }).monto, null);
  assert.equal(parse('crear', { ...ficha }).incluyeCal, false);
  for (const [cambio, mensaje] of [[{ titulo: 'x' }, /título/], [{ monto: '-5' }, /negativo/], [{ monto: '1,234' }, /dos decimales/], [{ correo: 'nada' }, /Correo/], [{ moneda: 'XXX' }, /Moneda/], [{ fechaPrevista: '31/12/2026' }, /Fecha/]]) {
    assert.throws(() => parse('crear', { ...ficha, ...cambio }), falla(400, mensaje));
  }
  assert.throws(() => parse('anular', { version: 1, motivo: 'corto' }), falla(400, /10 caracteres/));
  assert.throws(() => parse('crearEmbudo', { nombre: 'E', activo: true, etapas: [{ nombre: 'A', color: 'rojo', resultado: 'ABIERTA', activo: true }] }), falla(400, /Color/));
});

test('en pruebas solo entra Sistemas, y las rutas exigen sesión', async (t) => {
  assert.ok(modulosEnPruebas().includes('negociaciones'));
  assert.equal(nivelDeArea('negociaciones', { area: 'Comercial', acceso_cron: '2' }), null);
  assert.equal(nivelDeArea('negociaciones', { area: 'Administración', acceso_cron: '3' }), 'area');
  assert.match(mensajeSinAcceso('negociaciones'), /^Negociaciones está en pruebas/);
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  for (const [method, ruta] of [['GET', '/catalogo'], ['GET', '/tablero'], ['GET', '/clientes?q=ab'], ['POST', ''], ['PUT', '/embudos/1'], ['GET', '/1']]) {
    const res = await fetch(`http://127.0.0.1:${server.address().port}/api/negociaciones${ruta}`, { method });
    assert.equal(res.status, 401, `${method} ${ruta}`);
  }
});

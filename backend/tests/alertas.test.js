const test = require('node:test');
const assert = require('node:assert/strict');
const dom = require('../src/services/alertas.domain');
const { parse } = require('../src/services/negociaciones.validation');

const personal = [
  { id: 1, usuario: 'a', area: 'Comercial', cargo: 'Jefe de Área' }, { id: 2, usuario: 'b', area: 'Comercial', cargo: 'Asesor' }, { id: 3, usuario: 'c', area: 'Calibración', cargo: 'Jefe de Area' },
];
const regla = (datos) => ({ id: 9, embudoId: null, etapaId: null, clase: 'SABER', destinatarios: [{ tipo: 'RESPONSABLE' }], ...datos });
const ficha = (datos) => ({ id: 5, embudoId: 1, embudo: 'Ventas', etapaId: 2, etapa: 'Cotizado', titulo: 'T', empresa: 'E', responsableId: 2, ...datos });

test('cada movimiento produce sus eventos; la carga de Bitrix24, ninguno', () => {
  assert.deepEqual(dom.eventosDe({ tipo: 'CREACION', responsable_id: 2 }), ['NUEVA', 'ASIGNADA']);
  assert.deepEqual(dom.eventosDe({ tipo: 'CREACION', responsable_id: null }), ['NUEVA']);
  assert.deepEqual(dom.eventosDe({ tipo: 'EDICION', despues: '{"responsableId":3}' }), ['ASIGNADA']);
  assert.deepEqual(dom.eventosDe({ tipo: 'EDICION', despues: '{"monto":3}' }), []);
  assert.deepEqual(dom.eventosDe({ tipo: 'EDICION', despues: '{mal' }), []);
  assert.deepEqual(dom.eventosDe({ tipo: 'ETAPA', nombre: 'Carga de Bitrix24' }), []);
  assert.deepEqual(dom.eventosDe({ tipo: 'NOTA' }), []);
});

test('una regla llega al responsable, a una persona o a un grupo, sin repetir ni incluir a quien se fue', () => {
  assert.deepEqual(dom.destinatariosDe(regla(), ficha(), personal), [2]);
  assert.deepEqual(dom.destinatariosDe(regla(), ficha({ responsableId: null }), personal), []);
  assert.deepEqual(dom.destinatariosDe(regla({ destinatarios: [{ tipo: 'GRUPO', area: null, cargo: 'jefe de area' }] }), ficha(), personal), [1, 3]);
  assert.deepEqual(dom.destinatariosDe(regla({ destinatarios: [{ tipo: 'GRUPO', area: 'comercial', cargo: null }, { tipo: 'PERSONA', usuarioId: 1 }, { tipo: 'PERSONA', usuarioId: 99 }] }), ficha(), personal), [1, 2]);
  assert.equal(dom.alcanza(regla({ embudoId: 1, etapaId: 3 }), ficha()), false);
  assert.equal(dom.alcanza(regla({ embudoId: 1 }), ficha()), true);
});

test('las detenidas de una persona van juntas y llevan al embudo con más', () => {
  const alerta = dom.resumenDetenidas(regla(), [ficha(), ficha({ embudoId: 4, embudo: 'Servicios' }), ficha({ embudoId: 4, embudo: 'Servicios' })]);
  assert.equal(alerta.titulo, 'Hay 3 negociaciones detenidas');
  assert.equal(alerta.detalle, 'Servicios: 2 · Ventas: 1');
  assert.equal(alerta.enlace, '/negociaciones/tablero/4/detenidas');
  assert.equal(dom.alertaDeFicha(regla(), 'ETAPA', ficha(), 77).clave, '9:ETAPA:5:77');
});

test('una regla se valida antes de guardarla', () => {
  const datos = { nombre: 'Regla', evento: 'ETAPA', embudoId: '', etapaId: '3', destinatarios: [{ tipo: 'RESPONSABLE' }], clase: 'HACER', activo: true };
  assert.deepEqual([parse('reglaAlerta', datos).embudoId, parse('reglaAlerta', datos).etapaId], [null, 3]);
  for (const [cambio, mensaje] of [[{ destinatarios: [] }, /a quién/], [{ evento: 'X' }, /cuándo/], [{ destinatarios: [{ tipo: 'GRUPO' }] }, /área o el cargo/], [{ nombre: '' }, /nombre/]]) {
    assert.throws(() => parse('reglaAlerta', { ...datos, ...cambio }), error => error.statusCode === 400 && mensaje.test(error.message));
  }
});

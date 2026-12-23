const test = require('node:test');
const assert = require('node:assert/strict');
const dom = require('../src/services/ordenes.domain');

const es400 = (error) => (error.status || error.statusCode) === 400;

test('una salida ocupa los días hábiles, y el fin de semana solo si se pide', () => {
  assert.deepEqual(dom.diasEntre('2027-01-15', '2027-01-18'), ['2027-01-15', '2027-01-18']);
  assert.deepEqual(dom.diasEntre('2027-01-15', '2027-01-18', true), ['2027-01-15', '2027-01-16', '2027-01-17', '2027-01-18']);
  assert.deepEqual(dom.diasEntre('2026-12-31', '2027-01-01'), ['2026-12-31', '2027-01-01']);
  assert.throws(() => dom.diasEntre('2027-01-18', '2027-01-15'), es400);
  assert.throws(() => dom.diasEntre('2027-01-16', '2027-01-17'), es400);
  assert.throws(() => dom.diasEntre('2027-01-01', '2027-12-31'), es400);
});

test('la orden lleva las balanzas elegidas y un lugar por cada una que falta', () => {
  const lineas = [
    { descripcion: 'Calibración, rango A', cantidad: 3, equipos: [{ codMetrica: '9001-01-001', descripcion: 'OHAUS X1' }] },
    { descripcion: 'Diagnóstico', cantidad: 1, equipos: [{ codMetrica: '9001-01-002', descripcion: null }] },
  ];
  assert.deepEqual(dom.equiposDeLineas(lineas).map(item => [item.codMetrica, item.descripcion, item.servicio]), [
    ['9001-01-001', 'OHAUS X1', 'Calibración, rango A'], [null, 'Por asignar', 'Calibración, rango A'], [null, 'Por asignar', 'Calibración, rango A'], ['9001-01-002', '9001-01-002', 'Diagnóstico'],
  ]);
  assert.equal(dom.equiposDeLineas([{ descripcion: 'X', cantidad: 5000, equipos: [] }]).length, 300);
  assert.equal(dom.resumirServicio(lineas), '3 × Calibración, rango A; 1 × Diagnóstico');
});

test('el cupo cuenta personas, no tareas', () => {
  const personal = [{ id: 1, nombre: 'Uno' }, { id: 2, nombre: 'Dos' }];
  const ocupadas = [{ fecha: '2027-01-04', usuarioId: 1 }, { fecha: '2027-01-04', usuarioId: 1 }, { fecha: '2027-01-04', usuarioId: 99 }, { fecha: '2027-01-05', usuarioId: 1 }, { fecha: '2027-01-05', usuarioId: 2 }];
  const dias = dom.cupoPorDia(['2027-01-04', '2027-01-05', '2027-01-06'], personal, ocupadas);
  assert.deepEqual(dias.map(item => [item.situacion, item.ocupados, item.total]), [['CUPO', 1, 2], ['LLENO', 2, 2], ['LIBRE', 0, 2]]);
  assert.deepEqual(dias[0].libres, [{ id: 2, nombre: 'Dos' }]);
  assert.equal(dom.cupoPorDia(['2027-01-04'], [], [])[0].situacion, 'LLENO');
});

test('reconoce a la persona aunque el Cronograma tenga su segundo apellido, no a quien usó antes su número', () => {
  const persona = { id: 7, nombre: 'Tania Dos' };
  for (const usuario of ['Tania Dos', 'Tania Dos Pérez', 'Tania_Dos', ' Tania  Dos ']) assert.equal(dom.esDe(persona, { id_usuario: 7, usuario }), true, usuario);
  for (const fila of [{ id_usuario: 7, usuario: 'Otro Nombre' }, { id_usuario: 7, usuario: 'Tania Dosantos' }, { id_usuario: 8, usuario: 'Tania Dos' }, { id_usuario: 7, usuario: null }]) assert.equal(dom.esDe(persona, fila), false);
});

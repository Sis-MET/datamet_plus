'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const N = require('../../integraciones/bitrix24/precotizacion/nucleo');

const VENDE = { id: 10, nombre: 'Persona Ventas' };
const CAL = { id: 20, nombre: 'Persona Calibración' };
const ST = { id: 30, nombre: 'Persona Soporte' };
const CFG = N.leerConfig({ revisores: { cal: [{ id: 20, nombre: 'C' }], st: [{ id: 30, nombre: 'S' }] } });

/** Hora de Bolivia (UTC-4). */
const bo = (t) => Date.parse(t + ':00-04:00');
const AHORA = bo('2026-12-01T09:30');

function armada() {
  const d = N.nueva(1, 'USD');
  d.lineas = [
    { grupo: 'mettler', nombre: 'Equipo', cantidad: 1, costo: 4200 },
    { grupo: 'almacen', nombre: 'Insumo', cantidad: 2, costo: 325 },
    { grupo: 'externo', nombre: 'Viáticos', cantidad: 2, costo: 240 },
    { grupo: 'externo', nombre: 'Obra civil', cantidad: 1, costo: 900 },
  ];
  d.tecnicos = 2;
  d.dias = 1;
  return d;
}

test('lee y escribe números como se usan en Bolivia', () => {
  assert.equal(N.numero('4.200'), 4200);
  assert.equal(N.numero('4.200,50'), 4200.5);
  assert.equal(N.numero('4200,5'), 4200.5);
  assert.equal(N.numero('4200.5'), 4200.5);
  assert.equal(N.numero('4,200.50'), 4200.5);
  assert.equal(N.numero('1.234.567'), 1234567);
  assert.equal(N.numero('0.125'), 0.125);
  assert.equal(N.numero(' 12 '), 12);
  ['', 'abc', '1a', '.', ',', null].forEach((v) => assert.ok(Number.isNaN(N.numero(v)), String(v)));
  assert.equal(N.formato(6230), '6.230');
  assert.equal(N.formato(1234567.5), '1.234.567,50');
  assert.equal(N.formato(0.1 + 0.2), '0,30');
});

test('lo que se muestra al editar se vuelve a leer igual', () => {
  [0, 0.5, 7, 325, 4200, 4200.5, 1234567.89].forEach((n) => assert.equal(N.numero(N.formato(n)), n));
});

test('suma por grupo y en total', () => {
  assert.deepEqual(N.totales(armada()), { total: 6230, equipo: 0, mettler: 4200, almacen: 650, externo: 1380 });
});

test('el plazo cuenta solo horas laborales', () => {
  const vence = (t, cfg) => N.fechaHora(new Date(N.vencimiento(bo(t), Object.assign({}, CFG, cfg))).toISOString());
  assert.equal(vence('2026-12-01T09:30'), '01/12/2026 15:30');
  assert.equal(vence('2026-11-30T16:11'), '01/12/2026 12:11', 'sigue al día siguiente (prueba 10)');
  assert.equal(vence('2026-12-01T13:00'), '01/12/2026 19:00', 'justo al cierre');
  assert.equal(vence('2026-12-01T06:00'), '01/12/2026 15:00', 'antes de abrir');
  assert.equal(vence('2026-12-01T22:00'), '02/12/2026 15:00', 'después de cerrar');
  assert.equal(vence('2026-12-04T18:00'), '07/12/2026 14:00', 'salta el fin de semana');
  assert.equal(vence('2026-12-24T18:00', { feriados: ['25/12'] }), '28/12/2026 14:00', 'salta el feriado y el fin de semana');
  assert.equal(vence('2026-12-24T18:00', { feriados: ['25/12/2027'] }), '25/12/2026 14:00', 'el feriado de otro año no cuenta');
  assert.equal(vence('2026-12-01T09:00', { horas: 25 }), '03/12/2026 14:00');
  assert.equal(N.vencimiento(AHORA, Object.assign({}, CFG, { dias: [] })), null);
});

test('envía, revisan las dos áreas y pasa a cotización', () => {
  let d = N.enviar(armada(), VENDE, AHORA, CFG);
  assert.equal(d.estado, 'revision');
  assert.equal(N.etapa(d, CFG), 'PRECOT_REVISION');
  assert.equal(N.fechaHora(d.venceEn), '01/12/2026 15:30');
  assert.equal(N.puedePasar(d, AHORA, CFG).ok, false);
  d = N.responder(d, 'cal', 'ok', '', CAL, AHORA + 1000, CFG);
  assert.equal(d.estado, 'revision', 'falta Soporte');
  d = N.responder(d, 'st', 'ok', '', ST, AHORA + 2000, CFG);
  assert.equal(d.estado, 'revisada');
  assert.equal(N.etapa(d, CFG), 'PRECOT_ARMADO', 'sale de revisión y se cancela la alerta');
  d = N.pasar(d, VENDE, AHORA + 3000, CFG);
  assert.equal(d.estado, 'cotizacion');
  assert.equal(d.pasoPorPlazo, false);
  assert.equal(N.etapa(d, CFG), 'DRAFT');
  assert.throws(() => N.pasar(d, VENDE, AHORA, CFG), /Ya pasó/);
  assert.equal(d.historial.length, 4);
});

test('si un área observa, se corrige, se reenvía y el plazo empieza de nuevo', () => {
  let d = N.enviar(armada(), VENDE, AHORA, CFG);
  d = N.responder(d, 'cal', 'ok', '', CAL, AHORA, CFG);
  assert.throws(() => N.responder(d, 'st', 'obs', '  ', ST, AHORA, CFG), /qué se debe corregir/);
  d = N.responder(d, 'st', 'obs', 'Faltan viáticos', ST, AHORA, CFG);
  assert.equal(d.estado, 'observada');
  assert.equal(N.etapa(d, CFG), 'PRECOT_ARMADO');
  assert.ok(N.editable(d));
  assert.equal(N.puedePasar(d, bo('2026-12-09T10:00'), CFG).ok, false, 'observada no pasa aunque venza');
  d = N.enviar(d, VENDE, bo('2026-12-01T11:00'), CFG);
  assert.equal(d.envios, 2);
  assert.equal(N.fechaHora(d.venceEn), '01/12/2026 17:00');
  assert.equal(d.revisiones.cal.estado, 'pendiente', 'se revisa de nuevo completa');
});

test('el plazo cumplido no aprueba: permite pasar y lo deja anotado', () => {
  let d = N.enviar(armada(), VENDE, AHORA, CFG);
  d = N.responder(d, 'cal', 'ok', '', CAL, AHORA, CFG);
  const antes = bo('2026-12-01T15:29');
  const despues = bo('2026-12-01T15:30');
  assert.equal(N.vencida(d, antes), false);
  assert.equal(N.puedePasar(d, antes, CFG).ok, false);
  assert.equal(N.vencida(d, despues), true);
  assert.deepEqual(N.puedePasar(d, despues, CFG), { ok: true, porPlazo: true, motivo: '' });
  assert.equal(N.puedePasar(d, despues, Object.assign({}, CFG, { vencidoPermite: false })).ok, false);
  const p = N.pasar(d, VENDE, despues, CFG);
  assert.equal(p.pasoPorPlazo, true);
  assert.match(p.historial.at(-1).que, /sin respuesta de Soporte Técnico\.$/);
});

test('solo responde quien revisa esa área, una vez y mientras está en revisión', () => {
  const d = N.enviar(armada(), VENDE, AHORA, CFG);
  assert.throws(() => N.responder(d, 'cal', 'ok', '', ST, AHORA, CFG), /Solo quien revisa por Calibración/);
  assert.throws(() => N.responder(d, 'otra', 'ok', '', CAL, AHORA, CFG), /Área desconocida/);
  const r = N.responder(d, 'cal', 'ok', '', CAL, AHORA, CFG);
  assert.throws(() => N.responder(r, 'cal', 'ok', '', CAL, AHORA, CFG), /ya respondió/);
  assert.throws(() => N.responder(armada(), 'cal', 'ok', '', CAL, AHORA, CFG), /ya no está en revisión/);
  assert.equal(d.revisiones.cal.estado, 'pendiente', 'no modifica el original');
});

test('reabrir para corregir anula las respuestas', () => {
  let d = N.enviar(armada(), VENDE, AHORA, CFG);
  d = N.responder(d, 'cal', 'ok', '', CAL, AHORA, CFG);
  d = N.corregir(d, VENDE, AHORA);
  assert.equal(d.estado, 'borrador');
  assert.equal(d.venceEn, '');
  assert.equal(d.revisiones.cal.estado, 'pendiente');
  assert.throws(() => N.corregir(d, VENDE, AHORA), /no necesita reabrirse/);
});

test('no deja enviar datos incompletos', () => {
  assert.match(N.validarEnvio(N.nueva(1, 'USD')).join(' '), /al menos un ítem/);
  const d = armada();
  d.lineas[0].nombre = '';
  d.lineas[1].cantidad = 0;
  d.lineas[2].costo = NaN;
  d.tecnicos = 1.5;
  assert.equal(N.validarEnvio(d).length, 4);
  assert.throws(() => N.enviar(d, VENDE, AHORA, CFG));
  const gratis = armada();
  gratis.lineas[0].costo = 0;
  assert.deepEqual(N.validarEnvio(gratis), []);
});

test('a la cotización van descripción y cantidad, nunca el costo', () => {
  const filas = N.filas(armada());
  assert.deepEqual(filas[0], { productName: 'Equipo', quantity: 1, price: 0 });
  assert.equal(filas.length, 4);
  assert.ok(!/4200|325|240|900/.test(JSON.stringify(filas)));
});

test('guarda y recupera lo mismo; ignora las cotizaciones comunes', () => {
  const d = N.enviar(armada(), VENDE, AHORA, CFG);
  assert.deepEqual(N.leer(N.escribir(d)), d);
  ['', 'texto escrito a mano', '{}', '[]', 'null', '{"tipo":"otro"}', null].forEach((v) => assert.equal(N.leer(v), null));
  assert.equal(N.leer('{"tipo":"precotizacion","estado":"raro","lineas":"x"}').estado, 'borrador');
  const largo = armada();
  largo.notas = 'x'.repeat(70000);
  assert.throws(() => N.escribir(largo), /demasiado larga/);
});

test('numera y copia versiones sin arrastrar la revisión', () => {
  const d = N.enviar(armada(), VENDE, AHORA, CFG);
  assert.equal(N.siguienteVersion([]), 1);
  assert.equal(N.siguienteVersion([{ version: 3 }, { version: 1 }]), 4);
  const c = N.copiar(d, 2);
  assert.equal(c.version, 2);
  assert.equal(c.estado, 'borrador');
  assert.deepEqual(c.lineas, d.lineas);
  assert.deepEqual(c.historial, []);
  c.lineas[0].nombre = 'Otro';
  assert.equal(d.lineas[0].nombre, 'Equipo');
});

test('la configuración tiene valores por omisión y se valida', () => {
  const vacia = N.leerConfig('');
  assert.equal(vacia.horas, 6);
  assert.deepEqual(vacia.embudos, [0]);
  assert.deepEqual(N.leerConfig('no es json').dias, [1, 2, 3, 4, 5]);
  assert.equal(N.validarConfig(vacia).length, 2, 'faltan quienes revisan');
  assert.deepEqual(N.validarConfig(CFG), []);
  assert.equal(N.validarConfig(Object.assign({}, CFG, { horas: 0, desde: '19:00', hasta: '09:00', feriados: ['31/02'] })).length, 3);
  assert.equal(N.leerConfig({ campo: 'UF_CRM_OTRO', etapaArmado: 'X' }).campo, 'UF_CRM_PRECOT_COSTOS', 'los códigos no se configuran');
  assert.equal(N.feriado('25/12'), '12-25');
  assert.equal(N.feriado('06/08/2027'), '2027-08-06');
  assert.equal(N.feriado('29/02/2027'), null);
  assert.deepEqual(N.ids('3, 5;5 x 0'), [3, 5]);
});

test('encuentra el campo de Bitrix24 por su código', () => {
  const campos = { title: {}, ufCrmPrecotDatos: { upperName: 'UF_CRM_PRECOT_DATOS' } };
  assert.equal(N.resolverCampo(campos, 'uf_crm_precot_datos'), 'ufCrmPrecotDatos');
  assert.equal(N.resolverCampo(campos, 'UF_CRM_OTRO'), null);
  assert.equal(N.resolverCampo(campos, ''), null);
});

/* ---------- equipos del cliente (embudo de servicios) ---------- */

const LISTA = [
  '0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g',
  '0458-11-024 · Báscula de piso · Mettler Toledo IND570 · Cap. 3000 kg',
  'texto sin código',
  '',
  '0458-11-023 · Repetida',
];

test('lee la lista de equipos que envía DataMET+', () => {
  const lista = N.listaEquipos(LISTA);
  assert.equal(lista.length, 2, 'sin líneas inválidas ni repetidas');
  assert.deepEqual(lista[0], { codigo: '0458-11-023', instrumento: 'Balanza analítica', detalle: 'OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g' });
  assert.deepEqual(N.listaEquipos(null), []);
  assert.deepEqual(N.listaEquipos('0458-11-030 · Pesa'), [{ codigo: '0458-11-030', instrumento: 'Pesa', detalle: '' }]);
  assert.deepEqual(N.filtrarEquipos(lista, 'bascula 3000').map((x) => x.codigo), ['0458-11-024']);
  assert.deepEqual(N.filtrarEquipos(lista, 'B123').map((x) => x.codigo), ['0458-11-023']);
  assert.equal(N.filtrarEquipos(lista, '').length, 2);
});

test('9 equipos de DataMET y 1 nuevo: valida, resume y pasa a la cotización sin costos', () => {
  const d = N.nueva(1, 'BOB');
  const lista = N.listaEquipos(LISTA);
  lista.forEach((x) => d.lineas.push(Object.assign(N.lineaDeDatamet(x), { servicio: 'Calibración', costo: 350 })));
  const nuevo = Object.assign(N.lineaNueva(), { nombre: 'Balanza de precisión', detalle: 'Marca X, 6 kg', servicio: 'Calibración', costo: 350 });
  d.lineas.push(nuevo);
  d.lineas.push({ grupo: 'externo', nombre: 'Viáticos', cantidad: 2, costo: 240 });
  const leido = N.leer(N.escribir(d));
  assert.deepEqual(N.validarEnvio(leido), []);
  assert.deepEqual(N.resumenEquipos(leido), { total: 3, datamet: 2, nuevos: 1 });
  assert.deepEqual(N.codigosEn(leido), { '0458-11-023': true, '0458-11-024': true });
  assert.equal(N.totales(leido).equipo, 1050);
  const filas = N.filas(leido);
  assert.equal(filas[0].productName, 'Calibración · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g · Cód. 0458-11-023');
  assert.equal(filas[2].productName, 'Calibración · Balanza de precisión · Marca X, 6 kg · Equipo nuevo');
  assert.equal(filas[3].productName, 'Viáticos');
  assert.ok(filas.every((f) => f.price === 0));
  assert.deepEqual(N.datosInstrumento(leido), [
    '0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g',
    '0458-11-024 · Báscula de piso · Mettler Toledo IND570 · Cap. 3000 kg',
    'NUEVO · Balanza de precisión · Marca X, 6 kg · por registrar',
  ]);
});

test('no deja equipos sin instrumento, sin código o repetidos', () => {
  const d = N.nueva(1, 'BOB');
  d.lineas.push(N.lineaNueva());
  d.lineas.push(Object.assign(N.lineaDeDatamet({ codigo: '0458-11-023', instrumento: 'Balanza', detalle: '' }), { costo: 1 }));
  d.lineas.push(Object.assign(N.lineaDeDatamet({ codigo: '0458-11-023', instrumento: 'Balanza', detalle: '' }), { costo: 1 }));
  d.lineas.push({ grupo: 'equipo', origen: 'datamet', codigo: '', nombre: 'Sin código', cantidad: 1, costo: 1 });
  const errores = N.validar(N.leer(N.escribir(d))).join(' | ');
  assert.match(errores, /falta el instrumento/);
  assert.match(errores, /0458-11-023 está dos veces/);
  assert.match(errores, /falta el código de DataMET/);
  const raro = N.leer(N.escribir(Object.assign(N.nueva(1, ''), { lineas: [{ grupo: 'equipo', origen: 'otro', codigo: 'X', nombre: 'A', cantidad: 1, costo: 0 }] })));
  assert.equal(raro.lineas[0].origen, 'nuevo', 'un origen desconocido cuenta como no registrado');
  assert.equal(raro.lineas[0].codigo, '', 'y no conserva un código que nadie eligió de DataMET');
});

test('los grupos cambian según el embudo y la configuración se valida', () => {
  assert.deepEqual(N.gruposPara(false).map((g) => g.id), ['mettler', 'almacen', 'externo']);
  assert.deepEqual(N.gruposPara(true).map((g) => g.id), ['equipo', 'almacen', 'externo']);
  const ok = N.leerConfig(Object.assign({}, CFG, { embudos: [0, 18], embudosServicios: [18] }));
  assert.deepEqual(N.validarConfig(ok), []);
  assert.equal(ok.campoEquipos, 'UF_CRM_1795618071');
  assert.match(N.validarConfig(Object.assign({}, ok, { embudosServicios: [20] })).join(' '), /también entre los embudos/);
  assert.match(N.validarConfig(Object.assign({}, ok, { campoEquipos: '' })).join(' '), /campo de la compañía/);
});

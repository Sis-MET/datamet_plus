// Seguimiento de los certificados (etapas), cálculo congelado desde la
// aprobación, servicios que usaron un certificado de un patrón y entrega al
// cliente (migración 041).
const test = require('node:test');
const assert = require('node:assert/strict');

// La base y quién es quién se simulan antes de cargar los servicios (los toman al cargarse).
const db = require('../src/config/db');
const transacciones = require('../src/services/calibration.db');
const aprobadores = require('../src/services/calibration.aprobadores');

let base;
let editor = true;
db.getPool = () => ({ request: () => new Request() });
transacciones.withTransaction = async (fn) => {
  const antes = structuredClone(base);
  try { return await fn(() => new Request()); } catch (error) { base = antes; throw error; }
};
aprobadores.personaCalibracion = async user => ({ usuario: user.usuario, nombre: 'Ana Pérez', jefe: false, revisor: false, editor });

const { etapaDe, seguimientoPublico } = require('../src/services/calibration.servicios');
const registros = require('../src/services/calibration.registros');
const { usosDeCertificado } = require('../src/services/calibration.patrones');
const entregas = require('../src/services/calibration.entregas');

// ─── Etapas ────────────────────────────────────────────────────────────────

test('la etapa sale del estado del registro y de su emisión vigente', () => {
  assert.equal(etapaDe({}), 'PENDIENTE');
  assert.equal(etapaDe({ estado: 'BORRADOR' }), 'PENDIENTE');
  assert.equal(etapaDe({ estado: 'EN_REVISION' }), 'EN_REVISION');
  assert.equal(etapaDe({ estado: 'OBSERVADO' }), 'DEVUELTO');
  assert.equal(etapaDe({ estado: 'APROBADO' }), 'APROBADO');
  // Autorizado: aprobado y por firmar.
  assert.equal(etapaDe({ estado: 'AUTORIZADO' }), 'APROBADO');
  assert.equal(etapaDe({ estado: 'EMITIDO', vigente: { numero: 'N', entrega: null } }), 'EMITIDO');
  assert.equal(etapaDe({ estado: 'EMITIDO', vigente: { numero: 'N', entrega: { fecha: '2026-12-10' } } }), 'ENTREGADO');
  // Reemitiéndose: el cliente ya tiene un certificado válido.
  assert.equal(etapaDe({ estado: 'BORRADOR', vigente: { numero: 'N', entrega: null } }), 'EMITIDO');
});

test('el seguimiento dice el n.º, la entrega y si se está reemitiendo', () => {
  const vigente = { numero: '0051-C01-30-26', emision: 1, firmaFecha: '2026-11-04', entrega: null };
  assert.deepEqual(seguimientoPublico({ estado: 'PENDIENTE' }), { etapa: 'PENDIENTE', reemision: false, certificado: null, entregas: false });
  const reemision = seguimientoPublico({ estado: 'EN_REVISION', vigente }, true);
  assert.equal(reemision.etapa, 'EMITIDO');
  assert.equal(reemision.reemision, true);
  assert.equal(reemision.certificado.numero, '0051-C01-30-26');
  assert.equal(reemision.entregas, true);
  const porFirmar = seguimientoPublico({ estado: 'AUTORIZADO', porFirmar: { numero: '0051-C01-31-26', emision: 1 } });
  assert.deepEqual(porFirmar.certificado, { numero: '0051-C01-31-26', emision: null, firmaFecha: null, entrega: null, porFirmar: 1 });
});

// ─── Cálculo congelado ─────────────────────────────────────────────────────

const punto = (n, error, U, conforme = true) => ({
  n, carga: n * 100, calculado: true, error, U, k: 2, presentacion: { error, U, k: 2 }, conformidad: { conforme },
});
const calculo = (certificado, puntos) => ({
  juegos: [{ codigo: 'E2-005', certificado }], termohigrometro: 'THB-01', puntos, calculado: true, provisional: false,
});

test('sin cambios en los patrones no hay diferencias', () => {
  const a = calculo('LP-1', [punto(1, 0.01, 0.02), punto(2, -0.01, 0.03)]);
  assert.deepEqual(registros.diferenciasCalculo(a, structuredClone(a)), []);
});

test('las diferencias nombran el certificado del patrón y cada valor que cambia', () => {
  const aprobado = calculo('LP-1', [punto(1, 0.01, 0.02), punto(2, -0.01, 0.03)]);
  const hoy = calculo('LP-2', [punto(1, 0.01, 0.025), punto(2, -0.01, 0.03, false), punto(3, 0, 0.04)]);
  const cambios = registros.diferenciasCalculo(aprobado, hoy);
  assert.deepEqual(cambios.map(c => c.que), ['Pesas patrón', 'Punto 1: U', 'Punto 2: conformidad', 'Punto 3']);
  assert.equal(cambios[0].antes, 'E2-005 (cert. LP-1)');
  assert.equal(cambios[0].ahora, 'E2-005 (cert. LP-2)');
  assert.equal(cambios[1].antes, '0,02');
  assert.equal(cambios[1].ahora, '0,025');
  assert.equal(cambios[2].ahora, 'no conforme');
});

test('un registro emitido muestra lo aprobado aunque el patrón tenga un certificado nuevo', () => {
  const aprobado = calculo('LP-1', [punto(1, 0.01, 0.02)]);
  // Hoy el patrón tiene otros valores: el cálculo «vivo» ya no es igual.
  const vivo = calculo('LP-1', [punto(1, 0.012, 0.02)]);
  for (const estado of ['APROBADO', 'AUTORIZADO', 'EMITIDO']) {
    const registro = { estado, revisado_por: 'jefe', revisado_en: '2026-11-03T13:00:00' };
    const { calculo: mostrado, congelado } = registros.calculoDelRegistro({ registro, vivo, aprobado });
    assert.equal(mostrado, aprobado, `${estado}: se muestra el aprobado`);
    assert.equal(congelado.vigente, true);
    assert.equal(congelado.aprobadoEn, '2026-11-03T13:00:00Z');
    assert.deepEqual(congelado.patrones, [{ codigo: 'E2-005', certificado: 'LP-1' }]);
    assert.deepEqual(congelado.diferencias.map(c => c.que), ['Punto 1: error']);
  }
});

test('un borrador recalcula; en una reemisión se compara con lo aprobado', () => {
  const aprobado = calculo('LP-1', [punto(1, 0.01, 0.02)]);
  const vivo = calculo('LP-1', [punto(1, 0.012, 0.02)]);
  const borrador = { estado: 'BORRADOR' };
  // Reabierto antes de emitir: lo aprobado ya no rige.
  assert.deepEqual(registros.calculoDelRegistro({ registro: borrador, vivo, aprobado }), { calculo: vivo, congelado: null });
  const reemision = registros.calculoDelRegistro({ registro: borrador, vivo, aprobado, reemision: true });
  assert.equal(reemision.calculo, vivo);
  assert.equal(reemision.congelado.vigente, false);
  assert.equal(reemision.congelado.diferencias.length, 1);
  // Sin registro o sin resultado guardado: el cálculo de hoy.
  assert.deepEqual(registros.calculoDelRegistro({ registro: null, vivo, aprobado: null }), { calculo: vivo, congelado: null });
});

// ─── Servicios que usaron un certificado ───────────────────────────────────

test('cada servicio queda con el certificado del patrón que regía en su fecha', () => {
  const certificados = [
    { id: 1, numero: 'LP-1', fecha: '2025-06-01', vence: null, anulado: false },
    { id: 2, numero: 'LP-2', fecha: '2026-06-01', vence: null, anulado: false },
  ];
  const usos = [
    { codigo: 'A', fecha: '2026-03-10', patrones: [{ equipoId: 9, codigo: 'E2-005', uso: 'PESAS' }] },
    { codigo: 'B', fecha: '2026-07-01', patrones: [{ equipoId: 9, codigo: 'E2-005', uso: 'PESAS' }] },
    { codigo: 'C', fecha: '2026-03-12', patrones: [{ equipoId: 4, codigo: 'F1-001', uso: 'PESAS' }] },
    { codigo: 'D', fecha: '2026-05-30', patrones: [{ equipoId: 9, codigo: 'E2-005', uso: 'PESAS' }] },
  ];
  const seguimiento = new Map([
    ['A', { estado: 'EMITIDO', vigente: { numero: '0051-C01-30-26' } }],
    ['D', { estado: 'BORRADOR', vigente: null }],
  ]);
  // A se aprobó con LP-1: su cálculo quedó congelado con ese certificado.
  const aprobados = new Map([['A', { juegos: [{ codigo: 'E2-005', certificado: 'LP-1' }] }]]);
  const anterior = usosDeCertificado({ equipoId: 9, certificado: certificados[0], certificados, usos, seguimiento, aprobados });
  assert.deepEqual(anterior.map(u => u.codigo), ['D', 'A']);
  assert.deepEqual(anterior.find(u => u.codigo === 'A').congelado, { certificado: 'LP-1', coincide: true });
  assert.equal(anterior.find(u => u.codigo === 'A').numero, '0051-C01-30-26');
  // D no está aprobado: se calcula con los datos de hoy (sin congelar).
  assert.equal(anterior.find(u => u.codigo === 'D').congelado, null);
  const nuevo = usosDeCertificado({ equipoId: 9, certificado: certificados[1], certificados, usos, seguimiento, aprobados });
  assert.deepEqual(nuevo.map(u => u.codigo), ['B']);
});

// ─── Entrega al cliente ────────────────────────────────────────────────────

test('la entrega exige una emisión firmada, una fecha posible y motivo para corregir', () => {
  const hoy = '2026-12-15';
  const emision = { firmaFecha: '2026-12-01', entregaFecha: null };
  assert.equal(entregas.problemaDeEntrega({ emision, fecha: '2026-12-10', hoy }), null);
  assert.match(entregas.problemaDeEntrega({ emision: null, fecha: '2026-12-10', hoy }), /no tiene un certificado emitido/);
  assert.match(entregas.problemaDeEntrega({ emision, fecha: '2026-12-16', hoy }), /posterior a hoy/);
  assert.match(entregas.problemaDeEntrega({ emision, fecha: '2026-11-30', hoy }), /anterior a la firma/);
  const entregada = { ...emision, entregaFecha: '2026-12-05' };
  assert.match(entregas.problemaDeEntrega({ emision: entregada, fecha: '2026-12-10', hoy }), /escribe el motivo/);
  assert.equal(entregas.problemaDeEntrega({ emision: entregada, fecha: '2026-12-10', hoy, motivo: 'Fecha mal anotada' }), null);
  assert.equal(entregas.textoEntrega({ fecha: '2026-12-10', medio: 'CORREO', destino: 'compras@cliente.bo' }), '2026-12-10 · Correo electrónico · compras@cliente.bo');
});

// Base simulada para registrar entregas.
const reiniciar = () => {
  base = {
    filas: new Map([
      ['SRV-1', { registro_id: 1, id: 11, numero: '0051-C01-30-26', emision: 1, firma_fecha: '2026-12-01', entrega_fecha: null }],
      ['SRV-2', { registro_id: 2, id: 12, numero: '0051-C01-31-26', emision: 1, firma_fecha: '2026-12-02', entrega_fecha: null }],
      ['SRV-3', { registro_id: 3, id: null, numero: null, emision: null, firma_fecha: null, entrega_fecha: null }],
    ]),
    historial: [],
  };
};
class Request {
  constructor() { this.p = {}; }
  input(nombre, _tipo, valor) { this.p[nombre] = valor; return this; }
  async query(q) {
    if (q.includes('COL_LENGTH')) return { recordset: [{ largo: 3 }] };
    if (q.includes('FROM dbo.CAL_REGISTROS r WITH')) {
      const fila = base.filas.get(this.p.codigo);
      return { recordset: fila ? [structuredClone(fila)] : [] };
    }
    if (q.includes('UPDATE dbo.CAL_EMISIONES SET entrega_fecha')) {
      const fila = [...base.filas.values()].find(f => f.id === this.p.id);
      Object.assign(fila, { entrega_fecha: this.p.fecha, entrega_medio: this.p.medio, entrega_destino: this.p.destino, entregado_por: this.p.usuario });
      return { recordset: [] };
    }
    if (q.includes('INSERT INTO dbo.CAL_REGISTROS_HISTORIAL')) {
      base.historial.push({ registro: this.p.id, accion: this.p.accion, detalle: this.p.detalle, cambios: JSON.parse(this.p.cambios) });
      return { recordset: [] };
    }
    throw new Error(`SQL inesperado: ${q}`);
  }
}

test('registrar la entrega de varios certificados de un SECA, todo o nada', async () => {
  const usuario = { id: 3, usuario: 'aperez' };
  const pedido = { codigos: ['SRV-1', 'SRV-2'], fecha: '2026-12-05', medio: 'CORREO', destino: 'compras@cliente.bo' };
  reiniciar();

  editor = false;
  await assert.rejects(entregas.registrarEntrega(pedido, usuario), e => e.statusCode === 403);
  editor = true;

  // Uno sin certificado emitido: no se registra ninguno.
  await assert.rejects(entregas.registrarEntrega({ ...pedido, codigos: ['SRV-1', 'SRV-3'] }, usuario), /no tiene un certificado emitido/);
  assert.equal(base.filas.get('SRV-1').entrega_fecha, null);

  const resultado = await entregas.registrarEntrega(pedido, usuario);
  assert.equal(resultado.registradas, 2);
  assert.equal(base.filas.get('SRV-2').entrega_medio, 'CORREO');
  assert.deepEqual(base.historial.map(h => h.accion), ['ENTREGA', 'ENTREGA']);
  assert.match(base.historial[0].detalle, /0051-C01-30-26, emisión 01, entregado al cliente \(correo electrónico\)/);

  // Corregirla exige motivo y deja el antes y el después.
  await assert.rejects(entregas.registrarEntrega({ ...pedido, codigos: ['SRV-1'], fecha: '2026-12-06' }, usuario), /escribe el motivo/);
  await entregas.registrarEntrega({ ...pedido, codigos: ['SRV-1'], fecha: '2026-12-06', motivo: 'Se envió un día después' }, usuario);
  const correccion = base.historial.at(-1);
  assert.equal(correccion.detalle, 'Entrega de la emisión 01 corregida');
  assert.deepEqual(correccion.cambios, [{
    campo: 'entrega',
    antes: '2026-12-05 · Correo electrónico · compras@cliente.bo',
    despues: '2026-12-06 · Correo electrónico · compras@cliente.bo',
  }]);
});

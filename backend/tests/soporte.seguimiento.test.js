// Seguimiento de los informes de Soporte técnico (etapas, como en
// Calibración) y su entrega al cliente (migración 042).
const test = require('node:test');
const assert = require('node:assert/strict');

// La base y quién edita se simulan antes de cargar los servicios (los toman al cargarse).
const db = require('../src/config/db');
const transacciones = require('../src/services/calibration.db');
const permisosSoporte = require('../src/services/soporte.permisos');

let base;
let editor = true;
let columnas = true;
class Request {
  constructor() { this.params = {}; }
  input(nombre, _tipo, valor) { this.params[nombre] = valor; return this; }
  async query(texto) {
    const p = this.params;
    const result = rows => ({ recordset: structuredClone(rows) });
    if (texto.includes('COL_LENGTH')) return result([{ largo: columnas ? 4 : null }]);
    if (texto.includes('INSERT INTO dbo.ST_INFORMES_HISTORIAL')) {
      base.historial.push({ informe: p.informe, accion: p.accion, detalle: p.detalle, motivo: p.motivo, cambios: JSON.parse(p.cambios), revision: p.revision });
      return result([]);
    }
    if (texto.includes('UPDATE dbo.ST_INFORMES SET entrega_revision')) {
      const informe = base.informes.find(i => i.id === p.id);
      Object.assign(informe, {
        entrega_revision: p.revision, entrega_fecha: p.fecha, entrega_medio: p.medio, entrega_destino: p.destino,
        entrega_obs: p.obs, entregado_por: p.usuario, entregado_nombre: p.nombre, entregado_en: '2026-12-15T14:00:00',
      });
      return result([]);
    }
    if (texto.includes('FROM dbo.ST_INFORMES i WITH (UPDLOCK, HOLDLOCK)')) {
      return result(base.informes.filter(i => i.tipo === p.tipo && i.codigo === p.codigo));
    }
    throw new Error(`Consulta no simulada: ${texto}`);
  }
}
db.getPool = () => ({ request: () => new Request() });
transacciones.withTransaction = async (fn) => {
  const antes = structuredClone(base);
  try { return await fn(() => new Request()); } catch (error) { base = antes; throw error; }
};
permisosSoporte.exigirEditor = async (user) => {
  if (!editor) throw Object.assign(new Error('Solo el área de Soporte Técnico puede modificar los informes.'), { statusCode: 403 });
  return { usuario: user.usuario, nombre: 'Ana Pérez' };
};

const entregas = require('../src/services/soporte.entregas');
const { buildGroupsQuery, buildListQuery, mapFila, mapGrupo, mapResumen } = require('../src/services/soporte.lista');
const { parse } = require('../src/services/soporte.validation');

const filtros = (valores = {}) => parse('filtros', valores);
const params = (query) => Object.fromEntries(query.params.map(param => [param.name, param.value]));
const hoy = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);

// ─── Etapas ────────────────────────────────────────────────────────────────

test('la etapa sale del estado del informe y de su validación', () => {
  const { etapaDe } = entregas;
  assert.equal(etapaDe(null), 'PENDIENTE');
  assert.equal(etapaDe({ estado: 'BORRADOR', validacion_estado: 'BORRADOR' }), 'PENDIENTE');
  assert.equal(etapaDe({ estado: 'BORRADOR', validacion_estado: 'PENDIENTE' }), 'EN_REVISION');
  assert.equal(etapaDe({ estado: 'BORRADOR', validacion_estado: 'OBSERVADO' }), 'DEVUELTO');
  assert.equal(etapaDe({ estado: 'BORRADOR', validacion_estado: 'APROBADO' }), 'APROBADO');
  assert.equal(etapaDe({ estado: 'EMITIDO', validacion_estado: 'APROBADO' }), 'EMITIDO');
  assert.equal(etapaDe({ estado: 'EMITIDO' }, { entregada: true }), 'ENTREGADO');
  // Reemitiéndose: el cliente tiene la revisión vigente, aunque la siguiente esté en validación.
  assert.equal(etapaDe({ estado: 'EN_REVISION', validacion_estado: 'PENDIENTE' }), 'EMITIDO');
});

test('la etapa en SQL dice lo mismo y sin la migración 042 no llega a entregado', () => {
  const sin = entregas.etapaSql();
  const con = entregas.etapaSql({ entregas: true });
  assert.doesNotMatch(sin, /entrega_revision|ENTREGADO/);
  assert.match(con, /WHEN i\.estado <> 'BORRADOR' THEN CASE WHEN i\.entrega_revision = i\.revision THEN 'ENTREGADO' ELSE 'EMITIDO' END/);
  for (const [validacion, etapa] of [['PENDIENTE', 'EN_REVISION'], ['OBSERVADO', 'DEVUELTO'], ['APROBADO', 'APROBADO']]) {
    assert.match(con, new RegExp(`WHEN i\\.validacion_estado = '${validacion}' THEN '${etapa}'`));
  }
});

// ─── Lista ─────────────────────────────────────────────────────────────────

test('la lista filtra por etapa y los conteos de la barra no', () => {
  const query = buildListQuery(filtros({ etapa: 'emitido' }), { entregas: true });
  assert.equal(params(query.rows).etapa, 'EMITIDO');
  assert.match(query.rows.text, /AS etapa/);
  assert.match(query.rows.text, /i\.entrega_revision, CONVERT\(varchar\(10\), i\.entrega_fecha, 23\) AS entrega_fecha/);
  assert.equal(params(query.counts).etapa, undefined);
  assert.match(query.counts.text, /GROUP BY f\.tipo, CASE WHEN i\.id IS NULL THEN 'PENDIENTE' ELSE i\.estado END, CASE WHEN i\.id IS NULL/);

  // Sin la migración 042 no se leen las columnas de la entrega.
  const sin = buildListQuery(filtros(), { entregas: false });
  assert.doesNotMatch(sin.rows.text, /entrega_/);
  assert.throws(() => filtros({ etapa: 'archivado' }), /Etapa inválida/);
});

test('con una etapa elegida salen los grupos que la tienen, con la barra de todos sus informes', () => {
  const query = buildGroupsQuery(filtros({ por: 'otst', etapa: 'EMITIDO' }), { entregas: true });
  assert.match(query.grupos.text, /HAVING SUM\(CASE WHEN etapa = @etapa THEN 1 ELSE 0 END\) > 0/);
  assert.match(query.grupos.text, /SUM\(CASE WHEN etapa = 'ENTREGADO' THEN 1 ELSE 0 END\) AS etapa_entregado/);
  assert.equal(params(query.grupos).etapa, 'EMITIDO');
  // La base no filtra por etapa: la barra del grupo cuenta todo.
  assert.doesNotMatch(query.grupos.text.split('SELECT clave')[0], /@etapa/);
  assert.equal(params(query.detalle(['26-0285-51-S01'])).etapa, undefined);

  const todos = buildGroupsQuery(filtros({ por: 'otst' }));
  assert.doesNotMatch(todos.grupos.text, /HAVING|@etapa/);
  assert.match(todos.grupos.text, /COUNT\(\*\) AS coinciden/);
});

test('resumen por etapa y de un grupo', () => {
  const rows = [
    { tipo: 'MPR', estado: 'PENDIENTE', etapa: 'PENDIENTE', cantidad: 4 },
    { tipo: 'MPR', estado: 'EMITIDO', etapa: 'ENTREGADO', cantidad: 2 },
    { tipo: 'MPA', estado: 'EMITIDO', etapa: 'EMITIDO', cantidad: 3 },
  ];
  const resumen = mapResumen(rows, { tipo: 'MPR', etapa: 'ENTREGADO' });
  // La barra respeta el tipo, no la etapa elegida.
  assert.deepEqual(resumen.etapas, { PENDIENTE: 4, EN_REVISION: 0, DEVUELTO: 0, APROBADO: 0, EMITIDO: 0, ENTREGADO: 2 });
  // Los tipos respetan la etapa elegida.
  assert.equal(resumen.tipos.MPR, 2);
  assert.equal(resumen.tipos.MPA, 0);

  const grupo = mapGrupo({
    clave: 'OT', total: 5, pendientes: 1, borradores: 1, emitidos: 3, en_revision: 0, coinciden: 2,
    etapa_pendiente: 1, etapa_en_revision: 1, etapa_devuelto: 0, etapa_aprobado: 0, etapa_emitido: 2, etapa_entregado: 1,
  }, []);
  assert.deepEqual(grupo.etapas, { PENDIENTE: 1, EN_REVISION: 1, DEVUELTO: 0, APROBADO: 0, EMITIDO: 2, ENTREGADO: 1 });
  assert.equal(grupo.coinciden, 2);
});

test('la fila lleva la entrega solo si es de la revisión vigente', () => {
  const fila = (valores) => mapFila({
    tipo: 'MPR', codigo_registro: 'C', otst: 'OT', cod_metrica: '0015-41-001', estado: 'EMITIDO', etapa: 'ENTREGADO',
    revision: 1, entrega_revision: 1, entrega_fecha: '2026-12-10', entrega_medio: 'CORREO', entrega_destino: ' compras@x.bo ', ...valores,
  });
  assert.deepEqual(fila().entrega, { fecha: '2026-12-10', medio: 'CORREO', medioTexto: 'Correo electrónico', destino: 'compras@x.bo' });
  assert.equal(fila().etapa, 'ENTREGADO');
  // Entregada la Rev. 0; la Rev. 1 todavía no.
  assert.equal(fila({ entrega_revision: 0, etapa: 'EMITIDO' }).entrega, null);
  assert.equal(fila({ entrega_fecha: null }).entrega, null);
  assert.equal(mapFila({ tipo: 'MPR', codigo_registro: 'C', estado: 'PENDIENTE' }).etapa, 'PENDIENTE');
});

// ─── Entrega ───────────────────────────────────────────────────────────────

test('la entrega exige un informe emitido, una fecha posible y motivo para corregir', () => {
  const { problemaDeEntrega } = entregas;
  const emitido = { estado: 'EMITIDO', revision: 0 };
  const caso = (valores) => problemaDeEntrega({ informe: emitido, emitidoDia: '2026-12-01', fecha: '2026-12-05', hoy: '2026-12-15', ...valores });
  assert.equal(caso(), null);
  assert.match(caso({ informe: { estado: 'BORRADOR' } }), /todavía no se emitió/);
  assert.match(caso({ informe: null }), /todavía no se emitió/);
  assert.match(caso({ fecha: '2026-12-16' }), /posterior a hoy/);
  assert.match(caso({ fecha: '2026-11-30' }), /anterior a la emisión de la Rev\. 0 \(2026-12-01\)/);
  // Con una revisión abierta se entrega la vigente.
  assert.equal(caso({ informe: { estado: 'EN_REVISION', revision: 1 } }), null);

  const entregado = { ...emitido, entrega_revision: 0, entrega_fecha: '2026-12-03', entrega_medio: 'IMPRESO' };
  assert.match(caso({ informe: entregado }), /ya tiene registrada la entrega del 2026-12-03/);
  assert.equal(caso({ informe: entregado, motivo: 'Se envió por correo, no impreso' }), null);
  // La entrega de una revisión anterior no se corrige: la vigente se entrega aparte.
  assert.equal(caso({ informe: { ...entregado, revision: 1 } }), null);
});

const informe = (valores) => ({
  id: 1, tipo: 'MPR', codigo: 'ST-001', numero: '26-0285-51-S01-001', estado: 'EMITIDO', revision: 0, emitido_dia: '2026-12-01',
  entrega_revision: null, entrega_fecha: null, entrega_medio: null, entrega_destino: null, entrega_obs: null, ...valores,
});
const pedido = (valores) => ({
  informes: [{ tipo: 'MPR', codigo: 'ST-001' }, { tipo: 'MPA', codigo: 'ST-002' }],
  fecha: hoy(), medio: 'CORREO', destino: 'compras@cliente.bo', observaciones: null, motivo: null, ...valores,
});
const usuario = { usuario: 'ana' };

test('registrar la entrega de los informes de una OTST, todo o nada', async () => {
  base = {
    informes: [informe(), informe({ id: 2, tipo: 'MPA', codigo: 'ST-002', numero: '26-0285-51-S01-002', estado: 'EN_REVISION', revision: 1 })],
    historial: [],
  };
  const resultado = await entregas.registrarEntrega(pedido(), usuario);
  assert.equal(resultado.registradas, 2);
  assert.equal(base.informes[1].entrega_revision, 1);
  assert.equal(base.informes[0].entregado_nombre, 'Ana Pérez');
  assert.equal(base.historial.length, 2);
  assert.equal(base.historial[0].accion, 'ENTREGA');
  assert.match(base.historial[0].detalle, /Rev\. 0 entregada al cliente \(correo electrónico\)/);
  assert.deepEqual(base.historial[1].cambios, [{ campo: 'entrega', antes: null, despues: `${hoy()} · Correo electrónico · compras@cliente.bo` }]);

  // Corregir sin motivo: no se registra ninguno.
  await assert.rejects(entregas.registrarEntrega(pedido({ medio: 'IMPRESO' }), usuario), /ya tiene registrada la entrega/);
  assert.equal(base.historial.length, 2);
  assert.equal(base.informes[0].entrega_medio, 'CORREO');

  // Con motivo se corrige y queda el valor anterior.
  const correccion = await entregas.registrarEntrega(pedido({ medio: 'IMPRESO', motivo: 'Se entregó impreso en planta', informes: [{ tipo: 'MPR', codigo: 'ST-001' }] }), usuario);
  assert.equal(correccion.registradas, 1);
  assert.match(base.historial[2].detalle, /Entrega de la Rev\. 0 corregida/);
  assert.match(base.historial[2].cambios[0].antes, /Correo electrónico/);

  // Uno sin emitir: no se registra ninguno.
  base.informes.push(informe({ id: 3, tipo: 'VFI', codigo: 'ST-003', estado: 'BORRADOR' }));
  await assert.rejects(
    entregas.registrarEntrega(pedido({ informes: [{ tipo: 'VFI', codigo: 'ST-003' }] }), usuario),
    error => error.statusCode === 409 && /todavía no se emitió/.test(error.message),
  );
});

test('la entrega la registra el área y requiere la migración 042', async () => {
  base = { informes: [informe()], historial: [] };
  editor = false;
  await assert.rejects(entregas.registrarEntrega(pedido(), usuario), error => error.statusCode === 403);
  editor = true;
  assert.throws(() => parse('entrega', pedido({ medio: 'OTRO' })), /escriba cómo se entregó/);
  assert.throws(() => parse('entrega', pedido({ informes: [] })), /al menos un informe/);
  assert.equal(parse('entrega', pedido({ informes: [{ tipo: 'mpr', codigo: 'ST-001' }] })).informes[0].tipo, 'MPR');
});

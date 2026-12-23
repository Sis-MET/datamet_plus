/**
 * Piezas compartidas de Negociaciones: consultas con aviso si falta la
 * migración 044, quién hace el cambio y la lectura de embudos y etapas.
 *
 * La base está en nivel de compatibilidad 110: no se usa OPENJSON ni
 * STRING_AGG.
 */
const db = require('../config/db');
const transacciones = require('./calibration.db');
const { httpError, leerPide } = require('./negociaciones.domain');

const { sql } = db;

const sinMigracion = (error) => /Invalid object name '(dbo\.)?CRM_/i.test(error?.message || '');

const run = async (text, params = [], request = db.getPool().request()) => {
  for (const [name, type, value] of params) request.input(name, type, value);
  try {
    const result = await request.query(text);
    return result.recordset ?? [];
  } catch (error) {
    if (sinMigracion(error)) {
      throw httpError(503, 'Falta aplicar la migración 044 (pnpm migrate en backend): Negociaciones todavía no tiene sus tablas.');
    }
    throw error;
  }
};

/** Usuario de la sesión, con su nombre de DATA_USERS para el historial. */
const actorDe = async (user, request) => {
  const usuario = String(user?.usuario || '').slice(0, 50) || 'desconocido';
  const [fila] = await run(
    `SELECT TOP (1) LTRIM(RTRIM(CONCAT(nombre1, ' ', apellido1))) AS nombre FROM DATA_USERS WHERE usuario = @usuario`,
    [['usuario', sql.NVarChar(50), usuario]], request,
  );
  return { usuario, nombre: fila?.nombre?.slice(0, 120) || null };
};

const mapEtapa = (row) => ({
  id: row.id,
  embudoId: row.embudo_id,
  nombre: row.nombre,
  ayuda: row.ayuda || null,
  color: row.color,
  orden: row.orden,
  resultado: row.resultado,
  diasAviso: row.dias_aviso ?? null,
  pide: leerPide(row.pide),
  activo: Boolean(row.activo),
  ...(row.fichas === undefined ? {} : { fichas: row.fichas }),
});

const mapEmbudo = (row, etapas) => ({
  id: row.id,
  nombre: row.nombre,
  descripcion: row.descripcion || null,
  orden: row.orden,
  activo: Boolean(row.activo),
  deBitrix: row.bitrix_id !== null,
  version: row.version,
  etapas,
});

/**
 * Embudos con sus etapas en orden. `todos` incluye los inactivos y cuenta las
 * fichas de cada etapa; `bloquear` los reserva dentro de una transacción.
 */
const leerEmbudos = async ({ todos = false, id = null, newRequest = null, bloquear = false } = {}) => {
  const request = () => (newRequest ? newRequest() : db.getPool().request());
  const bloqueo = bloquear ? 'WITH (UPDLOCK, HOLDLOCK)' : '';
  const embudos = await run(
    `SELECT id, nombre, descripcion, orden, activo, bitrix_id, version FROM dbo.CRM_EMBUDOS ${bloqueo}
     WHERE (@id IS NULL OR id = @id) ${todos ? '' : 'AND activo = 1'} ORDER BY orden, id`,
    [['id', sql.Int, id]], request(),
  );
  const etapas = await run(
    `SELECT e.id, e.embudo_id, e.nombre, e.ayuda, e.color, e.orden, e.resultado, e.dias_aviso, e.pide, e.activo
       ${todos ? ', (SELECT COUNT(*) FROM dbo.CRM_NEGOCIACIONES n WHERE n.etapa_id = e.id AND n.anulada_en IS NULL) AS fichas' : ''}
     FROM dbo.CRM_ETAPAS e ${bloqueo}
     WHERE (@id IS NULL OR e.embudo_id = @id) ${todos ? '' : 'AND e.activo = 1'} ORDER BY e.orden, e.id`,
    [['id', sql.Int, id]], request(),
  );
  return embudos.map(embudo => mapEmbudo(embudo, etapas.filter(etapa => etapa.embudo_id === embudo.id).map(mapEtapa)));
};

const registrarMovimiento = (request, { negociacionId, tipo, detalle, etapaAntes = null, etapaDespues = null, antes = null, despues = null, actor }) => run(
  `INSERT INTO dbo.CRM_MOVIMIENTOS (negociacion_id, tipo, detalle, etapa_antes, etapa_despues, antes, despues, usuario, nombre)
   VALUES (@negociacionId, @tipo, @detalle, @etapaAntes, @etapaDespues, @antes, @despues, @usuario, @nombre)`,
  [
    ['negociacionId', sql.Int, negociacionId],
    ['tipo', sql.VarChar(12), tipo],
    ['detalle', sql.NVarChar(2000), String(detalle).slice(0, 2000)],
    ['etapaAntes', sql.Int, etapaAntes],
    ['etapaDespues', sql.Int, etapaDespues],
    ['antes', sql.NVarChar(sql.MAX), antes ? JSON.stringify(antes) : null],
    ['despues', sql.NVarChar(sql.MAX), despues ? JSON.stringify(despues) : null],
    ['usuario', sql.NVarChar(50), actor.usuario],
    ['nombre', sql.NVarChar(120), actor.nombre],
  ], request,
);

const registrarConfiguracion = (request, { embudoId = null, accion, detalle, antes = null, despues = null, actor }) => run(
  `INSERT INTO dbo.CRM_CONFIG_HISTORIAL (embudo_id, accion, detalle, antes, despues, usuario, nombre)
   VALUES (@embudoId, @accion, @detalle, @antes, @despues, @usuario, @nombre)`,
  [
    ['embudoId', sql.Int, embudoId],
    ['accion', sql.VarChar(12), accion],
    ['detalle', sql.NVarChar(2000), String(detalle).slice(0, 2000)],
    ['antes', sql.NVarChar(sql.MAX), antes ? JSON.stringify(antes) : null],
    ['despues', sql.NVarChar(sql.MAX), despues ? JSON.stringify(despues) : null],
    ['usuario', sql.NVarChar(50), actor.usuario],
    ['nombre', sql.NVarChar(120), actor.nombre],
  ], request,
);

module.exports = {
  actorDe,
  leerEmbudos,
  registrarConfiguracion,
  registrarMovimiento,
  run,
  sql,
  withTransaction: (trabajo) => transacciones.withTransaction(trabajo),
};

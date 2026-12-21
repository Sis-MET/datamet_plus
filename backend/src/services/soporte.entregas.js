/**
 * Seguimiento de los informes de Soporte técnico y su entrega al cliente
 * (migración 042), con las mismas etapas que los certificados de Calibración:
 *
 *   pendiente → en revisión (validación) o devuelto → aprobado → emitido → entregado
 *
 * La etapa sale del estado del informe y de su validación (ver ETAPA_SQL y
 * etapaDe, que dicen lo mismo). Un informe con una revisión abierta
 * (reemisión) sigue en emitido o entregado: el cliente tiene la revisión
 * vigente.
 *
 * La entrega es de la revisión vigente: al reemitir, la revisión nueva queda
 * sin entregar. Se registran la fecha, el medio, a quién y quién lo registra;
 * también varios informes a la vez (los de una OTST suelen enviarse juntos).
 * Corregirla exige motivo y deja el valor anterior y el nuevo en el historial.
 *
 * Sin la migración 042 no hay columnas de entrega: la lectura las omite y
 * registrar responde 503.
 */
const { getPool, sql } = require('../config/db');
const { withTransaction } = require('./calibration.db');
const { httpError, text } = require('./soporte.validation');
const { exigirEditor } = require('./soporte.permisos');

const MEDIOS = { CORREO: 'Correo electrónico', IMPRESO: 'Impreso', OTRO: 'Otro medio' };
const MAX_INFORMES = 100;
const EMITIDOS = ['EMITIDO', 'EN_REVISION'];

const limpio = (value) => (value === null || value === undefined ? null : text(value) || null);

// ─── Columnas ──────────────────────────────────────────────────────────────

// Solo se recuerda que existen: si se aplica la migración con el servidor
// encendido, se ven sin reiniciarlo.
let conEntregas = false;

/** ¿Tiene ST_INFORMES las columnas de la entrega (migración 042)? */
const hayEntregas = async (createRequest = () => getPool().request()) => {
  if (conEntregas) return true;
  try {
    const result = await createRequest().query("SELECT COL_LENGTH('dbo.ST_INFORMES', 'entrega_revision') AS largo");
    conEntregas = result.recordset[0]?.largo != null;
  } catch {
    // Sin poder consultarlo, como si faltara: nada depende de la entrega.
    return false;
  }
  return conEntregas;
};

/** Columnas de la entrega para un SELECT de ST_INFORMES (alias de la tabla). */
const COLUMNAS_ENTREGA = (alias = '') => {
  const a = alias ? `${alias}.` : '';
  return `${a}entrega_revision, CONVERT(varchar(10), ${a}entrega_fecha, 23) AS entrega_fecha, ${a}entrega_medio,
    ${a}entrega_destino, ${a}entrega_obs, ${a}entregado_por, ${a}entregado_nombre,
    CONVERT(varchar(19), ${a}entregado_en, 126) AS entregado_en`;
};

/**
 * Etapa del informe en SQL (alias `i` de ST_INFORMES; sin fila, pendiente).
 * Sin la migración 042 un informe emitido no pasa a entregado.
 */
const etapaSql = ({ entregas = false } = {}) => `CASE WHEN i.id IS NULL THEN 'PENDIENTE'
    WHEN i.estado <> 'BORRADOR' THEN ${entregas ? "CASE WHEN i.entrega_revision = i.revision THEN 'ENTREGADO' ELSE 'EMITIDO' END" : "'EMITIDO'"}
    WHEN i.validacion_estado = 'PENDIENTE' THEN 'EN_REVISION'
    WHEN i.validacion_estado = 'OBSERVADO' THEN 'DEVUELTO'
    WHEN i.validacion_estado = 'APROBADO' THEN 'APROBADO'
    ELSE 'PENDIENTE' END`;

// ─── Reglas puras ──────────────────────────────────────────────────────────

/**
 * La entrega guardada en una fila de ST_INFORMES, o null. Es de la revisión
 * `entrega_revision`, que puede ser anterior a la vigente.
 */
const entregaDe = (row) => (row?.entrega_fecha && row.entrega_revision !== null && row.entrega_revision !== undefined ? {
  revision: Number(row.entrega_revision),
  fecha: row.entrega_fecha,
  medio: row.entrega_medio,
  medioTexto: MEDIOS[row.entrega_medio] || row.entrega_medio,
  destino: limpio(row.entrega_destino),
  observaciones: limpio(row.entrega_obs),
  registradoPor: limpio(row.entregado_nombre) || limpio(row.entregado_por),
  registradoEn: row.entregado_en ? `${row.entregado_en}Z` : null,
} : null);

/** La entrega de la revisión vigente del informe, o null si esa revisión no se entregó. */
const entregaVigente = (row) => {
  const entrega = entregaDe(row);
  return entrega && EMITIDOS.includes(row.estado) && entrega.revision === (row.revision ?? 0) ? entrega : null;
};

/**
 * Etapa del informe: la misma regla que ETAPA_SQL. `informe` es la fila de
 * ST_INFORMES (null: todavía no se empezó); `entregada`, si la revisión
 * vigente se entregó.
 */
const etapaDe = (informe, { entregada = false } = {}) => {
  if (!informe) return 'PENDIENTE';
  if (informe.estado && informe.estado !== 'BORRADOR') return entregada ? 'ENTREGADO' : 'EMITIDO';
  return { PENDIENTE: 'EN_REVISION', OBSERVADO: 'DEVUELTO', APROBADO: 'APROBADO' }[informe.validacion_estado] || 'PENDIENTE';
};

/** Texto de una entrega para el historial: «2026-12-12 · Correo electrónico · compras@…». */
const textoEntrega = (entrega) => (entrega
  ? [entrega.fecha, MEDIOS[entrega.medio] || entrega.medio, limpio(entrega.destino)].filter(Boolean).join(' · ')
  : null);

/**
 * Valida la entrega de un informe. `emitidoDia`: día (AAAA-MM-DD) en que se
 * emitió la revisión vigente; `hoy`: fecha local. Devuelve null si se puede
 * registrar, o el motivo por el que no.
 */
const problemaDeEntrega = ({ informe, emitidoDia, fecha, hoy, motivo }) => {
  if (!informe || !EMITIDOS.includes(informe.estado)) return 'todavía no se emitió';
  if (fecha > hoy) return 'la fecha de entrega no puede ser posterior a hoy';
  if (emitidoDia && fecha < emitidoDia) return `la fecha de entrega es anterior a la emisión de la Rev. ${informe.revision ?? 0} (${emitidoDia})`;
  const vigente = entregaVigente(informe);
  if (vigente && !limpio(motivo)) return `ya tiene registrada la entrega del ${vigente.fecha}: para corregirla, escriba el motivo`;
  return null;
};

/** Fecha de hoy en Bolivia (UTC−4). */
const hoyBolivia = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);

// ─── Lectura ───────────────────────────────────────────────────────────────

/**
 * Seguimiento de un informe para su página: etapa, entrega de la revisión
 * vigente y la última registrada (si fue de una revisión anterior).
 */
const seguimientoDe = async (informe) => {
  const entregas = await hayEntregas();
  if (!informe) return { etapa: 'PENDIENTE', entrega: null, entregaAnterior: null, entregas };
  let fila = null;
  if (entregas) {
    const result = await getPool().request()
      .input('id', sql.Int, informe.id)
      .query(`SELECT estado, revision, ${COLUMNAS_ENTREGA()} FROM dbo.ST_INFORMES WHERE id = @id;`);
    fila = result.recordset[0] || null;
  }
  const entrega = fila ? entregaVigente(fila) : null;
  const ultima = fila ? entregaDe(fila) : null;
  return {
    etapa: etapaDe(informe, { entregada: Boolean(entrega) }),
    entrega,
    // Entregada una revisión anterior: la vigente todavía no.
    entregaAnterior: !entrega && ultima ? ultima : null,
    entregas,
  };
};

// ─── Registro ──────────────────────────────────────────────────────────────

/**
 * Registra la entrega de la revisión vigente de uno o varios informes
 * emitidos. Todo o nada: si uno no se puede, no se registra ninguno.
 */
const registrarEntrega = async ({ informes, fecha, medio, destino = null, observaciones = null, motivo = null }, user) => {
  const actor = await exigirEditor(user);
  if (!(await hayEntregas())) {
    throw httpError(503, 'Falta la migración 042 en la base de datos: todavía no se puede registrar la entrega de los informes.');
  }
  const vistos = new Set();
  const lista = informes.filter((item) => {
    const clave = `${item.tipo}:${item.codigo}`;
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
  if (!lista.length) throw httpError(400, 'Elija al menos un informe.');
  if (lista.length > MAX_INFORMES) throw httpError(400, `Se registran hasta ${MAX_INFORMES} entregas a la vez.`);
  const hoy = hoyBolivia();
  // Aquí y no arriba: soporte.escritura lee los informes con soporte.detalle.
  const { registrarHistorial } = require('./soporte.escritura');

  return withTransaction(async (newRequest) => {
    const resultados = [];
    for (const { tipo, codigo } of lista) {
      const result = await newRequest()
        .input('tipo', sql.VarChar(10), tipo)
        .input('codigo', sql.NVarChar(100), codigo)
        .query(`
          SELECT i.id, i.numero, i.estado, i.revision, ${COLUMNAS_ENTREGA('i')},
            CONVERT(varchar(10), DATEADD(hour, -4, COALESCE(rv.emitido_en, i.emitido_en)), 23) AS emitido_dia
          FROM dbo.ST_INFORMES i WITH (UPDLOCK, HOLDLOCK)
          LEFT JOIN dbo.ST_INFORMES_REVISIONES rv ON rv.informe_id = i.id AND rv.revision = i.revision
          WHERE i.tipo = @tipo AND i.codigo_registro = @codigo;`);
      const fila = result.recordset[0];
      const nombre = fila?.numero || codigo;
      const problema = problemaDeEntrega({ informe: fila, emitidoDia: fila?.emitido_dia, fecha, hoy, motivo });
      if (problema) throw httpError(409, `${nombre}: ${problema}.`);

      const revision = fila.revision ?? 0;
      const antes = entregaVigente(fila);
      const despues = { fecha, medio, destino: limpio(destino) };
      if (antes && textoEntrega(antes) === textoEntrega(despues) && antes.observaciones === limpio(observaciones)) {
        resultados.push({ tipo, codigo, numero: fila.numero, revision, cambio: false });
        continue;
      }
      await newRequest()
        .input('id', sql.Int, fila.id)
        .input('revision', sql.Int, revision)
        .input('fecha', sql.Date, fecha)
        .input('medio', sql.VarChar(10), medio)
        .input('destino', sql.NVarChar(200), limpio(destino))
        .input('obs', sql.NVarChar(300), limpio(observaciones))
        .input('usuario', sql.NVarChar(50), actor.usuario)
        .input('nombre', sql.NVarChar(120), actor.nombre)
        .query(`
          UPDATE dbo.ST_INFORMES SET entrega_revision = @revision, entrega_fecha = @fecha, entrega_medio = @medio,
            entrega_destino = @destino, entrega_obs = @obs, entregado_por = @usuario, entregado_nombre = @nombre,
            entregado_en = SYSUTCDATETIME()
          WHERE id = @id;`);
      await registrarHistorial(newRequest, {
        informeId: fila.id,
        accion: 'ENTREGA',
        detalle: antes
          ? `Entrega de la Rev. ${revision} corregida`
          : `Rev. ${revision} entregada al cliente (${MEDIOS[medio].toLowerCase()})`,
        motivo: antes ? limpio(motivo) : limpio(observaciones),
        cambios: [{ campo: 'entrega', antes: textoEntrega(antes), despues: textoEntrega(despues) }],
        revision,
        actor,
      });
      resultados.push({ tipo, codigo, numero: fila.numero, revision, cambio: true });
    }
    return { entregas: resultados, registradas: resultados.filter(r => r.cambio).length };
  });
};

module.exports = {
  COLUMNAS_ENTREGA,
  MEDIOS,
  entregaDe,
  entregaVigente,
  etapaDe,
  etapaSql,
  hayEntregas,
  problemaDeEntrega,
  registrarEntrega,
  seguimientoDe,
  textoEntrega,
};

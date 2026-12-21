/**
 * Entrega al cliente de los certificados de calibración (migración 041).
 *
 * Último paso del seguimiento: una emisión firmada (EMITIDO) llega al
 * cliente. Se registra la fecha, el medio (correo, impreso u otro), a quién y
 * quién lo registra; también varios certificados a la vez (los de un SECA
 * suelen enviarse juntos). Cada entrega queda en el historial del registro;
 * corregirla exige motivo y guarda el valor anterior y el nuevo (7.5.2).
 *
 * Sin la migración 041 no hay columnas de entrega: la lectura las omite y
 * registrar responde 503.
 */
const { getPool, sql } = require('../config/db');
const { actorName, clean, httpError, withTransaction } = require('./calibration.db');
const { personaCalibracion } = require('./calibration.aprobadores');

const MEDIOS = { CORREO: 'Correo electrónico', IMPRESO: 'Impreso', OTRO: 'Otro medio' };
const MAX_CERTIFICADOS = 100;

// ─── Columnas ──────────────────────────────────────────────────────────────

// Solo se recuerda que existen: si se aplica la migración con el servidor
// encendido, se ven sin reiniciarlo.
let conEntregas = false;

/** ¿Tiene CAL_EMISIONES las columnas de la entrega (migración 041)? */
const hayEntregas = async (createRequest = () => getPool().request()) => {
  if (conEntregas) return true;
  try {
    const result = await createRequest().query("SELECT COL_LENGTH('dbo.CAL_EMISIONES', 'entrega_fecha') AS largo");
    conEntregas = result.recordset[0]?.largo != null;
  } catch {
    // Sin poder consultarlo, como si faltara: nada depende de la entrega.
    return false;
  }
  return conEntregas;
};

/** Columnas de la entrega para un SELECT de CAL_EMISIONES (alias de la tabla). */
const COLUMNAS_ENTREGA = (alias = '') => {
  const a = alias ? `${alias}.` : '';
  return `CONVERT(varchar(10), ${a}entrega_fecha, 23) AS entrega_fecha, ${a}entrega_medio, ${a}entrega_destino, ${a}entrega_obs,
    ${a}entregado_por, ${a}entregado_nombre, CONVERT(varchar(19), ${a}entregado_en, 126) AS entregado_en`;
};

/** La entrega de una fila de CAL_EMISIONES, o null si no se registró. */
const entregaDe = (row) => (row?.entrega_fecha ? {
  fecha: row.entrega_fecha,
  medio: row.entrega_medio,
  medioTexto: MEDIOS[row.entrega_medio] || row.entrega_medio,
  destino: clean(row.entrega_destino),
  observaciones: clean(row.entrega_obs),
  registradoPor: clean(row.entregado_nombre) || clean(row.entregado_por),
  registradoEn: row.entregado_en ? `${row.entregado_en}Z` : null,
} : null);

// ─── Reglas puras ──────────────────────────────────────────────────────────

/** Texto de una entrega para el historial: «12/12/2026 · Correo electrónico · compras@…». */
const textoEntrega = (entrega) => (entrega
  ? [entrega.fecha, MEDIOS[entrega.medio] || entrega.medio, entrega.destino].filter(Boolean).join(' · ')
  : null);

/**
 * Valida la entrega de una emisión. `hoy`: fecha local (AAAA-MM-DD).
 * Devuelve null si se puede registrar, o el motivo por el que no.
 */
const problemaDeEntrega = ({ emision, fecha, hoy, motivo }) => {
  if (!emision) return 'no tiene un certificado emitido (firmado)';
  if (fecha > hoy) return 'la fecha de entrega no puede ser posterior a hoy';
  if (emision.firmaFecha && fecha < emision.firmaFecha) return `la fecha de entrega es anterior a la firma (${emision.firmaFecha})`;
  if (emision.entregaFecha && !clean(motivo)) return `ya tiene registrada la entrega del ${emision.entregaFecha}: para corregirla, escribe el motivo`;
  return null;
};

/** Fecha de hoy en Bolivia (UTC−4). */
const hoyBolivia = () => new Date(Date.now() - 4 * 3600 * 1000).toISOString().slice(0, 10);

// ─── Operaciones ───────────────────────────────────────────────────────────

/**
 * Registra la entrega de la emisión vigente (firmada) de uno o varios
 * registros. Todo o nada: si uno no se puede, no se registra ninguno.
 */
const registrarEntrega = async ({ codigos, fecha, medio, destino = null, observaciones = null, motivo = null }, user) => {
  const persona = await personaCalibracion(user);
  if (!persona.editor) throw httpError(403, 'Solo el personal de Calibración registra la entrega de los certificados.');
  if (!(await hayEntregas())) {
    throw httpError(503, 'Falta la migración 041 en la base de datos: todavía no se puede registrar la entrega de los certificados.');
  }
  const lista = [...new Set(codigos)];
  if (!lista.length) throw httpError(400, 'Elige al menos un certificado.');
  if (lista.length > MAX_CERTIFICADOS) throw httpError(400, `Se registran hasta ${MAX_CERTIFICADOS} entregas a la vez.`);
  const hoy = hoyBolivia();
  const { historial } = require('./calibration.registros');

  return withTransaction(async (createRequest) => {
    const resultados = [];
    for (const codigo of lista) {
      const result = await createRequest()
        .input('codigo', sql.NVarChar(100), codigo)
        .query(`SELECT TOP 1 r.id AS registro_id, e.id, e.numero, e.emision, CONVERT(varchar(10), e.firma_fecha, 23) AS firma_fecha,
            ${COLUMNAS_ENTREGA('e')}
          FROM dbo.CAL_REGISTROS r WITH (UPDLOCK, HOLDLOCK)
          LEFT JOIN dbo.CAL_EMISIONES e WITH (UPDLOCK, HOLDLOCK) ON e.registro_id = r.id AND e.estado = 'EMITIDO'
          WHERE r.codigo_registro = @codigo`);
      const fila = result.recordset[0];
      if (!fila) throw httpError(404, `El servicio ${codigo} no tiene registro de calibración.`);
      const emision = fila.id ? { firmaFecha: fila.firma_fecha, entregaFecha: fila.entrega_fecha } : null;
      const problema = problemaDeEntrega({ emision, fecha, hoy, motivo });
      if (problema) throw httpError(409, `${fila.numero || codigo}: ${problema}.`);

      const antes = entregaDe(fila);
      const despues = { fecha, medio, destino: clean(destino) };
      if (antes && textoEntrega(antes) === textoEntrega(despues) && clean(antes.observaciones) === clean(observaciones)) {
        resultados.push({ codigo, numero: fila.numero, emision: fila.emision, cambio: false });
        continue;
      }
      await createRequest()
        .input('id', sql.Int, fila.id)
        .input('fecha', sql.Date, fecha)
        .input('medio', sql.VarChar(10), medio)
        .input('destino', sql.NVarChar(200), clean(destino))
        .input('obs', sql.NVarChar(300), clean(observaciones))
        .input('usuario', sql.NVarChar(50), actorName(user))
        .input('nombre', sql.NVarChar(120), persona.nombre)
        .query(`UPDATE dbo.CAL_EMISIONES SET entrega_fecha = @fecha, entrega_medio = @medio, entrega_destino = @destino,
            entrega_obs = @obs, entregado_por = @usuario, entregado_nombre = @nombre, entregado_en = SYSUTCDATETIME()
          WHERE id = @id`);
      const emisionTexto = String(fila.emision).padStart(2, '0');
      await historial(createRequest, fila.registro_id, 'ENTREGA', {
        detalle: antes
          ? `Entrega de la emisión ${emisionTexto} corregida`
          : `Certificado ${fila.numero}, emisión ${emisionTexto}, entregado al cliente (${MEDIOS[medio].toLowerCase()})`,
        motivo: antes ? clean(motivo) : clean(observaciones),
        cambios: [{ campo: 'entrega', antes: textoEntrega(antes), despues: textoEntrega(despues) }],
      }, user);
      resultados.push({ codigo, numero: fila.numero, emision: fila.emision, cambio: true });
    }
    return { entregas: resultados, registradas: resultados.filter(r => r.cambio).length };
  });
};

module.exports = {
  COLUMNAS_ENTREGA,
  MEDIOS,
  entregaDe,
  hayEntregas,
  problemaDeEntrega,
  registrarEntrega,
  textoEntrega,
};

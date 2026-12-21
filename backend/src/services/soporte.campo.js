/**
 * Lo que el técnico registra en ServiceMET al cerrar el servicio (fase C del
 * formato nuevo, docs/soporte-propuesta-informe.md §9): el cierre y la
 * entrega, con la firma de quien recibió (form_soporte_cierre), y las fotos
 * de campo (form_soporte_fotos). Las dos tablas las crea el script 020 de
 * ServiceMET y solo reciben filas nuevas; mientras no existan, el informe
 * sigue como antes.
 *
 * El cierre entra a la fuente del informe con las claves de los campos
 * propios (`dm_*`): lo que el área corrija en DataMET+ lo reemplaza, como
 * cualquier corrección, y queda en el historial. Las fotos de campo no
 * entran solas: el área las agrega al informe (ver agregarFotosCampo).
 */
const { getPool, sql } = require('../config/db');
const { CAMPOS_PROPIOS } = require('./soporte.propios');
const { coercer, iso } = require('./soporte.columnas');

/** Si las tablas no están, se vuelve a mirar pasado este tiempo. */
const ESPERA_MS = 5 * 60 * 1000;
let tablas = null;

/** Qué tablas del script 020 existen (y DataMET+ puede leer). */
const tablasCampo = async () => {
  const ahora = Date.now();
  if (tablas && ((tablas.cierre && tablas.fotos) || ahora < tablas.hasta)) return tablas;
  try {
    const result = await getPool().request().query(`
      SELECT
        CASE WHEN OBJECT_ID(N'dbo.form_soporte_cierre', N'U') IS NULL THEN 0 ELSE 1 END AS cierre_campo,
        CASE WHEN OBJECT_ID(N'dbo.form_soporte_fotos', N'U') IS NULL THEN 0 ELSE 1 END AS fotos_campo;`);
    const fila = result.recordset?.[0] || {};
    tablas = { cierre: fila.cierre_campo === 1, fotos: fila.fotos_campo === 1, hasta: ahora + ESPERA_MS };
  } catch {
    tablas = { cierre: false, fotos: false, hasta: ahora + ESPERA_MS };
  }
  return tablas;
};

/** Para las pruebas: vuelve a mirar qué tablas existen. */
const olvidarTablas = () => { tablas = null; };

const leerJson = (texto) => {
  try {
    const valor = JSON.parse(texto || '{}');
    return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {};
  } catch {
    return {};
  }
};

/**
 * Campos `dm_*` de un cierre, con el mismo formato que si el área los
 * escribiera en DataMET+ (las listas, en JSON). Lo que no cumple el formato
 * no entra. La firma va como imagen (data URL) con su fecha.
 */
const camposDelCierre = (fila) => {
  const datos = leerJson(fila.datos);
  const campos = {};
  for (const [campo, meta] of CAMPOS_PROPIOS) {
    const valor = datos[campo.slice(3)];
    if (valor === undefined || valor === null) continue;
    try {
      const normal = coercer(campo, meta, valor);
      if (normal !== null) campos[campo] = normal;
    } catch {
      // ServiceMET valida lo mismo; si algo no cumple, el área lo completa.
    }
  }
  const firma = fila.firma_recibido;
  if (firma?.length) {
    campos.dm_firma_recibido = `data:image/png;base64,${Buffer.from(firma).toString('base64')}`;
    campos.dm_firmado_en = iso(fila.firmado_en);
    // Quién firmó: si el área corrige el nombre, la firma ya no es de esa persona.
    campos.dm_firma_nombre = typeof datos.recibido_nombre === 'string' ? datos.recibido_nombre.trim() : null;
  }
  return campos;
};

/** El último cierre que envió ServiceMET para el servicio, como campos `dm_*`. */
const cierreDeCampo = async (codigo) => {
  if (!(await tablasCampo()).cierre) return {};
  const result = await getPool().request()
    .input('codigo', sql.NVarChar(100), codigo)
    .query(`
      SELECT TOP (1) datos, firma_recibido, firmado_en
      FROM dbo.form_soporte_cierre
      WHERE codigo_registro = @codigo
      ORDER BY id DESC;`);
  const fila = result.recordset[0];
  return fila ? camposDelCierre(fila) : {};
};

/**
 * Nombre con que una foto de campo queda en el informe: dice de qué campo
 * de la inspección sale (para citarla) y su UUID (para no repetirla).
 */
const nombreFotoCampo = ({ campo, uuid, tipo }) => (
  `servicemet-${campo}-${String(uuid).toLowerCase()}.${tipo === 'image/png' ? 'png' : 'jpg'}`
);
const NOMBRE_CAMPO = /^servicemet-([a-z0-9_]{1,100})-([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:jpg|png)$/;
/** Campo y UUID de una foto del informe que vino de ServiceMET; si no, null. */
const deNombre = (nombre) => {
  const match = NOMBRE_CAMPO.exec(String(nombre || ''));
  return match ? { campo: match[1], uuid: match[2] } : null;
};

/**
 * Fotos de campo del servicio, sin su contenido: la vista general primero y
 * después en el orden en que llegaron. Una foto vuelta a tomar (mismo campo
 * y mismo orden) reemplaza a la anterior.
 */
const fotosDeCampo = async (codigo, request = getPool().request(), { contenido = false } = {}) => {
  if (!(await tablasCampo()).fotos) return [];
  const result = await request
    .input('codigoCampo', sql.NVarChar(100), codigo)
    .query(`
      SELECT id, foto_uuid, campo, orden, descripcion, tipo, DATALENGTH(contenido) AS bytes,
        tomada_en, registrado_en${contenido ? ', contenido' : ''}
      FROM dbo.form_soporte_fotos
      WHERE codigo_registro = @codigoCampo
      ORDER BY id;`);
  const vigentes = new Map();
  for (const fila of result.recordset) vigentes.set(`${fila.campo}|${fila.orden}`, fila);
  return [...vigentes.values()]
    .sort((a, b) => (a.campo === 'foto_balanza' ? 0 : 1) - (b.campo === 'foto_balanza' ? 0 : 1) || a.id - b.id)
    .map(fila => ({
      uuid: String(fila.foto_uuid).toLowerCase(),
      campo: fila.campo,
      orden: fila.orden,
      descripcion: fila.descripcion || null,
      tipo: fila.tipo,
      bytes: Number(fila.bytes) || 0,
      tomadaEn: iso(fila.tomada_en),
      registradaEn: iso(fila.registrado_en),
      ...(contenido ? { contenido: fila.contenido } : {}),
    }));
};

/**
 * Resumen para el informe: las fotos de campo que envió ServiceMET y si ya
 * están en el informe (vigentes o quitadas), y de qué campo sale cada foto
 * del informe (para citarla en la inspección).
 */
const resumenFotosCampo = (fotosCampo, nombresInforme) => {
  const enInforme = new Set(nombresInforme.map(nombre => deNombre(nombre)?.uuid).filter(Boolean));
  return fotosCampo.map(({ contenido: _contenido, ...foto }) => ({ ...foto, agregada: enInforme.has(foto.uuid) }));
};

module.exports = {
  camposDelCierre,
  cierreDeCampo,
  deNombre,
  fotosDeCampo,
  nombreFotoCampo,
  olvidarTablas,
  resumenFotosCampo,
  tablasCampo,
};

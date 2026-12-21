/**
 * Columnas de las tablas DATA_SERVICIOS_DATOS_* y valores del informe: qué
 * campos se editan, cómo se leen de SQL Server y cómo se convierte lo que
 * llega del formulario al tipo de cada columna.
 */
const { getPool, sql } = require('../config/db');
const { TIPOS } = require('./soporte.tipos');
const { httpError, text } = require('./soporte.validation');
const { CAMPOS_PROPIOS } = require('./soporte.propios');

// ─── Columnas ──────────────────────────────────────────────────────────────

/** Columnas de sistema o de identidad del servicio: nunca se editan. */
const PROTEGIDAS = new Set([
  'n', 'id', 'codigo_registro', 'otst', 'cod_metrica', 'cod_planta', 'session_id',
  'tipo_servicio', 'estado_servicio', 'estado_servicio_csv', 'nombre_zip', 'inf_bal',
  'foto_balanza', 'categoria_balanza', 'hora_inicio', 'hora_fin',
]);

/**
 * Datos de un campo: la columna de ServiceMET o, si no es una, el campo que
 * agrega DataMET+ (soporte.propios.js).
 */
const metaDe = (columnas, campo) => columnas.get(campo) || CAMPOS_PROPIOS.get(campo);

const esEditable = (nombre, meta) => Boolean(meta)
  && !PROTEGIDAS.has(nombre)
  && !nombre.endsWith('_foto')
  && meta.tipo !== 'fechahora'
  && meta.tipo !== 'otro';

const TIPO_COLUMNA = {
  nvarchar: 'texto', varchar: 'texto', nchar: 'texto', char: 'texto', ntext: 'texto', text: 'texto',
  int: 'entero', bigint: 'entero', smallint: 'entero', tinyint: 'entero', bit: 'entero',
  decimal: 'decimal', numeric: 'decimal', float: 'decimal', real: 'decimal', money: 'decimal',
  date: 'fecha',
  time: 'hora',
  datetime: 'fechahora', datetime2: 'fechahora', smalldatetime: 'fechahora', datetimeoffset: 'fechahora',
};

/**
 * Cargas de repetibilidad: algunas tablas de ServiceMET las crearon como
 * entero, pero son una medición (525.5 kg) y la corrección admite decimales
 * (se guarda en ST_INFORMES.datos, no en esa columna).
 */
const MEDICION_EN_ENTERO = /^repetibilidad1(_(inicial|final))?$/i;

/**
 * Textos libres del informe. Lo que el área corrige o completa se guarda en
 * ST_INFORMES.datos (NVARCHAR(MAX)), no en la columna de ServiceMET: su
 * tamaño (1000, 500 y hasta 50 caracteres) no limita lo que se escribe aquí.
 * Los párrafos (comentario general, reporte de falla, evaluación, trabajo
 * realizado, conclusiones) admiten LARGO_PARRAFO y caben en una hoja del
 * PDF; el comentario de cada ítem de una tabla, al menos LARGO_COMENTARIO.
 */
const LARGO_PARRAFO = 4000;
const LARGO_COMENTARIO = 1000;
const PARRAFOS = new Set(['comentario_general', 'reporte', 'evaluacion', 'trabajo_realizado', 'conclusion']);
const COMENTARIO = /comentario/i;

/** Largo mínimo que admite un texto, según el campo; 0 si vale el de la columna. */
const largoTextoLibre = (nombre) => {
  if (PARRAFOS.has(nombre)) return LARGO_PARRAFO;
  return COMENTARIO.test(nombre) ? LARGO_COMENTARIO : 0;
};

/** Fila de INFORMATION_SCHEMA.COLUMNS → { tipo, max }. */
const mapColumna = (row) => {
  const nombre = String(row.COLUMN_NAME || '');
  const declarado = TIPO_COLUMNA[String(row.DATA_TYPE).toLowerCase()] || 'otro';
  const tipo = declarado === 'entero' && MEDICION_EN_ENTERO.test(nombre) ? 'decimal' : declarado;
  const largo = Number(row.CHARACTER_MAXIMUM_LENGTH);
  return {
    tipo,
    max: tipo === 'texto' ? Math.max(largo > 0 ? largo : LARGO_PARRAFO, largoTextoLibre(nombre)) : null,
  };
};

const cacheColumnas = new Map();

/** Columnas de la tabla del tipo; se leen una vez por proceso. */
const columnasDe = async (tipo) => {
  if (cacheColumnas.has(tipo)) return cacheColumnas.get(tipo);
  const result = await getPool().request()
    .input('tabla', sql.NVarChar(128), TIPOS[tipo].tabla)
    .query(`
      SELECT COLUMN_NAME, DATA_TYPE, CHARACTER_MAXIMUM_LENGTH
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = @tabla
      ORDER BY ORDINAL_POSITION;`);
  const columnas = new Map(result.recordset.map(row => [row.COLUMN_NAME, mapColumna(row)]));
  if (columnas.size === 0) throw httpError(503, `La tabla ${TIPOS[tipo].tabla} no existe en la base.`);
  cacheColumnas.set(tipo, columnas);
  return columnas;
};

// ─── Valores ───────────────────────────────────────────────────────────────

const pad = (value) => String(value).padStart(2, '0');

/** Valor leído de SQL Server, listo para JSON. */
const normalizarValor = (valor, meta) => {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return null;
    if (meta?.tipo === 'hora') return `${pad(valor.getUTCHours())}:${pad(valor.getUTCMinutes())}`;
    if (meta?.tipo === 'fecha') return valor.toISOString().slice(0, 10);
    return valor.toISOString();
  }
  if (Buffer.isBuffer(valor)) return null;
  if (typeof valor === 'string') return text(valor) || null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  return valor;
};

/** Fila original del servicio con valores normalizados. */
const normalizarFuente = (row, columnas) => Object.fromEntries(
  Object.entries(row).map(([campo, valor]) => [campo, normalizarValor(valor, columnas.get(campo))]),
);

const FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;
const HORA = /^([01]\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/;

/**
 * Convierte el valor que llega del formulario al tipo de la columna. Vacío
 * es null. Lanza 400 con un mensaje para el usuario si no es válido.
 */
const coercer = (campo, meta, valor) => {
  if (valor === null || valor === undefined) return null;
  const crudo = typeof valor === 'string' ? text(valor) : valor;
  if (crudo === '') return null;

  switch (meta.tipo) {
    case 'texto': {
      const value = String(crudo);
      if (value.length > meta.max) throw httpError(400, `«${campo}» admite como máximo ${meta.max} caracteres.`);
      return value;
    }
    case 'entero':
    case 'decimal': {
      const numero = typeof crudo === 'number' ? crudo : Number(String(crudo).replace(',', '.'));
      if (!Number.isFinite(numero) || Math.abs(numero) >= 1e12) throw httpError(400, `«${campo}» debe ser un número.`);
      if (meta.tipo === 'entero' && !Number.isInteger(numero)) throw httpError(400, `«${campo}» debe ser un número entero.`);
      return numero;
    }
    case 'fecha': {
      const match = FECHA.exec(String(crudo));
      const fecha = match ? new Date(`${crudo}T00:00:00Z`) : null;
      if (!fecha || Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== crudo) {
        throw httpError(400, `«${campo}» debe ser una fecha válida.`);
      }
      return crudo;
    }
    case 'hora': {
      const match = HORA.exec(String(crudo));
      if (!match) throw httpError(400, `«${campo}» debe ser una hora (HH:MM).`);
      return `${match[1]}:${match[2]}`;
    }
    case 'opcion': {
      const value = String(crudo).toUpperCase();
      if (!meta.opciones.includes(value)) throw httpError(400, `«${campo}» debe ser ${meta.opciones.join(', ')}.`);
      return value;
    }
    case 'lista':
      return coercerLista(campo, meta, crudo);
    default:
      throw httpError(400, `«${campo}» no se puede editar.`);
  }
};

const leerFilas = (campo, crudo) => {
  if (Array.isArray(crudo)) return crudo;
  try {
    const filas = JSON.parse(String(crudo));
    if (Array.isArray(filas)) return filas;
  } catch {
    // Se informa abajo.
  }
  throw httpError(400, `«${campo}» debe ser una lista.`);
};

/**
 * Lista de un campo propio (ajustes, repuestos, recomendaciones): cada fila
 * con sus columnas validadas; las filas sin su dato principal se descartan.
 * Se guarda como JSON; vacía es null.
 */
const coercerLista = (campo, meta, crudo) => {
  const filas = leerFilas(campo, crudo)
    .map((fila, index) => {
      if (!fila || typeof fila !== 'object' || Array.isArray(fila)) throw httpError(400, `«${campo}», fila ${index + 1}: no es válida.`);
      return Object.fromEntries(Object.entries(meta.columnas).map(([columna, metaColumna]) => (
        [columna, coercer(`${campo}, fila ${index + 1}, ${columna}`, metaColumna, fila[columna])]
      )));
    })
    .filter(fila => fila[meta.principal] !== null);
  if (filas.length > meta.maxFilas) throw httpError(400, `«${campo}» admite como máximo ${meta.maxFilas} filas.`);
  return filas.length ? JSON.stringify(filas) : null;
};

const iguales = (a, b) => {
  if (a === null || a === undefined) return b === null || b === undefined;
  if (b === null || b === undefined) return false;
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b);
  return String(a) === String(b);
};

/** Valor que muestra el informe: el corregido si lo hay, si no el original. */
const valorEfectivo = (campo, fuente, datos) => (
  Object.prototype.hasOwnProperty.call(datos, campo) ? datos[campo] : (fuente[campo] ?? null)
);

/**
 * Aplica los cambios entrantes sobre los datos corregidos del informe. Un
 * campo que vuelve a su valor original deja de figurar como corregido.
 * Devuelve los datos nuevos y la lista de cambios reales (antes → después).
 */
const planCambios = ({ fuente, datos, entrantes, columnas }) => {
  const nuevos = { ...datos };
  const cambios = [];
  for (const [campo, valor] of Object.entries(entrantes)) {
    const meta = metaDe(columnas, campo);
    if (!esEditable(campo, meta)) throw httpError(400, `El campo «${campo}» no se puede editar.`);
    const despues = coercer(campo, meta, valor);
    const antes = valorEfectivo(campo, fuente, datos);
    if (iguales(despues, fuente[campo] ?? null)) delete nuevos[campo];
    else nuevos[campo] = despues;
    if (!iguales(antes, despues)) cambios.push({ campo, antes, despues });
  }
  return { datos: ordenarClaves(nuevos), cambios };
};

const ordenarClaves = (objeto) => Object.fromEntries(
  Object.keys(objeto).sort().map(clave => [clave, objeto[clave]]),
);

const leerDatos = (json) => {
  try {
    const value = JSON.parse(json || '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
};

const iso = (value) => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString() : null);
const fechaIso = (value) => (value instanceof Date && !Number.isNaN(value.getTime()) ? value.toISOString().slice(0, 10) : null);

/**
 * Columnas que el formulario puede editar, con su tipo y largo máximo, y los
 * campos que agrega DataMET+ (`propio`).
 */
const columnasEditables = (columnas) => ({
  ...Object.fromEntries([...columnas.entries()].filter(([nombre, meta]) => esEditable(nombre, meta))),
  ...Object.fromEntries([...CAMPOS_PROPIOS.entries()].map(([nombre, meta]) => [nombre, {
    tipo: meta.tipo,
    max: meta.max ?? null,
    propio: true,
  }])),
});

module.exports = {
  LARGO_COMENTARIO,
  LARGO_PARRAFO,
  PROTEGIDAS,
  coercer,
  columnasDe,
  columnasEditables,
  esEditable,
  fechaIso,
  iguales,
  iso,
  leerDatos,
  mapColumna,
  metaDe,
  normalizarFuente,
  planCambios,
};

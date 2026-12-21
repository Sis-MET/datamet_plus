/**
 * Configuración del formato nuevo del informe de Soporte técnico (fase B,
 * docs/soporte-propuesta-informe.md §7 y §8, migración 043): la tolerancia
 * de referencia de las pruebas, las listas del formulario (estados,
 * componentes, fallas, causas y ajustes) y qué módulos usa cada tipo de
 * informe.
 *
 * Son reglas del área: las cambia el jefe de Soporte Técnico, con estos
 * valores por defecto. Sin la migración 043 rigen los valores por defecto y
 * no se pueden guardar cambios. Soporte técnico no es un servicio acreditado:
 * la tolerancia es una referencia para el cliente, no una certificación.
 *
 * Mientras el formato nuevo esté en prueba solo se usa en la vista previa.
 * Al emitir con él habrá que guardar con cada informe la configuración con
 * que se emitió, para que un cambio posterior no altere lo entregado.
 */
const { z } = require('zod');
const { getPool, sql } = require('../config/db');
const { withTransaction } = require('./calibration.db');
const { CLAVES_TIPO } = require('./soporte.tipos');
const { httpError, text } = require('./soporte.validation');
const { permisos } = require('./soporte.permisos');

/** Tolerancia: la de uso (en servicio) o la de verificación inicial de OIML R 76-1. */
const NIVELES = ['SERVICIO', 'INICIAL'];

/** Módulos del formato nuevo que cada tipo de informe puede usar. */
const MODULOS = ['falla', 'ajustes', 'repuestos', 'precintos', 'recomendaciones'];

const LISTAS = ['estados', 'componentes', 'fallas', 'causas', 'ajustes'];

/** Valores por defecto, los de la propuesta (§7, §8 y §6). */
const AJUSTES_INICIALES = Object.freeze({
  tolerancias: {
    // Evaluar las pruebas con ✓/✗ cuando el informe tiene la clase.
    evaluar: true,
    // emp en servicio = factor × emp de verificación inicial (R 76-1, 3.5.2).
    factorServicio: 2,
    antes: 'SERVICIO',
    despues: 'SERVICIO',
    // Después de un ajuste, la de verificación inicial (R 76-1, 8.4).
    despuesConAjuste: 'INICIAL',
    tiposConAjuste: ['MPA', 'IBM'],
  },
  listas: {
    estados: ['Operativo', 'Operativo con observaciones', 'Fuera de servicio'],
    componentes: [
      'Celda de carga', 'Cable', 'Caja sumadora', 'Indicador', 'Fuente de alimentación',
      'Estructura o plataforma', 'Teclado o pantalla', 'Comunicación o impresora',
    ],
    fallas: [
      'Sin indicación', 'Indicación inestable', 'Deriva', 'Error de cero', 'Error de excentricidad',
      'Error de indicación', 'Sin comunicación', 'Daño físico',
    ],
    causas: [
      'Humedad o corrosión', 'Sobrecarga o golpe', 'Descarga eléctrica', 'Alimentación eléctrica',
      'Desgaste', 'Mal uso', 'Instalación', 'Fin de vida útil', 'Sin determinar',
    ],
    ajustes: ['Cero', 'Span', 'Linealidad', 'Esquinas (conteos de celdas)', 'Parámetros'],
  },
  // §7: ● siempre y ○ si aplica quedan habilitados; — no.
  modulos: {
    falla: ['MPR', 'MPA', 'MCR', 'DIG'],
    ajustes: ['MPR', 'MPA', 'MCR', 'INT', 'IBM'],
    repuestos: ['MPR', 'MPA', 'MCR', 'DIG', 'INT'],
    precintos: [...CLAVES_TIPO],
    recomendaciones: [...CLAVES_TIPO],
  },
});

const unicos = (lista) => [...new Set(lista)];

const listaTextos = (nombre) => z.preprocess(
  value => (Array.isArray(value) ? value.map(text).filter(Boolean) : value),
  z.array(z.string().max(120, `«${nombre}»: cada opción admite como máximo 120 caracteres.`), { error: `«${nombre}» debe ser una lista.` })
    .min(1, `«${nombre}» necesita al menos una opción.`)
    .max(40, `«${nombre}» admite como máximo 40 opciones.`),
).transform(unicos);

const tipos = z.array(z.enum(CLAVES_TIPO, { error: 'Tipo de informe desconocido.' })).max(CLAVES_TIPO.length)
  .transform(lista => CLAVES_TIPO.filter(tipo => lista.includes(tipo)));

const nivel = z.enum(NIVELES, { error: 'Tolerancia inválida.' });

const contenidoSchema = z.object({
  tolerancias: z.object({
    evaluar: z.boolean(),
    factorServicio: z.number({ error: 'Indique el factor de la tolerancia en servicio.' })
      .min(1, 'El factor en servicio va de 1 a 3.').max(3, 'El factor en servicio va de 1 a 3.'),
    antes: nivel,
    despues: nivel,
    despuesConAjuste: nivel,
    tiposConAjuste: tipos,
  }),
  listas: z.object(Object.fromEntries(LISTAS.map(nombre => [nombre, listaTextos(nombre)]))),
  modulos: z.object(Object.fromEntries(MODULOS.map(nombre => [nombre, tipos]))),
});

const guardarSchema = z.object({
  version: z.number({ error: 'Versión inválida.' }).int().min(1),
  contenido: contenidoSchema,
});

/**
 * Contenido guardado sobre los valores por defecto, sección por sección: una
 * sección que falta o no es válida (una versión anterior) vale la de omisión.
 */
const normalizar = (guardado) => {
  const base = structuredClone(AJUSTES_INICIALES);
  if (!guardado || typeof guardado !== 'object') return base;
  const seccion = (nombre, schema) => {
    const result = schema.safeParse({ ...base[nombre], ...(guardado[nombre] || {}) });
    return result.success ? result.data : base[nombre];
  };
  return {
    tolerancias: seccion('tolerancias', contenidoSchema.shape.tolerancias),
    listas: seccion('listas', contenidoSchema.shape.listas),
    modulos: seccion('modulos', contenidoSchema.shape.modulos),
  };
};

const leerJson = (json) => {
  try {
    return json ? JSON.parse(json) : null;
  } catch {
    return null;
  }
};

const sinMigracion = (error) => /Invalid object name 'dbo\.ST_FORMATO_/i.test(error?.message || '');

const SIN_MIGRACION = 'Falta la migración 043 (formato del informe de Soporte técnico) en la base de datos: rigen los valores por defecto y no se pueden guardar cambios.';

const leerFila = async (request, bloquear = false) => {
  const result = await request.query(`
    SELECT version, contenido, actualizado_por, actualizado_nombre, actualizado_en
    FROM dbo.ST_FORMATO_AJUSTES ${bloquear ? 'WITH (UPDLOCK, HOLDLOCK)' : ''} WHERE id = 1;`);
  return result.recordset[0] || null;
};

const publica = (fila, puedeEditar) => ({
  version: fila?.version ?? null,
  contenido: normalizar(leerJson(fila?.contenido)),
  porDefecto: structuredClone(AJUSTES_INICIALES),
  personalizado: Boolean(fila?.contenido),
  actualizadoPor: fila?.actualizado_nombre || fila?.actualizado_por || null,
  actualizadoEn: fila?.actualizado_en || null,
  migracion: Boolean(fila),
  puedeEditar: Boolean(puedeEditar && fila),
});

/** La configuración vigente; la lee quien ve los informes. */
const obtener = async (user) => {
  const actor = await permisos(user);
  if (!actor.editar && !actor.consulta) throw httpError(403, 'Este apartado es del área de Soporte Técnico.');
  try {
    return publica(await leerFila(getPool().request()), actor.configurarAprobadores);
  } catch (error) {
    if (sinMigracion(error)) return publica(null, false);
    throw error;
  }
};

/** Guarda la configuración: solo el jefe de área, contra la versión que editó. */
const guardar = async (body, user) => {
  const actor = await permisos(user);
  if (!actor.configurarAprobadores) throw httpError(403, 'Solo el jefe de área de Soporte Técnico puede cambiar el formato del informe.');
  const result = guardarSchema.safeParse(body ?? {});
  if (!result.success) throw httpError(400, result.error.issues[0]?.message || 'Datos inválidos.');
  const { version, contenido } = result.data;
  const usuario = String(user?.usuario || 'sistema').slice(0, 50);
  const nombre = String(actor.nombre || usuario).slice(0, 120);

  try {
    return await withTransaction(async (request) => {
      const fila = await leerFila(request(), true);
      if (!fila) throw httpError(503, SIN_MIGRACION);
      if (fila.version !== version) {
        throw httpError(409, 'Otra persona cambió la configuración mientras la editaba. Se cargó la vigente: revise y vuelva a aplicar sus cambios.');
      }
      const anterior = normalizar(leerJson(fila.contenido));
      if (JSON.stringify(anterior) === JSON.stringify(contenido)) return publica(fila, true);
      // Igual a los valores por defecto: se guarda vacío, así sigue a las mejoras de los valores por defecto.
      const nuevo = JSON.stringify(contenido) === JSON.stringify(normalizar(null)) ? null : JSON.stringify(contenido);
      await request()
        .input('version', sql.Int, version + 1)
        .input('contenido', sql.NVarChar(sql.MAX), nuevo)
        .input('anterior', sql.NVarChar(sql.MAX), JSON.stringify(anterior))
        .input('nuevo', sql.NVarChar(sql.MAX), JSON.stringify(contenido))
        .input('usuario', sql.NVarChar(50), usuario)
        .input('nombre', sql.NVarChar(120), nombre)
        .query(`
          UPDATE dbo.ST_FORMATO_AJUSTES
          SET version = @version, contenido = @contenido, actualizado_por = @usuario,
            actualizado_nombre = @nombre, actualizado_en = SYSUTCDATETIME()
          WHERE id = 1;
          INSERT INTO dbo.ST_FORMATO_HISTORIAL (version, anterior, nuevo, usuario, nombre)
          VALUES (@version, @anterior, @nuevo, @usuario, @nombre);`);
      return publica(await leerFila(request()), true);
    });
  } catch (error) {
    if (sinMigracion(error)) throw httpError(503, SIN_MIGRACION);
    throw error;
  }
};

module.exports = { AJUSTES_INICIALES, LISTAS, MODULOS, NIVELES, guardar, normalizar, obtener };

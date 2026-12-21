'use strict';

/**
 * Equipos de DataMET en las cotizaciones de Bitrix24 (Comercial, fase 4):
 * reglas sin base de datos ni red (docs/comercial-equipos-cotizacion.md).
 *
 * DataMET+ envía a cada compañía de Bitrix24 con cotizaciones abiertas la
 * lista mínima de los equipos activos de su planta, y la borra cuando pasa
 * BITRIX_EQUIPOS_DIAS sin cotizaciones abiertas. Una línea por equipo:
 *
 *   0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g
 *
 * Solo esos datos. Nunca certificados, resultados, patrones ni precios.
 */
const crypto = require('node:crypto');

const SEPARADOR = ' · ';
const MAX_PARTE = 80;
const MAX_LINEA = 300;
const DIA_MS = 24 * 60 * 60 * 1000;
// Aunque nada cambie en DataMET, una vez al día se relee la lista en Bitrix24
// por si alguien la editó a mano; solo se reescribe si es distinta, para no
// llenar el historial de la compañía.
const VERIFICACION_MS = DIA_MS;
// Bytes que suma Bitrix24 por cada valor al guardar un campo múltiple
// (aproximado, para no pasarse del límite del campo).
const BYTES_POR_VALOR = 16;

// Entra a la lista solo un equipo con estado ACTIVO o sin estado, como en
// Calibración (IS_ACTIVE de calibration.db.js). BAJA DEFINITIVA, DESACTIVADO
// o cualquier otro lo dejan fuera. La simulación (pnpm bitrix:equipos:simular)
// muestra los estados que existen.
const estadoActivo = (estado) => {
  const texto = String(estado ?? '').replace(/\s+/g, ' ').trim().toUpperCase();
  return !texto || texto === 'ACTIVO';
};
const SIN_ESTADO = '(vacío)';

// Estados de la cotización cerrados por omisión, si Bitrix24 no informa su
// semántica (S = ganada, F = perdida).
const COTIZACION_CERRADA = Object.freeze({ APPROVED: 'S', DECLINED: 'F' });

/** Texto de una sola línea, sin el separador y con largo acotado. */
const limpiar = (valor, max = MAX_PARTE) => String(valor ?? '')
  .replace(/\p{Cc}/gu, ' ')
  .replace(/·/g, '-')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, max)
  .trim();

/** 0.0001 → «0,0001»; vacío, cero o inválido → null. */
const numero = (valor) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const n = typeof valor === 'number' ? valor : Number(String(valor).trim().replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0) return null;
  let texto = String(Number(n.toPrecision(12)));
  if (/e/i.test(texto)) texto = n.toFixed(10).replace(/0+$/, '').replace(/\.$/, '');
  return texto.replace('.', ',');
};

// «Codigo cliente» de la compañía: planta (0458-11) o cliente (0458).
const PATRON_CODIGO = /^(\d{1,4})(?:-(\d{1,4}))?$/;

/**
 * Código de la compañía y los prefijos con que se buscan sus equipos en
 * DATA_EQUIPOS (cod_metrica = CLIENTE-PLANTA-NÚMERO). Si el cliente tiene
 * menos de 4 dígitos (036-51), también se prueba con ceros (0036-51).
 * Solo dígitos y guiones: nada que pueda alterar el LIKE.
 */
const normalizarCodigo = (valor) => {
  const texto = String(valor ?? '').trim().toUpperCase().replace(/\s*-\s*/g, '-');
  const m = PATRON_CODIGO.exec(texto);
  if (!m) return null;
  const resto = m[2] ? `-${m[2]}` : '';
  const prefijos = [`${m[1]}${resto}-`];
  if (m[1].length < 4) prefijos.push(`${m[1].padStart(4, '0')}${resto}-`);
  return { codigo: texto, cliente: m[1], planta: m[2] ?? null, prefijos };
};

const activo = (equipo) => estadoActivo(equipo?.estado);

/** La línea que verá Comercial en Bitrix24, o null si no hay código. */
const lineaEquipo = (equipo) => {
  const codigo = limpiar(equipo?.cod_metrica, 40);
  if (!codigo) return null;
  const unidad = limpiar(equipo.unidad, 12);
  const conUnidad = (valor) => (unidad ? `${valor} ${unidad}` : valor);
  const cap = numero(equipo.cap_max1);
  const d = numero(equipo.d1);
  const serie = limpiar(equipo.serie, 40);
  const partes = [
    codigo,
    limpiar(equipo.instrumento) || 'Instrumento',
    [limpiar(equipo.marca, 40), limpiar(equipo.modelo, 40)].filter(Boolean).join(' '),
    serie ? `Serie ${serie}` : '',
    cap ? `Cap. ${conUnidad(cap)}` : '',
    d ? `d = ${conUnidad(d)}` : '',
  ].filter(Boolean);
  return partes.join(SEPARADOR).slice(0, MAX_LINEA);
};

/** El código Métrica con que empieza una línea. */
const codigoDeLinea = (linea) => String(linea ?? '').split(SEPARADOR)[0].trim();

const ordenCodigo = (a, b) => a.localeCompare(b, 'es', { numeric: true });

const huellaDe = (lineas) => crypto.createHash('sha256').update(lineas.join('\n'), 'utf8').digest('hex');

const bytesDe = (lineas) => lineas.reduce((total, linea) => total + Buffer.byteLength(linea, 'utf8') + BYTES_POR_VALOR, 0);

/**
 * Lista de una planta a partir de sus filas de DATA_EQUIPOS (con la capacidad
 * y la división de DATA_EQUIPOS_BALANZAS). Deja fuera los inactivos y los
 * códigos repetidos, y ordena por código.
 */
const construirLista = (equipos, { maxBytes = 60000 } = {}) => {
  const porCodigo = new Map();
  let inactivos = 0;
  for (const equipo of equipos || []) {
    if (!activo(equipo)) {
      inactivos += 1;
      continue;
    }
    const linea = lineaEquipo(equipo);
    if (!linea) continue;
    const codigo = codigoDeLinea(linea);
    if (!porCodigo.has(codigo)) porCodigo.set(codigo, linea);
  }
  const lineas = [...porCodigo.keys()].sort(ordenCodigo).map(codigo => porCodigo.get(codigo));
  const bytes = bytesDe(lineas);
  return { lineas, equipos: lineas.length, inactivos, bytes, huella: huellaDe(lineas), excede: bytes > maxBytes };
};

/** Semántica de cada estado de cotización (crm.status.list, QUOTE_STATUS). */
const semanticasCotizacion = (estados) => {
  const mapa = new Map(Object.entries(COTIZACION_CERRADA));
  for (const e of estados || []) {
    const semantica = String(e?.SEMANTICS ?? e?.EXTRA?.SEMANTICS ?? '').toUpperCase();
    if (e?.STATUS_ID) mapa.set(String(e.STATUS_ID), semantica === 'S' || semantica === 'F' ? semantica : 'P');
  }
  return mapa;
};

const cotizacionAbierta = (stageId, semanticas) => {
  const s = semanticas.get(String(stageId ?? ''));
  return s !== 'S' && s !== 'F';
};

/**
 * Compañías con cotizaciones abiertas, con la fecha de la más reciente.
 * cotizaciones: filas de crm.item.list (entityTypeId 7) en camelCase.
 */
const empresasActivas = (cotizaciones, semanticas) => {
  const activas = new Map();
  for (const c of cotizaciones || []) {
    const empresaId = Number(c?.companyId);
    if (!Number.isInteger(empresaId) || empresaId <= 0) continue;
    if (!cotizacionAbierta(c.stageId, semanticas)) continue;
    const fecha = Date.parse(c.updatedTime) || 0;
    if (!activas.has(empresaId) || activas.get(empresaId) < fecha) activas.set(empresaId, fecha);
  }
  return activas;
};

const tiempo = (valor) => (valor instanceof Date ? valor.getTime() : (valor ? Date.parse(valor) || 0 : 0));

/**
 * Qué compañías revisar y a cuáles borrar la lista en este ciclo.
 * estados: filas de COM_BITRIX_EQUIPOS_EMPRESAS.
 */
const planificarCiclo = ({ activas, estados, ahora, dias }) => {
  const limite = ahora - dias * DIA_MS;
  const revisar = [...activas.keys()].sort((a, b) => a - b);
  const borrar = (estados || [])
    .filter(e => e.con_lista && !activas.has(Number(e.empresa_id)) && tiempo(e.ultima_cotizacion) < limite)
    .map(e => Number(e.empresa_id))
    .sort((a, b) => a - b);
  return { revisar, borrar, limite };
};

/**
 * Qué hacer con la lista de una compañía activa:
 *   ENVIAR     cambió en DataMET, cambió el modo o Bitrix24 no la tiene.
 *   VERIFICAR  es igual, pero pasó un día sin releerla en Bitrix24.
 *   IGUAL      nada que hacer.
 */
const accionLista = ({ estado, lista, modo, ahora }) => {
  if (!estado || !estado.con_lista || estado.modo !== modo || estado.huella !== lista.huella) return 'ENVIAR';
  const ultima = Math.max(tiempo(estado.verificada_en), tiempo(estado.enviada_en));
  return ahora - ultima >= VERIFICACION_MS ? 'VERIFICAR' : 'IGUAL';
};

// cod_metrica = CLIENTE-PLANTA-NÚMERO.
const PLANTA_DE_EQUIPO = /^(\d{1,4}-\d{1,4})-/;

/** Filas de DATA_EQUIPOS agrupadas por planta (para la simulación). */
const agruparPorPlanta = (filas) => {
  const grupos = new Map();
  let sinPlanta = 0;
  for (const fila of filas || []) {
    const m = PLANTA_DE_EQUIPO.exec(String(fila?.cod_metrica ?? '').trim());
    if (!m) {
      sinPlanta += 1;
      continue;
    }
    if (!grupos.has(m[1])) grupos.set(m[1], []);
    grupos.get(m[1]).push(fila);
  }
  return { grupos, sinPlanta };
};

const percentil = (ordenados, p) => (ordenados.length ? ordenados[Math.min(ordenados.length - 1, Math.ceil((p / 100) * ordenados.length) - 1)] : 0);

/**
 * Resumen de la simulación: cuánto ocuparía la lista de cada planta, qué
 * plantas superan el máximo y qué estados de equipo hay. Solo códigos y
 * números: ningún nombre de cliente.
 */
const resumenSimulacion = (filas, { maxBytes = 60000 } = {}) => {
  const { grupos, sinPlanta } = agruparPorPlanta(filas);
  const estados = new Map();
  for (const fila of filas || []) {
    const estado = limpiar(fila?.estado, 40).toUpperCase() || SIN_ESTADO;
    estados.set(estado, (estados.get(estado) || 0) + 1);
  }
  const plantas = [...grupos.entries()].map(([codigo, equipos]) => {
    const lista = construirLista(equipos, { maxBytes });
    return { codigo, equipos: lista.equipos, inactivos: lista.inactivos, bytes: lista.bytes, excede: lista.excede };
  });
  const conLista = plantas.filter(p => p.equipos > 0);
  const bytes = conLista.map(p => p.bytes).sort((a, b) => a - b);
  const equipos = conLista.map(p => p.equipos).sort((a, b) => a - b);
  return {
    filas: (filas || []).length,
    sinPlanta,
    plantas: plantas.length,
    plantasConEquipos: conLista.length,
    equiposActivos: equipos.reduce((t, n) => t + n, 0),
    equiposInactivos: plantas.reduce((t, p) => t + p.inactivos, 0),
    maxBytes,
    bytes: { mediana: percentil(bytes, 50), p95: percentil(bytes, 95), maximo: bytes.at(-1) || 0 },
    equiposPorPlanta: { mediana: percentil(equipos, 50), p95: percentil(equipos, 95), maximo: equipos.at(-1) || 0 },
    excedidas: plantas.filter(p => p.excede).sort((a, b) => b.bytes - a.bytes),
    mayores: [...conLista].sort((a, b) => b.bytes - a.bytes).slice(0, 10),
    estados: [...estados.entries()]
      .map(([estado, cantidad]) => ({ estado, cantidad, quedaFuera: estado !== SIN_ESTADO && !estadoActivo(estado) }))
      .sort((a, b) => b.cantidad - a.cantidad),
  };
};

/** UF_CRM_123, ufCrm_123 o uf_crm_123 → UF_CRM_123. */
const nombreCampo = (codigo) => {
  const texto = String(codigo ?? '').trim();
  const m = /^uf_?crm_?(.+)$/i.exec(texto);
  return m ? `UF_CRM_${m[1].toUpperCase()}` : texto.toUpperCase();
};

/**
 * Busca un campo en crm.item.fields por su código (en cualquier forma).
 * Devuelve { clave, def } con la clave camelCase que usa crm.item.*.
 */
const resolverCampo = (campos, codigo) => {
  if (!codigo) return null;
  const buscado = nombreCampo(codigo);
  for (const [clave, def] of Object.entries(campos || {})) {
    if (clave === codigo || String(def?.upperName ?? '').toUpperCase() === buscado) return { clave, def };
  }
  return null;
};

/** El campo de la lista debe ser de texto y múltiple. */
const validarCampoLista = (campo, codigo) => {
  if (!campo) return `La compañía de Bitrix24 no tiene el campo ${codigo} (BITRIX_EQUIPOS_CAMPO).`;
  if (campo.def?.type !== 'string' || campo.def?.isMultiple !== true) {
    return `El campo ${codigo} debe ser de tipo texto y admitir varios valores.`;
  }
  if (campo.def?.isReadOnly) return `El campo ${codigo} es de solo lectura.`;
  return null;
};

/** Lo que dice hoy un campo múltiple de Bitrix24, como lista de textos. */
const valoresCampo = (valor) => (Array.isArray(valor) ? valor : (valor ? [valor] : []))
  .map(v => String(v ?? '').trim())
  .filter(Boolean);

module.exports = {
  BYTES_POR_VALOR,
  DIA_MS,
  SEPARADOR,
  VERIFICACION_MS,
  accionLista,
  activo,
  agruparPorPlanta,
  bytesDe,
  codigoDeLinea,
  construirLista,
  cotizacionAbierta,
  empresasActivas,
  estadoActivo,
  huellaDe,
  limpiar,
  lineaEquipo,
  nombreCampo,
  normalizarCodigo,
  numero,
  planificarCiclo,
  resolverCampo,
  resumenSimulacion,
  semanticasCotizacion,
  validarCampoLista,
  valoresCampo,
};

/**
 * Reglas del cotizador sin base de datos: los códigos de Métrica y su
 * numeración, el precio que sugiere la tarifa, los totales, las condiciones que
 * corresponden y qué se puede hacer en cada estado.
 */
const { httpError } = require('./negociaciones.domain');

const AREAS = Object.freeze({ CAL: 'Calibración', ST: 'Soporte técnico', LOG: 'Logística', COM: 'Repuestos y otros' });
const AREAS_SERVICIO = Object.freeze(['CAL', 'ST']);

// ─── Códigos ───────────────────────────────────────────────────────────────

const dos = (n) => String(n).padStart(2, '0');

/** Cotización: 0726-C01-26 2 (Calibración) y 0726-S01-2-26 (Soporte), como se escriben hoy. */
const codigoCotizacion = ({ cliente, letra, secuencia, gestion, revision }) => (letra === 'C'
  ? `${cliente}-C${dos(secuencia)}-${dos(gestion % 100)} ${revision}`
  : `${cliente}-S${dos(secuencia)}-${revision}-${dos(gestion % 100)}`);

/** Orden: SECA 0726-11-C01-26 y OTST 26-0726-11-S01, los formatos de ServiceMET. */
const codigoOrden = ({ planta, letra, secuencia, gestion }) => (letra === 'C'
  ? `${planta}-C${dos(secuencia)}-${dos(gestion % 100)}`
  : `${dos(gestion % 100)}-${planta}-S${dos(secuencia)}`);

/** Lee cliente, letra, número y gestión de cualquiera de esos códigos, también dentro de un texto. */
const leerCodigo = (texto) => {
  const t = String(texto || '').toUpperCase();
  let m = /(?:^|[^0-9])(\d{4})(?:-\d{2,3})?-([CS])(\d{1,2})-(?:\d{1,2}-)?(\d{2})(?![0-9])/.exec(t);
  if (m) return { cliente: m[1], letra: m[2], secuencia: Number(m[3]), gestion: 2000 + Number(m[4]) };
  m = /(?:^|[^0-9])(\d{2})-(\d{4})-\d{2,3}-([CS])(\d{1,2})(?![0-9])/.exec(t);
  return m ? { cliente: m[2], letra: m[3], secuencia: Number(m[4]), gestion: 2000 + Number(m[1]) } : null;
};

/** El número que sigue para ese cliente, letra y año, después de todos los códigos ya usados. */
const siguienteSecuencia = (usados, { cliente, letra, gestion }) => usados.map(leerCodigo)
  .filter(codigo => codigo && codigo.cliente === cliente && codigo.letra === letra && codigo.gestion === gestion)
  .reduce((mayor, codigo) => Math.max(mayor, codigo.secuencia), 0) + 1;

/** Solo Calibración lleva C; con Soporte, repuestos o ambos, S. */
const letraDe = (lineas) => (lineas.some(linea => linea.area === 'CAL') && !lineas.some(linea => ['ST', 'COM'].includes(linea.area)) ? 'C' : 'S');

// ─── Precios ───────────────────────────────────────────────────────────────

const redondear = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/**
 * Precio que sugiere la tarifa para una línea, o null si no hay. Los precios de
 * lista están en bolivianos: en una cotización en dólares se pasan con su tipo
 * de cambio.
 */
const precioSugerido = (linea, { precios, factores }, { moneda = 'BOB', tipoCambio = null } = {}) => {
  const base = precios.get(`${linea.servicioId}|${linea.categoriaId ?? ''}`);
  if (base === undefined || base === null) return null;
  if (moneda !== 'BOB' && !(tipoCambio > 0)) return null;
  const factor = (linea.factores || []).reduce((total, id) => total * (factores.get(id) ?? 1), 1);
  return redondear((base * factor) / (moneda === 'BOB' ? 1 : tipoCambio));
};

/** El descuento no toca la logística ni los repuestos: solo los servicios. */
const calcularTotales = (lineas, descuentoPct = 0) => {
  const totalLinea = (linea) => redondear(linea.cantidad * linea.precio);
  const subtotal = redondear(lineas.reduce((suma, linea) => suma + totalLinea(linea), 0));
  const servicios = lineas.filter(linea => AREAS_SERVICIO.includes(linea.area)).reduce((suma, linea) => suma + totalLinea(linea), 0);
  const descuento = redondear(servicios * (descuentoPct / 100));
  return { subtotal, descuento, total: redondear(subtotal - descuento) };
};

// ─── Condiciones ───────────────────────────────────────────────────────────

/** Las condiciones que van solas según lo cotizado, en orden. */
const condicionesDe = (condiciones, lineas) => {
  const areas = new Set(['TODAS', ...lineas.map(linea => linea.area)]);
  return condiciones.filter(condicion => condicion.activo && condicion.predeterminada && areas.has(condicion.area)).map(({ titulo, texto }) => ({ titulo, texto }));
};

// ─── Estados ───────────────────────────────────────────────────────────────

const ESTADOS = Object.freeze(['BORRADOR', 'REVISION', 'OBSERVADA', 'REVISADA', 'ENVIADA', 'ACEPTADA', 'RECHAZADA', 'REEMPLAZADA', 'ANULADA']);
/** Se pueden cambiar sus líneas y precios. */
const EDITABLES = Object.freeze(['BORRADOR', 'OBSERVADA']);

const PASOS = Object.freeze({
  editar: { desde: EDITABLES, no: 'Ya no se puede modificar: crea una revisión nueva.' },
  pedirRevision: { desde: ['BORRADOR', 'OBSERVADA'], no: 'Solo un borrador se manda a revisar.' },
  responderRevision: { desde: ['REVISION'], no: 'La cotización no está en revisión.' },
  enviar: { desde: ['BORRADOR', 'REVISADA'], no: 'Solo se envía un borrador o una cotización revisada.' },
  responder: { desde: ['ENVIADA'], no: 'El cliente responde una cotización enviada.' },
  revisar: { desde: ['REVISADA', 'ENVIADA', 'RECHAZADA'], no: 'Esta cotización todavía se puede modificar, o ya no está vigente.' },
  anular: { desde: ['BORRADOR', 'REVISION', 'OBSERVADA', 'REVISADA', 'ENVIADA'], no: 'Esta cotización ya no se puede anular.' },
});

const exigirPaso = (estado, paso) => {
  if (!PASOS[paso].desde.includes(estado)) throw httpError(409, PASOS[paso].no);
};
const pasosDe = (estado) => Object.keys(PASOS).filter(paso => PASOS[paso].desde.includes(estado));

/** Áreas de servicio que tiene la cotización. */
const areasDe = (lineas) => AREAS_SERVICIO.filter(area => lineas.some(linea => linea.area === area));

/** Lo que falta para enviarla, en palabras; vacío si está lista. */
const faltaParaEnviar = ({ lineas, revisiones, moneda, tipoCambio }, ajustes) => {
  const faltan = [];
  if (!lineas.length) faltan.push('agregar al menos un servicio');
  if (lineas.some(linea => !(linea.precio > 0) && linea.area !== 'LOG')) faltan.push('poner precio a todas las líneas');
  if (moneda !== 'BOB' && !(tipoCambio > 0)) faltan.push('escribir el tipo de cambio');
  for (const area of areasDe(lineas)) {
    const obligatoria = area === 'CAL' ? ajustes.revisionCal : ajustes.revisionSt;
    if (obligatoria && revisiones.find(revision => revision.area === area)?.estado !== 'APROBADA') faltan.push(`la revisión de ${AREAS[area]}`);
  }
  return faltan;
};

module.exports = {
  AREAS, AREAS_SERVICIO, EDITABLES, ESTADOS, areasDe, calcularTotales, codigoCotizacion, codigoOrden, condicionesDe, exigirPaso, faltaParaEnviar,
  httpError, leerCodigo, letraDe, pasosDe, precioSugerido, redondear, siguienteSecuencia,
};

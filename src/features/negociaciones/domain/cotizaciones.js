/**
 * Cotizaciones, tarifas y órdenes en pantalla. Los cálculos son los mismos del
 * servidor (cotizador.domain.js), que los vuelve a hacer al guardar.
 */

import { isNonWorkingDay } from '../../calendar/utils/holidays';

export const AREAS = { CAL: 'Calibración', ST: 'Soporte técnico', LOG: 'Logística', COM: 'Repuestos y otros' };
export const AREAS_SERVICIO = ['CAL', 'ST'];

export const ESTADOS_COTIZACION = {
  BORRADOR: { label: 'Borrador', tone: 'neutral' },
  REVISION: { label: 'En revisión', tone: 'info' },
  OBSERVADA: { label: 'Observada', tone: 'warning' },
  REVISADA: { label: 'Revisada', tone: 'info' },
  ENVIADA: { label: 'Enviada', tone: 'warning' },
  ACEPTADA: { label: 'Aceptada', tone: 'success' },
  RECHAZADA: { label: 'No aceptada', tone: 'danger' },
  REEMPLAZADA: { label: 'Reemplazada', tone: 'neutral' },
  ANULADA: { label: 'Anulada', tone: 'neutral' },
};

export const ESTADOS_ORDEN = {
  PREORDEN: { label: 'Por confirmar', tone: 'warning' },
  CONFIRMADA: { label: 'Programada', tone: 'info' },
  CONCLUIDA: { label: 'Concluida', tone: 'success' },
  ANULADA: { label: 'Anulada', tone: 'neutral' },
};

const redondear = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** Número escrito a la boliviana: «1.234,50», «2.400» o «12.5». Vacío o inválido, null. */
export const leerNumero = (valor) => {
  if (typeof valor === 'number') return valor;
  const limpio = String(valor ?? '').replace(/\s/g, '');
  if (!limpio) return null;
  const miles = /^\d{1,3}(\.\d{3})+$/.test(limpio);
  const n = Number(limpio.includes(',') || miles ? limpio.replace(/\./g, '').replace(',', '.') : limpio);
  return Number.isFinite(n) ? n : null;
};

export const indicePrecios = (precios) => new Map(precios.map(item => [`${item.servicioId}|${item.categoriaId ?? ''}`, item.precio]));

/** Precio que sugiere la tarifa, o null si no hay. */
export const precioSugerido = (linea, { precios, factores }, { moneda = 'BOB', tipoCambio = null } = {}) => {
  const base = precios.get(`${linea.servicioId}|${linea.categoriaId ?? ''}`);
  if (base === undefined || base === null) return null;
  const cambio = leerNumero(tipoCambio);
  if (moneda !== 'BOB' && !(cambio > 0)) return null;
  const factor = (linea.factores || []).reduce((total, id) => total * (factores.find(item => item.id === id)?.factor ?? 1), 1);
  return redondear((base * factor) / (moneda === 'BOB' ? 1 : cambio));
};

const totalLinea = (linea) => redondear((leerNumero(linea.cantidad) || 0) * (leerNumero(linea.precio) || 0));
export { totalLinea };

/** El descuento es solo sobre los servicios, no sobre logística ni repuestos. */
export const calcularTotales = (lineas, descuentoPct) => {
  const subtotal = redondear(lineas.reduce((suma, linea) => suma + totalLinea(linea), 0));
  const servicios = lineas.filter(linea => AREAS_SERVICIO.includes(linea.area)).reduce((suma, linea) => suma + totalLinea(linea), 0);
  const descuento = redondear(servicios * ((leerNumero(descuentoPct) || 0) / 100));
  return { subtotal, descuento, total: redondear(subtotal - descuento) };
};

let siguiente = 0;
export const claveNueva = () => `n${(siguiente += 1)}`;

const textoNumero = (n) => (n === null || n === undefined ? '' : String(n).replace('.', ','));

export const lineaNueva = (area = 'CAL') => ({ clave: claveNueva(), area, servicioId: null, categoriaId: null, descripcion: '', cantidad: '1', precio: '', factores: [], equipos: [] });

/** Solo la inicial: «Rango B» sigue siendo «rango B». */
const enMinuscula = (texto) => (texto ? texto[0].toLowerCase() + texto.slice(1) : texto);

/** Descripción que sale sola: servicio, categoría y recargos. La persona la puede cambiar. */
export const describirLinea = ({ servicio, categoria, factores = [] }) => [
  [servicio?.nombre, enMinuscula(categoria?.nombre)].filter(Boolean).join(', '), factores.length ? `(${factores.map(item => enMinuscula(item.nombre)).join(', ')})` : null,
].filter(Boolean).join(' ');

export const borradorDeCotizacion = (cotizacion) => ({
  moneda: cotizacion.moneda, tipoCambio: textoNumero(cotizacion.tipoCambio), descuentoPct: cotizacion.descuentoPct ? textoNumero(cotizacion.descuentoPct) : '', validezDias: cotizacion.validezDias,
  presentacion: cotizacion.presentacion, nota: cotizacion.nota, condiciones: cotizacion.lineas.length ? cotizacion.condiciones : null,
  lineas: cotizacion.lineas.map(linea => ({ ...linea, clave: claveNueva(), cantidad: textoNumero(linea.cantidad), precio: textoNumero(linea.precio) })),
});

export const cuerpoDeCotizacion = ({ lineas, ...datos }) => ({ ...datos, lineas: lineas.map(({ clave: _clave, precioLista: _lista, ...linea }) => ({ ...linea, precio: leerNumero(linea.precio), cantidad: leerNumero(linea.cantidad) })) });

/** Qué impide guardar, en palabras; null si está bien. */
export const problemaCotizacion = ({ lineas, moneda, tipoCambio }) => {
  for (const [i, linea] of lineas.entries()) {
    const cantidad = leerNumero(linea.cantidad);
    if (!linea.descripcion.trim()) return `La línea ${i + 1} no tiene descripción.`;
    if (!(cantidad > 0)) return `La línea ${i + 1} no tiene cantidad.`;
    if (leerNumero(linea.precio) === null) return `La línea ${i + 1} no tiene precio.`;
    if (linea.equipos.length > cantidad) return `La línea ${i + 1} tiene más balanzas elegidas que su cantidad.`;
  }
  if (moneda !== 'BOB' && !(leerNumero(tipoCambio) > 0)) return 'Escribe el tipo de cambio.';
  return null;
};

// ─── Tarifas ───────────────────────────────────────────────────────────────

/** Una lista de precios para editar: los precios van en una tabla «servicio|categoría». */
export const borradorDeTarifa = (tarifa, precios) => {
  const servicios = tarifa.servicios.map(item => ({ ...item, codigo: item.codigo || '', unidad: item.unidad || '', clave: `s${item.id}` }));
  const suyos = new Set(tarifa.servicios.map(item => item.id));
  return {
    version: tarifa.version, servicios, categorias: tarifa.categorias.map(item => ({ ...item, detalle: item.detalle || '', clave: `c${item.id}` })),
    precios: Object.fromEntries(precios.filter(item => suyos.has(item.servicioId)).map(item => [`s${item.servicioId}|${item.categoriaId ? `c${item.categoriaId}` : ''}`, textoNumero(item.precio)])),
  };
};

export const cuerpoDeTarifa = ({ version, servicios, categorias, precios }, confirmar = false) => ({
  version, confirmar, servicios, categorias,
  precios: servicios.flatMap(servicio => (servicio.porCategoria ? categorias.map(categoria => categoria.clave) : ['']).map(categoria => ({ servicio: servicio.clave, categoria: categoria || null, precio: leerNumero(precios[`${servicio.clave}|${categoria}`]) })))
    .filter(item => item.precio !== null),
});

export const problemaTarifa = ({ servicios, categorias, precios }) => {
  if (servicios.some(item => !item.nombre.trim())) return 'Hay un servicio sin nombre.';
  if (categorias.some(item => !item.nombre.trim())) return 'Hay una categoría sin nombre.';
  if (Object.values(precios).some(valor => String(valor).trim() && (leerNumero(valor) ?? -1) < 0)) return 'Hay un precio que no es un número.';
  return null;
};

// ─── Órdenes ───────────────────────────────────────────────────────────────

export const fechaCorta = (iso) => (iso ? iso.split('-').reverse().slice(0, 2).join('/') : '');
export const fechaLarga = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

/** «15/01» o «15/01 al 18/01». */
export const textoFechas = ({ desde, hasta }) => (!desde ? null : desde === hasta ? fechaCorta(desde) : `${fechaCorta(desde)} al ${fechaCorta(hasta)}`);

export const CUPO = {
  LIBRE: { label: 'Libre', tone: 'success' },
  CUPO: { label: 'Con cupo', tone: 'warning' },
  LLENO: { label: 'Lleno', tone: 'danger' },
};

/** «2 de 4 técnicos ocupados». */
export const textoCupo = ({ ocupados, total }) => (total ? `${ocupados} de ${total} ${total === 1 ? 'técnico ocupado' : 'técnicos ocupados'}` : 'el área no tiene técnicos activos');

/** Feriado fijo de Bolivia, con la misma lista del Cronograma. */
export const esFeriado = (iso) => { const fecha = new Date(`${iso}T12:00:00`); return fecha.getDay() !== 0 && isNonWorkingDay(fecha).isNonWorking; };

const DIA_MS = 86400000;
export const sumarDias = (iso, dias) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
/** Lunes de la semana de una fecha. */
export const lunesDe = (iso) => sumarDias(iso, -((new Date(`${iso}T00:00:00Z`).getUTCDay() + 6) % 7));
export const semanaDe = (iso) => Array.from({ length: 7 }, (_, i) => sumarDias(lunesDe(iso), i));
export const nombreDia = (iso) => new Intl.DateTimeFormat('es-BO', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)).replace('.', '');

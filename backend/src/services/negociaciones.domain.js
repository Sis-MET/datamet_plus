/**
 * Reglas de Negociaciones sin base de datos: qué datos puede pedir una etapa,
 * qué le falta a una ficha para entrar en ella, cuándo está detenida, cómo se
 * valida la configuración de un embudo y qué cambió entre dos versiones.
 *
 * Las etapas las define cada área en pantalla. Aquí no hay nombres de etapas
 * ni un orden obligatorio: una ficha puede pasar de cualquiera a cualquiera.
 */
const { httpError, normalizeArea } = require('./calibration.db');

const RESULTADOS = Object.freeze(['ABIERTA', 'GANADA', 'PERDIDA']);
const MODOS = Object.freeze(['AVISA', 'OBLIGA']);
const MONEDAS = Object.freeze(['BOB', 'USD', 'EUR']);

const tieneTexto = (valor) => String(valor ?? '').trim() !== '';

/** Datos que una etapa puede pedir al entrar en ella, y cómo saber si están. */
const CAMPOS_PEDIBLES = Object.freeze([
  { clave: 'cliente', nombre: 'Cliente de DataMET', tiene: n => tieneTexto(n.clienteCodigo) },
  { clave: 'planta', nombre: 'Planta', tiene: n => tieneTexto(n.plantaCodigo) },
  { clave: 'contacto', nombre: 'Contacto', tiene: n => tieneTexto(n.contacto) },
  { clave: 'telefono', nombre: 'Teléfono o correo', tiene: n => tieneTexto(n.telefono) || tieneTexto(n.correo) },
  { clave: 'responsable', nombre: 'Responsable', tiene: n => Boolean(n.responsableId) || tieneTexto(n.responsableNombre) },
  { clave: 'incluye', nombre: 'Qué incluye', tiene: n => Boolean(n.incluyeVenta || n.incluyeCal || n.incluyeSt) },
  { clave: 'monto', nombre: 'Monto', tiene: n => Number(n.monto) > 0 },
  { clave: 'cotizacion', nombre: 'Cotización', tiene: n => tieneTexto(n.cotizacion) },
  { clave: 'ordenCompra', nombre: 'Orden de compra', tiene: n => tieneTexto(n.ordenCompra) },
  { clave: 'fechaPrevista', nombre: 'Fecha prevista', tiene: n => tieneTexto(n.fechaPrevista) },
  { clave: 'motivoPerdida', nombre: 'Motivo de la pérdida', tiene: n => tieneTexto(n.motivoPerdida) },
]);

const campoPedible = (clave) => CAMPOS_PEDIBLES.find(campo => campo.clave === clave) || null;

/** Lo que pide la etapa y la ficha no tiene, separado en lo que solo avisa y lo que impide entrar. */
const faltantes = (etapa, negociacion) => {
  const resultado = { avisa: [], obliga: [] };
  for (const { campo, modo } of etapa?.pide || []) {
    const definicion = campoPedible(campo);
    if (!definicion || definicion.tiene(negociacion)) continue;
    resultado[modo === 'OBLIGA' ? 'obliga' : 'avisa'].push({ campo, nombre: definicion.nombre });
  }
  return resultado;
};

const DIA_MS = 86400000;

/** Días completos que la ficha lleva en su etapa. */
const diasEnEtapa = (etapaDesde, ahora = new Date()) => {
  const desde = new Date(etapaDesde);
  return Number.isNaN(desde.getTime()) ? 0 : Math.max(0, Math.floor((ahora - desde) / DIA_MS));
};

/** Detenida: la etapa está abierta, tiene un plazo de aviso y ya se cumplió. */
const estaDetenida = (etapa, etapaDesde, ahora = new Date()) => etapa?.resultado === 'ABIERTA'
  && Boolean(etapa.diasAviso) && diasEnEtapa(etapaDesde, ahora) >= etapa.diasAviso;

const claveNombre = (nombre) => normalizeArea(nombre).replace(/\s+/g, ' ');

/** `pide` guardado como JSON: una lista limpia, aunque el texto esté dañado. */
const leerPide = (json) => {
  try {
    const lista = JSON.parse(json || '[]');
    return Array.isArray(lista)
      ? lista.filter(item => campoPedible(item?.campo) && MODOS.includes(item?.modo)).map(({ campo, modo }) => ({ campo, modo }))
      : [];
  } catch {
    return [];
  }
};

/**
 * Comprueba un embudo antes de guardarlo. `actuales` son sus etapas en la base
 * con `fichas` (cuántas negociaciones tiene cada una). Lanza 400 si la
 * configuración no se puede usar y 409 si dejaría fichas sin etapa.
 */
const validarEmbudo = ({ etapas }, actuales = []) => {
  const activas = etapas.filter(etapa => etapa.activo);
  if (!activas.some(etapa => etapa.resultado === 'ABIERTA')) {
    throw httpError(400, 'El embudo necesita al menos una etapa abierta y activa: ahí entran las negociaciones nuevas.');
  }
  const vistos = new Set();
  for (const etapa of activas) {
    const clave = claveNombre(etapa.nombre);
    if (vistos.has(clave)) throw httpError(400, `Hay dos etapas activas con el nombre «${etapa.nombre}».`);
    vistos.add(clave);
  }

  const porId = new Map(actuales.map(etapa => [etapa.id, etapa]));
  const enviadas = new Set();
  for (const etapa of etapas) {
    if (!etapa.id) continue;
    if (!porId.has(etapa.id) || enviadas.has(etapa.id)) throw httpError(400, 'Una de las etapas no es de este embudo. Recarga y vuelve a intentar.');
    enviadas.add(etapa.id);
  }
  const ausente = actuales.find(etapa => !enviadas.has(etapa.id));
  if (ausente) throw httpError(409, `Falta la etapa «${ausente.nombre}»: otra persona cambió el embudo. Recarga y vuelve a intentar.`);

  // Una etapa con fichas solo se desactiva si se dice a dónde van.
  const idsActivos = new Set(activas.map(etapa => etapa.id).filter(Boolean));
  for (const etapa of etapas) {
    const fichas = porId.get(etapa.id)?.fichas || 0;
    if (etapa.activo || !fichas) continue;
    if (!etapa.moverA) {
      throw httpError(409, `La etapa «${etapa.nombre}» tiene ${fichas} ${fichas === 1 ? 'negociación' : 'negociaciones'}: elige a qué etapa pasan antes de desactivarla.`);
    }
    if (!idsActivos.has(etapa.moverA)) throw httpError(400, `La etapa de destino de «${etapa.nombre}» debe estar activa en este mismo embudo.`);
  }
};

/** Campos de la ficha que se editan, con su nombre en el historial. */
const CAMPOS_FICHA = Object.freeze({
  titulo: 'Título',
  clienteCodigo: 'Cliente de DataMET',
  plantaCodigo: 'Planta',
  empresa: 'Empresa',
  contacto: 'Contacto',
  telefono: 'Teléfono',
  correo: 'Correo',
  incluyeVenta: 'Incluye venta',
  incluyeCal: 'Incluye calibración',
  incluyeSt: 'Incluye soporte técnico',
  monto: 'Monto',
  moneda: 'Moneda',
  cotizacion: 'Cotización',
  ordenCompra: 'Orden de compra',
  fechaPrevista: 'Fecha prevista',
  descripcion: 'Descripción',
  responsableId: 'Responsable',
  motivoPerdida: 'Motivo de la pérdida',
});

const comparable = (valor) => (valor === null || valor === undefined || valor === '' ? null : typeof valor === 'boolean' ? valor : String(valor));

/** Qué campos cambian: null si nada; si no, los valores de antes y después y su texto. */
const cambiosFicha = (antes, despues) => {
  const cambiados = Object.keys(CAMPOS_FICHA).filter(campo => campo in despues && comparable(antes[campo]) !== comparable(despues[campo]));
  if (!cambiados.length) return null;
  const tomar = (origen) => Object.fromEntries(cambiados.map(campo => [campo, origen[campo] ?? null]));
  return {
    detalle: `Cambió ${cambiados.map(campo => CAMPOS_FICHA[campo].toLowerCase()).join(', ')}.`,
    antes: tomar(antes),
    despues: tomar(despues),
  };
};

/** Qué incluye una ficha de Bitrix24, según el nombre de su embudo. */
const incluyeSegunEmbudo = (nombre) => {
  const clave = claveNombre(nombre);
  return {
    incluyeVenta: /\bventas?\b/.test(clave),
    incluyeCal: /\bcal(ibracion)?\b/.test(clave),
    incluyeSt: /soporte|\bst\b/.test(clave),
  };
};

const RESULTADO_POR_FASE = Object.freeze({ GANADA: 'GANADA', PERDIDA: 'PERDIDA' });
const resultadoDeFase = (fase) => RESULTADO_POR_FASE[fase] || 'ABIERTA';

// Colores de las etapas cargadas: la copia de Bitrix24 no guarda los suyos.
const PALETA = Object.freeze(['#3b82f6', '#0ea5e9', '#14b8a6', '#eab308', '#f97316', '#8b5cf6', '#ec4899', '#64748b']);
const colorDeEtapa = (resultado, indice) => {
  if (resultado === 'GANADA') return '#16a34a';
  if (resultado === 'PERDIDA') return '#dc2626';
  return PALETA[indice % PALETA.length];
};

const ENTIDADES_HTML = Object.freeze({ nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", '#039': "'" });

/** Texto de Bitrix24 (HTML o BBCode) sin marcas, con sus saltos de línea. */
const textoPlano = (valor, max = 2000) => String(valor ?? '')
  .replace(/<\s*(br|\/p|\/div|\/li|\/tr)\b[^>]*>|\[br\]/gi, '\n')
  .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, '')
  .replace(/<[^>]+>/g, '')
  .replace(/\[\/?(b|i|u|s|p|url|user|list|quote|code|size|color|font|img|table|tr|td|\*|disk[^\]=]*)(=[^\]]*)?\]/gi, '')
  .replace(/&(nbsp|amp|lt|gt|quot|#0?39);/g, (_, nombre) => ENTIDADES_HTML[nombre])
  .replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n')
  .trim().slice(0, max);

module.exports = {
  CAMPOS_FICHA,
  CAMPOS_PEDIBLES,
  MODOS,
  MONEDAS,
  RESULTADOS,
  cambiosFicha,
  claveNombre,
  colorDeEtapa,
  diasEnEtapa,
  estaDetenida,
  faltantes,
  httpError,
  incluyeSegunEmbudo,
  leerPide,
  resultadoDeFase,
  textoPlano,
  validarEmbudo,
};

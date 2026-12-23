/**
 * Reglas de las alertas sin base de datos: qué eventos produce un movimiento,
 * qué reglas le corresponden, a quién le llega y qué dice.
 */
const { normalizeArea } = require('./calibration.db');

const EVENTOS = Object.freeze({
  NUEVA: 'Se crea una negociación',
  ETAPA: 'Una negociación llega a una etapa',
  ASIGNADA: 'Te asignan una negociación',
  DETENIDA: 'Hay negociaciones detenidas',
  FECHA: 'Se acerca la fecha prevista',
  REVISION: 'Una cotización espera revisión',
  REVISADA: 'Un área respondió la revisión',
  ACEPTADA: 'El cliente aceptó una cotización',
  PREORDEN: 'Hay una orden por confirmar',
  ORDEN: 'Se programó un servicio',
  CONCLUIDA: 'Un servicio concluyó',
});

const normalizar = (valor) => normalizeArea(valor).replace(/\s+/g, ' ');

/** Datos que acompañan a un movimiento; vacío si no hay o están dañados. */
const leerDatos = (mov) => {
  try {
    return JSON.parse(mov.despues || '{}') || {};
  } catch {
    return {};
  }
};

const AREAS = Object.freeze({ CAL: 'calibracion', ST: 'soporte tecnico' });

/** Eventos de un movimiento de CRM_MOVIMIENTOS. Lo que trae la carga de Bitrix24 no avisa. */
const eventosDe = (mov) => {
  if (mov.nombre === 'Carga de Bitrix24') return [];
  if (mov.tipo === 'CREACION') return ['NUEVA', ...(mov.responsable_id ? ['ASIGNADA'] : [])];
  if (mov.tipo === 'ETAPA') return ['ETAPA'];
  if (mov.tipo === 'EDICION') return leerDatos(mov).responsableId ? ['ASIGNADA'] : [];
  // Las cotizaciones y las órdenes dicen ellas mismas qué avisan.
  if (['COTIZACION', 'ORDEN'].includes(mov.tipo)) return [leerDatos(mov).evento].filter(evento => evento in EVENTOS);
  return [];
};

/** ¿La regla vale para este embudo y esta etapa? Vacío en la regla: cualquiera. */
const alcanza = (regla, { embudoId, etapaId }) => (!regla.embudoId || regla.embudoId === embudoId) && (!regla.etapaId || regla.etapaId === etapaId);

/**
 * Personas activas a las que llega: el responsable, una persona, un grupo (área,
 * cargo o ambos) o, en una cotización u orden, el jefe del área que hace el
 * servicio, sus técnicos o quien la preparó.
 */
const destinatariosDe = (regla, { responsableId, areas = [], tecnicos = [], autorId = null }, personal) => {
  const ids = new Set();
  for (const destino of regla.destinatarios) {
    if (destino.tipo === 'RESPONSABLE' && responsableId) ids.add(responsableId);
    else if (destino.tipo === 'PERSONA') ids.add(destino.usuarioId);
    else if (destino.tipo === 'TECNICOS') tecnicos.forEach(id => ids.add(id));
    else if (destino.tipo === 'AUTOR' && autorId) ids.add(autorId);
    else if (destino.tipo === 'JEFE_AREA') {
      for (const persona of personal) if (normalizar(persona.cargo) === 'jefe de area' && areas.some(area => AREAS[area] === normalizar(persona.area))) ids.add(persona.id);
    }
    else if (destino.tipo === 'GRUPO') {
      for (const persona of personal) {
        if ((!destino.area || normalizar(persona.area) === normalizar(destino.area)) && (!destino.cargo || normalizar(persona.cargo) === normalizar(destino.cargo))) ids.add(persona.id);
      }
    }
  }
  const activos = new Set(personal.map(persona => persona.id));
  return [...ids].filter(id => activos.has(id));
};

const cortar = (texto, max) => (texto && texto.length > max ? `${texto.slice(0, max - 1)}…` : texto || null);
const enlaceFicha = (ficha) => `/negociaciones/tablero/${ficha.embudoId}/${ficha.id}`;

const TEXTOS = Object.freeze({
  NUEVA: (ficha) => `Negociación nueva en «${ficha.etapa}»`,
  ETAPA: (ficha) => `Llegó a «${ficha.etapa}»`,
  ASIGNADA: () => 'Te asignaron una negociación',
  FECHA: (ficha) => `Fecha prevista: ${ficha.fechaPrevista.split('-').reverse().join('/')}`,
});

/** Alerta de una sola ficha. `marca` distingue cada vez que ocurre. */
const alertaDeFicha = (regla, evento, ficha, marca) => ({
  reglaId: regla.id, clase: regla.clase, negociacionId: ficha.id,
  titulo: cortar(TEXTOS[evento](ficha), 200),
  detalle: cortar([ficha.titulo, ficha.empresa].filter(Boolean).join(' · '), 500),
  enlace: enlaceFicha(ficha), clave: `${regla.id}:${evento}:${ficha.id}:${marca}`,
});

/** Alerta de una cotización o una orden: el movimiento trae su título y su enlace. */
const alertaDeAviso = (regla, evento, ficha, aviso, marca) => ({
  reglaId: regla.id, clase: regla.clase, negociacionId: ficha.id, titulo: cortar(aviso.titulo, 200),
  detalle: cortar([ficha.titulo, ficha.empresa].filter(Boolean).join(' · '), 500), enlace: aviso.enlace, clave: `${regla.id}:${evento}:${aviso.origen}:${marca}`,
});

/**
 * Las detenidas de una persona van en una sola alerta que se mantiene al día:
 * una por ficha llenaría la bandeja y nadie la leería.
 */
const resumenDetenidas = (regla, fichas) => {
  const porEmbudo = new Map();
  for (const ficha of fichas) porEmbudo.set(ficha.embudoId, { id: ficha.embudoId, nombre: ficha.embudo, n: (porEmbudo.get(ficha.embudoId)?.n || 0) + 1 });
  const embudos = [...porEmbudo.values()].sort((a, b) => b.n - a.n);
  const n = fichas.length;
  return {
    reglaId: regla.id, clase: regla.clase, negociacionId: null, cantidad: n,
    titulo: n === 1 ? 'Hay 1 negociación detenida' : `Hay ${n} negociaciones detenidas`,
    detalle: cortar(n === 1 ? fichas[0].titulo : embudos.map(embudo => `${embudo.nombre}: ${embudo.n}`).join(' · '), 500),
    enlace: `/negociaciones/tablero/${embudos[0].id}/detenidas`, clave: `${regla.id}:DETENIDA`,
  };
};

const TIPOS_DESTINO = Object.freeze(['RESPONSABLE', 'PERSONA', 'GRUPO', 'JEFE_AREA', 'TECNICOS', 'AUTOR']);

const leerDestinatarios = (json) => {
  try {
    const lista = JSON.parse(json);
    return Array.isArray(lista) ? lista.filter(item => TIPOS_DESTINO.includes(item?.tipo)) : [];
  } catch {
    return [];
  }
};

module.exports = { EVENTOS, alcanza, alertaDeAviso, alertaDeFicha, destinatariosDe, eventosDe, leerDatos, leerDestinatarios, resumenDetenidas };

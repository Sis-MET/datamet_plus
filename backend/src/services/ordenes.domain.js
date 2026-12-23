/** Reglas de las órdenes de trabajo sin base de datos: qué equipos llevan, qué días ocupan y cómo está la agenda. */
const { httpError } = require('./negociaciones.domain');

const MAX_DIAS = 60;

const dia = (iso) => new Date(`${iso}T00:00:00Z`);
const aIso = (fecha) => fecha.toISOString().slice(0, 10);

/** Días entre dos fechas; sin fines de semana, salvo que se pidan. */
const diasEntre = (desde, hasta, finDeSemana = false) => {
  if (hasta < desde) throw httpError(400, '«Hasta» no puede ser anterior a «Desde».');
  const dias = [];
  for (let actual = dia(desde); aIso(actual) <= hasta; actual = new Date(actual.getTime() + 86400000)) {
    if (dias.length > MAX_DIAS) throw httpError(400, `Una salida admite hasta ${MAX_DIAS} días.`);
    if (finDeSemana || ![0, 6].includes(actual.getUTCDay())) dias.push(aIso(actual));
  }
  if (!dias.length) throw httpError(400, 'Esas fechas caen en fin de semana: marca que se trabaja esos días.');
  return dias;
};

/**
 * Equipos de la orden a partir de las líneas de su área: cada balanza elegida y,
 * si se cotizaron más de las elegidas, un lugar por cada una que falta asignar.
 */
const equiposDeLineas = (lineas) => lineas.flatMap((linea) => {
  const elegidos = linea.equipos.map(equipo => ({ codMetrica: equipo.codMetrica, descripcion: equipo.descripcion || equipo.codMetrica, servicio: linea.descripcion }));
  const faltan = Math.min(300, Math.max(0, Math.round(linea.cantidad) - elegidos.length));
  return [...elegidos, ...Array.from({ length: faltan }, () => ({ codMetrica: null, descripcion: 'Por asignar', servicio: linea.descripcion }))];
}).map(equipo => ({ ...equipo, descripcion: equipo.descripcion.slice(0, 300), servicio: equipo.servicio.slice(0, 200) }));

const resumirServicio = (lineas) => lineas.map(linea => `${Number(linea.cantidad)} × ${linea.descripcion}`).join('; ').slice(0, 300);

/**
 * Cupo de un área por día. `ocupadas` es una lista de { fecha, usuarioId }.
 * Avisar «hay un servicio ese día» no serviría: casi siempre lo hay.
 */
const cupoPorDia = (dias, personal, ocupadas) => dias.map((fecha) => {
  const ocupados = new Set(ocupadas.filter(item => item.fecha === fecha).map(item => item.usuarioId));
  const libres = personal.filter(persona => !ocupados.has(persona.id));
  return { fecha, total: personal.length, ocupados: personal.length - libres.length, libres: libres.map(persona => ({ id: persona.id, nombre: persona.nombre })), situacion: !personal.length || !libres.length ? 'LLENO' : libres.length === personal.length ? 'LIBRE' : 'CUPO' };
});

/**
 * ¿Esa tarea del Cronograma es de esta persona? El número no basta: algunos se
 * reusaron y otros coinciden con un vehículo. Y el nombre a veces lleva también
 * el segundo apellido.
 */
const esDe = (persona, { id_usuario: id, usuario }) => {
  const nombre = String(usuario || '').replace(/[_\s]+/g, ' ').trim();
  return persona.id === id && (nombre === persona.nombre || nombre.startsWith(`${persona.nombre} `));
};

module.exports = { cupoPorDia, diasEntre, equiposDeLineas, esDe, httpError, resumirServicio };

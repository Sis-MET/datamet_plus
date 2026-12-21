// Seguimiento de los certificados (Registro y emisión): en qué etapa está
// cada servicio, cuántos hay en cada una (en total, por SECA) y los pasos que
// ya cumplió. La etapa la calcula el servidor (calibration.servicios.js).

/**
 * Etapas en orden. Devuelto es la excepción: el revisor lo devolvió con una
 * observación y vuelve a elaboración. `pasos`: cuántos hitos cumplió
 * (enviado, aprobado, firmado, entregado).
 */
export const ETAPAS = {
  PENDIENTE: {
    label: 'Pendiente',
    descripcion: 'Sin enviar a revisión: por empezar o en elaboración.',
    pasos: 0,
  },
  EN_REVISION: {
    label: 'En revisión',
    descripcion: 'Espera la revisión del jefe de Calibración o de un aprobador.',
    pasos: 1,
  },
  DEVUELTO: {
    label: 'Devuelto',
    descripcion: 'Quien lo revisó lo devolvió con una observación: hay que corregirlo y enviarlo de nuevo.',
    pasos: 0,
    alerta: true,
  },
  APROBADO: {
    label: 'Aprobado',
    descripcion: 'Aprobado: falta autorizar el certificado o subir el PDF firmado.',
    pasos: 2,
  },
  EMITIDO: {
    label: 'Emitido',
    descripcion: 'Certificado firmado: falta registrar la entrega al cliente.',
    pasos: 3,
  },
  ENTREGADO: {
    label: 'Entregado',
    descripcion: 'El cliente recibió el certificado.',
    pasos: 4,
  },
};

export const ORDEN_ETAPAS = ['PENDIENTE', 'EN_REVISION', 'DEVUELTO', 'APROBADO', 'EMITIDO', 'ENTREGADO'];

/**
 * Textos de los componentes de seguimiento, por módulo. Soporte técnico usa
 * las mismas etapas con sus palabras (informes, validación, emitido).
 */
export const TEXTOS_CALIBRACION = {
  titulo: 'Certificados del periodo',
  uno: 'certificado',
  varios: 'certificados',
  // Migración que agrega la entrega al cliente.
  migracion: '041',
  // «firmado el 04/11/2026»; «anterior a la firma».
  hecho: 'firmado',
  evento: 'la firma',
  // Dónde queda la entrega: «en el historial de cada registro».
  historial: 'registro',
  hitos: { enviado: 'Enviado a revisión', aprobado: 'Aprobado', firmado: 'Firmado', entregado: 'Entregado' },
  // Descripción de cada etapa (sin dato: la de ETAPAS).
  descripciones: {},
};

/** Descripción de una etapa con los textos del módulo. */
export const descripcionEtapa = (etapa, textos = TEXTOS_CALIBRACION) => textos.descripciones?.[etapa] || ETAPAS[etapa].descripcion;

/** Hitos de cada certificado, en orden. */
export const HITOS = [
  { id: 'enviado', label: 'Enviado a revisión' },
  { id: 'aprobado', label: 'Aprobado' },
  { id: 'firmado', label: 'Firmado' },
  { id: 'entregado', label: 'Entregado' },
];

const etapaValida = (etapa) => (ETAPAS[etapa] ? etapa : 'PENDIENTE');

/** Etapa de un servicio de la lista (sin dato: pendiente). */
export const etapaDe = (servicio) => etapaValida(servicio?.etapa);

/**
 * Etapa de un registro abierto, con su estado y sus emisiones: la misma regla
 * que usa el servidor para la lista (etapaDe de calibration.servicios.js).
 */
export const etapaDelRegistro = ({ estado = 'PENDIENTE', emisiones = [] } = {}) => {
  const vigente = emisiones.find(emision => emision.estado === 'EMITIDO');
  if (vigente) return vigente.entrega ? 'ENTREGADO' : 'EMITIDO';
  return {
    EN_REVISION: 'EN_REVISION', OBSERVADO: 'DEVUELTO', APROBADO: 'APROBADO', AUTORIZADO: 'APROBADO', EMITIDO: 'EMITIDO',
  }[estado] || 'PENDIENTE';
};

/** ¿El cliente tiene (o tuvo) su certificado firmado? */
export const estaEmitido = (servicio) => ['EMITIDO', 'ENTREGADO'].includes(etapaDe(servicio));

/**
 * Cuántos servicios hay en cada etapa, el total y los emitidos (firmados,
 * entregados o no) y entregados.
 */
export const contarEtapas = (servicios = []) => {
  const porEtapa = Object.fromEntries(ORDEN_ETAPAS.map(etapa => [etapa, 0]));
  for (const servicio of servicios) porEtapa[etapaDe(servicio)] += 1;
  return cuentaDe(porEtapa);
};

/**
 * La misma cuenta a partir de cuántos hay en cada etapa (por ejemplo, los
 * conteos que manda el servidor de una lista paginada).
 */
export const cuentaDe = (conteos = {}) => {
  const porEtapa = Object.fromEntries(ORDEN_ETAPAS.map(etapa => [etapa, Number(conteos[etapa]) || 0]));
  const total = ORDEN_ETAPAS.reduce((suma, etapa) => suma + porEtapa[etapa], 0);
  const emitidos = porEtapa.EMITIDO + porEtapa.ENTREGADO;
  return {
    total,
    porEtapa,
    emitidos,
    entregados: porEtapa.ENTREGADO,
    // Emitidos sin entrega registrada.
    porEntregar: porEtapa.EMITIDO,
    fraccion: total ? emitidos / total : 0,
  };
};

/**
 * Tramos de la barra de una cuenta: las etapas con servicios, en orden, con
 * su parte del total y dónde empieza (`inicio`, fracción acumulada). Las
 * etapas sin servicios no dibujan nada.
 */
export const tramosDe = (cuenta) => ORDEN_ETAPAS
  .filter(etapa => cuenta.porEtapa[etapa] > 0)
  .reduce((tramos, etapa) => {
    const anterior = tramos[tramos.length - 1];
    const fraccion = cuenta.total ? cuenta.porEtapa[etapa] / cuenta.total : 0;
    return [...tramos, {
      etapa,
      cantidad: cuenta.porEtapa[etapa],
      fraccion,
      inicio: anterior ? anterior.inicio + anterior.fraccion : 0,
    }];
  }, []);

/** «61 %»: porcentaje entero, sin redondear a 100 lo que no está completo. */
export const porcentaje = (fraccion) => {
  if (!(fraccion > 0)) return '0 %';
  const valor = fraccion >= 1 ? 100 : Math.min(99, Math.round(fraccion * 100));
  return `${Math.max(1, valor)} %`;
};

/** «9 de 10 emitidos»; «1 de 1 emitido». */
export const textoEmitidos = ({ emitidos, total }) => `${emitidos} de ${total} ${total === 1 ? 'emitido' : 'emitidos'}`;

/**
 * Estado de cada hito para un servicio: 'hecho', 'actual' (el siguiente por
 * cumplir), 'devuelto' (la revisión lo devolvió) o 'pendiente'. Sin la
 * migración de entregas el último hito no se muestra.
 */
export const hitosDe = (servicio, { entregas = true, textos = TEXTOS_CALIBRACION } = {}) => {
  const etapa = etapaDe(servicio);
  const hechos = ETAPAS[etapa].pasos;
  const hitos = (entregas ? HITOS : HITOS.slice(0, 3)).map(hito => ({ ...hito, label: textos.hitos?.[hito.id] || hito.label }));
  return hitos.map((hito, indice) => {
    let estado = 'pendiente';
    if (indice < hechos) estado = 'hecho';
    else if (etapa === 'DEVUELTO' && indice === 0) estado = 'devuelto';
    else if (indice === hechos) estado = 'actual';
    return { ...hito, estado };
  });
};

/**
 * Detalle de la etapa de un servicio: lo que falta dentro de ella
 * (por autorizar o por firmar) o si se está reemitiendo.
 */
export const detalleEtapa = (servicio) => {
  const etapa = etapaDe(servicio);
  if (servicio?.reemision) return 'Reemisión en curso';
  if (etapa === 'APROBADO') return servicio?.estado === 'AUTORIZADO' ? 'Por firmar' : 'Por autorizar';
  if (etapa === 'PENDIENTE') return servicio?.estado === 'BORRADOR' ? 'En elaboración' : 'Sin empezar';
  return null;
};

/** Emitidos sin entrega registrada de una lista (para registrar su entrega). */
export const porEntregar = (servicios = []) => servicios.filter(servicio => etapaDe(servicio) === 'EMITIDO');

/** Filtra por etapa (vacío: todas). */
export const filtrarPorEtapa = (servicios, etapa) => (etapa ? servicios.filter(servicio => etapaDe(servicio) === etapa) : servicios);

export const MEDIOS_ENTREGA = [
  { value: 'CORREO', label: 'Correo electrónico' },
  { value: 'IMPRESO', label: 'Impreso' },
  { value: 'OTRO', label: 'Otro medio' },
];

export const textoMedio = (medio) => MEDIOS_ENTREGA.find(m => m.value === medio)?.label || medio || '';

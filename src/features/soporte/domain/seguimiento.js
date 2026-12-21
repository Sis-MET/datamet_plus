// Seguimiento de los informes de Soporte técnico: las mismas etapas que los
// certificados de Calibración (pendiente, en revisión, devuelto, aprobado,
// emitido, entregado) con las palabras del área. La etapa la calcula el
// servidor (soporte.entregas.js).
import { formatoFecha } from './informe';
import { tipoServicio } from './plantillas';

export const TEXTOS_SOPORTE = {
  titulo: 'Informes de soporte técnico',
  uno: 'informe',
  varios: 'informes',
  migracion: '042',
  hecho: 'emitido',
  evento: 'la emisión',
  historial: 'informe',
  hitos: { enviado: 'Enviado a validación', aprobado: 'Aprobado', firmado: 'Emitido', entregado: 'Entregado' },
  descripciones: {
    PENDIENTE: 'Sin enviar a validación: con los datos de ServiceMET o en elaboración.',
    EN_REVISION: 'Espera la validación del jefe de Soporte Técnico o de un aprobador.',
    DEVUELTO: 'Quien lo validó lo devolvió con observaciones: hay que corregirlo y enviarlo de nuevo.',
    APROBADO: 'Aprobado para emitir: falta emitirlo.',
    EMITIDO: 'Informe emitido: falta registrar la entrega al cliente.',
    ENTREGADO: 'El cliente recibió la revisión vigente del informe.',
  },
};

/** Día local (AAAA-MM-DD) de una fecha y hora ISO; el día de una fecha sola, tal cual. */
export const diaLocal = (valor) => {
  if (!valor) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return null;
  const dos = (n) => String(n).padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
};

/** Un informe con una revisión abierta: el cliente tiene la vigente. */
export const enReemision = (informe) => informe?.estado === 'EN_REVISION';

/** El informe con la forma que usan los pasos de Calibración. */
export const pasosDeInforme = (informe) => ({
  etapa: informe.etapa,
  estado: informe.estado,
  reemision: enReemision(informe),
});

const VALIDACION_REVISION = { PENDIENTE: 'en validación', OBSERVADO: 'devuelta', APROBADO: 'aprobada' };

/**
 * Línea bajo los pasos de un informe de la lista: lo que falta, la revisión
 * vigente y cuándo se emitió o entregó.
 */
export const detalleInforme = (informe) => {
  if (enReemision(informe)) {
    return `Rev. ${informe.revision + 1} ${VALIDACION_REVISION[informe.validacionEstado] || 'en borrador'} · vigente la Rev. ${informe.revision}`;
  }
  const revision = informe.revision > 0 ? `Rev. ${informe.revision}` : null;
  switch (informe.etapa) {
    case 'PENDIENTE': return informe.estado === 'PENDIENTE' ? 'Sin empezar' : 'En elaboración';
    case 'APROBADO': return 'Por emitir';
    case 'EMITIDO':
      // La fecha de la lista es la de la primera emisión.
      return [revision, !revision && informe.emitidoEn && `emitido el ${formatoFecha(diaLocal(informe.emitidoEn))}`].filter(Boolean).join(' · ') || null;
    case 'ENTREGADO':
      return [revision, informe.entrega?.fecha && `entregado el ${formatoFecha(informe.entrega.fecha)}`].filter(Boolean).join(' · ') || null;
    default: return null;
  }
};

/** Qué pasa con el informe abierto, en una frase. */
export const descripcionInforme = (informe) => {
  switch (informe?.etapa) {
    case 'EN_REVISION': return 'Espera la validación del jefe de Soporte Técnico o de un aprobador.';
    case 'DEVUELTO': return 'Lo devolvieron con observaciones: corríjalo y envíelo de nuevo a validación.';
    case 'APROBADO': return 'Aprobado: ya se puede emitir.';
    case 'EMITIDO':
      if (enReemision(informe)) return `Emitido; la Rev. ${informe.revision + 1} está en preparación.`;
      return informe.entregas ? 'Emitido: falta registrar la entrega al cliente.' : 'Emitido.';
    case 'ENTREGADO':
      return `El cliente recibió la Rev. ${informe.revision}${enReemision(informe) ? `; la Rev. ${informe.revision + 1} está en preparación` : ''}.`;
    default:
      return informe?.estado === 'PENDIENTE'
        ? 'Con los datos de ServiceMET: todavía nadie lo revisó.'
        : 'En elaboración: falta enviarlo a validación.';
  }
};

/** Emitidos sin entrega registrada de una lista de informes. */
export const informesPorEntregar = (informes = []) => informes.filter(informe => informe.etapa === 'EMITIDO');

const SEPARADOR = ':';
export const claveInforme = (informe) => `${informe.tipo}${SEPARADOR}${informe.codigo}`;

/** Un informe como lo muestra el registro de la entrega. */
export const paraEntrega = (informe) => ({
  codigo: claveInforme(informe),
  numero: informe.numero,
  titulo: [tipoServicio(informe.tipo).corto, informe.codMetrica].filter(Boolean).join(' · '),
  detalle: [informe.cliente, informe.revision > 0 && `Rev. ${informe.revision}`].filter(Boolean).join(' · '),
  // Solo se sabe la fecha de la primera emisión; el servidor valida la de la vigente.
  firmaFecha: informe.revision > 0 ? null : diaLocal(informe.emitidoEn),
  entrega: informe.entrega || null,
});

/** Registra la entrega con las claves «tipo:código» del registro de la entrega. */
export const cuerpoEntrega = ({ codigos, ...resto }) => ({
  ...resto,
  informes: codigos.map((clave) => {
    const corte = clave.indexOf(SEPARADOR);
    return { tipo: clave.slice(0, corte), codigo: clave.slice(corte + 1) };
  }),
});

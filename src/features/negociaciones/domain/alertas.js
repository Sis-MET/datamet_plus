/** Reglas de alertas en pantalla: textos, formulario y validación. Sin React ni red. */

export const EVENTOS = {
  ETAPA: { label: 'Una negociación llega a una etapa', corto: 'Llega a', ayuda: 'Por ejemplo, avisar a Calibración cuando el cliente acepta.' },
  NUEVA: { label: 'Se crea una negociación', corto: 'Nueva en', ayuda: 'Solo las que se crean en DataMET+.' },
  ASIGNADA: { label: 'Le asignan una negociación a alguien', corto: 'Asignada en', ayuda: 'Al crearla con responsable o al cambiarlo.' },
  DETENIDA: { label: 'Hay negociaciones detenidas', corto: 'Detenidas en', ayuda: 'Las que pasaron los días que puso cada etapa. Cada persona recibe una sola alerta con todas las suyas.' },
  REVISION: { label: 'Una cotización espera revisión', corto: 'Revisión pedida en', ayuda: 'Se resuelve sola cuando el área responde.' },
  REVISADA: { label: 'Un área respondió la revisión', corto: 'Revisión respondida en', ayuda: 'Aprobada u observada.' },
  ACEPTADA: { label: 'El cliente aceptó una cotización', corto: 'Cotización aceptada en', ayuda: 'Al registrar su respuesta.' },
  FECHA: { label: 'Se acerca la fecha prevista', corto: 'Fecha prevista en', ayuda: 'Si pasa de etapa antes, la alerta se resuelve sola.' },
};

/** Destinatarios que dependen de cada caso. Los dos últimos valen para cotizaciones. */
export const DESTINOS = {
  RESPONSABLE: { label: 'Responsable de la negociación', corto: 'el responsable' },
  JEFE_AREA: { label: 'Jefe del área que hace el servicio', corto: 'el jefe del área del servicio' },
  AUTOR: { label: 'Quien preparó la cotización', corto: 'quien preparó la cotización' },
};

export const CLASES = {
  HACER: { label: 'Por hacer', ayuda: 'Queda en la campana hasta que la persona la resuelva.' },
  SABER: { label: 'Para saber', ayuda: 'Es una novedad: se ve una vez y a los 30 días desaparece.' },
};

export const reglaVacia = () => ({ nombre: '', evento: 'ETAPA', embudoId: null, etapaId: null, dias: '', destinatarios: [{ tipo: 'RESPONSABLE' }], clase: 'SABER', activo: true });

export const cuerpoDeRegla = ({ id: _, ...regla }) => regla;

export const problemaRegla = (regla) => {
  if (regla.nombre.trim().length < 3) return 'Escribe el nombre de la regla.';
  if (!regla.destinatarios.length) return 'Elige a quién avisa.';
  return null;
};

const nombreDestino = (destino, personal) => {
  if (DESTINOS[destino.tipo]) return DESTINOS[destino.tipo].corto;
  if (destino.tipo === 'PERSONA') return personal.find(persona => persona.id === destino.usuarioId)?.nombre || 'una persona desactivada';
  if (!destino.area) return 'todos los jefes de área';
  return destino.cargo ? `el jefe de ${destino.area}` : `todo ${destino.area}`;
};

/** «Llega a «Aceptado» (Ventas) → el jefe de Calibración». */
export const describirRegla = (regla, { embudos, personal }) => {
  const embudo = embudos.find(item => item.id === regla.embudoId);
  const etapa = embudo?.etapas.find(item => item.id === regla.etapaId);
  const donde = etapa ? `«${etapa.nombre}» (${embudo.nombre})` : embudo ? embudo.nombre : 'cualquier embudo';
  const dias = regla.evento === 'FECHA' ? `, ${regla.dias || 0} ${regla.dias === 1 ? 'día' : 'días'} antes` : '';
  return `${EVENTOS[regla.evento].corto} ${donde}${dias} → ${regla.destinatarios.map(destino => nombreDestino(destino, personal)).join(', ')}`;
};

export const textoSimulacion = ({ periodo, alertas, personas, fichas }) => {
  if (!alertas) return periodo === 'hoy' ? 'Hoy no daría ninguna alerta.' : 'En los últimos 30 días no habría dado ninguna alerta.';
  const quienes = `${personas} ${personas === 1 ? 'persona' : 'personas'}`;
  const cuantas = `${alertas} ${alertas === 1 ? 'alerta' : 'alertas'}`;
  if (fichas) return `Hoy daría ${cuantas}, una por persona, por ${fichas} negociaciones detenidas.`;
  return periodo === 'hoy' ? `Hoy daría ${cuantas} a ${quienes}.` : `En los últimos 30 días habría dado ${cuantas} a ${quienes}.`;
};

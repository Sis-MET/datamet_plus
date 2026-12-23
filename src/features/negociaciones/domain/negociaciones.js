/** Negociaciones en pantalla: textos, montos, formularios y edición de embudos. Sin React ni red. */

export const MONEDAS = { BOB: 'Bs', USD: 'US$', EUR: '€' };

export const RESULTADOS = {
  ABIERTA: 'Abierta',
  GANADA: 'Ganada',
  PERDIDA: 'Perdida',
};

export const INCLUYE = [
  { clave: 'incluyeVenta', nombre: 'Venta', corto: 'VENTA' },
  { clave: 'incluyeCal', nombre: 'Calibración', corto: 'CAL' },
  { clave: 'incluyeSt', nombre: 'Soporte técnico', corto: 'ST' },
];

const NUMERO = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ENTERO = new Intl.NumberFormat('es-BO', { maximumFractionDigits: 0 });

/** «Bs 1.234,50»; sin monto, null. */
export const importe = (monto, moneda = 'BOB') => (monto === null || monto === undefined ? null : `${MONEDAS[moneda] || moneda} ${NUMERO.format(monto)}`);

/** Totales de una columna, sin centavos: «Bs 12.300 · US$ 4.000». */
export const totales = (montos = []) => [...montos]
  .sort((a, b) => Object.keys(MONEDAS).indexOf(a.moneda) - Object.keys(MONEDAS).indexOf(b.moneda))
  .map(({ monto, moneda }) => `${MONEDAS[moneda] || moneda} ${ENTERO.format(monto)}`).join(' · ');

export const iniciales = (nombre) => String(nombre || '').trim().split(/\s+/).slice(0, 2).map(parte => parte[0]).join('').toUpperCase();

export const textoDias = (dias) => (dias === 0 ? 'hoy' : dias === 1 ? '1 día' : `${dias} días`);

/** A quién es la negociación: el cliente de DataMET o, si es un prospecto, el nombre escrito. */
export const nombreEmpresa = (ficha) => ficha.clienteNombre || ficha.empresa || null;

/** Etapas agrupadas por embudo para un desplegable «Mover a». */
export const opcionesEtapas = (embudos) => embudos.flatMap(embudo => embudo.etapas.map(etapa => ({
  value: etapa.id, label: etapa.nombre, group: embudo.nombre, hint: etapa.resultado === 'ABIERTA' ? undefined : etapa.resultado === 'GANADA' ? 'ganada' : 'perdida',
})));

const FORMULARIO_VACIO = {
  titulo: '', clienteCodigo: '', clienteNombre: '', plantaCodigo: '', empresa: '', contacto: '', telefono: '', correo: '',
  incluyeVenta: false, incluyeCal: false, incluyeSt: false, monto: '', moneda: 'BOB', cotizacion: '', ordenCompra: '',
  fechaPrevista: '', descripcion: '', responsableId: '', motivoPerdida: '',
};

export const formularioVacio = (inicial = {}) => ({ ...FORMULARIO_VACIO, ...inicial });

export const formularioDeFicha = (ficha) => Object.fromEntries(Object.keys(FORMULARIO_VACIO).map((campo) => {
  const valor = ficha[campo];
  if (campo === 'monto') return [campo, valor === null || valor === undefined ? '' : NUMERO.format(valor)];
  return [campo, valor ?? FORMULARIO_VACIO[campo]];
}));

/** Lo que se envía: el nombre del cliente es solo para mostrarlo. */
export const cuerpoDeFormulario = ({ clienteNombre: _, ...form }) => form;

export const hayCambios = (a, b) => JSON.stringify(a) !== JSON.stringify(b);

// ─── Embudos ───────────────────────────────────────────────────────────────

export const COLORES = ['#3b82f6', '#0ea5e9', '#14b8a6', '#16a34a', '#eab308', '#f97316', '#dc2626', '#ec4899', '#8b5cf6', '#64748b'];

let siguiente = 0;
const claveNueva = () => `nueva-${(siguiente += 1)}`;

export const etapaVacia = (color = COLORES[0]) => ({
  clave: claveNueva(), id: null, nombre: '', ayuda: '', color, resultado: 'ABIERTA', diasAviso: '', pide: [], activo: true, moverA: null, fichas: 0,
});

export const embudoVacio = () => ({
  id: null,
  nombre: '',
  descripcion: '',
  activo: true,
  etapas: [
    { ...etapaVacia(COLORES[0]), nombre: 'Solicitud' },
    { ...etapaVacia(COLORES[4]), nombre: 'En curso' },
    { ...etapaVacia(COLORES[3]), nombre: 'Ganada', resultado: 'GANADA' },
    { ...etapaVacia(COLORES[6]), nombre: 'Perdida', resultado: 'PERDIDA' },
  ],
});

export const borradorDeEmbudo = (embudo) => ({
  id: embudo.id,
  version: embudo.version,
  nombre: embudo.nombre,
  descripcion: embudo.descripcion || '',
  activo: embudo.activo,
  etapas: embudo.etapas.map(etapa => ({
    clave: `etapa-${etapa.id}`, id: etapa.id, nombre: etapa.nombre, ayuda: etapa.ayuda || '', color: etapa.color, resultado: etapa.resultado,
    diasAviso: etapa.diasAviso ?? '', pide: etapa.pide, activo: etapa.activo, moverA: null, fichas: etapa.fichas || 0,
  })),
});

export const cuerpoDeEmbudo = ({ etapas, ...embudo }) => ({ ...embudo, etapas: etapas.map(({ clave: _clave, fichas: _fichas, ...etapa }) => etapa) });

export const moverElemento = (lista, desde, hasta) => {
  if (hasta < 0 || hasta >= lista.length || desde === hasta) return lista;
  const copia = [...lista];
  copia.splice(hasta, 0, copia.splice(desde, 1)[0]);
  return copia;
};

/** Cambia si la etapa pide un dato: '' (no lo pide), AVISA u OBLIGA. */
export const cambiarPide = (pide, campo, modo) => {
  const otros = pide.filter(item => item.campo !== campo);
  return modo ? [...otros, { campo, modo }] : otros;
};

const clave = (texto) => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Qué impide guardar el embudo, en palabras; null si está listo. El servidor lo vuelve a comprobar. */
export const problemaEmbudo = ({ nombre, etapas }) => {
  if (!nombre.trim()) return 'Escribe el nombre del embudo.';
  const activas = etapas.filter(etapa => etapa.activo);
  if (etapas.some(etapa => !etapa.nombre.trim())) return 'Hay una etapa sin nombre.';
  if (!activas.some(etapa => etapa.resultado === 'ABIERTA')) return 'Deja al menos una etapa abierta: ahí entran las negociaciones nuevas.';
  const nombres = activas.map(etapa => clave(etapa.nombre));
  const repetida = activas.find((etapa, i) => nombres.indexOf(nombres[i]) !== i);
  if (repetida) return `Hay dos etapas con el nombre «${repetida.nombre.trim()}».`;
  const sinDestino = etapas.find(etapa => !etapa.activo && etapa.fichas > 0 && !etapa.moverA);
  if (sinDestino) return `Elige a qué etapa pasan las negociaciones de «${sinDestino.nombre}».`;
  return null;
};

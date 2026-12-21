/**
 * Datos que DataMET+ agrega al informe en el formato nuevo (fase B,
 * docs/soporte-propuesta-informe.md §6, §7 y §9). ServiceMET no los
 * registra: el área los completa al revisar el informe. Se guardan con las
 * correcciones del informe (campos `dm_…`, backend/src/services/soporte.propios.js).
 *
 * Las listas de opciones (estados, componentes, fallas, causas, ajustes) y
 * qué módulos usa cada tipo de informe salen de la configuración del formato
 * (Soporte técnico › Configuración).
 */
import { CLASES } from './tolerancias';

export const MODULOS = [
  { value: 'falla', label: 'Clasificación de la falla' },
  { value: 'ajustes', label: 'Ajustes realizados' },
  { value: 'repuestos', label: 'Repuestos y materiales' },
  { value: 'precintos', label: 'Precintos' },
  { value: 'recomendaciones', label: 'Recomendaciones con prioridad' },
];

export const PRIORIDADES = [
  { value: 'INMEDIATA', label: 'Inmediata' },
  { value: 'PROXIMO', label: 'Próximo servicio' },
  { value: 'MEJORA', label: 'Mejora' },
];
export const RESPONSABLES = [
  { value: 'CLIENTE', label: 'Cliente' },
  { value: 'METRICA', label: 'METRICA' },
];
export const USOS_REPUESTO = [
  { value: 'USADO', label: 'Usado' },
  { value: 'RECOMENDADO', label: 'Recomendado' },
];
export const SI_NO = [
  { value: 'SI', label: 'Sí' },
  { value: 'NO', label: 'No' },
];

/** Nombre de una opción guardada («INMEDIATA» → «Inmediata»); otro valor, tal cual. */
export const etiquetaOpcion = (opciones, valor) => opciones.find(opcion => opcion.value === valor)?.label ?? valor;

/**
 * Listas del informe. `columnas`: la clave de cada dato, su nombre, su tipo
 * (`opciones` sugiere la lista de la configuración, `seleccion` es una lista
 * fija) y su ancho en las 33 columnas de la hoja. `principal`: el dato sin el
 * cual la fila no cuenta.
 */
export const LISTAS = {
  dm_ajustes: {
    titulo: 'Ajustes realizados',
    principal: 'tipo',
    max: 12,
    columnas: [
      { clave: 'tipo', label: 'Ajuste', tipo: 'opciones', lista: 'ajustes', r: 'A:M' },
      { clave: 'antes', label: 'Antes', r: 'N:W' },
      { clave: 'despues', label: 'Después', r: 'X:AG' },
    ],
  },
  dm_repuestos: {
    titulo: 'Repuestos y materiales',
    principal: 'descripcion',
    max: 20,
    columnas: [
      { clave: 'descripcion', label: 'Descripción', r: 'A:W' },
      { clave: 'cantidad', label: 'Cantidad', r: 'X:AA' },
      { clave: 'uso', label: 'Uso', tipo: 'seleccion', opciones: USOS_REPUESTO, r: 'AB:AG' },
    ],
  },
  dm_recomendaciones: {
    titulo: 'Recomendaciones',
    principal: 'texto',
    max: 10,
    // En la hoja, con su número (columna A).
    numerada: true,
    columnas: [
      { clave: 'texto', label: 'Recomendación', r: 'B:W', ancho: true },
      { clave: 'prioridad', label: 'Prioridad', tipo: 'seleccion', opciones: PRIORIDADES, r: 'X:AB' },
      { clave: 'responsable', label: 'Responsable', tipo: 'seleccion', opciones: RESPONSABLES, r: 'AC:AG' },
    ],
  },
};

/** Filas guardadas de una lista (JSON) o las que se están editando. */
export function leerLista(valor) {
  if (Array.isArray(valor)) return valor;
  if (valor === null || valor === undefined || String(valor).trim() === '') return [];
  try {
    const filas = JSON.parse(String(valor));
    return Array.isArray(filas) ? filas.filter(fila => fila && typeof fila === 'object') : [];
  } catch {
    return [];
  }
}

const vacio = (valor) => valor === null || valor === undefined || String(valor).trim() === '';

/** Filas que cuentan: las que tienen su dato principal. */
export const filasLista = (campo, valor) => leerLista(valor).filter(fila => !vacio(fila[LISTAS[campo].principal]));

/**
 * Lista como se edita: JSON de todas las filas (también la que se acaba de
 * agregar, todavía vacía), con todas sus columnas; null si no queda
 * ninguna. Al guardar, el servidor descarta las filas sin su dato principal.
 */
export function guardarLista(campo, filas) {
  const definicion = LISTAS[campo];
  const limpias = filas.map(fila => Object.fromEntries(definicion.columnas.map(c => [c.clave, vacio(fila[c.clave]) ? null : fila[c.clave]])));
  return limpias.length ? JSON.stringify(limpias) : null;
}

/** ¿Usa este tipo de informe el módulo? Sin configuración, todos. */
export function moduloActivo(ajustes, modulo, tipo) {
  const tipos = ajustes?.modulos?.[modulo];
  return !tipos || tipos.includes(tipo);
}

/**
 * Secciones del formulario para el formato nuevo, según los módulos que usa
 * el tipo de informe. Las opciones de la configuración son sugerencias: se
 * puede escribir otra.
 */
export function seccionesPropias(tipo, ajustes) {
  const listas = ajustes?.listas || {};
  const activo = (modulo) => moduloActivo(ajustes, modulo, tipo);
  const resultado = {
    id: 'dm-resultado',
    tipo: 'campos',
    propia: true,
    lugar: 'resultado',
    titulo: 'Resultado y entrega',
    campos: [
      { campo: 'dm_clase', label: 'Clase de exactitud', tipo: 'seleccion', opciones: CLASES },
      { campo: 'dm_min', label: 'Carga mínima (Min)', tipo: 'numero' },
      { campo: 'dm_indicador_modelo', label: 'Modelo del indicador' },
      { campo: 'dm_indicador_firmware', label: 'Versión de firmware del indicador' },
      { campo: 'dm_estado_recibido', label: 'Estado al recibir', tipo: 'opciones', opciones: listas.estados },
      { campo: 'dm_estado_entregado', label: 'Estado al entregar', tipo: 'opciones', opciones: listas.estados },
      ...(activo('precintos') ? [
        { campo: 'dm_precinto_encontrado', label: 'Precinto encontrado' },
        { campo: 'dm_precinto_colocado', label: 'Precinto colocado' },
      ] : []),
      { campo: 'dm_recibido_nombre', label: 'Recibido por (cliente)' },
      { campo: 'dm_recibido_cargo', label: 'Cargo de quien recibió' },
    ],
  };
  const lista = (campo, extras = []) => ({
    id: campo.replace('dm_', 'dm-'),
    tipo: 'lista',
    propia: true,
    lugar: 'final',
    titulo: LISTAS[campo].titulo,
    campo,
    definicion: LISTAS[campo],
    opciones: listas,
    extras,
    campos: [{ campo, label: LISTAS[campo].titulo, tipo: 'lista' }, ...extras],
  });
  return [
    resultado,
    ...(activo('falla') ? [{
      id: 'dm-falla',
      tipo: 'campos',
      propia: true,
      lugar: 'final',
      titulo: 'Clasificación de la falla',
      campos: [
        { campo: 'dm_falla_componente', label: 'Componente', tipo: 'opciones', opciones: listas.componentes },
        { campo: 'dm_falla_tipo', label: 'Falla', tipo: 'opciones', opciones: listas.fallas },
        { campo: 'dm_falla_causa', label: 'Causa probable', tipo: 'opciones', opciones: listas.causas },
      ],
    }] : []),
    ...(activo('ajustes') ? [lista('dm_ajustes', [
      { campo: 'dm_respaldo_config', label: 'Respaldo de la configuración del indicador', tipo: 'seleccion', opciones: SI_NO },
    ])] : []),
    ...(activo('repuestos') ? [lista('dm_repuestos')] : []),
    ...(activo('recomendaciones') ? [lista('dm_recomendaciones')] : []),
  ];
}

/**
 * Secciones del formulario con las del formato nuevo en su lugar: la de
 * resultado después de los rangos y las demás antes de la firma del técnico.
 */
export function conSeccionesPropias(secciones, propias) {
  const resultado = propias.filter(seccion => seccion.lugar === 'resultado');
  const finales = propias.filter(seccion => seccion.lugar === 'final');
  const salida = [];
  let finalesPuestas = false;
  for (const seccion of secciones) {
    if (seccion.id === 'tecnico' && !finalesPuestas) {
      salida.push(...finales);
      finalesPuestas = true;
    }
    salida.push(seccion);
    if (seccion.id === 'rangos') salida.push(...resultado);
  }
  if (!finalesPuestas) salida.push(...finales);
  if (!secciones.some(seccion => seccion.id === 'rangos')) salida.unshift(...resultado);
  return salida;
}

/** Nombre de cada campo propio, para el historial del informe. */
export const ETIQUETAS_PROPIAS = new Map([
  ['dm_clase', 'Clase de exactitud'],
  ['dm_min', 'Carga mínima (Min)'],
  ['dm_indicador_modelo', 'Modelo del indicador'],
  ['dm_indicador_firmware', 'Versión de firmware del indicador'],
  ['dm_estado_recibido', 'Estado al recibir'],
  ['dm_estado_entregado', 'Estado al entregar'],
  ['dm_precinto_encontrado', 'Precinto encontrado'],
  ['dm_precinto_colocado', 'Precinto colocado'],
  ['dm_recibido_nombre', 'Recibido por (cliente)'],
  ['dm_recibido_cargo', 'Cargo de quien recibió'],
  ['dm_falla_componente', 'Falla: componente'],
  ['dm_falla_tipo', 'Falla'],
  ['dm_falla_causa', 'Falla: causa probable'],
  ['dm_ajustes', 'Ajustes realizados'],
  ['dm_respaldo_config', 'Respaldo de la configuración del indicador'],
  ['dm_repuestos', 'Repuestos y materiales'],
  ['dm_recomendaciones', 'Recomendaciones'],
]);

/** Una lista en una línea, para el historial: «Cambiar la celda 2; Nivelar». */
export function textoLista(campo, valor) {
  const filas = filasLista(campo, valor);
  if (filas.length === 0) return null;
  return filas.map(fila => String(fila[LISTAS[campo].principal])).join('; ');
}

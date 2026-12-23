/**
 * Catálogo de los permisos con nombre de DataMET+ (Sistema › Gestión de
 * permisos, migración 029). Cada permiso se concede a una persona o a un
 * grupo (un área, un cargo o un cargo de un área) en APP_PERMISOS_CONCESIONES;
 * Sistemas (nivel 3) los tiene todos.
 *
 * Para pasar otro acceso al modelo: agregar aquí su clave, sembrar en una
 * migración las concesiones que hoy da el código (para no cambiar el acceso de
 * nadie), comprobarlo con `tienePermiso` en el backend y marcar la sección o
 * el apartado con `permiso` en `src/shared/components/layout/navigation.js`.
 *
 * `inicial` son las concesiones que siembra la migración 029: valen mientras
 * la migración no esté aplicada, así el backend nuevo no cambia el acceso de
 * nadie antes de tiempo.
 */
const JEFES_DE_AREA = { area: null, cargo: 'jefe de area' };

const PERMISOS = Object.freeze([
  {
    clave: 'tiempos.soporte.ver',
    nombre: 'Ver los tiempos de servicio de Soporte técnico',
    corto: 'Tiempos · Soporte',
    descripcion: 'Soporte técnico › Tiempos de servicio: horas, servicios y medias del personal del área, por técnico y por tipo de servicio.',
    modulo: 'Soporte técnico',
    inicial: [JEFES_DE_AREA],
  },
  {
    clave: 'tiempos.calibracion.ver',
    nombre: 'Ver los tiempos de servicio de Calibración',
    corto: 'Tiempos · Calibración',
    descripcion: 'Calibración › Tiempos de servicio: horas, servicios y medias del personal del área, por técnico y por rango de capacidad.',
    modulo: 'Calibración',
    inicial: [JEFES_DE_AREA],
  },
  // Comisiones de Comercial (migración 037): cada responsable ve las suyas sin permiso.
  {
    clave: 'comisiones.comercial.ver',
    nombre: 'Ver las comisiones de todos en Comercial',
    corto: 'Comisiones · ver',
    descripcion: 'Comercial › Comisiones: la comisión de cada responsable por mes, con su detalle por factura y los cierres.',
    modulo: 'Comercial',
    inicial: [{ area: 'comercial', cargo: 'jefe de area' }, { area: 'administracion', cargo: null }],
  },
  {
    clave: 'comisiones.comercial.gestionar',
    nombre: 'Configurar las reglas de comisión y cerrar los meses',
    corto: 'Comisiones · gestionar',
    descripcion: 'Comercial › Comisiones: crear versiones de las reglas (tramos, tasas, categorías) y cerrar o anular el cierre de un mes.',
    modulo: 'Comercial',
    inicial: [{ area: 'comercial', cargo: 'jefe de area' }, { area: 'administracion', cargo: null }],
  },
  // Embudos de Negociaciones (migración 044): cada área ajusta sus etapas.
  {
    clave: 'negociaciones.configurar',
    nombre: 'Configurar los embudos de Negociaciones',
    corto: 'Negociaciones · configurar',
    descripcion: 'Negociaciones › Embudos y etapas: crear, renombrar, ordenar y desactivar embudos y etapas, elegir qué datos piden y traer las fichas de Bitrix24.',
    modulo: 'Negociaciones',
    inicial: [JEFES_DE_AREA],
  },
  // Cotizador (migración 047): cada área mantiene sus precios.
  {
    clave: 'negociaciones.tarifas',
    nombre: 'Cambiar tarifas y condiciones de las cotizaciones',
    corto: 'Cotizaciones · tarifas',
    descripcion: 'Negociaciones › Tarifas y condiciones: precios, clasificación de balanzas, recargos, textos y si la revisión del área es obligatoria.',
    modulo: 'Negociaciones',
    inicial: [JEFES_DE_AREA],
  },
]);

const CLAVES = Object.freeze(PERMISOS.map(permiso => permiso.clave));

const permisoDe = (clave) => PERMISOS.find(permiso => permiso.clave === clave) || null;

/**
 * Quién gestiona los permisos, además de Sistemas (nivel 3). Va fijo en el
 * código y no se concede desde la pantalla: así nadie puede darse a sí mismo
 * la gestión. Cada regla es una persona ({ usuarioId }) o un grupo
 * ({ area, cargo }, normalizados), como las concesiones.
 *
 * En DATA_USERS no hay un área «Sistemas», así que el jefe de Sistemas va por
 * su id (confirmado por Sistemas el 13/11/2026). Si cambia de puesto, se
 * cambia aquí, con su versión y su registro en Control de cambios.
 */
const GESTORES = Object.freeze([
  // Jefe de Sistemas: Richard Dorado (DATA_USERS.id 12).
  Object.freeze({ usuarioId: 12 }),
]);

module.exports = { CLAVES, GESTORES, PERMISOS, permisoDe };

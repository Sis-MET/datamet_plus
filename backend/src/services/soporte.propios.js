/**
 * Campos que DataMET+ agrega al informe de Soporte técnico (fase B del
 * formato nuevo, docs/soporte-propuesta-informe.md §9). Desde la fase C el
 * técnico también los registra en ServiceMET, al cerrar el servicio
 * (soporte.campo.js): llegan como valores originales y el área los corrige.
 *
 * Se guardan en ST_INFORMES.datos como las correcciones, con el mismo
 * historial. Llevan el prefijo `dm_` para no chocar nunca con una columna de
 * ServiceMET. Los textos de las listas (estados, componentes, fallas…) salen
 * de la configuración del formato y aquí no se restringen: el área puede
 * cambiar esas listas sin invalidar lo que ya se escribió.
 */

const CLASES = ['I', 'II', 'III', 'IIII'];
const SI_NO = ['SI', 'NO'];
const PRIORIDADES = ['INMEDIATA', 'PROXIMO', 'MEJORA'];
const RESPONSABLES = ['CLIENTE', 'METRICA'];
const USOS_REPUESTO = ['USADO', 'RECOMENDADO'];

const texto = (max) => ({ tipo: 'texto', max });
const opcion = (opciones) => ({ tipo: 'opcion', opciones });

/**
 * Cada campo con su tipo: `texto` (con su largo máximo), `decimal`,
 * `opcion` (uno de una lista fija) o `lista` (filas con sus columnas, que
 * se guardan como JSON).
 */
const CAMPOS_PROPIOS = new Map(Object.entries({
  // Datos del instrumento: la clase de exactitud fija la tolerancia de referencia.
  dm_clase: opcion(CLASES),
  dm_min: { tipo: 'decimal' },
  // Resultado: cómo se recibió y cómo se entregó el equipo.
  dm_estado_recibido: texto(80),
  dm_estado_entregado: texto(80),
  dm_precinto_encontrado: texto(120),
  dm_precinto_colocado: texto(120),
  // Indicador: modelo y versión de firmware (fase C: también llegan de ServiceMET).
  dm_indicador_modelo: texto(120),
  dm_indicador_firmware: texto(60),
  // Persona del cliente que recibió el servicio.
  dm_recibido_nombre: texto(120),
  dm_recibido_cargo: texto(120),
  // Clasificación de la falla.
  dm_falla_componente: texto(120),
  dm_falla_tipo: texto(120),
  dm_falla_causa: texto(120),
  // Ajustes realizados y si se respaldó la configuración del indicador.
  dm_ajustes: {
    tipo: 'lista',
    maxFilas: 12,
    principal: 'tipo',
    columnas: { tipo: texto(80), antes: texto(60), despues: texto(60) },
  },
  dm_respaldo_config: opcion(SI_NO),
  dm_repuestos: {
    tipo: 'lista',
    maxFilas: 20,
    principal: 'descripcion',
    columnas: { descripcion: texto(200), cantidad: texto(20), uso: opcion(USOS_REPUESTO) },
  },
  dm_recomendaciones: {
    tipo: 'lista',
    maxFilas: 10,
    principal: 'texto',
    columnas: { texto: texto(500), prioridad: opcion(PRIORIDADES), responsable: opcion(RESPONSABLES) },
  },
}));

const esPropio = (campo) => CAMPOS_PROPIOS.has(campo);

module.exports = { CAMPOS_PROPIOS, CLASES, PRIORIDADES, RESPONSABLES, SI_NO, USOS_REPUESTO, esPropio };

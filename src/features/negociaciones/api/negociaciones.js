import { api } from '../../../shared/api/client';

const unwrap = (promise) => promise.then(response => response.data);

/** Apartado Negociaciones: tablero, fichas y configuración de los embudos. */
export const negociacionesApi = {
  catalogo: () => unwrap(api.get('/negociaciones/catalogo')),
  tablero: (params) => unwrap(api.get('/negociaciones/tablero', params)),
  masFichas: (etapaId, params) => unwrap(api.get(`/negociaciones/etapas/${etapaId}/fichas`, params)),
  ficha: (id) => unwrap(api.get(`/negociaciones/${id}`)),
  crear: (body) => unwrap(api.post('/negociaciones', body)),
  editar: (id, body) => unwrap(api.put(`/negociaciones/${id}`, body)),
  mover: (id, body) => unwrap(api.post(`/negociaciones/${id}/etapa`, body)),
  agregarNota: (id, texto) => unwrap(api.post(`/negociaciones/${id}/notas`, { texto })),
  anular: (id, body) => unwrap(api.post(`/negociaciones/${id}/anulacion`, body)),

  embudos: () => unwrap(api.get('/negociaciones/embudos')),
  crearEmbudo: (body) => unwrap(api.post('/negociaciones/embudos', body)),
  editarEmbudo: (id, body) => unwrap(api.put(`/negociaciones/embudos/${id}`, body)),
  ordenarEmbudos: (ids) => unwrap(api.put('/negociaciones/embudos/orden', { ids })),
  detalleBitrix: (id) => unwrap(api.get(`/negociaciones/${id}/bitrix`)),
  estadoCopia: () => unwrap(api.get('/negociaciones/copia')),
  copiar: (completa = false) => unwrap(api.post('/negociaciones/copia', { completa })),

  alertas: () => unwrap(api.get('/negociaciones/alertas')),
  marcarVistas: () => unwrap(api.post('/negociaciones/alertas/vistas', {})),
  marcarVista: (id) => unwrap(api.post(`/negociaciones/alertas/${id}/vista`, {})),
  resolverAlerta: (id) => unwrap(api.post(`/negociaciones/alertas/${id}/resolucion`, {})),
  reglas: () => unwrap(api.get('/negociaciones/alertas/reglas')),
  guardarRegla: (id, body) => unwrap(id ? api.put(`/negociaciones/alertas/reglas/${id}`, body) : api.post('/negociaciones/alertas/reglas', body)),
  simularRegla: (body) => unwrap(api.post('/negociaciones/alertas/reglas/simulacion', body)),

  tarifas: () => unwrap(api.get('/negociaciones/tarifas')),
  importarTarifas: () => unwrap(api.post('/negociaciones/tarifas/importacion', {})),
  guardarTarifa: (area, body) => unwrap(api.put(`/negociaciones/tarifas/${area}`, body)),
  guardarFactores: (factores) => unwrap(api.put('/negociaciones/tarifas/factores', { factores })),
  guardarCondiciones: (condiciones) => unwrap(api.put('/negociaciones/tarifas/condiciones', { condiciones })),
  guardarAjustes: (body) => unwrap(api.put('/negociaciones/tarifas/ajustes', body)),
  equipos: (codigo) => unwrap(api.get(`/negociaciones/equipos/${encodeURIComponent(codigo)}`)),

  cotizaciones: (params) => unwrap(api.get('/negociaciones/cotizaciones', params)),
  cotizacion: (id) => unwrap(api.get(`/negociaciones/cotizaciones/${id}`)),
  crearCotizacion: (negociacionId) => unwrap(api.post('/negociaciones/cotizaciones', { negociacionId })),
  guardarCotizacion: (id, body) => unwrap(api.put(`/negociaciones/cotizaciones/${id}`, body)),
  // paso: revision, revision/respuesta, envio, respuesta, nueva o anulacion.
  pasoCotizacion: (id, paso, body) => unwrap(api.post(`/negociaciones/cotizaciones/${id}/${paso}`, body)),

  ordenes: (params) => unwrap(api.get('/negociaciones/ordenes', params)),
  ordenesDe: (negociacionId) => unwrap(api.get(`/negociaciones/${negociacionId}/ordenes`)),
  orden: (id) => unwrap(api.get(`/negociaciones/ordenes/${id}`)),
  crearOrden: (body) => unwrap(api.post('/negociaciones/ordenes', body)),
  // paso: programacion, conclusion o anulacion.
  pasoOrden: (id, paso, body) => unwrap(api.post(`/negociaciones/ordenes/${id}/${paso}`, body)),
  recursos: (area) => unwrap(api.get('/negociaciones/ordenes/recursos', { area })),
  disponibilidad: (params) => unwrap(api.get('/negociaciones/ordenes/disponibilidad', params)),

  estadoCarga: () => unwrap(api.get('/negociaciones/carga')),
  cargar: () => unwrap(api.post('/negociaciones/carga', {}, { timeout: 120000 })),

  // Clientes y plantas de DataMET (solo lectura).
  clientes: (q) => unwrap(api.get('/negociaciones/clientes', { q })),
  plantas: (codigo) => unwrap(api.get(`/clientes/${encodeURIComponent(codigo)}/plantas`)),
};

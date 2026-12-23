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

  estadoCarga: () => unwrap(api.get('/negociaciones/carga')),
  cargar: () => unwrap(api.post('/negociaciones/carga', {}, { timeout: 120000 })),

  // Clientes y plantas de DataMET (solo lectura).
  clientes: (q) => unwrap(api.get('/negociaciones/clientes', { q })),
  plantas: (codigo) => unwrap(api.get(`/clientes/${encodeURIComponent(codigo)}/plantas`)),
};

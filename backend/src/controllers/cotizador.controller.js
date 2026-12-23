const cotizaciones = require('../services/cotizador.service');
const tarifas = require('../services/tarifas.service');
const { parse } = require('../services/negociaciones.validation');
const { handle, readId } = require('./negociaciones.controller');

const conId = (req) => readId(req.params.id);
const deArea = (req) => parse('areaTarifa', req.params).area;

module.exports = {
  tarifas: handle(async () => ({ ...(await tarifas.leer()), condiciones: await tarifas.leerCondiciones(), ajustes: await tarifas.leerAjustes() })),
  guardarTarifa: handle(req => tarifas.guardar(deArea(req), parse('tarifa', req.body), req.user)),
  importarTarifas: handle(req => tarifas.importar(req.user)),
  guardarFactores: handle(req => tarifas.guardarFactores(parse('factores', req.body))),
  guardarCondiciones: handle(req => tarifas.guardarCondiciones(parse('condiciones', req.body), req.user)),
  guardarAjustes: handle(req => tarifas.guardarAjustes(parse('ajustesCotizacion', req.body))),

  listar: handle(req => cotizaciones.listar(parse('listaCotizaciones', req.query))),
  get: handle(req => cotizaciones.getCotizacion(conId(req), req.user)),
  crear: handle(req => cotizaciones.crear(parse('crearCotizacion', req.body), req.user), 201),
  guardar: handle(req => cotizaciones.guardar(conId(req), parse('guardarCotizacion', req.body), req.user)),
  pedirRevision: handle(req => cotizaciones.pedirRevision(conId(req), parse('pasoCotizacion', req.body), req.user)),
  responderRevision: handle(req => cotizaciones.responderRevision(conId(req), parse('revisionCotizacion', req.body), req.user)),
  enviar: handle(req => cotizaciones.enviar(conId(req), parse('pasoCotizacion', req.body), req.user)),
  responder: handle(req => cotizaciones.responder(conId(req), parse('respuestaCotizacion', req.body), req.user)),
  nuevaRevision: handle(req => cotizaciones.nuevaRevision(conId(req), parse('pasoCotizacion', req.body), req.user), 201),
  anular: handle(req => cotizaciones.anular(conId(req), parse('anular', req.body), req.user)),
  equipos: handle(req => cotizaciones.equiposDe(parse('equiposDe', req.params).codigo)),
};

const alertas = require('../services/alertas.service');
const bitrix = require('../services/negociaciones.bitrix');
const carga = require('../services/negociaciones.carga');
const copia = require('../services/negociaciones.copia');
const embudos = require('../services/negociaciones.embudos');
const negociaciones = require('../services/negociaciones.service');
const permisos = require('../services/permisos');
const { httpError } = require('../services/negociaciones.domain');
const { parse } = require('../services/negociaciones.validation');

const readId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0 || id > 2147483647) throw httpError(400, 'Identificador inválido.');
  return id;
};

/** Los rechazos previstos responden aquí (con su `code` y lo que falta); los demás van al registro de fallas. */
const handle = (accion, status = 200) => async (req, res, next) => {
  try {
    return res.status(status).json({ success: true, data: await accion(req) });
  } catch (error) {
    if ([400, 403, 404, 409, 503].includes(error.statusCode)) {
      return res.status(error.statusCode).json({ success: false, message: error.message, code: error.code, faltan: error.faltan });
    }
    return next(error);
  }
};

module.exports = {
  handle,
  readId,
  catalogo: handle(async req => ({
    ...(await negociaciones.catalogo()),
    puede: {
      configurar: await permisos.tienePermiso(req.user, 'negociaciones.configurar'), tarifas: await permisos.tienePermiso(req.user, 'negociaciones.tarifas'),
    },
    yo: Number(req.user?.id) || null,
  })),
  buscarClientes: handle(req => negociaciones.buscarClientes(parse('buscarClientes', req.query))),
  tablero: handle(req => negociaciones.tablero(parse('tablero', req.query))),
  masFichas: handle(req => negociaciones.masFichas(readId(req.params.id), parse('masFichas', req.query))),
  getNegociacion: handle(req => negociaciones.getNegociacion(readId(req.params.id))),
  crear: handle(req => negociaciones.crear(parse('crear', req.body), req.user), 201),
  editar: handle(req => negociaciones.editar(readId(req.params.id), parse('editar', req.body), req.user)),
  mover: handle(req => negociaciones.mover(readId(req.params.id), parse('mover', req.body), req.user)),
  agregarNota: handle(req => negociaciones.agregarNota(readId(req.params.id), parse('nota', req.body), req.user), 201),
  anular: handle(req => negociaciones.anular(readId(req.params.id), parse('anular', req.body), req.user)),

  embudos: handle(() => embudos.listar()),
  crearEmbudo: handle(req => embudos.crear(parse('crearEmbudo', req.body), req.user), 201),
  editarEmbudo: handle(req => embudos.editar(readId(req.params.id), parse('editarEmbudo', req.body), req.user)),
  ordenarEmbudos: handle(req => embudos.ordenar(parse('ordenEmbudos', req.body), req.user)),

  estadoCarga: handle(() => carga.estado()),
  cargar: handle(req => carga.cargar(req.user)),
  detalleBitrix: handle(req => bitrix.detalle(readId(req.params.id))),
  estadoCopia: handle(() => copia.estado()),
  copiar: handle(req => copia.copiarEnSegundoPlano({ por: String(req.user?.usuario || 'usuario'), completa: parse('copia', req.body).completa }), 202),

  bandeja: handle(req => alertas.bandeja(req.user)),
  marcarVistas: handle(req => alertas.marcarVista(req.user)),
  marcarVista: handle(req => alertas.marcarVista(req.user, readId(req.params.id))),
  resolverAlerta: handle(req => alertas.resolver(req.user, readId(req.params.id))),
  reglas: handle(() => alertas.listarReglas()),
  crearRegla: handle(req => alertas.guardarRegla(null, parse('reglaAlerta', req.body), req.user), 201),
  editarRegla: handle(req => alertas.guardarRegla(readId(req.params.id), parse('editarReglaAlerta', req.body), req.user)),
  simularRegla: handle(req => alertas.simular(parse('reglaAlerta', req.body))),
};

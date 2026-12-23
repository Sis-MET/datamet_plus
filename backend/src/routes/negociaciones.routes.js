const express = require('express');
const controller = require('../controllers/negociaciones.controller');
const cotizaciones = require('../controllers/cotizador.controller');
const { protect } = require('../middleware/auth.middleware');
const { requireArea } = require('../middleware/area.middleware');
const { requirePermiso } = require('../middleware/permiso.middleware');

const CONFIGURAR = requirePermiso('negociaciones.configurar',
  'Cambiar los embudos pide el permiso «Configurar los embudos de Negociaciones» (lo concede Sistemas en Gestión de permisos).');

const TARIFAS = requirePermiso('negociaciones.tarifas',
  'Cambiar precios y condiciones pide el permiso «Cambiar tarifas y condiciones de las cotizaciones» (lo concede Sistemas en Gestión de permisos).');

const router = express.Router();
router.use(protect, requireArea('negociaciones'));

router.get('/catalogo', controller.catalogo);
router.get('/clientes', controller.buscarClientes);
router.get('/tablero', controller.tablero);
router.get('/etapas/:id/fichas', controller.masFichas);

// Configuración: van antes de /:id para que «embudos» y «carga» no se lean como un número.
router.get('/embudos', CONFIGURAR, controller.embudos);
router.post('/embudos', CONFIGURAR, controller.crearEmbudo);
router.put('/embudos/orden', CONFIGURAR, controller.ordenarEmbudos);
router.put('/embudos/:id', CONFIGURAR, controller.editarEmbudo);
router.get('/carga', CONFIGURAR, controller.estadoCarga);
router.post('/carga', CONFIGURAR, controller.cargar);
router.get('/copia', CONFIGURAR, controller.estadoCopia);
router.post('/copia', CONFIGURAR, controller.copiar);

// Alertas: la bandeja de cada persona y las reglas que las crean.
router.get('/alertas', controller.bandeja);
router.post('/alertas/vistas', controller.marcarVistas);
router.get('/alertas/reglas', CONFIGURAR, controller.reglas);
router.post('/alertas/reglas', CONFIGURAR, controller.crearRegla);
router.post('/alertas/reglas/simulacion', CONFIGURAR, controller.simularRegla);
router.put('/alertas/reglas/:id', CONFIGURAR, controller.editarRegla);
router.post('/alertas/:id/vista', controller.marcarVista);
router.post('/alertas/:id/resolucion', controller.resolverAlerta);

// Cotizador: tarifas y condiciones, cotizaciones y sus revisiones.
router.get('/tarifas', cotizaciones.tarifas);
router.post('/tarifas/importacion', TARIFAS, cotizaciones.importarTarifas);
router.put('/tarifas/factores', TARIFAS, cotizaciones.guardarFactores);
router.put('/tarifas/condiciones', TARIFAS, cotizaciones.guardarCondiciones);
router.put('/tarifas/ajustes', TARIFAS, cotizaciones.guardarAjustes);
router.put('/tarifas/:area', TARIFAS, cotizaciones.guardarTarifa);
router.get('/equipos/:codigo', cotizaciones.equipos);
router.get('/cotizaciones', cotizaciones.listar);
router.post('/cotizaciones', cotizaciones.crear);
router.get('/cotizaciones/:id', cotizaciones.get);
router.put('/cotizaciones/:id', cotizaciones.guardar);
router.post('/cotizaciones/:id/revision', cotizaciones.pedirRevision);
router.post('/cotizaciones/:id/revision/respuesta', cotizaciones.responderRevision);
router.post('/cotizaciones/:id/envio', cotizaciones.enviar);
router.post('/cotizaciones/:id/respuesta', cotizaciones.responder);
router.post('/cotizaciones/:id/nueva', cotizaciones.nuevaRevision);
router.post('/cotizaciones/:id/anulacion', cotizaciones.anular);

// Órdenes de trabajo y salidas de cada área.
router.get('/ordenes', cotizaciones.ordenes);
router.post('/ordenes', cotizaciones.crearOrden);
router.get('/ordenes/recursos', cotizaciones.recursos);
router.get('/ordenes/disponibilidad', cotizaciones.disponibilidad);
router.get('/ordenes/:id', cotizaciones.orden);
router.post('/ordenes/:id/programacion', cotizaciones.programarOrden);
router.post('/ordenes/:id/conclusion', cotizaciones.concluirOrden);
router.post('/ordenes/:id/anulacion', cotizaciones.anularOrden);

router.post('/', controller.crear);
router.get('/:id', controller.getNegociacion);
router.get('/:id/bitrix', controller.detalleBitrix);
router.get('/:id/ordenes', cotizaciones.ordenesDe);
router.put('/:id', controller.editar);
router.post('/:id/etapa', controller.mover);
router.post('/:id/notas', controller.agregarNota);
router.post('/:id/anulacion', controller.anular);

module.exports = router;

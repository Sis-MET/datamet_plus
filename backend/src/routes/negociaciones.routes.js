const express = require('express');
const controller = require('../controllers/negociaciones.controller');
const { protect } = require('../middleware/auth.middleware');
const { requireArea } = require('../middleware/area.middleware');
const { requirePermiso } = require('../middleware/permiso.middleware');

const CONFIGURAR = requirePermiso('negociaciones.configurar',
  'Cambiar los embudos pide el permiso «Configurar los embudos de Negociaciones» (lo concede Sistemas en Gestión de permisos).');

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

router.post('/', controller.crear);
router.get('/:id', controller.getNegociacion);
router.get('/:id/bitrix', controller.detalleBitrix);
router.put('/:id', controller.editar);
router.post('/:id/etapa', controller.mover);
router.post('/:id/notas', controller.agregarNota);
router.post('/:id/anulacion', controller.anular);

module.exports = router;

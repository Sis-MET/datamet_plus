const test = require('node:test');
const assert = require('node:assert/strict');
const dom = require('../src/services/comercial.bitrix.equipos.domain');
const { leerConfigEquipos } = require('../src/services/comercial.bitrix.equipos.config');
const { ejecutarCiclo, retirarTodas } = require('../src/services/comercial.bitrix.equipos');
const nucleo = require('../../integraciones/bitrix24/equipos-cotizacion/nucleo');

const DIA = 24 * 60 * 60 * 1000;
const AHORA = Date.parse('2026-11-25T12:00:00Z');
const WEBHOOK = 'https://b24-prueba.bitrix24.es/rest/9/abcEXCLUSIVO123/';
const WEBHOOK_GENERAL = 'https://b24-prueba.bitrix24.es/rest/7/abcGENERAL456/';
const CAMPO = 'UF_CRM_1764000000';
const CLAVE = 'ufCrm_1764000000';
const CLAVE_CODIGO = 'ufCrm_1551906532214';

const equipo = (cod, extra = {}) => ({
  cod_metrica: cod, instrumento: 'Balanza analítica', marca: 'OHAUS', modelo: 'PX224', serie: `S-${cod}`,
  estado: 'ACTIVO', cap_max1: 220, d1: 0.0001, unidad: 'g', ...extra,
});

// ─── Configuración ─────────────────────────────────────────────────────────

test('configuración: apagada por omisión y con webhook exclusivo', () => {
  const omision = leerConfigEquipos({});
  assert.equal(omision.modo, 'desactivada');
  assert.equal(omision.activo, false);
  assert.equal(omision.error, null);
  assert.equal(omision.campoCodigo, 'UF_CRM_1551906532214');
  assert.deepEqual([omision.minutos, omision.dias, omision.maxBytes], [2, 90, 60000]);

  assert.match(leerConfigEquipos({ BITRIX_EQUIPOS_ESCRITURA: 'prueba' }).error, /Falta BITRIX_EQUIPOS_WEBHOOK_URL/);
  assert.match(leerConfigEquipos({ BITRIX_EQUIPOS_ESCRITURA: 'real', BITRIX_EQUIPOS_WEBHOOK_URL: WEBHOOK }).error, /BITRIX_EQUIPOS_CAMPO/);
  assert.match(
    leerConfigEquipos({ BITRIX_EQUIPOS_ESCRITURA: 'real', BITRIX_EQUIPOS_WEBHOOK_URL: WEBHOOK_GENERAL, BITRIX_WEBHOOK_URL: WEBHOOK_GENERAL, BITRIX_EQUIPOS_CAMPO: CAMPO }).error,
    /exclusivo/,
  );
  assert.match(leerConfigEquipos({ BITRIX_EQUIPOS_WEBHOOK_URL: 'http://b24.bitrix24.es/rest/9/abc/' }).error, /HTTPS/);

  const lista = leerConfigEquipos({
    BITRIX_EQUIPOS_ESCRITURA: ' Real ', BITRIX_EQUIPOS_WEBHOOK_URL: WEBHOOK, BITRIX_WEBHOOK_URL: WEBHOOK_GENERAL,
    BITRIX_EQUIPOS_CAMPO: CAMPO, BITRIX_EQUIPOS_MINUTOS: '0', BITRIX_EQUIPOS_DIAS: '1000', BITRIX_EQUIPOS_MAX_BYTES: 'x',
  });
  assert.equal(lista.activo, true);
  assert.equal(lista.modo, 'real');
  assert.deepEqual([lista.minutos, lista.dias, lista.maxBytes], [1, 365, 60000]);
  assert.equal(leerConfigEquipos({ BITRIX_EQUIPOS_ESCRITURA: 'si' }).modo, 'desactivada');
});

// ─── Reglas ────────────────────────────────────────────────────────────────

test('código de la compañía: planta o cliente, solo dígitos', () => {
  assert.deepEqual(dom.normalizarCodigo('0458-11').prefijos, ['0458-11-']);
  assert.deepEqual(dom.normalizarCodigo(' 036 - 51 '), { codigo: '036-51', cliente: '036', planta: '51', prefijos: ['036-51-', '0036-51-'] });
  assert.deepEqual(dom.normalizarCodigo('0458').prefijos, ['0458-']);
  for (const malo of ['', null, 'ABC', '0458-11-023', '04%8', '0458_11', '12345-1']) {
    assert.equal(dom.normalizarCodigo(malo), null, String(malo));
  }
});

test('línea de un equipo: solo datos mínimos y en una línea', () => {
  assert.equal(
    dom.lineaEquipo(equipo('0458-11-023')),
    '0458-11-023 · Balanza analítica · OHAUS PX224 · Serie S-0458-11-023 · Cap. 220 g · d = 0,0001 g',
  );
  assert.equal(
    dom.lineaEquipo({ cod_metrica: ' 0458-11-024 ', instrumento: 'Termómetro digital\n', marca: 'Marca · X', modelo: null, serie: '', cap_max1: 0, d1: null }),
    '0458-11-024 · Termómetro digital · Marca - X',
  );
  assert.equal(dom.lineaEquipo({ cod_metrica: '', instrumento: 'Balanza' }), null);
  assert.equal(dom.numero(1e-7), '0,0000001');
  assert.equal(dom.numero('0,5'), '0,5');
  assert.equal(dom.numero(-1), null);
  // Nada que no sea de la lista mínima, aunque venga en la fila.
  const linea = dom.lineaEquipo(equipo('0458-11-025', { certificado: 'CERT-1', precio: 999, ubicacion: 'Lab' }));
  assert.doesNotMatch(linea, /CERT-1|999|Lab/);
});

test('lista de la planta: sin inactivos ni repetidos, en orden y con huella', () => {
  const filas = [
    equipo('0458-11-10'),
    equipo('0458-11-2'),
    equipo('0458-11-2', { marca: 'Repetido' }),
    equipo('0458-11-3', { estado: 'DE BAJA' }),
    equipo('0458-11-4', { estado: 'Inactivo' }),
    equipo('0458-11-5', { estado: null }),
    equipo('0458-11-6', { estado: 'DESACTIVADO' }),
    equipo('0458-11-7', { estado: 'BAJA DEFINITIVA' }),
    equipo('0458-11-8', { estado: ' activo ' }),
  ];
  const lista = dom.construirLista(filas);
  // Como en Calibración: solo ACTIVO o sin estado.
  assert.deepEqual(lista.lineas.map(dom.codigoDeLinea), ['0458-11-2', '0458-11-5', '0458-11-8', '0458-11-10']);
  assert.equal(lista.inactivos, 4);
  assert.doesNotMatch(lista.lineas.join('\n'), /Repetido/);
  assert.match(lista.huella, /^[0-9a-f]{64}$/);
  assert.equal(lista.huella, dom.construirLista(filas).huella);
  assert.notEqual(lista.huella, dom.construirLista([...filas, equipo('0458-11-9')]).huella);
  assert.equal(lista.excede, false);
  assert.equal(dom.construirLista(filas, { maxBytes: 100 }).excede, true);
});

test('cotizaciones abiertas: ganadas y perdidas no cuentan', () => {
  const semanticas = dom.semanticasCotizacion([
    { STATUS_ID: 'DRAFT', SEMANTICS: null },
    { STATUS_ID: 'SENT' },
    { STATUS_ID: 'UC_CERRADA', SEMANTICS: 'S' },
    { STATUS_ID: 'UC_RECHAZO', EXTRA: { SEMANTICS: 'F' } },
  ]);
  const activas = dom.empresasActivas([
    { id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: '2026-11-01T10:00:00+00:00' },
    { id: 2, companyId: 10, stageId: 'SENT', updatedTime: '2026-11-20T10:00:00+00:00' },
    { id: 3, companyId: 11, stageId: 'APPROVED', updatedTime: '2026-11-20T10:00:00+00:00' },
    { id: 4, companyId: 12, stageId: 'UC_CERRADA', updatedTime: '2026-11-20T10:00:00+00:00' },
    { id: 5, companyId: 13, stageId: 'UC_RECHAZO', updatedTime: '2026-11-20T10:00:00+00:00' },
    { id: 6, companyId: 0, stageId: 'DRAFT', updatedTime: '2026-11-20T10:00:00+00:00' },
  ], semanticas);
  assert.deepEqual([...activas.keys()], [10]);
  assert.equal(activas.get(10), Date.parse('2026-11-20T10:00:00Z'));
});

test('ciclo: se borra la lista tras los días sin cotizaciones abiertas', () => {
  const estados = [
    { empresa_id: 1, con_lista: true, ultima_cotizacion: new Date(AHORA - 91 * DIA) },
    { empresa_id: 2, con_lista: true, ultima_cotizacion: new Date(AHORA - 89 * DIA) },
    { empresa_id: 3, con_lista: false, ultima_cotizacion: new Date(AHORA - 200 * DIA) },
    { empresa_id: 4, con_lista: true, ultima_cotizacion: new Date(AHORA - 200 * DIA) },
  ];
  const plan = dom.planificarCiclo({ activas: new Map([[4, AHORA], [5, AHORA]]), estados, ahora: AHORA, dias: 90 });
  assert.deepEqual(plan.revisar, [4, 5]);
  assert.deepEqual(plan.borrar, [1]);
});

test('ciclo: se envía si cambió, se relee una vez al día y si no, nada', () => {
  const lista = { huella: 'a'.repeat(64) };
  assert.equal(dom.accionLista({ estado: undefined, lista, modo: 'real', ahora: AHORA }), 'ENVIAR');
  const enviada = { con_lista: true, modo: 'real', huella: lista.huella, enviada_en: new Date(AHORA - 60 * 60 * 1000) };
  assert.equal(dom.accionLista({ estado: enviada, lista, modo: 'real', ahora: AHORA }), 'IGUAL');
  assert.equal(dom.accionLista({ estado: { ...enviada, enviada_en: new Date(AHORA - 2 * DIA) }, lista, modo: 'real', ahora: AHORA }), 'VERIFICAR');
  assert.equal(dom.accionLista({ estado: { ...enviada, enviada_en: new Date(AHORA - 2 * DIA), verificada_en: new Date(AHORA - 1000) }, lista, modo: 'real', ahora: AHORA }), 'IGUAL');
  assert.equal(dom.accionLista({ estado: { ...enviada, modo: 'prueba' }, lista, modo: 'real', ahora: AHORA }), 'ENVIAR');
  assert.equal(dom.accionLista({ estado: { ...enviada, huella: 'b'.repeat(64) }, lista, modo: 'real', ahora: AHORA }), 'ENVIAR');
});

test('campos: se encuentran por su código en cualquier forma', () => {
  const campos = { [CLAVE]: { type: 'string', isMultiple: true, upperName: CAMPO }, title: { type: 'string', upperName: 'TITLE' } };
  assert.equal(dom.resolverCampo(campos, CAMPO).clave, CLAVE);
  assert.equal(dom.resolverCampo(campos, CLAVE).clave, CLAVE);
  assert.equal(dom.resolverCampo(campos, 'uf_crm_1764000000').clave, CLAVE);
  assert.equal(dom.resolverCampo(campos, 'UF_CRM_1'), null);
  assert.equal(dom.validarCampoLista(dom.resolverCampo(campos, CAMPO), CAMPO), null);
  assert.match(dom.validarCampoLista(null, CAMPO), /no tiene el campo/);
  assert.match(dom.validarCampoLista({ clave: 'x', def: { type: 'string', isMultiple: false } }, CAMPO), /varios valores/);
  assert.equal(nucleo.resolverCampo(campos, 'UF_CRM_1764000000'), CLAVE);
});

test('simulación: tamaños, plantas que exceden y estados', () => {
  const filas = [
    equipo('0458-11-1'), equipo('0458-11-2'), equipo('0458-11-3', { estado: 'BAJA' }),
    equipo('0459-01-1'), { cod_metrica: 'SIN-CODIGO' },
  ];
  // Sin estado entra a la lista: no se marca como «fuera».
  const r = dom.resumenSimulacion(filas, { maxBytes: 150 });
  assert.equal(r.filas, 5);
  assert.equal(r.sinPlanta, 1);
  assert.equal(r.plantas, 2);
  assert.equal(r.equiposActivos, 3);
  assert.equal(r.equiposInactivos, 1);
  assert.deepEqual(r.excedidas.map(p => p.codigo), ['0458-11']);
  assert.deepEqual(r.estados.find(e => e.estado === 'BAJA'), { estado: 'BAJA', cantidad: 1, quedaFuera: true });
  assert.equal(r.estados.find(e => e.estado === 'ACTIVO').quedaFuera, false);
  assert.equal(r.estados.find(e => e.estado === '(vacío)').quedaFuera, false);
});

// ─── Ciclo completo, con Bitrix24 y la base de datos en memoria ────────────

const portal = ({ vaciarConVacio = true, recorta = false } = {}) => {
  const companias = new Map([
    [10, { id: 10, title: 'Planta A', [CLAVE_CODIGO]: '0458-11', [CLAVE]: [] }],
    [11, { id: 11, title: 'Planta sin código', [CLAVE_CODIGO]: '', [CLAVE]: [] }],
    [12, { id: 12, title: 'Planta grande', [CLAVE_CODIGO]: '0500-01', [CLAVE]: [] }],
    [13, { id: 13, title: 'Cliente con tres dígitos', [CLAVE_CODIGO]: '036-51', [CLAVE]: [] }],
  ]);
  const cotizaciones = [];
  const llamadas = [];
  const client = {
    async call(metodo, params) {
      llamadas.push({ metodo, params });
      if (metodo === 'crm.item.fields') {
        return { result: { fields: {
          title: { type: 'string', upperName: 'TITLE' },
          [CLAVE_CODIGO]: { type: 'string', isMultiple: false, upperName: 'UF_CRM_1551906532214' },
          [CLAVE]: { type: 'string', isMultiple: true, upperName: CAMPO },
        } } };
      }
      if (metodo === 'crm.status.list') return { result: [{ STATUS_ID: 'DRAFT' }, { STATUS_ID: 'APPROVED', SEMANTICS: 'S' }] };
      if (metodo === 'crm.item.list' && params.entityTypeId === 7) {
        const desde = Date.parse(params.filter['>=updatedTime']);
        return { result: { items: cotizaciones.filter(c => Date.parse(c.updatedTime) >= desde) } };
      }
      if (metodo === 'crm.item.list' && params.entityTypeId === 4) {
        const items = params.filter['@id'].filter(id => companias.has(id)).map(id => {
          const c = companias.get(id);
          return Object.fromEntries(params.select.map(k => [k, c[k]]));
        });
        return { result: { items } };
      }
      if (metodo === 'crm.item.get') return { result: { item: structuredClone(companias.get(params.id)) } };
      if (metodo === 'crm.item.update') {
        const valor = params.fields[CLAVE];
        const c = companias.get(params.id);
        if (valor.length === 0) {
          if (vaciarConVacio) c[CLAVE] = [];
        } else {
          c[CLAVE] = valor.filter(Boolean);
          if (recorta) c[CLAVE] = c[CLAVE].slice(0, 1);
        }
        return { result: { item: c } };
      }
      throw new Error(`método no simulado: ${metodo}`);
    },
  };
  return { client, companias, cotizaciones, llamadas, escrituras: () => llamadas.filter(l => l.metodo === 'crm.item.update') };
};

const baseEnMemoria = (equiposPorPrefijo) => {
  const estados = new Map();
  const envios = [];
  return {
    estados,
    envios,
    async listarEstados() {
      return [...estados.values()].map(e => ({ ...e }));
    },
    async guardarEstado(e) {
      estados.set(e.empresaId, {
        empresa_id: e.empresaId, titulo: e.titulo, codigo: e.codigo, estado: e.estado, con_lista: Boolean(e.conLista),
        modo: e.modo, huella: e.huella ?? null, equipos: e.equipos ?? null, bytes: e.bytes ?? null,
        ultima_cotizacion: e.ultimaCotizacion ?? null, enviada_en: e.enviadaEn ?? null, verificada_en: e.verificadaEn ?? null, error: e.error ?? null,
      });
    },
    async registrarEnvio(e) {
      envios.push(e);
    },
    async leerEquipos(codigo) {
      for (const prefijo of codigo.prefijos) {
        const filas = (equiposPorPrefijo[prefijo] || []);
        if (filas.length) return filas;
      }
      return [];
    },
  };
};

const cfg = (modo, extra = {}) => ({ modo, campo: CAMPO, campoCodigo: 'UF_CRM_1551906532214', dias: 90, maxBytes: 60000, ...extra });

const equiposDePrueba = () => ({
  '0458-11-': [equipo('0458-11-001'), equipo('0458-11-002'), equipo('0458-11-003', { estado: 'BAJA' })],
  '0500-01-': Array.from({ length: 400 }, (_, i) => equipo(`0500-01-${String(i).padStart(3, '0')}`)),
  '0036-51-': [equipo('0036-51-001')],
});

test('modo prueba: lee Bitrix24 y DataMET pero no escribe nada', async () => {
  const p = portal();
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const db = baseEnMemoria(equiposDePrueba());
  const r = await ejecutarCiclo({ client: p.client, cfg: cfg('prueba'), db, ahora: AHORA });
  assert.equal(p.escrituras().length, 0);
  assert.equal(r.enviadas, 1);
  assert.equal(db.estados.get(10).estado, 'SIMULADA');
  assert.equal(db.estados.get(10).equipos, 2);
  assert.deepEqual(db.envios.map(e => [e.accion, e.modo, e.equipos]), [['ENVIO', 'prueba', 2]]);
  assert.deepEqual(p.companias.get(10)[CLAVE], []);
});

test('modo real: envía, no repite, actualiza cambios y borra al pasar los días', async () => {
  const p = portal();
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const equiposDb = equiposDePrueba();
  const db = baseEnMemoria(equiposDb);

  let r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA });
  assert.equal(r.enviadas, 1);
  assert.deepEqual(p.companias.get(10)[CLAVE].map(dom.codigoDeLinea), ['0458-11-001', '0458-11-002']);
  assert.equal(db.estados.get(10).estado, 'ENVIADA');

  // Dos minutos después, sin cambios: no escribe.
  r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 2 * 60 * 1000 });
  assert.equal(p.escrituras().length, 1);
  assert.equal(r.sinCambios, 1);

  // Un equipo nuevo en DataMET: se reescribe.
  equiposDb['0458-11-'].push(equipo('0458-11-004'));
  await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 4 * 60 * 1000 });
  assert.equal(p.escrituras().length, 2);
  assert.equal(p.companias.get(10)[CLAVE].length, 3);

  // Al día siguiente se relee; si coincide, no escribe.
  r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 1.5 * DIA });
  assert.equal(r.verificadas, 1);
  assert.equal(p.escrituras().length, 2);

  // Alguien la editó a mano: se corrige en la siguiente relectura.
  p.companias.get(10)[CLAVE] = ['editado a mano'];
  r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 3 * DIA });
  assert.equal(r.enviadas, 1);
  assert.equal(p.companias.get(10)[CLAVE].length, 3);

  // 91 días después de la última cotización: se borra la lista.
  r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 92 * DIA });
  assert.equal(r.borradas, 1);
  assert.deepEqual(p.companias.get(10)[CLAVE], []);
  assert.equal(db.estados.get(10).estado, 'BORRADA');
  assert.equal(db.estados.get(10).con_lista, false);
  assert.equal(db.envios.at(-1).accion, 'BORRADO');
});

test('modo real: sin código, demasiado grande o con ceros que faltan', async () => {
  const p = portal();
  for (const companyId of [11, 12, 13]) {
    p.cotizaciones.push({ id: companyId, companyId, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  }
  const db = baseEnMemoria(equiposDePrueba());
  const r = await ejecutarCiclo({ client: p.client, cfg: cfg('real', { maxBytes: 20000 }), db, ahora: AHORA });
  assert.equal(r.sinCodigo, 1);
  assert.equal(r.demasiado, 1);
  assert.equal(db.estados.get(11).estado, 'SIN_CODIGO');
  assert.equal(db.estados.get(12).estado, 'DEMASIADO');
  assert.match(db.estados.get(12).error, /400 equipos/);
  assert.deepEqual(p.companias.get(12)[CLAVE], []);
  // 036-51 en Bitrix24 corresponde a 0036-51 en DataMET.
  assert.deepEqual(p.companias.get(13)[CLAVE].map(dom.codigoDeLinea), ['0036-51-001']);
  assert.deepEqual(p.escrituras().map(e => e.params.id), [13]);
});

test('modo real: si Bitrix24 no guarda todo, queda con error para reintentar', async () => {
  const p = portal({ recorta: true });
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const db = baseEnMemoria(equiposDePrueba());
  const r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA });
  assert.equal(r.errores.length, 1);
  assert.match(r.errores[0].mensaje, /no guardó la lista completa/);
  assert.equal(db.estados.get(10).estado, 'ERROR');
  assert.equal(db.estados.get(10).huella, null);
  assert.equal(db.envios.length, 0);
});

test('modo real: vacía con [\'\'] si el portal no acepta []', async () => {
  const p = portal({ vaciarConVacio: false });
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const db = baseEnMemoria(equiposDePrueba());
  await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA });
  const r = await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA + 92 * DIA });
  assert.equal(r.borradas, 1);
  assert.deepEqual(p.companias.get(10)[CLAVE], []);
  assert.deepEqual(p.escrituras().at(-1).params.fields[CLAVE], ['']);
});

test('modo prueba no toca las listas que ya se enviaron de verdad', async () => {
  const p = portal();
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const db = baseEnMemoria(equiposDePrueba());
  await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA });
  const antes = structuredClone(db.estados.get(10));
  let r = await ejecutarCiclo({ client: p.client, cfg: cfg('prueba'), db, ahora: AHORA + 92 * DIA });
  assert.equal(r.protegidas, 1);
  assert.deepEqual(db.estados.get(10), antes);
  assert.equal(p.companias.get(10)[CLAVE].length, 2);
  // Una lista simulada no se «borra» en Bitrix24 al pasar a real.
  const p2 = portal();
  const db2 = baseEnMemoria(equiposDePrueba());
  p2.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  await ejecutarCiclo({ client: p2.client, cfg: cfg('prueba'), db: db2, ahora: AHORA });
  r = await ejecutarCiclo({ client: p2.client, cfg: cfg('real'), db: db2, ahora: AHORA + 92 * DIA });
  assert.equal(r.borradas, 1);
  assert.equal(p2.escrituras().length, 0);
});

test('ciclo: un campo mal configurado detiene todo sin escribir', async () => {
  const p = portal();
  const db = baseEnMemoria({});
  await assert.rejects(ejecutarCiclo({ client: p.client, cfg: cfg('real', { campo: 'UF_CRM_NO_EXISTE' }), db, ahora: AHORA }), /no tiene el campo/);
  assert.equal(p.escrituras().length, 0);
});

test('retiro total: sin confirmar no cambia nada; confirmado borra solo las reales', async () => {
  const p = portal();
  p.cotizaciones.push({ id: 1, companyId: 10, stageId: 'DRAFT', updatedTime: new Date(AHORA - DIA).toISOString() });
  const db = baseEnMemoria(equiposDePrueba());
  await ejecutarCiclo({ client: p.client, cfg: cfg('real'), db, ahora: AHORA });
  await db.guardarEstado({ empresaId: 99, estado: 'SIMULADA', conLista: true, modo: 'prueba' });
  const escriturasAntes = p.escrituras().length;

  const vista = await retirarTodas({ client: p.client, cfg: cfg('desactivada'), db });
  assert.equal(vista.encontradas, 1);
  assert.equal(p.escrituras().length, escriturasAntes);

  const hecho = await retirarTodas({ client: p.client, cfg: cfg('desactivada'), db, confirmar: true });
  assert.equal(hecho.retiradas, 1);
  assert.deepEqual(p.companias.get(10)[CLAVE], []);
  assert.equal(db.estados.get(10).estado, 'BORRADA');
  assert.equal(db.estados.get(99).con_lista, true);
});

// ─── Pestaña de la cotización ──────────────────────────────────────────────

test('pestaña: agrega sin repetir ni borrar lo escrito a mano', () => {
  const a = '0458-11-001 · Balanza analítica · OHAUS PX224';
  const b = '0458-11-002 · Termómetro digital · Fluke 54 II';
  const manual = 'Balanza de piso sin código, ver con el cliente';
  const r = nucleo.combinar([manual, a], [a, b, b]);
  assert.deepEqual(r.lineas, [manual, a, b]);
  assert.equal(r.agregadas, 1);
  assert.deepEqual(nucleo.quitar(r.lineas, '0458-11-001'), [manual, b]);
  assert.equal(nucleo.iguales([a, b], [a, b]), true);
  assert.equal(nucleo.iguales([a, b], [b, a]), false);
  assert.deepEqual(nucleo.partes(b), { codigo: '0458-11-002', instrumento: 'Termómetro digital', detalle: 'Fluke 54 II' });
  assert.equal(nucleo.codigoDeLinea(dom.lineaEquipo(equipo('0458-11-023'))), '0458-11-023');
});

test('pestaña: busca sin importar tildes ni el orden de las palabras', () => {
  const lineas = ['0458-11-001 · Balanza analítica · OHAUS PX224', '0458-11-002 · Termómetro digital · Fluke 54 II'];
  assert.deepEqual(nucleo.filtrar(lineas, 'termometro'), [lineas[1]]);
  assert.deepEqual(nucleo.filtrar(lineas, 'px224 analitica'), [lineas[0]]);
  assert.deepEqual(nucleo.filtrar(lineas, '  '), lineas);
  assert.deepEqual(nucleo.filtrar(lineas, 'manómetro'), []);
  assert.deepEqual(nucleo.valores([' a ', '', null, 'b']), ['a', 'b']);
});

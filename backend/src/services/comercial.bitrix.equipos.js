'use strict';

/**
 * Equipos de DataMET en las cotizaciones de Bitrix24 (Comercial, fase 4;
 * docs/comercial-equipos-cotizacion.md).
 *
 * Cada BITRIX_EQUIPOS_MINUTOS, DataMET+:
 *   1. lee en Bitrix24 las cotizaciones abiertas con movimiento en los
 *      últimos BITRIX_EQUIPOS_DIAS y sus compañías;
 *   2. arma desde DATA_EQUIPOS la lista mínima de los equipos activos de la
 *      planta de cada compañía («Codigo cliente») y la escribe en el campo
 *      BITRIX_EQUIPOS_CAMPO de la compañía si cambió;
 *   3. borra la lista de las compañías que ya no tienen cotizaciones abiertas.
 *
 * Bitrix24 nunca llama a DataMET+: solo DataMET+ llama a Bitrix24, por un
 * webhook exclusivo. En modo «prueba» lee igual pero no escribe nada en
 * Bitrix24: solo registra lo que habría hecho. La pestaña de la cotización
 * (integraciones/bitrix24/equipos-cotizacion) copia de esa lista a la
 * cotización lo que el comercial elige, con los permisos de quien la usa.
 */
const { getPool, sql } = require('../config/db');
const { createBitrixClient } = require('./bitrix.client');
const { leerConfigEquipos } = require('./comercial.bitrix.equipos.config');
const dom = require('./comercial.bitrix.equipos.domain');

const COTIZACION = 7;
const COMPANIA = 4;
const LOTE = 50;
const PAGINA_MS = 300;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
const httpError = (statusCode, message) => Object.assign(new Error(message), { statusCode });
const resultado = (body) => body?.result;

// ─── Base de datos ─────────────────────────────────────────────────────────

const notReady = (error) => {
  const message = error?.message || '';
  if ((error?.number === 208 || /Invalid object name|Invalid column name/i.test(message)) && /COM_BITRIX_EQUIPOS_|verificada_en/i.test(message)) {
    return httpError(503, 'Falta aplicar la migración 038 (pnpm migrate en backend): los equipos en cotizaciones todavía no tienen sus tablas.');
  }
  return null;
};

const run = async (text, params = []) => {
  const request = getPool().request();
  for (const param of params) request.input(param.name, param.type, param.value);
  try {
    return (await request.query(text)).recordset ?? [];
  } catch (error) {
    throw notReady(error) || error;
  }
};

const COLUMNAS_EQUIPO = `
  LTRIM(RTRIM(e.cod_metrica)) AS cod_metrica, e.instrumento, e.marca, e.modelo, e.serie, e.estado,
  b.cap_max1, b.d1, b.unidad
  FROM dbo.DATA_EQUIPOS e
  LEFT JOIN dbo.DATA_EQUIPOS_BALANZAS b ON b.cod_metrica = e.cod_metrica`;

/** Equipos de una planta (o de un cliente); prueba cada prefijo del código. */
const leerEquipos = async (codigo) => {
  for (const prefijo of codigo.prefijos) {
    const filas = await run(
      `SELECT ${COLUMNAS_EQUIPO} WHERE e.cod_metrica LIKE @prefijo ORDER BY e.cod_metrica`,
      [{ name: 'prefijo', type: sql.VarChar(60), value: `${prefijo}%` }],
    );
    if (filas.length) return filas;
  }
  return [];
};

/** Todos los equipos, para la simulación. Solo lee. */
const leerTodosLosEquipos = () => run(`SELECT ${COLUMNAS_EQUIPO}`);

const listarEstados = () => run(`
  SELECT empresa_id, titulo, codigo, estado, con_lista, modo, huella, equipos, bytes,
         ultima_cotizacion, enviada_en, verificada_en
  FROM dbo.COM_BITRIX_EQUIPOS_EMPRESAS`);

const guardarEstado = (e) => run(`
  UPDATE dbo.COM_BITRIX_EQUIPOS_EMPRESAS
     SET titulo = @titulo, codigo = @codigo, estado = @estado, con_lista = @conLista, modo = @modo,
         huella = @huella, equipos = @equipos, bytes = @bytes, ultima_cotizacion = @ultima,
         enviada_en = @enviada, verificada_en = @verificada, revisada_en = SYSUTCDATETIME(), error = @error
   WHERE empresa_id = @id;
  IF @@ROWCOUNT = 0
    INSERT INTO dbo.COM_BITRIX_EQUIPOS_EMPRESAS
      (empresa_id, titulo, codigo, estado, con_lista, modo, huella, equipos, bytes, ultima_cotizacion, enviada_en, verificada_en, error)
    VALUES (@id, @titulo, @codigo, @estado, @conLista, @modo, @huella, @equipos, @bytes, @ultima, @enviada, @verificada, @error);`,
[
  { name: 'id', type: sql.Int, value: e.empresaId },
  { name: 'titulo', type: sql.NVarChar(255), value: e.titulo ? String(e.titulo).slice(0, 255) : null },
  { name: 'codigo', type: sql.NVarChar(50), value: e.codigo ? String(e.codigo).slice(0, 50) : null },
  { name: 'estado', type: sql.VarChar(12), value: e.estado },
  { name: 'conLista', type: sql.Bit, value: Boolean(e.conLista) },
  { name: 'modo', type: sql.VarChar(10), value: e.modo ?? null },
  { name: 'huella', type: sql.Char(64), value: e.huella ?? null },
  { name: 'equipos', type: sql.Int, value: e.equipos ?? null },
  { name: 'bytes', type: sql.Int, value: e.bytes ?? null },
  { name: 'ultima', type: sql.DateTime2(0), value: e.ultimaCotizacion ?? null },
  { name: 'enviada', type: sql.DateTime2(0), value: e.enviadaEn ?? null },
  { name: 'verificada', type: sql.DateTime2(0), value: e.verificadaEn ?? null },
  { name: 'error', type: sql.NVarChar(400), value: e.error ? String(e.error).slice(0, 400) : null },
]);

const registrarEnvio = (e) => run(
  `INSERT INTO dbo.COM_BITRIX_EQUIPOS_ENVIOS (empresa_id, codigo, accion, modo, equipos, bytes, huella, motivo)
   VALUES (@id, @codigo, @accion, @modo, @equipos, @bytes, @huella, @motivo)`,
  [
    { name: 'id', type: sql.Int, value: e.empresaId },
    { name: 'codigo', type: sql.NVarChar(50), value: e.codigo ? String(e.codigo).slice(0, 50) : null },
    { name: 'accion', type: sql.VarChar(10), value: e.accion },
    { name: 'modo', type: sql.VarChar(10), value: e.modo },
    { name: 'equipos', type: sql.Int, value: e.equipos ?? 0 },
    { name: 'bytes', type: sql.Int, value: e.bytes ?? 0 },
    { name: 'huella', type: sql.Char(64), value: e.huella ?? null },
    { name: 'motivo', type: sql.NVarChar(200), value: e.motivo ? String(e.motivo).slice(0, 200) : null },
  ],
);

const baseDeDatos = { leerEquipos, listarEstados, guardarEstado, registrarEnvio };

// ─── Bitrix24 ──────────────────────────────────────────────────────────────

/** Todas las páginas de un método de lista (50 por página). */
const todas = async (client, metodo, params) => {
  const filas = [];
  let start = 0;
  do {
    const body = await client.call(metodo, { ...params, start });
    const lista = Array.isArray(body.result) ? body.result : (body.result?.items || []);
    filas.push(...lista);
    start = body.next;
    if (start) await sleep(PAGINA_MS);
  } while (start);
  return filas;
};

const leerCampoLista = async (client, campo, empresaId) => {
  const item = resultado(await client.call('crm.item.get', { entityTypeId: COMPANIA, id: empresaId }))?.item;
  return dom.valoresCampo(item?.[campo.clave]);
};

/**
 * Escribe la lista en la compañía y la relee para confirmar que quedó igual
 * (Bitrix24 puede ignorar sin avisar lo que no entiende). En modo prueba no
 * llama a Bitrix24.
 */
const escribirLista = async ({ client, cfg, campo }, empresaId, lineas) => {
  if (cfg.modo !== 'real') return;
  const escribir = (valor) => client.call('crm.item.update', { entityTypeId: COMPANIA, id: empresaId, fields: { [campo.clave]: valor } });
  await escribir(lineas);
  let actual = await leerCampoLista(client, campo, empresaId);
  if (!lineas.length && actual.length) {
    // Algunos portales no vacían un campo múltiple con []: se prueba con [''].
    await escribir(['']);
    actual = await leerCampoLista(client, campo, empresaId);
  }
  if (dom.huellaDe(actual) !== dom.huellaDe(lineas)) {
    throw httpError(502, `Bitrix24 no guardó la lista completa (quedaron ${actual.length} de ${lineas.length} equipos).`);
  }
};

// ─── Ciclo ─────────────────────────────────────────────────────────────────

const fecha = (ms) => (ms ? new Date(ms) : null);

/**
 * Un ciclo completo. Recibe sus dependencias para poder probarlo sin red ni
 * base de datos: { client, cfg, db, ahora }.
 */
const ejecutarCiclo = async ({ client, cfg, db, ahora = Date.now() }) => {
  const campos = resultado(await client.call('crm.item.fields', { entityTypeId: COMPANIA }))?.fields || {};
  const campo = dom.resolverCampo(campos, cfg.campo);
  const problema = dom.validarCampoLista(campo, cfg.campo);
  if (problema) throw httpError(409, problema);
  const campoCodigo = dom.resolverCampo(campos, cfg.campoCodigo);
  if (!campoCodigo) throw httpError(409, `La compañía de Bitrix24 no tiene el campo ${cfg.campoCodigo} (BITRIX_EQUIPOS_CAMPO_CODIGO).`);

  const estadosCotizacion = resultado(await client.call('crm.status.list', { filter: { ENTITY_ID: 'QUOTE_STATUS' } })) || [];
  const semanticas = dom.semanticasCotizacion(estadosCotizacion);
  const cotizaciones = await todas(client, 'crm.item.list', {
    entityTypeId: COTIZACION,
    filter: { '>=updatedTime': new Date(ahora - cfg.dias * dom.DIA_MS).toISOString() },
    select: ['id', 'companyId', 'stageId', 'updatedTime'],
    order: { id: 'ASC' },
  });
  const activas = dom.empresasActivas(cotizaciones, semanticas);
  const estados = await db.listarEstados();
  const anteriores = new Map(estados.map(e => [Number(e.empresa_id), e]));
  const plan = dom.planificarCiclo({ activas, estados, ahora, dias: cfg.dias });

  const ctx = { client, cfg, campo };
  const resumen = {
    modo: cfg.modo,
    cotizaciones: cotizaciones.length,
    companiasActivas: activas.size,
    enviadas: 0,
    verificadas: 0,
    sinCambios: 0,
    borradas: 0,
    sinCodigo: 0,
    sinEquipos: 0,
    demasiado: 0,
    // Listas reales que el modo prueba deja como están.
    protegidas: 0,
    errores: [],
  };

  // Lo que hay hoy en Bitrix24 según el registro: una lista real ('real'),
  // una que solo se simuló ('prueba') o ninguna (null).
  const listaPrevia = (anterior) => (anterior?.con_lista ? anterior.modo : null);
  // En modo prueba no se toca nada de lo que ya se envió de verdad.
  const protegida = (anterior) => cfg.modo === 'prueba' && listaPrevia(anterior) === 'real';

  /** Borra la lista si este modo la había enviado (o simulado). */
  const vaciarSiTenia = async (empresaId, anterior, codigo, motivo) => {
    if (listaPrevia(anterior) !== cfg.modo) return;
    await escribirLista(ctx, empresaId, []);
    await db.registrarEnvio({ empresaId, codigo, accion: 'BORRADO', modo: cfg.modo, motivo });
  };

  const revisar = async (empresaId, empresa) => {
    const anterior = anteriores.get(empresaId);
    if (protegida(anterior)) {
      resumen.protegidas += 1;
      return;
    }
    const base = {
      empresaId,
      titulo: empresa?.title ?? anterior?.titulo ?? null,
      ultimaCotizacion: fecha(activas.get(empresaId)),
      modo: cfg.modo,
      conLista: false,
      enviadaEn: anterior?.enviada_en ?? null,
      verificadaEn: anterior?.verificada_en ?? null,
    };
    if (!empresa) {
      // La compañía ya no existe en Bitrix24: no hay nada que borrar.
      await db.guardarEstado({ ...base, codigo: anterior?.codigo, estado: 'BORRADA', error: 'La compañía ya no existe en Bitrix24.' });
      resumen.borradas += 1;
      return;
    }
    const codigo = dom.normalizarCodigo(empresa[campoCodigo.clave]);
    if (!codigo) {
      await vaciarSiTenia(empresaId, anterior, anterior?.codigo, 'La compañía ya no tiene «Codigo cliente».');
      await db.guardarEstado({ ...base, codigo: String(empresa[campoCodigo.clave] ?? '').trim() || null, estado: 'SIN_CODIGO' });
      resumen.sinCodigo += 1;
      return;
    }
    const lista = dom.construirLista(await db.leerEquipos(codigo), { maxBytes: cfg.maxBytes });
    const datos = { ...base, codigo: codigo.codigo, equipos: lista.equipos, bytes: lista.bytes };
    if (!lista.equipos) {
      await vaciarSiTenia(empresaId, anterior, codigo.codigo, 'La planta ya no tiene equipos activos.');
      await db.guardarEstado({ ...datos, estado: 'SIN_EQUIPOS' });
      resumen.sinEquipos += 1;
      return;
    }
    if (lista.excede) {
      // Una lista incompleta confundiría a Comercial: mejor ninguna.
      await vaciarSiTenia(empresaId, anterior, codigo.codigo, 'La lista supera el tamaño máximo.');
      await db.guardarEstado({
        ...datos,
        estado: 'DEMASIADO',
        error: `La lista tiene ${lista.equipos} equipos (${lista.bytes} bytes) y supera BITRIX_EQUIPOS_MAX_BYTES (${cfg.maxBytes}).`,
      });
      resumen.demasiado += 1;
      return;
    }

    const estadoListo = { ...datos, estado: cfg.modo === 'real' ? 'ENVIADA' : 'SIMULADA', conLista: true, huella: lista.huella };
    const accion = dom.accionLista({ estado: anterior, lista, modo: cfg.modo, ahora });
    if (accion === 'IGUAL') {
      await db.guardarEstado(estadoListo);
      resumen.sinCambios += 1;
      return;
    }
    if (accion === 'VERIFICAR' && cfg.modo === 'real') {
      const actual = await leerCampoLista(client, campo, empresaId);
      if (dom.huellaDe(actual) === lista.huella) {
        await db.guardarEstado({ ...estadoListo, verificadaEn: new Date(ahora) });
        resumen.verificadas += 1;
        return;
      }
    }
    await escribirLista(ctx, empresaId, lista.lineas);
    await db.registrarEnvio({
      empresaId,
      codigo: codigo.codigo,
      accion: 'ENVIO',
      modo: cfg.modo,
      equipos: lista.equipos,
      bytes: lista.bytes,
      huella: lista.huella,
      motivo: accion === 'VERIFICAR' ? 'La lista en Bitrix24 no coincidía con DataMET.' : null,
    });
    await db.guardarEstado({ ...estadoListo, enviadaEn: new Date(ahora), verificadaEn: new Date(ahora) });
    resumen.enviadas += 1;
  };

  const conError = async (empresaId, error) => {
    const anterior = anteriores.get(empresaId);
    resumen.errores.push({ empresaId, mensaje: error.message });
    await db.guardarEstado({
      empresaId,
      titulo: anterior?.titulo ?? null,
      codigo: anterior?.codigo ?? null,
      estado: 'ERROR',
      // Si falló, no se sabe qué quedó: se conserva lo anterior para volver a intentarlo.
      conLista: Boolean(anterior?.con_lista),
      modo: anterior?.modo ?? cfg.modo,
      huella: null,
      ultimaCotizacion: fecha(activas.get(empresaId)) ?? anterior?.ultima_cotizacion ?? null,
      enviadaEn: anterior?.enviada_en ?? null,
      verificadaEn: null,
      error: error.message,
    }).catch(() => {});
  };

  for (let i = 0; i < plan.revisar.length; i += LOTE) {
    const ids = plan.revisar.slice(i, i + LOTE);
    const empresas = await todas(client, 'crm.item.list', {
      entityTypeId: COMPANIA,
      filter: { '@id': ids },
      select: ['id', 'title', campoCodigo.clave],
    });
    const porId = new Map(empresas.map(e => [Number(e.id), e]));
    for (const empresaId of ids) {
      try {
        await revisar(empresaId, porId.get(empresaId));
      } catch (error) {
        await conError(empresaId, error);
      }
    }
  }

  for (const empresaId of plan.borrar) {
    const anterior = anteriores.get(empresaId);
    if (protegida(anterior)) {
      resumen.protegidas += 1;
      continue;
    }
    try {
      await vaciarSiTenia(empresaId, anterior, anterior?.codigo, `${cfg.dias} días sin cotizaciones abiertas.`);
      await db.guardarEstado({
        empresaId,
        titulo: anterior?.titulo ?? null,
        codigo: anterior?.codigo ?? null,
        estado: 'BORRADA',
        conLista: false,
        modo: cfg.modo,
        ultimaCotizacion: anterior?.ultima_cotizacion ?? null,
        enviadaEn: anterior?.enviada_en ?? null,
        verificadaEn: null,
      });
      resumen.borradas += 1;
    } catch (error) {
      await conError(empresaId, error);
    }
  }
  return resumen;
};

/**
 * Retira de Bitrix24 todas las listas enviadas de verdad (apagado total).
 * Funciona aunque la integración esté desactivada. Con confirmar = false solo
 * dice qué borraría.
 */
const retirarTodas = async ({ client, cfg, db, confirmar = false }) => {
  const campos = resultado(await client.call('crm.item.fields', { entityTypeId: COMPANIA }))?.fields || {};
  const campo = dom.resolverCampo(campos, cfg.campo);
  const problema = dom.validarCampoLista(campo, cfg.campo);
  if (problema) throw httpError(409, problema);
  const conLista = (await db.listarEstados()).filter(e => e.con_lista && e.modo === 'real');
  const resumen = { encontradas: conLista.length, retiradas: 0, errores: [], companias: conLista.map(e => ({ empresaId: Number(e.empresa_id), codigo: e.codigo })) };
  if (!confirmar) return resumen;
  const ctx = { client, cfg: { ...cfg, modo: 'real' }, campo };
  for (const e of conLista) {
    const empresaId = Number(e.empresa_id);
    try {
      await escribirLista(ctx, empresaId, []);
      await db.registrarEnvio({ empresaId, codigo: e.codigo, accion: 'BORRADO', modo: 'real', motivo: 'Retiro manual de todas las listas.' });
      await db.guardarEstado({
        empresaId,
        titulo: e.titulo ?? null,
        codigo: e.codigo ?? null,
        estado: 'BORRADA',
        conLista: false,
        modo: 'real',
        ultimaCotizacion: e.ultima_cotizacion ?? null,
        enviadaEn: e.enviada_en ?? null,
        verificadaEn: null,
      });
      resumen.retiradas += 1;
    } catch (error) {
      resumen.errores.push({ empresaId, mensaje: error.message });
    }
  }
  return resumen;
};

// ─── Uso desde el servidor ─────────────────────────────────────────────────

let configCache = null;
const config = () => {
  if (!configCache) configCache = leerConfigEquipos(process.env);
  return configCache;
};

let clienteCache = null;
const cliente = () => {
  const c = config();
  if (!clienteCache) {
    clienteCache = createBitrixClient({
      webhookUrl: c.webhookUrl,
      webhookSecret: c.webhookSecret,
      timeoutMs: 30000,
      rateLimitRetries: 5,
      rateLimitDelayMs: 1500,
      logger: { warn: (m) => console.warn(m), log: () => {} },
    });
  }
  return clienteCache;
};

let enCurso = null;

/** Un ciclo con la configuración del servidor (nunca dos a la vez). */
const ciclo = () => {
  const c = config();
  if (!c.activo) {
    throw httpError(409, c.error || 'Los equipos en cotizaciones están desactivados (BITRIX_EQUIPOS_ESCRITURA).');
  }
  if (enCurso) return enCurso;
  enCurso = ejecutarCiclo({ client: cliente(), cfg: c, db: baseDeDatos }).finally(() => { enCurso = null; });
  return enCurso;
};

/** Retiro total con la configuración del servidor (para el script). */
const retirar = ({ confirmar = false } = {}) => {
  const c = config();
  if (c.error && !/^Falta BITRIX_EQUIPOS_(WEBHOOK_URL|CAMPO)/.test(c.error)) throw httpError(409, c.error);
  if (!c.webhookUrl || !c.campo) throw httpError(409, 'Para retirar las listas hacen falta BITRIX_EQUIPOS_WEBHOOK_URL y BITRIX_EQUIPOS_CAMPO.');
  return retirarTodas({ client: cliente(), cfg: c, db: baseDeDatos, confirmar });
};

/** Para las pruebas: reemplaza la configuración y el cliente. */
const _configurar = ({ cfg, client } = {}) => {
  configCache = cfg ?? null;
  clienteCache = client ?? null;
};

module.exports = {
  _configurar,
  ciclo,
  config,
  ejecutarCiclo,
  leerTodosLosEquipos,
  retirar,
  retirarTodas,
};

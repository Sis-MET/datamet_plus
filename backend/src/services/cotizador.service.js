/**
 * Cotizaciones de servicios (migración 047), siempre unidas a su negociación.
 * Una enviada no se modifica: se hace otra revisión, y la anterior queda como
 * se envió. Al aceptarla el cliente se crea una preorden por área.
 */
const alertas = require('./alertas.service');
const dom = require('./cotizador.domain');
const tarifas = require('./tarifas.service');
const { esJefeDeArea, esSistemas } = require('./access.areas');
const { normalizeArea } = require('./calibration.db');
const { actorDe, registrarMovimiento, sql, withTransaction } = require('./negociaciones.db');

const { run } = tarifas;
const { httpError } = dom;

const AREA_DATAMET = Object.freeze({ CAL: 'calibracion', ST: 'soporte tecnico' });

/** Año en Bolivia (UTC-4). */
const gestionActual = () => new Date(Date.now() - 4 * 3600 * 1000).getUTCFullYear();
const iso = (fecha) => fecha?.toISOString() || null;
const leerJson = (texto, vacio) => { try { return JSON.parse(texto) ?? vacio; } catch { return vacio; } };

const puedeRevisar = (user, area) => esSistemas(user) || (esJefeDeArea(user) && normalizeArea(user.area) === AREA_DATAMET[area]);

const mapCotizacion = (row) => ({
  id: row.id, negociacionId: row.negociacion_id, codigo: row.codigo, revision: row.revision, estado: row.estado, moneda: row.moneda, tipoCambio: row.tipo_cambio === null ? null : Number(row.tipo_cambio),
  descuentoPct: Number(row.descuento_pct), subtotal: Number(row.subtotal), total: Number(row.total), validezDias: row.validez_dias, presentacion: row.presentacion || '', nota: row.nota || '',
  cliente: leerJson(row.cliente, {}), condiciones: leerJson(row.condiciones, []), enviadaEn: iso(row.enviada_en), enviadaPor: row.enviada_por, respondidaEn: iso(row.respondida_en),
  ordenCompra: row.orden_compra, motivo: row.motivo, version: row.version, creadoPor: row.creado_nombre || row.creado_por, creadoEn: iso(row.creado_en),
});

const mapLinea = (row) => ({
  area: row.area, servicioId: row.servicio_id, categoriaId: row.categoria_id, descripcion: row.descripcion, cantidad: Number(row.cantidad), precioLista: row.precio_lista === null ? null : Number(row.precio_lista),
  precio: Number(row.precio), factores: leerJson(row.factores, []), equipos: leerJson(row.equipos, []),
});

const leerLineas = async (id, request) => (await run('SELECT * FROM dbo.CRM_COTIZACION_LINEAS WHERE cotizacion_id = @id ORDER BY orden', [['id', sql.Int, id]], request?.())).map(mapLinea);
const leerRevisiones = async (id, request) => (await run('SELECT area, estado, nota, pedida_en, respondida_por, respondida_en FROM dbo.CRM_COTIZACION_REVISIONES WHERE cotizacion_id = @id', [['id', sql.Int, id]], request?.()))
  .map(row => ({ area: row.area, nombre: dom.AREAS[row.area], estado: row.estado, nota: row.nota, pedidaEn: iso(row.pedida_en), respondidaPor: row.respondida_por, respondidaEn: iso(row.respondida_en) }));

const getCotizacion = async (id, user = null) => {
  const [row] = await run(`SELECT c.*, n.titulo AS negociacion, n.embudo_id FROM dbo.CRM_COTIZACIONES c JOIN dbo.CRM_NEGOCIACIONES n ON n.id = c.negociacion_id WHERE c.id = @id`, [['id', sql.Int, id]]);
  if (!row) throw httpError(404, 'La cotización no existe.');
  const [lineas, revisiones, ajustes, hermanas] = await Promise.all([
    leerLineas(id), leerRevisiones(id), tarifas.leerAjustes(),
    run(`SELECT id, codigo, revision, estado FROM dbo.CRM_COTIZACIONES WHERE cliente_numero = @c AND letra = @l AND gestion = @g AND secuencia = @s ORDER BY revision`,
      [['c', sql.Char(4), row.cliente_numero], ['l', sql.Char(1), row.letra], ['g', sql.Int, row.gestion], ['s', sql.Int, row.secuencia]]),
  ]);
  const cotizacion = { ...mapCotizacion(row), negociacion: row.negociacion, embudoId: row.embudo_id, lineas, revisiones };
  return {
    ...cotizacion, ...dom.calcularTotales(lineas, cotizacion.descuentoPct), pasos: dom.pasosDe(cotizacion.estado), falta: dom.faltaParaEnviar(cotizacion, ajustes),
    puedeRevisar: user ? revisiones.filter(item => item.estado === 'PENDIENTE' && puedeRevisar(user, item.area)).map(item => item.area) : [],
    historial: hermanas.map(item => ({ id: item.id, codigo: item.codigo, revision: item.revision, estado: item.estado })),
  };
};

const POR_PAGINA = 30;
const listar = async ({ q, estado, negociacionId, page = 1 }) => {
  const condiciones = [];
  const params = [['desde', sql.Int, (page - 1) * POR_PAGINA]];
  if (negociacionId) { condiciones.push('c.negociacion_id = @negociacion'); params.push(['negociacion', sql.Int, negociacionId]); }
  if (estado) { condiciones.push('c.estado = @estado'); params.push(['estado', sql.VarChar(12), estado]); }
  if (q) { condiciones.push(`(c.codigo LIKE @q OR n.titulo LIKE @q OR c.cliente LIKE @q)`); params.push(['q', sql.NVarChar(200), `%${q.replace(/[\\%_[]/g, '')}%`]); }
  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const rows = await run(
    `SELECT c.id, c.codigo, c.estado, c.moneda, c.total, c.cliente, c.creado_en, c.enviada_en, c.creado_nombre, c.creado_por, c.negociacion_id, n.titulo, n.embudo_id, COUNT(*) OVER () AS cuantas
     FROM dbo.CRM_COTIZACIONES c JOIN dbo.CRM_NEGOCIACIONES n ON n.id = c.negociacion_id ${where} ORDER BY c.id DESC OFFSET @desde ROWS FETCH NEXT ${POR_PAGINA} ROWS ONLY`, params);
  return {
    total: rows[0]?.cuantas || 0, pageSize: POR_PAGINA,
    items: rows.map(row => ({
      id: row.id, codigo: row.codigo, estado: row.estado, moneda: row.moneda, total: Number(row.total), cliente: leerJson(row.cliente, {}).nombre || null, creadoEn: iso(row.creado_en), enviadaEn: iso(row.enviada_en),
      creadoPor: row.creado_nombre || row.creado_por, negociacionId: row.negociacion_id, negociacion: row.titulo, embudoId: row.embudo_id,
    })),
  };
};

// ─── Números ───────────────────────────────────────────────────────────────

/** Tablas de servicios de ServiceMET con su columna de código. */
const tablasDeServicios = async (newRequest) => run(
  `SELECT t.name AS tabla, c.name AS columna FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id
   WHERE t.name LIKE 'DATA[_]SERVICIOS[_]DATOS[_]%' AND t.name NOT LIKE '%backup%' AND t.name NOT LIKE '%antiguo%' AND c.name IN ('seca', 'otst')`, [], newRequest());

/**
 * El número que sigue para un cliente, contando lo que ya usaron Bitrix24, el
 * Cronograma, ServiceMET y DataMET+. El bloqueo evita que dos personas tomen el
 * mismo a la vez.
 */
const tomarSecuencia = async (newRequest, { cliente, letra, gestion }) => {
  await run(`EXEC sp_getapplock @Resource = 'CRM_CODIGOS', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 15000`, [], newRequest());
  const patron = [['patron', sql.NVarChar(40), `%${cliente}%${letra}[0-9]%`]];
  const usados = [];
  const agregar = async (texto) => {
    try {
      usados.push(...(await run(texto, patron, newRequest())).map(row => row.codigo));
    } catch (error) {
      if (!/Invalid object name/i.test(error.message)) throw error;
    }
  };
  await agregar('SELECT codigo FROM dbo.CRM_COTIZACIONES WHERE codigo LIKE @patron');
  await agregar('SELECT codigo FROM dbo.CRM_ORDENES WHERE codigo LIKE @patron');
  await agregar('SELECT DISTINCT cotizacion AS codigo FROM DATA_CRONOGRAMA WHERE cotizacion LIKE @patron');
  await agregar('SELECT DISTINCT cotizacion AS codigo FROM dbo.CRM_NEGOCIACIONES WHERE cotizacion LIKE @patron');
  const existe = await run("SELECT 1 AS si FROM sys.tables WHERE name = 'COM_BITRIX_COTIZACIONES'", [], newRequest());
  if (existe.length) await agregar('SELECT DISTINCT codigo FROM dbo.COM_BITRIX_COTIZACIONES WHERE codigo LIKE @patron');
  for (const { tabla, columna } of await tablasDeServicios(newRequest)) await agregar(`SELECT DISTINCT [${columna}] AS codigo FROM dbo.[${tabla}] WHERE [${columna}] LIKE @patron`);
  return dom.siguienteSecuencia(usados.flatMap(texto => String(texto).split(/[\s·,;]+(?=\S*\d{3,4}-)/)), { cliente, letra, gestion });
};

// ─── Guardado ──────────────────────────────────────────────────────────────

const reservar = async (newRequest, id, version = null) => {
  const [row] = await run('SELECT * FROM dbo.CRM_COTIZACIONES WITH (UPDLOCK, HOLDLOCK) WHERE id = @id', [['id', sql.Int, id]], newRequest());
  if (!row) throw httpError(404, 'La cotización no existe.');
  if (version !== null && row.version !== version) throw httpError(409, 'Otra persona cambió esta cotización mientras la tenías abierta. Recarga para ver sus cambios.');
  return row;
};

const leerNegociacion = async (newRequest, id) => {
  const [row] = await run(
    `SELECT n.id, n.titulo, n.cliente_codigo, n.planta_codigo, n.empresa, n.contacto, n.telefono, n.correo, n.moneda, n.anulada_en, n.fecha_prevista, n.incluye_cal, n.incluye_st,
       (SELECT TOP (1) ISNULL(NULLIF(LTRIM(RTRIM(c.razonsocial)), ''), c.cliente) FROM DATA_CLIENTES c WHERE c.codigo_cliente = n.cliente_codigo) AS cliente,
       (SELECT TOP (1) c.nit FROM DATA_CLIENTES c WHERE c.codigo_cliente = n.cliente_codigo) AS nit,
       (SELECT TOP (1) CONCAT(p.dir, CASE WHEN NULLIF(p.localidad, '') IS NULL THEN '' ELSE ', ' + p.localidad END) FROM DATA_PLANTAS p WHERE p.codigo_planta = n.planta_codigo) AS direccion
     FROM dbo.CRM_NEGOCIACIONES n WITH (UPDLOCK) WHERE n.id = @id`, [['id', sql.Int, id]], newRequest());
  if (!row) throw httpError(404, 'La negociación no existe.');
  if (row.anulada_en) throw httpError(409, 'La negociación está anulada.');
  return row;
};

/** El cliente tal como sale en la cotización. */
const clienteDe = (neg) => ({
  codigo: neg.cliente_codigo, planta: neg.planta_codigo, nombre: neg.cliente || neg.empresa || neg.titulo, nit: neg.nit || null, direccion: String(neg.direccion || '').trim() || null, contacto: neg.contacto, telefono: neg.telefono, correo: neg.correo,
});

const guardarLineas = async (newRequest, id, lineas) => {
  await run('DELETE FROM dbo.CRM_COTIZACION_LINEAS WHERE cotizacion_id = @id', [['id', sql.Int, id]], newRequest());
  for (const [indice, linea] of lineas.entries()) {
    await run(
      `INSERT INTO dbo.CRM_COTIZACION_LINEAS (cotizacion_id, orden, area, servicio_id, categoria_id, descripcion, cantidad, precio_lista, precio, factores, equipos)
       VALUES (@id, @orden, @area, @servicio, @categoria, @descripcion, @cantidad, @lista, @precio, @factores, @equipos)`,
      [
        ['id', sql.Int, id], ['orden', sql.Int, indice + 1], ['area', sql.VarChar(3), linea.area], ['servicio', sql.Int, linea.servicioId], ['categoria', sql.Int, linea.categoriaId], ['descripcion', sql.NVarChar(500), linea.descripcion],
        ['cantidad', sql.Decimal(10, 2), linea.cantidad], ['lista', sql.Decimal(12, 2), linea.precioLista], ['precio', sql.Decimal(12, 2), linea.precio],
        ['factores', sql.NVarChar(500), linea.factores.length ? JSON.stringify(linea.factores) : null], ['equipos', sql.NVarChar(sql.MAX), linea.equipos.length ? JSON.stringify(linea.equipos) : null],
      ], newRequest(),
    );
  }
};

/** Anota en la negociación lo que pasó con su cotización; `aviso` son los datos para las alertas. */
const anotar = (newRequest, negociacionId, detalle, actor, aviso = null) => registrarMovimiento(newRequest(), { negociacionId, tipo: 'COTIZACION', detalle, despues: aviso, actor });

const cambiarEstado = (newRequest, id, estado, extra = '', params = []) => run(
  `UPDATE dbo.CRM_COTIZACIONES SET estado = @estado, version = version + 1, actualizado_en = SYSUTCDATETIME() ${extra ? `, ${extra}` : ''} WHERE id = @id`,
  [['id', sql.Int, id], ['estado', sql.VarChar(12), estado], ...params], newRequest());

/** Un borrador para la negociación, con las líneas dadas o vacío. Toma su número al crearse. */
const crear = async ({ negociacionId, lineas = [], letra = null }, user) => {
  const id = await withTransaction(async (newRequest) => {
    const neg = await leerNegociacion(newRequest, negociacionId);
    const ajustes = await tarifas.leerAjustes(newRequest);
    const actor = await actorDe(user, newRequest());
    // Un prospecto sin código usa 0000, como hoy.
    const cliente = /^\d{1,4}$/.test(neg.cliente_codigo || '') ? neg.cliente_codigo.padStart(4, '0') : '0000';
    const usada = letra || (lineas.length ? dom.letraDe(lineas) : neg.incluye_cal && !neg.incluye_st ? 'C' : 'S');
    const gestion = gestionActual();
    const secuencia = await tomarSecuencia(newRequest, { cliente, letra: usada, gestion });
    const datos = { cliente, letra: usada, secuencia, gestion, revision: 1 };
    const [{ id: nueva }] = await run(
      `INSERT INTO dbo.CRM_COTIZACIONES (negociacion_id, codigo, cliente_numero, letra, secuencia, gestion, revision, estado, moneda, subtotal, total, validez_dias, presentacion, cliente, condiciones, creado_por, creado_nombre)
       OUTPUT INSERTED.id VALUES (@neg, @codigo, @cliente, @letra, @sec, @gestion, 1, 'BORRADOR', 'BOB', 0, 0, @validez, @presentacion, @datos, '[]', @usuario, @nombre)`,
      [
        ['neg', sql.Int, negociacionId], ['codigo', sql.VarChar(30), dom.codigoCotizacion(datos)], ['cliente', sql.Char(4), cliente], ['letra', sql.Char(1), usada], ['sec', sql.Int, secuencia], ['gestion', sql.Int, gestion],
        ['validez', sql.Int, ajustes.validezDias], ['presentacion', sql.NVarChar(600), ajustes.presentacion || null], ['datos', sql.NVarChar(sql.MAX), JSON.stringify(clienteDe(neg))], ['usuario', sql.NVarChar(50), actor.usuario], ['nombre', sql.NVarChar(120), actor.nombre],
      ], newRequest(),
    );
    await anotar(newRequest, negociacionId, `Creó la cotización ${dom.codigoCotizacion(datos)}.`, actor);
    return nueva;
  });
  return getCotizacion(id, user);
};

const guardar = async (id, { version, ...datos }, user) => {
  await withTransaction(async (newRequest) => {
    const row = await reservar(newRequest, id, version);
    dom.exigirPaso(row.estado, 'editar');
    const tabla = tarifas.tablaDePrecios(await tarifas.leer(newRequest));
    const lineas = datos.lineas.map(linea => ({ ...linea, precioLista: linea.servicioId ? dom.precioSugerido(linea, tabla, datos) : null }));
    const condiciones = datos.condiciones ?? dom.condicionesDe(await tarifas.leerCondiciones(newRequest), lineas);
    const { subtotal, total } = dom.calcularTotales(lineas, datos.descuentoPct);
    const neg = await leerNegociacion(newRequest, row.negociacion_id);
    const actor = await actorDe(user, newRequest());
    await guardarLineas(newRequest, id, lineas);
    await run(
      `UPDATE dbo.CRM_COTIZACIONES SET moneda = @moneda, tipo_cambio = @cambio, descuento_pct = @descuento, subtotal = @subtotal, total = @total, validez_dias = @validez, presentacion = @presentacion, nota = @nota,
         cliente = @cliente, condiciones = @condiciones, version = version + 1, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE id = @id`,
      [
        ['id', sql.Int, id], ['moneda', sql.VarChar(3), datos.moneda], ['cambio', sql.Decimal(8, 4), datos.moneda === 'BOB' ? null : datos.tipoCambio], ['descuento', sql.Decimal(5, 2), datos.descuentoPct], ['subtotal', sql.Decimal(14, 2), subtotal], ['total', sql.Decimal(14, 2), total],
        ['validez', sql.Int, datos.validezDias], ['presentacion', sql.NVarChar(600), datos.presentacion], ['nota', sql.NVarChar(1000), datos.nota], ['cliente', sql.NVarChar(sql.MAX), JSON.stringify(clienteDe(neg))],
        ['condiciones', sql.NVarChar(sql.MAX), JSON.stringify(condiciones)], ['usuario', sql.NVarChar(50), actor.usuario],
      ], newRequest(),
    );
  });
  return getCotizacion(id, user);
};

/** Ejecuta un paso sobre una cotización reservada y devuelve cómo quedó. */
const paso = async (id, version, nombre, user, trabajo) => {
  await withTransaction(async (newRequest) => {
    const row = await reservar(newRequest, id, version);
    dom.exigirPaso(row.estado, nombre);
    await trabajo({ newRequest, row, cotizacion: { ...mapCotizacion(row), lineas: await leerLineas(id, newRequest), revisiones: await leerRevisiones(id, newRequest) }, actor: await actorDe(user, newRequest()) });
  });
  alertas.avisar();
  return getCotizacion(id, user);
};

const pedirRevision = (id, { version }, user) => paso(id, version, 'pedirRevision', user, async ({ newRequest, row, cotizacion, actor }) => {
  const areas = dom.areasDe(cotizacion.lineas);
  if (!areas.length) throw httpError(400, 'Agrega un servicio de Calibración o de Soporte técnico para que un área lo revise.');
  await run('DELETE FROM dbo.CRM_COTIZACION_REVISIONES WHERE cotizacion_id = @id', [['id', sql.Int, id]], newRequest());
  for (const area of areas) await run("INSERT INTO dbo.CRM_COTIZACION_REVISIONES (cotizacion_id, area, estado) VALUES (@id, @area, 'PENDIENTE')", [['id', sql.Int, id], ['area', sql.VarChar(3), area]], newRequest());
  await cambiarEstado(newRequest, id, 'REVISION');
  await anotar(newRequest, row.negociacion_id, `Pidió revisar ${row.codigo} a ${areas.map(area => dom.AREAS[area]).join(' y ')}.`, actor,
    { evento: 'REVISION', areas, titulo: `Cotización por revisar: ${row.codigo}`, enlace: `/negociaciones/cotizaciones/${id}`, origen: `COT${id}` });
});

const responderRevision = (id, { version, area, aprobar, nota }, user) => {
  if (!puedeRevisar(user, area)) throw httpError(403, `La revisión de ${dom.AREAS[area]} la responde su jefe de área.`);
  if (!aprobar && !nota) throw httpError(400, 'Escribe qué hay que corregir.');
  return paso(id, version, 'responderRevision', user, async ({ newRequest, row, cotizacion, actor }) => {
    if (cotizacion.revisiones.find(item => item.area === area)?.estado !== 'PENDIENTE') throw httpError(409, 'Esa revisión ya fue respondida.');
    await run('UPDATE dbo.CRM_COTIZACION_REVISIONES SET estado = @estado, nota = @nota, respondida_por = @por, respondida_en = SYSUTCDATETIME() WHERE cotizacion_id = @id AND area = @area',
      [['id', sql.Int, id], ['area', sql.VarChar(3), area], ['estado', sql.VarChar(10), aprobar ? 'APROBADA' : 'OBSERVADA'], ['nota', sql.NVarChar(1000), nota], ['por', sql.NVarChar(120), actor.nombre || actor.usuario]], newRequest());
    const revisiones = await leerRevisiones(id, newRequest);
    const estado = revisiones.some(item => item.estado === 'OBSERVADA') ? 'OBSERVADA' : revisiones.some(item => item.estado === 'PENDIENTE') ? 'REVISION' : 'REVISADA';
    await cambiarEstado(newRequest, id, estado);
    const [autor] = await run('SELECT TOP (1) id FROM DATA_USERS WHERE usuario = @u', [['u', sql.NVarChar(50), row.creado_por]], newRequest());
    await anotar(newRequest, row.negociacion_id, `${dom.AREAS[area]} ${aprobar ? 'aprobó' : 'observó'} ${row.codigo}.${nota ? ` ${nota}` : ''}`, actor,
      { evento: 'REVISADA', autorId: autor?.id ?? null, titulo: `${dom.AREAS[area]} ${aprobar ? 'aprobó' : 'observó'} ${row.codigo}`, enlace: `/negociaciones/cotizaciones/${id}`, origen: `COT${id}`, cierra: estado === 'REVISION' ? null : 'REVISION' });
  });
};

const actualizarNegociacion = (newRequest, row, ordenCompra = null) => run(
  `UPDATE dbo.CRM_NEGOCIACIONES SET cotizacion = @codigo, monto = @monto, moneda = @moneda, orden_compra = ISNULL(@oc, orden_compra), editada = 1, version = version + 1, actualizado_en = SYSUTCDATETIME() WHERE id = @id`,
  [['id', sql.Int, row.negociacion_id], ['codigo', sql.NVarChar(400), row.codigo], ['monto', sql.Decimal(14, 2), Number(row.total)], ['moneda', sql.VarChar(3), row.moneda], ['oc', sql.NVarChar(200), ordenCompra]], newRequest());

/** Marca que se le envió al cliente. El PDF lo manda la persona por el medio que use. */
const enviar = (id, { version }, user) => paso(id, version, 'enviar', user, async ({ newRequest, row, cotizacion, actor }) => {
  const falta = dom.faltaParaEnviar(cotizacion, await tarifas.leerAjustes(newRequest));
  if (falta.length) throw httpError(409, `Antes de enviarla falta ${falta.join(', ')}.`);
  await cambiarEstado(newRequest, id, 'ENVIADA', 'enviada_en = SYSUTCDATETIME(), enviada_por = @por', [['por', sql.NVarChar(120), actor.nombre || actor.usuario]]);
  // Las revisiones anteriores de este mismo número dejan de estar vigentes.
  await run(`UPDATE dbo.CRM_COTIZACIONES SET estado = 'REEMPLAZADA', version = version + 1 WHERE cliente_numero = @c AND letra = @l AND gestion = @g AND secuencia = @s AND id <> @id AND estado NOT IN ('ACEPTADA', 'ANULADA', 'REEMPLAZADA')`,
    [['id', sql.Int, id], ['c', sql.Char(4), row.cliente_numero], ['l', sql.Char(1), row.letra], ['g', sql.Int, row.gestion], ['s', sql.Int, row.secuencia]], newRequest());
  await actualizarNegociacion(newRequest, row);
  await anotar(newRequest, row.negociacion_id, `Envió al cliente la cotización ${row.codigo}.`, actor);
});

const responder = (id, { version, acepta, ordenCompra, motivo }, user) => paso(id, version, 'responder', user, async ({ newRequest, row, cotizacion, actor }) => {
  await cambiarEstado(newRequest, id, acepta ? 'ACEPTADA' : 'RECHAZADA', 'respondida_en = SYSUTCDATETIME(), orden_compra = @oc, motivo = @motivo', [['oc', sql.NVarChar(200), ordenCompra], ['motivo', sql.NVarChar(300), motivo]]);
  if (!acepta) {
    await anotar(newRequest, row.negociacion_id, `El cliente no aceptó ${row.codigo}.${motivo ? ` ${motivo}` : ''}`, actor);
    return;
  }
  await actualizarNegociacion(newRequest, row, ordenCompra);
  await anotar(newRequest, row.negociacion_id, `El cliente aceptó ${row.codigo}.${ordenCompra ? ` Orden de compra ${ordenCompra}.` : ''}`, actor,
    { evento: 'ACEPTADA', areas: dom.areasDe(cotizacion.lineas), titulo: `El cliente aceptó ${row.codigo}`, enlace: `/negociaciones/cotizaciones/${id}`, origen: `COT${id}` });
  // Se carga aquí: órdenes también usa este servicio para tomar sus números.
  const neg = await leerNegociacion(newRequest, row.negociacion_id);
  await require('./ordenes.service').crearDesdeCotizacion(newRequest, { cotizacion: { ...cotizacion, id }, negociacion: neg, actor });
});

/** Otra revisión con el mismo número: copia todo y queda en borrador. */
const nuevaRevision = async (id, { version }, user) => {
  const nueva = await withTransaction(async (newRequest) => {
    const row = await reservar(newRequest, id, version);
    dom.exigirPaso(row.estado, 'revisar');
    const actor = await actorDe(user, newRequest());
    const [{ ultima, abierta }] = await run(
      `SELECT MAX(revision) AS ultima, SUM(CASE WHEN estado IN ('BORRADOR', 'REVISION', 'OBSERVADA') THEN 1 ELSE 0 END) AS abierta FROM dbo.CRM_COTIZACIONES WITH (UPDLOCK, HOLDLOCK) WHERE cliente_numero = @c AND letra = @l AND gestion = @g AND secuencia = @s`,
      [['c', sql.Char(4), row.cliente_numero], ['l', sql.Char(1), row.letra], ['g', sql.Int, row.gestion], ['s', sql.Int, row.secuencia]], newRequest());
    if (abierta) throw httpError(409, 'Ya hay una revisión nueva en preparación para esta cotización.');
    const codigo = dom.codigoCotizacion({ cliente: row.cliente_numero, letra: row.letra, secuencia: row.secuencia, gestion: row.gestion, revision: ultima + 1 });
    const [{ id: copia }] = await run(
      `INSERT INTO dbo.CRM_COTIZACIONES (negociacion_id, codigo, cliente_numero, letra, secuencia, gestion, revision, estado, moneda, tipo_cambio, descuento_pct, subtotal, total, validez_dias, presentacion, nota, cliente, condiciones, creado_por, creado_nombre)
       OUTPUT INSERTED.id SELECT negociacion_id, @codigo, cliente_numero, letra, secuencia, gestion, @revision, 'BORRADOR', moneda, tipo_cambio, descuento_pct, subtotal, total, validez_dias, presentacion, nota, cliente, condiciones, @usuario, @nombre
       FROM dbo.CRM_COTIZACIONES WHERE id = @id`,
      [['id', sql.Int, id], ['codigo', sql.VarChar(30), codigo], ['revision', sql.Int, ultima + 1], ['usuario', sql.NVarChar(50), actor.usuario], ['nombre', sql.NVarChar(120), actor.nombre]], newRequest());
    await guardarLineas(newRequest, copia, await leerLineas(id, newRequest));
    await anotar(newRequest, row.negociacion_id, `Preparó la revisión ${codigo}.`, actor);
    return copia;
  });
  return getCotizacion(nueva, user);
};

const anular = (id, { version, motivo }, user) => paso(id, version, 'anular', user, async ({ newRequest, row, actor }) => {
  await cambiarEstado(newRequest, id, 'ANULADA', 'motivo = @motivo', [['motivo', sql.NVarChar(300), motivo]]);
  await anotar(newRequest, row.negociacion_id, `Anuló la cotización ${row.codigo}. ${motivo}`, actor, { evento: null, origen: `COT${id}`, cierra: 'REVISION' });
});

/** Al anular la negociación: anula las cotizaciones que seguían en curso. Una aceptada queda como está. */
const cerrarDeNegociacion = async (newRequest, negociacionId, motivo, actor) => {
  const filas = await run('SELECT id, codigo, estado FROM dbo.CRM_COTIZACIONES WITH (UPDLOCK, HOLDLOCK) WHERE negociacion_id = @id', [['id', sql.Int, negociacionId]], newRequest());
  for (const fila of filas.filter(item => dom.pasosDe(item.estado).includes('anular'))) {
    await cambiarEstado(newRequest, fila.id, 'ANULADA', 'motivo = @motivo', [['motivo', sql.NVarChar(300), motivo]]);
    await anotar(newRequest, negociacionId, `Cotización ${fila.codigo} anulada junto con la negociación.`, actor, { evento: null, origen: `COT${fila.id}`, cierra: 'REVISION' });
  }
};

/** Balanzas de DataMET de una planta (o de todo el cliente) para elegirlas en una línea. Solo lectura. */
const equiposDe = async (codigo) => (await run(
  `SELECT TOP (600) e.cod_metrica, e.instrumento, e.marca, e.modelo, e.serie, e.ubicacion, b.cap_max1, b.d1, b.unidad
   FROM DATA_EQUIPOS e LEFT JOIN DATA_EQUIPOS_BALANZAS b ON b.cod_metrica = e.cod_metrica WHERE e.cod_metrica LIKE @prefijo ORDER BY e.cod_metrica`,
  [['prefijo', sql.VarChar(40), `${codigo.replace(/[^0-9-]/g, '')}-%`]],
)).filter((fila, i, todas) => todas.findIndex(otra => otra.cod_metrica === fila.cod_metrica) === i).map(fila => ({
  codMetrica: String(fila.cod_metrica).trim(),
  descripcion: [fila.instrumento, fila.marca, fila.modelo].map(v => String(v || '').trim()).filter(Boolean).join(' '),
  detalle: [fila.cap_max1 ? `${fila.cap_max1} ${fila.unidad || ''}`.trim() : null, fila.d1 ? `d ${fila.d1}` : null, fila.serie ? `serie ${String(fila.serie).trim()}` : null, String(fila.ubicacion || '').trim() || null].filter(Boolean).join(' · '),
}));

module.exports = { AREA_DATAMET, anular, cerrarDeNegociacion, crear, enviar, equiposDe, gestionActual, getCotizacion, guardar, listar, nuevaRevision, pedirRevision, puedeRevisar, responder, responderRevision, tomarSecuencia };

/**
 * Órdenes de trabajo y salidas de cada área (migración 048). Nacen como
 * preorden al aceptarse una cotización, o las crea el área como salida directa.
 * Al confirmarla, el jefe elige días, técnicos y vehículo: la orden recibe su
 * código y sus tareas se crean en DATA_CRONOGRAMA con el mismo `grupo_id`.
 *
 * Desde ahí, las fechas y las personas son las del Cronograma: si alguien mueve
 * la tarea allá, la salida del área la muestra movida. No hay dos copias.
 */
const crypto = require('node:crypto');
const alertas = require('./alertas.service');
const cotizacionDom = require('./cotizador.domain');
const cotizaciones = require('./cotizador.service');
const dom = require('./ordenes.domain');
const { normalizeArea } = require('./calibration.db');
const { actorDe, registrarMovimiento, run: consultar, sql, withTransaction } = require('./negociaciones.db');
const { guardarAsignacionesEn } = require('./schedule.service');

const { httpError } = dom;
const ORIGEN = 'Orden de trabajo';
const COLOR = Object.freeze({ CAL: '#44bfefff', ST: '#1d2e8fff' });
const RUTA = Object.freeze({ CAL: '/calibracion/salidas', ST: '/soporte/salidas' });
const LETRA = Object.freeze({ CAL: 'C', ST: 'S' });

const run = async (...args) => {
  try {
    return await consultar(...args);
  } catch (error) {
    if (error.statusCode === 503) throw httpError(503, 'Falta aplicar la migración 048 (pnpm migrate en backend): todavía no hay órdenes de trabajo.');
    throw error;
  }
};
const iso = (fecha) => fecha?.toISOString() || null;

// ─── Lectura ───────────────────────────────────────────────────────────────

const PLANTA = `(SELECT TOP (1) CONCAT(p.dir, CASE WHEN NULLIF(p.localidad, '') IS NULL THEN '' ELSE ', ' + p.localidad END) FROM DATA_PLANTAS p WHERE p.codigo_planta = o.planta_codigo)`;
const ORDEN = `o.id, o.area, o.estado, o.negociacion_id, o.cotizacion_id, o.codigo, o.cliente_codigo, o.planta_codigo, ${PLANTA} AS planta, o.cliente, o.servicio, o.lugar,
  CONVERT(varchar(10), o.fecha_solicitada, 23) AS fecha_solicitada, o.nota, o.grupo_id, o.confirmada_por, o.confirmada_en, o.concluida_en, o.motivo, o.version, o.creado_por, o.creado_en,
  c.codigo AS cotizacion, n.titulo AS negociacion, n.embudo_id, n.responsable_id`;
const DESDE = 'dbo.CRM_ORDENES o LEFT JOIN dbo.CRM_COTIZACIONES c ON c.id = o.cotizacion_id LEFT JOIN dbo.CRM_NEGOCIACIONES n ON n.id = o.negociacion_id';

/** Las tareas vigentes de cada orden en el Cronograma, por grupo. */
const leerProgramacion = async (grupos, newRequest = null) => {
  const mapa = new Map();
  for (let i = 0; i < grupos.length; i += 200) {
    const lote = grupos.slice(i, i + 200);
    const tareas = await run(
      `SELECT t.id, t.grupo_id, t.id_usuario, t.usuario, CONVERT(varchar(10), t.fecha, 23) AS fecha, t.estado, CONVERT(varchar(5), t.hora_inicio, 108) AS hora_inicio, CONVERT(varchar(5), t.hora_fin, 108) AS hora_fin,
         CASE WHEN EXISTS (SELECT 1 FROM DATA_ACTIVOS a WHERE a.id = t.id_usuario AND a.categoria = 'VEHICULO' AND LTRIM(RTRIM(ISNULL(a.identificacion, ''))) = t.usuario) THEN 1 ELSE 0 END AS vehiculo
       FROM DATA_CRONOGRAMA t WHERE t.grupo_id IN (${lote.map((_, j) => `@g${j}`).join(', ')}) AND ISNULL(t.estado, '') <> 'Anulado' ORDER BY t.fecha, t.id`,
      lote.map((grupo, j) => [`g${j}`, sql.VarChar(36), grupo]), newRequest?.());
    for (const tarea of tareas) mapa.set(tarea.grupo_id, [...(mapa.get(tarea.grupo_id) || []), tarea]);
  }
  return mapa;
};

const describirProgramacion = (tareas = []) => {
  const unicos = (lista) => [...new Map(lista.map(tarea => [`${tarea.id_usuario}|${tarea.usuario}`, { id: tarea.id_usuario, nombre: tarea.usuario }])).values()];
  const fechas = [...new Set(tareas.map(tarea => tarea.fecha))];
  const conHora = tareas.find(tarea => tarea.hora_inicio);
  return {
    fechas, desde: fechas[0] || null, hasta: fechas.at(-1) || null, personas: unicos(tareas.filter(tarea => !tarea.vehiculo)), vehiculos: unicos(tareas.filter(tarea => tarea.vehiculo)),
    horaInicio: conHora?.hora_inicio || null, horaFin: conHora?.hora_fin || null,
  };
};

const mapOrden = (row, tareas) => ({
  id: row.id, area: row.area, estado: row.estado, codigo: row.codigo, negociacionId: row.negociacion_id, negociacion: row.negociacion, embudoId: row.embudo_id, cotizacionId: row.cotizacion_id, cotizacion: row.cotizacion,
  clienteCodigo: row.cliente_codigo, plantaCodigo: row.planta_codigo, planta: String(row.planta || '').trim() || null, cliente: row.cliente, servicio: row.servicio, lugar: row.lugar, fechaSolicitada: row.fecha_solicitada, nota: row.nota,
  confirmadaPor: row.confirmada_por, confirmadaEn: iso(row.confirmada_en), concluidaEn: iso(row.concluida_en), motivo: row.motivo, version: row.version, creadoEn: iso(row.creado_en), programacion: describirProgramacion(tareas),
});

/** Salidas de un área: las que están por confirmar y las que caen en el período. */
const listar = async ({ area, desde, hasta, q }) => {
  const filtro = q ? 'AND (o.cliente LIKE @q OR o.codigo LIKE @q OR o.servicio LIKE @q OR o.planta_codigo LIKE @q)' : '';
  const params = [['area', sql.VarChar(3), area], ['desde', sql.Date, desde], ['hasta', sql.Date, hasta], ...(q ? [['q', sql.NVarChar(200), `%${q.replace(/[\\%_[]/g, '')}%`]] : [])];
  const rows = await run(
    `SELECT TOP (500) ${ORDEN} FROM ${DESDE}
     WHERE o.area = @area AND o.estado <> 'ANULADA' ${filtro} AND (o.estado = 'PREORDEN'
       OR EXISTS (SELECT 1 FROM DATA_CRONOGRAMA t WHERE t.grupo_id = o.grupo_id AND ISNULL(t.estado, '') <> 'Anulado' AND t.fecha BETWEEN @desde AND @hasta)
       OR (o.estado = 'CONFIRMADA' AND NOT EXISTS (SELECT 1 FROM DATA_CRONOGRAMA t WHERE t.grupo_id = o.grupo_id AND ISNULL(t.estado, '') <> 'Anulado')))
     ORDER BY o.id DESC`, params);
  const programacion = await leerProgramacion(rows.map(row => row.grupo_id));
  return rows.map(row => mapOrden(row, programacion.get(row.grupo_id)));
};

/** Balanzas que los técnicos ya subieron desde ServiceMET con el código de la orden. */
const leerEjecutadas = async (codigo) => {
  if (!codigo) return [];
  const tablas = await run(
    `SELECT t.name AS tabla, MAX(CASE WHEN c.name IN ('seca', 'otst') THEN c.name END) AS columna, MAX(CASE WHEN c.name = 'cod_metrica' THEN 1 ELSE 0 END) AS equipo, MAX(CASE WHEN c.name = 'estado_servicio_csv' THEN 1 ELSE 0 END) AS anula
     FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id WHERE t.name LIKE 'DATA[_]SERVICIOS[_]DATOS[_]%' AND t.name NOT LIKE '%backup%' AND t.name NOT LIKE '%antiguo%' GROUP BY t.name`);
  const partes = tablas.filter(item => item.columna && item.equipo).map(item => `SELECT LTRIM(RTRIM(CAST(cod_metrica AS NVARCHAR(60)))) COLLATE DATABASE_DEFAULT AS cod FROM dbo.[${item.tabla}] WHERE [${item.columna}] = @codigo ${item.anula ? "AND ISNULL(estado_servicio_csv, '') <> 'ANULADO'" : ''}`);
  if (!partes.length) return [];
  return (await run(`SELECT DISTINCT cod FROM (${partes.join(' UNION ALL ')}) x WHERE cod <> ''`, [['codigo', sql.NVarChar(40), codigo]])).map(row => row.cod);
};

const getOrden = async (id) => {
  const [row] = await run(`SELECT ${ORDEN} FROM ${DESDE} WHERE o.id = @id`, [['id', sql.Int, id]]);
  if (!row) throw httpError(404, 'La orden no existe.');
  const [equipos, historial, programacion, ejecutadas] = await Promise.all([
    run('SELECT id, cod_metrica, descripcion, servicio FROM dbo.CRM_ORDEN_EQUIPOS WHERE orden_id = @id ORDER BY id', [['id', sql.Int, id]]),
    run('SELECT TOP (100) id, detalle, usuario, nombre, registrado_en FROM dbo.CRM_ORDEN_HISTORIAL WHERE orden_id = @id ORDER BY id DESC', [['id', sql.Int, id]]),
    leerProgramacion([row.grupo_id]),
    leerEjecutadas(row.codigo),
  ]);
  return {
    ...mapOrden(row, programacion.get(row.grupo_id)),
    equipos: equipos.map(item => ({ codMetrica: item.cod_metrica, descripcion: item.descripcion, servicio: item.servicio, ejecutado: ejecutadas.includes(item.cod_metrica) })),
    // Subidas que no estaban en la orden: Comercial tiene que saberlo antes de facturar.
    demas: ejecutadas.filter(codigo => !equipos.some(item => item.cod_metrica === codigo)),
    historial: historial.map(item => ({ id: item.id, detalle: item.detalle, usuario: item.nombre || item.usuario, fecha: iso(item.registrado_en) })),
  };
};

const deNegociacion = async (negociacionId) => {
  const rows = await run(`SELECT ${ORDEN} FROM ${DESDE} WHERE o.negociacion_id = @id ORDER BY o.id DESC`, [['id', sql.Int, negociacionId]]);
  const programacion = await leerProgramacion(rows.map(row => row.grupo_id));
  return rows.map(row => mapOrden(row, programacion.get(row.grupo_id)));
};

// ─── Personal y cupo ───────────────────────────────────────────────────────

const RECURSO = `REPLACE(LTRIM(RTRIM(ISNULL(nombre1, 'SIN_NOMBRE'))), ' ', '_') + '_' + REPLACE(LTRIM(RTRIM(ISNULL(apellido1, 'SIN_APELLIDO'))), ' ', '_')`;

/** Personal del área y vehículos con reserva en el Cronograma. */
const leerRecursos = async (area, newRequest = null) => {
  const personas = (await run(`SELECT id, ${RECURSO} AS recurso, LTRIM(RTRIM(CONCAT(nombre1, ' ', apellido1))) AS nombre, area, cargo FROM DATA_USERS WHERE estado = 'ACTIVO' ORDER BY nombre1, apellido1`, [], newRequest?.()))
    .map(row => ({ id: row.id, recurso: row.recurso, nombre: row.nombre, area: row.area, tecnico: normalizeArea(row.cargo).startsWith('tecnico'), propia: normalizeArea(row.area) === cotizaciones.AREA_DATAMET[area] }));
  const vehiculos = (await run(`SELECT id, LTRIM(RTRIM(identificacion)) AS nombre, REPLACE(LTRIM(RTRIM(identificacion)), ' ', '_') AS recurso FROM DATA_ACTIVOS WHERE categoria = 'VEHICULO' AND estado = 'ACTIVO' AND acceso_cron = 1 ORDER BY identificacion`, [], newRequest?.()));
  return { personas, vehiculos };
};

/** Cupo de un área en cada día: cuenta cualquier tarea, también permisos y vacaciones. */
const disponibilidad = async ({ area, desde, hasta, sinOrden = null }) => {
  const { personas } = await leerRecursos(area);
  const suyas = personas.filter(persona => persona.propia);
  // Cuentan los técnicos; si el área no tiene ninguno con ese cargo, todo su personal.
  const cuentan = suyas.some(persona => persona.tecnico) ? suyas.filter(persona => persona.tecnico) : suyas;
  const dias = dom.diasEntre(desde, hasta, true);
  const ocupadas = (await run(
    `SELECT DISTINCT CONVERT(varchar(10), fecha, 23) AS fecha, id_usuario, usuario FROM DATA_CRONOGRAMA WHERE fecha BETWEEN @desde AND @hasta AND ISNULL(estado, '') <> 'Anulado'
       AND ISNULL(grupo_id, '') <> ISNULL((SELECT grupo_id FROM dbo.CRM_ORDENES WHERE id = @orden), '-')`,
    [['desde', sql.Date, desde], ['hasta', sql.Date, hasta], ['orden', sql.Int, sinOrden]],
  )).filter(row => cuentan.some(persona => dom.esDe(persona, row))).map(row => ({ fecha: row.fecha, usuarioId: row.id_usuario }));
  return { area, nombre: cotizacionDom.AREAS[area], dias: dom.cupoPorDia(dias, cuentan, ocupadas) };
};

// ─── Cambios ───────────────────────────────────────────────────────────────

const anotar = async (newRequest, orden, detalle, actor, aviso = null) => {
  await run('INSERT INTO dbo.CRM_ORDEN_HISTORIAL (orden_id, detalle, usuario, nombre) VALUES (@id, @detalle, @usuario, @nombre)',
    [['id', sql.Int, orden.id], ['detalle', sql.NVarChar(2000), detalle], ['usuario', sql.NVarChar(50), actor.usuario], ['nombre', sql.NVarChar(120), actor.nombre]], newRequest());
  if (orden.negociacion_id) {
    await registrarMovimiento(newRequest(), {
      negociacionId: orden.negociacion_id, tipo: 'ORDEN', detalle: `${cotizacionDom.AREAS[orden.area]}: ${detalle}`, actor, despues: aviso && { ...aviso, enlace: `${RUTA[orden.area]}/${orden.id}`, origen: `ORD${orden.id}` },
    });
  }
};

const guardarEquipos = async (newRequest, id, equipos) => {
  await run('DELETE FROM dbo.CRM_ORDEN_EQUIPOS WHERE orden_id = @id', [['id', sql.Int, id]], newRequest());
  for (const equipo of equipos) {
    await run('INSERT INTO dbo.CRM_ORDEN_EQUIPOS (orden_id, cod_metrica, descripcion, servicio) VALUES (@id, @cod, @descripcion, @servicio)',
      [['id', sql.Int, id], ['cod', sql.NVarChar(30), equipo.codMetrica || null], ['descripcion', sql.NVarChar(300), equipo.descripcion], ['servicio', sql.NVarChar(200), equipo.servicio]], newRequest());
  }
};

const insertar = async (newRequest, datos, actor) => {
  const [{ id }] = await run(
    `INSERT INTO dbo.CRM_ORDENES (area, estado, negociacion_id, cotizacion_id, cliente_codigo, planta_codigo, cliente, servicio, lugar, fecha_solicitada, nota, grupo_id, creado_por)
     OUTPUT INSERTED.id VALUES (@area, 'PREORDEN', @neg, @cot, @clienteCodigo, @planta, @cliente, @servicio, @lugar, @fecha, @nota, @grupo, @usuario)`,
    [
      ['area', sql.VarChar(3), datos.area], ['neg', sql.Int, datos.negociacionId ?? null], ['cot', sql.Int, datos.cotizacionId ?? null], ['clienteCodigo', sql.NVarChar(20), datos.clienteCodigo ?? null], ['planta', sql.NVarChar(20), datos.plantaCodigo ?? null],
      ['cliente', sql.NVarChar(255), datos.cliente], ['servicio', sql.NVarChar(300), datos.servicio], ['lugar', sql.VarChar(6), datos.lugar || 'PLANTA'], ['fecha', sql.Date, datos.fechaSolicitada ?? null], ['nota', sql.NVarChar(1000), datos.nota ?? null],
      ['grupo', sql.VarChar(36), crypto.randomUUID()], ['usuario', sql.NVarChar(50), actor.usuario],
    ], newRequest(),
  );
  return id;
};

/** Al aceptarse una cotización: una preorden por área. La llama cotizador.service dentro de su transacción. */
const crearDesdeCotizacion = async (newRequest, { cotizacion, negociacion, actor }) => {
  for (const area of cotizacionDom.areasDe(cotizacion.lineas)) {
    const lineas = cotizacion.lineas.filter(linea => linea.area === area);
    const cliente = cotizacion.cliente.nombre || negociacion.titulo;
    const id = await insertar(newRequest, {
      area, negociacionId: negociacion.id, cotizacionId: cotizacion.id, clienteCodigo: negociacion.cliente_codigo, plantaCodigo: negociacion.planta_codigo, cliente, servicio: dom.resumirServicio(lineas),
      fechaSolicitada: negociacion.fecha_prevista, nota: cotizacion.nota || null,
    }, actor);
    await guardarEquipos(newRequest, id, dom.equiposDeLineas(lineas));
    await anotar(newRequest, { id, area, negociacion_id: negociacion.id }, `Preorden creada desde ${cotizacion.codigo}.`, actor, { evento: 'PREORDEN', areas: [area], titulo: `Orden por confirmar: ${cliente}` });
  }
};

/** Cliente y planta de DataMET de una salida directa. */
const leerPlanta = async (newRequest, codigo) => {
  const [row] = await run(
    `SELECT TOP (1) p.codigo_planta, LTRIM(RTRIM(c.codigo_cliente)) AS cliente_codigo, ISNULL(NULLIF(LTRIM(RTRIM(c.razonsocial)), ''), c.cliente) AS cliente
     FROM DATA_PLANTAS p LEFT JOIN DATA_CLIENTES c ON c.codigo_cliente = LEFT(p.codigo_planta, CHARINDEX('-', p.codigo_planta + '-') - 1) WHERE p.codigo_planta = @codigo`,
    [['codigo', sql.NVarChar(20), codigo]], newRequest());
  if (!row) throw httpError(400, `La planta ${codigo} no está en DataMET.`);
  return row;
};

/** Salida que registra el área sin cotización. Queda por confirmar; se programa en el paso siguiente. */
const crear = async (datos, user) => {
  const id = await withTransaction(async (newRequest) => {
    const planta = await leerPlanta(newRequest, datos.plantaCodigo);
    const actor = await actorDe(user, newRequest());
    const nueva = await insertar(newRequest, { ...datos, clienteCodigo: planta.cliente_codigo, cliente: planta.cliente || `Planta ${datos.plantaCodigo}` }, actor);
    await guardarEquipos(newRequest, nueva, datos.equipos);
    await anotar(newRequest, { id: nueva, area: datos.area, negociacion_id: null }, 'Salida registrada por el área.', actor);
    return nueva;
  });
  return getOrden(id);
};

const reservar = async (newRequest, id, version, estados, mensaje) => {
  const [row] = await run('SELECT o.*, c.letra, c.secuencia, c.gestion, c.codigo AS cotizacion FROM dbo.CRM_ORDENES o WITH (UPDLOCK, HOLDLOCK) LEFT JOIN dbo.CRM_COTIZACIONES c ON c.id = o.cotizacion_id WHERE o.id = @id', [['id', sql.Int, id]], newRequest());
  if (!row) throw httpError(404, 'La orden no existe.');
  if (row.version !== version) throw httpError(409, 'Otra persona cambió esta orden mientras la tenías abierta. Recarga para ver sus cambios.');
  if (!estados.includes(row.estado)) throw httpError(409, mensaje);
  return row;
};

/**
 * Código de la orden. Si la cotización es de la misma letra usa su número, como
 * hoy (0726-C01-26 → 0726-11-C01-26); si no, o si ya se usó, toma el que sigue.
 */
const tomarCodigo = async (newRequest, orden, planta) => {
  const letra = LETRA[orden.area];
  const armar = (secuencia, gestion) => cotizacionDom.codigoOrden({ planta, letra, secuencia, gestion });
  if (orden.letra === letra) {
    const codigo = armar(orden.secuencia, orden.gestion);
    const [usado] = await run('SELECT TOP (1) 1 AS si FROM dbo.CRM_ORDENES WHERE codigo = @c UNION ALL SELECT TOP (1) 1 FROM DATA_CRONOGRAMA WHERE cotizacion = @c', [['c', sql.VarChar(30), codigo]], newRequest());
    if (!usado) return codigo;
  }
  const gestion = cotizaciones.gestionActual();
  return armar(await cotizaciones.tomarSecuencia(newRequest, { cliente: planta.slice(0, 4), letra, gestion }), gestion);
};

const anularTareas = async (newRequest, grupo, user) => {
  const tareas = (await leerProgramacion([grupo], newRequest)).get(grupo) || [];
  await guardarAsignacionesEn(tareas.map(tarea => ({ date: tarea.fecha, resource: tarea.usuario.replace(/ /g, '_'), payload: { rowId: tarea.id, tipo_tarea: '' } })), newRequest, user);
};

/** Confirma la preorden, o reprograma una ya confirmada: rehace sus tareas en el Cronograma. */
const programar = async (id, { version, ...datos }, user) => {
  await withTransaction(async (newRequest) => {
    const orden = await reservar(newRequest, id, version, ['PREORDEN', 'CONFIRMADA'], 'La orden ya no se puede programar.');
    const planta = await leerPlanta(newRequest, datos.plantaCodigo);
    if (!/^\d{4}-\d{2,3}$/.test(datos.plantaCodigo)) throw httpError(400, 'El código de la planta no tiene el formato de DataMET (0726-11).');
    if (orden.codigo && orden.planta_codigo !== datos.plantaCodigo) throw httpError(409, 'La orden ya tiene su código con esa planta: para cambiarla, anúlala y crea otra.');
    const actor = await actorDe(user, newRequest());
    const { personas, vehiculos } = await leerRecursos(orden.area, newRequest);
    const elegidas = datos.personas.map((personaId) => {
      const persona = personas.find(item => item.id === personaId);
      if (!persona) throw httpError(400, 'Una de las personas ya no está activa en DataMET.');
      return persona;
    });
    const vehiculo = datos.vehiculoId ? vehiculos.find(item => item.id === datos.vehiculoId) : null;
    if (datos.vehiculoId && !vehiculo) throw httpError(400, 'Ese vehículo no se puede reservar en el Cronograma.');
    const dias = dom.diasEntre(datos.desde, datos.hasta, datos.finDeSemana);
    if (dias.length * (elegidas.length + 1) > 300) throw httpError(400, 'Son demasiadas tareas para una sola salida: divídela.');

    const codigo = orden.codigo || await tomarCodigo(newRequest, orden, datos.plantaCodigo);
    if (orden.estado === 'CONFIRMADA') await anularTareas(newRequest, orden.grupo_id, user);
    const tarea = {
      tipo_tarea: 'Servicio', cotizacion: codigo, descripcion: orden.servicio.slice(0, 200), cliente: (planta.cliente || orden.cliente).slice(0, 200), cod_cliente: planta.cliente_codigo || '', planta: datos.plantaCodigo,
      colorAM: COLOR[orden.area], estadoAM: 'Pendiente', horaInicio: datos.horaInicio || '', horaFin: datos.horaFin || '', grupo_id: orden.grupo_id, creado_en: ORIGEN,
    };
    await guardarAsignacionesEn(dias.flatMap(date => [...elegidas, ...(vehiculo ? [vehiculo] : [])].map(recurso => ({ date, resource: recurso.recurso, payload: tarea }))), newRequest, user);
    await guardarEquipos(newRequest, id, datos.equipos);
    await run(
      `UPDATE dbo.CRM_ORDENES SET estado = 'CONFIRMADA', codigo = @codigo, planta_codigo = @planta, cliente_codigo = @cliente, lugar = @lugar, nota = @nota,
         confirmada_por = ISNULL(confirmada_por, @por), confirmada_en = ISNULL(confirmada_en, SYSUTCDATETIME()), version = version + 1 WHERE id = @id`,
      [['id', sql.Int, id], ['codigo', sql.VarChar(30), codigo], ['planta', sql.NVarChar(20), datos.plantaCodigo], ['cliente', sql.NVarChar(20), planta.cliente_codigo], ['lugar', sql.VarChar(6), datos.lugar], ['nota', sql.NVarChar(1000), datos.nota], ['por', sql.NVarChar(120), actor.nombre || actor.usuario]], newRequest());
    const f = (texto) => texto.split('-').reverse().join('/');
    const cuando = dias.length === 1 ? f(dias[0]) : `${f(dias[0])} al ${f(dias.at(-1))}`;
    await anotar(newRequest, orden, `${orden.codigo ? 'Reprogramó' : 'Confirmó'} ${codigo}: ${cuando}, con ${elegidas.map(persona => persona.nombre).join(', ')}${vehiculo ? ` y ${vehiculo.nombre}` : ''}.`, actor,
      { evento: 'ORDEN', areas: [orden.area], tecnicos: elegidas.map(persona => persona.id), titulo: `${orden.codigo ? 'Reprogramado' : 'Programado'} ${codigo}: ${cuando}`, cierra: 'PREORDEN' });
  });
  alertas.avisar();
  return getOrden(id);
};

const concluir = async (id, { version }, user) => {
  await withTransaction(async (newRequest) => {
    const orden = await reservar(newRequest, id, version, ['CONFIRMADA'], 'Solo se concluye una orden confirmada.');
    const actor = await actorDe(user, newRequest());
    await run("UPDATE dbo.CRM_ORDENES SET estado = 'CONCLUIDA', concluida_en = SYSUTCDATETIME(), version = version + 1 WHERE id = @id", [['id', sql.Int, id]], newRequest());
    await run(
      `UPDATE DATA_CRONOGRAMA SET estado = 'Completado', actualizado_por = @usuario, fecha_modificacion = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SA Western Standard Time' AS DATE), hora_modificacion = CAST(SYSDATETIMEOFFSET() AT TIME ZONE 'SA Western Standard Time' AS TIME)
       WHERE grupo_id = @grupo AND ISNULL(estado, '') <> 'Anulado'`, [['grupo', sql.VarChar(36), orden.grupo_id], ['usuario', sql.NVarChar(50), actor.usuario]], newRequest());
    await anotar(newRequest, orden, `Concluyó ${orden.codigo}.`, actor, { evento: 'CONCLUIDA', areas: [orden.area], titulo: `Servicio concluido: ${orden.codigo}` });
  });
  alertas.avisar();
  return getOrden(id);
};

const anular = async (id, { version, motivo }, user) => {
  await withTransaction(async (newRequest) => {
    const orden = await reservar(newRequest, id, version, ['PREORDEN', 'CONFIRMADA'], 'La orden ya no se puede anular.');
    const actor = await actorDe(user, newRequest());
    await anularTareas(newRequest, orden.grupo_id, user);
    await run("UPDATE dbo.CRM_ORDENES SET estado = 'ANULADA', motivo = @motivo, version = version + 1 WHERE id = @id", [['id', sql.Int, id], ['motivo', sql.NVarChar(300), motivo]], newRequest());
    await anotar(newRequest, orden, `Anuló la orden${orden.codigo ? ` ${orden.codigo}` : ''}. ${motivo}`, actor, { evento: null, cierra: 'PREORDEN' });
  });
  alertas.avisar();
  return getOrden(id);
};

/** Al anular la negociación: cierra las preórdenes, y no deja salidas programadas sueltas en el Cronograma. */
const cerrarDeNegociacion = async (newRequest, negociacionId, motivo, actor) => {
  const abiertas = await run("SELECT * FROM dbo.CRM_ORDENES WITH (UPDLOCK, HOLDLOCK) WHERE negociacion_id = @id AND estado IN ('PREORDEN', 'CONFIRMADA')", [['id', sql.Int, negociacionId]], newRequest());
  const programadas = abiertas.filter(orden => orden.estado === 'CONFIRMADA').map(orden => `${orden.codigo} (${cotizacionDom.AREAS[orden.area]})`);
  if (programadas.length) throw httpError(409, `Tiene salidas programadas: ${programadas.join(' y ')}. El área debe anularlas o concluirlas primero en sus salidas de servicio.`);
  for (const orden of abiertas) {
    await run("UPDATE dbo.CRM_ORDENES SET estado = 'ANULADA', motivo = @motivo, version = version + 1 WHERE id = @id", [['id', sql.Int, orden.id], ['motivo', sql.NVarChar(300), motivo]], newRequest());
    await anotar(newRequest, orden, 'Orden anulada junto con la negociación.', actor, { evento: null, cierra: 'PREORDEN' });
  }
};

module.exports = { anular, cerrarDeNegociacion, concluir, crear, crearDesdeCotizacion, deNegociacion, disponibilidad, getOrden, leerRecursos, listar, programar };

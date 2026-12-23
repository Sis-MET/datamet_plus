/**
 * Alertas (migración 046): el motor que las crea, la bandeja de cada persona y
 * las reglas. El motor lee los movimientos nuevos desde donde quedó y revisa las
 * negociaciones detenidas y las fechas previstas. Corre cada minuto y después
 * de cada cambio; un bloqueo en la base impide que dos corran a la vez.
 */
const { httpError } = require('./negociaciones.domain');
const { actorDe, run: consultar, sql, withTransaction } = require('./negociaciones.db');
const dom = require('./alertas.domain');

const DIAS_NOVEDADES = 30;
const MOVIMIENTOS_POR_VEZ = 500;

const run = async (...args) => {
  try {
    return await consultar(...args);
  } catch (error) {
    if (/Invalid object name '(dbo\.)?APP_ALERTAS/i.test(error?.message || '')) throw httpError(503, 'Falta aplicar la migración 046 (pnpm migrate en backend): todavía no hay alertas.');
    throw error;
  }
};

const mapRegla = (row) => ({
  id: row.id, nombre: row.nombre, evento: row.evento, embudoId: row.embudo_id ?? null, etapaId: row.etapa_id ?? null, dias: row.dias ?? null,
  destinatarios: dom.leerDestinatarios(row.destinatarios), clase: row.clase, activo: Boolean(row.activo), version: row.version,
});

const REGLA_SELECT = 'SELECT id, nombre, evento, embudo_id, etapa_id, dias, destinatarios, clase, activo, version FROM dbo.APP_ALERTAS_REGLAS';
const leerPersonal = (request) => run("SELECT id, usuario, area, cargo FROM DATA_USERS WHERE estado = 'ACTIVO'", [], request);

const FICHA = `n.id, n.embudo_id, n.etapa_id, n.titulo, n.responsable_id, CONVERT(varchar(10), n.fecha_prevista, 23) AS fecha_prevista,
  ISNULL((SELECT TOP (1) ISNULL(NULLIF(LTRIM(RTRIM(dc.razonsocial)), ''), dc.cliente) FROM DATA_CLIENTES dc WHERE dc.codigo_cliente = n.cliente_codigo), n.empresa) AS empresa,
  b.nombre AS embudo, e.nombre AS etapa`;
const FICHA_DESDE = 'dbo.CRM_NEGOCIACIONES n JOIN dbo.CRM_ETAPAS e ON e.id = n.etapa_id JOIN dbo.CRM_EMBUDOS b ON b.id = n.embudo_id';
const mapFicha = (row) => ({
  id: row.id, embudoId: row.embudo_id, etapaId: row.etapa_id, titulo: row.titulo, responsableId: row.responsable_id, fechaPrevista: row.fecha_prevista, empresa: row.empresa, embudo: row.embudo, etapa: row.etapa,
});

const CONDICION_DETENIDA = `n.anulada_en IS NULL AND e.resultado = 'ABIERTA' AND e.dias_aviso IS NOT NULL AND n.etapa_desde <= DATEADD(day, -e.dias_aviso, SYSUTCDATETIME())`;
// Hoy en Bolivia (UTC-4), sin depender de la zona del servidor.
const HOY = 'CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date)';

const guardarAlerta = (newRequest, usuarioId, alerta) => run(
  `INSERT INTO dbo.APP_ALERTAS (regla_id, usuario_id, clase, titulo, detalle, enlace, negociacion_id, cantidad, clave)
   SELECT @reglaId, @usuarioId, @clase, @titulo, @detalle, @enlace, @negociacionId, @cantidad, @clave
   WHERE NOT EXISTS (SELECT 1 FROM dbo.APP_ALERTAS WHERE usuario_id = @usuarioId AND clave = @clave)`,
  parametros(usuarioId, alerta), newRequest(),
);

const parametros = (usuarioId, alerta) => [
  ['reglaId', sql.Int, alerta.reglaId], ['usuarioId', sql.Int, usuarioId], ['clase', sql.VarChar(6), alerta.clase], ['titulo', sql.NVarChar(200), alerta.titulo],
  ['detalle', sql.NVarChar(500), alerta.detalle], ['enlace', sql.NVarChar(200), alerta.enlace], ['negociacionId', sql.Int, alerta.negociacionId], ['cantidad', sql.Int, alerta.cantidad ?? null],
  ['clave', sql.VarChar(120), alerta.clave],
];

const revisarMovimientos = async (newRequest, reglas, personal) => {
  const [cursor] = await run('SELECT movimiento FROM dbo.APP_ALERTAS_CURSOR WITH (UPDLOCK, HOLDLOCK) WHERE id = 1', [], newRequest());
  const movimientos = await run(
    `SELECT TOP (${MOVIMIENTOS_POR_VEZ}) m.id AS movimiento, m.tipo, m.despues, m.usuario, m.nombre, m.etapa_despues, e.embudo_id AS embudo_del_movimiento, ${FICHA}
     FROM dbo.CRM_MOVIMIENTOS m JOIN dbo.CRM_NEGOCIACIONES n ON n.id = m.negociacion_id
     JOIN dbo.CRM_ETAPAS e ON e.id = ISNULL(m.etapa_despues, n.etapa_id) JOIN dbo.CRM_EMBUDOS b ON b.id = e.embudo_id
     WHERE m.id > @desde ORDER BY m.id`,
    [['desde', sql.BigInt, cursor.movimiento]], newRequest(),
  );
  let creadas = 0;
  for (const mov of movimientos) {
    const ficha = { ...mapFicha(mov), embudoId: mov.embudo_del_movimiento, etapaId: mov.etapa_despues ?? mov.etapa_id };
    const aviso = ['COTIZACION', 'ORDEN'].includes(mov.tipo) ? dom.leerDatos(mov) : null;
    for (const evento of dom.eventosDe(mov)) {
      for (const regla of reglas.filter(item => item.evento === evento && dom.alcanza(item, ficha))) {
        for (const usuarioId of dom.destinatariosDe(regla, { ...ficha, ...aviso }, personal)) {
          // A nadie se le avisa lo que hizo él mismo.
          if (personal.find(persona => persona.id === usuarioId)?.usuario === mov.usuario) continue;
          await guardarAlerta(newRequest, usuarioId, aviso ? dom.alertaDeAviso(regla, evento, ficha, aviso, mov.movimiento) : dom.alertaDeFicha(regla, evento, ficha, mov.movimiento));
          creadas += 1;
        }
      }
    }
    // Una revisión respondida o una orden confirmada resuelven lo que estaba por hacer.
    if (aviso?.cierra) {
      await run(`UPDATE dbo.APP_ALERTAS SET resuelta_en = SYSUTCDATETIME(), resuelta_por = 'sistema' WHERE negociacion_id = @id AND resuelta_en IS NULL AND clave LIKE @clave`,
        [['id', sql.Int, mov.id], ['clave', sql.VarChar(120), `%:${aviso.cierra}:${aviso.origen}:%`]], newRequest());
    }
    // Al avanzar o anularse, el aviso de su fecha ya no corresponde.
    if (['ETAPA', 'ANULACION'].includes(mov.tipo)) {
      await run(`UPDATE dbo.APP_ALERTAS SET resuelta_en = SYSUTCDATETIME(), resuelta_por = 'sistema' WHERE negociacion_id = @id AND resuelta_en IS NULL AND clave LIKE '%:FECHA:%'`, [['id', sql.Int, mov.id]], newRequest());
    }
  }
  if (movimientos.length) {
    await run('UPDATE dbo.APP_ALERTAS_CURSOR SET movimiento = @hasta WHERE id = 1', [['hasta', sql.BigInt, movimientos.at(-1).movimiento]], newRequest());
  }
  return { creadas, quedan: movimientos.length === MOVIMIENTOS_POR_VEZ };
};

const revisarDetenidas = async (newRequest, reglas, personal) => {
  const suyas = reglas.filter(regla => regla.evento === 'DETENIDA');
  const fichas = suyas.length ? (await run(`SELECT ${FICHA} FROM ${FICHA_DESDE} WHERE ${CONDICION_DETENIDA}`, [], newRequest())).map(mapFicha) : [];
  for (const regla of suyas) {
    const porPersona = new Map();
    for (const ficha of fichas.filter(item => dom.alcanza(regla, item))) {
      for (const usuarioId of dom.destinatariosDe(regla, ficha, personal)) porPersona.set(usuarioId, [...(porPersona.get(usuarioId) || []), ficha]);
    }
    for (const [usuarioId, lista] of porPersona) {
      const alerta = dom.resumenDetenidas(regla, lista);
      // Vuelve a avisar solo si hay más que la última vez.
      await run(
        `UPDATE dbo.APP_ALERTAS SET titulo = @titulo, detalle = @detalle, enlace = @enlace, clase = @clase,
           creada_en = CASE WHEN @cantidad > cantidad THEN SYSUTCDATETIME() ELSE creada_en END, vista_en = CASE WHEN @cantidad > cantidad THEN NULL ELSE vista_en END,
           resuelta_en = CASE WHEN @cantidad > cantidad OR resuelta_por = 'sistema' THEN NULL ELSE resuelta_en END, resuelta_por = CASE WHEN @cantidad > cantidad OR resuelta_por = 'sistema' THEN NULL ELSE resuelta_por END,
           cantidad = @cantidad
         WHERE usuario_id = @usuarioId AND clave = @clave AND (cantidad <> @cantidad OR ISNULL(detalle, '') <> ISNULL(@detalle, '') OR resuelta_por = 'sistema')`,
        parametros(usuarioId, alerta), newRequest(),
      );
      await guardarAlerta(newRequest, usuarioId, alerta);
    }
    const siguen = [...porPersona.keys()];
    await run(
      `UPDATE dbo.APP_ALERTAS SET resuelta_en = SYSUTCDATETIME(), resuelta_por = 'sistema', cantidad = 0
       WHERE clave = @clave AND cantidad > 0 ${siguen.length ? `AND usuario_id NOT IN (${siguen.map(Number).join(', ')})` : ''}`,
      [['clave', sql.VarChar(120), `${regla.id}:DETENIDA`]], newRequest(),
    );
  }
};

const revisarFechas = async (newRequest, reglas, personal) => {
  for (const regla of reglas.filter(item => item.evento === 'FECHA')) {
    const fichas = await run(
      `SELECT ${FICHA} FROM ${FICHA_DESDE} WHERE n.anulada_en IS NULL AND e.resultado = 'ABIERTA' AND n.fecha_prevista BETWEEN ${HOY} AND DATEADD(day, @dias, ${HOY})`,
      [['dias', sql.Int, regla.dias ?? 0]], newRequest(),
    );
    for (const ficha of fichas.map(mapFicha).filter(item => dom.alcanza(regla, item))) {
      for (const usuarioId of dom.destinatariosDe(regla, ficha, personal)) await guardarAlerta(newRequest, usuarioId, dom.alertaDeFicha(regla, 'FECHA', ficha, ficha.fechaPrevista));
    }
  }
};

const ejecutar = async () => {
  let creadas = 0;
  for (let vuelta = 0; vuelta < 40; vuelta += 1) {
    const parte = await withTransaction(async (newRequest) => {
      const [{ turno }] = await run(`DECLARE @r INT; EXEC @r = sp_getapplock @Resource = 'APP_ALERTAS', @LockMode = 'Exclusive', @LockOwner = 'Transaction', @LockTimeout = 0; SELECT @r AS turno`, [], newRequest());
      if (turno < 0) return { creadas: 0, quedan: false };
      const reglas = (await run(`${REGLA_SELECT} WHERE activo = 1`, [], newRequest())).map(mapRegla);
      const personal = await leerPersonal(newRequest());
      const resultado = await revisarMovimientos(newRequest, reglas, personal);
      if (!resultado.quedan) {
        await revisarDetenidas(newRequest, reglas, personal);
        await revisarFechas(newRequest, reglas, personal);
      }
      return resultado;
    });
    creadas += parte.creadas;
    if (!parte.quedan) break;
  }
  return { creadas };
};

let enCurso = null;
let siguiente = null;

/**
 * Crea las alertas que falten. Si ya se están revisando, revisa otra vez al
 * terminar: lo que llegó mientras tanto no espera al próximo minuto.
 */
const procesar = () => {
  if (!enCurso) {
    enCurso = ejecutar().finally(() => { enCurso = null; });
    return enCurso;
  }
  siguiente ??= enCurso.catch(() => {}).then(() => { siguiente = null; return procesar(); });
  return siguiente;
};

/** Después de un cambio: sin esperar y sin que un fallo afecte a lo que se guardó. */
const avisar = () => {
  procesar().catch((error) => { if (error.statusCode !== 503) console.warn(`Alertas: ${error.message}`); });
};

// ─── Bandeja ───────────────────────────────────────────────────────────────

const VIGENTE = `((clase = 'HACER' AND resuelta_en IS NULL) OR (clase = 'SABER' AND resuelta_en IS NULL AND creada_en >= DATEADD(day, -${DIAS_NOVEDADES}, SYSUTCDATETIME())))`;

const bandeja = async (user) => {
  const rows = await run(
    `SELECT TOP (100) id, clase, titulo, detalle, enlace, creada_en, vista_en FROM dbo.APP_ALERTAS WHERE usuario_id = @usuarioId AND ${VIGENTE}
     ORDER BY CASE WHEN clase = 'HACER' THEN 0 ELSE 1 END, creada_en DESC, id DESC`,
    [['usuarioId', sql.Int, Number(user.id)]],
  );
  const items = rows.map(row => ({ id: Number(row.id), clase: row.clase, titulo: row.titulo, detalle: row.detalle, enlace: row.enlace, creadaEn: row.creada_en.toISOString(), vista: Boolean(row.vista_en) }));
  return { items, porHacer: items.filter(item => item.clase === 'HACER').length, sinVer: items.filter(item => !item.vista).length };
};

const cambiar = async (user, id, asignacion, donde = '') => {
  const usuario = String(user.usuario || '').slice(0, 50);
  await run(`UPDATE dbo.APP_ALERTAS SET ${asignacion} WHERE usuario_id = @usuarioId ${id ? 'AND id = @id' : ''} ${donde}`,
    [['usuarioId', sql.Int, Number(user.id)], ['usuario', sql.NVarChar(50), usuario], ...(id ? [['id', sql.BigInt, id]] : [])]);
  return bandeja(user);
};

const marcarVista = (user, id = null) => cambiar(user, id, 'vista_en = SYSUTCDATETIME()', 'AND vista_en IS NULL');
const resolver = (user, id) => cambiar(user, id, 'vista_en = ISNULL(vista_en, SYSUTCDATETIME()), resuelta_en = SYSUTCDATETIME(), resuelta_por = @usuario', 'AND resuelta_en IS NULL');

// ─── Reglas ────────────────────────────────────────────────────────────────

const listarReglas = async () => (await run(`${REGLA_SELECT} ORDER BY id`)).map(mapRegla);

const parametrosRegla = (datos, usuario) => [
  ['nombre', sql.NVarChar(120), datos.nombre], ['evento', sql.VarChar(20), datos.evento], ['embudoId', sql.Int, datos.embudoId], ['etapaId', sql.Int, datos.etapaId],
  ['dias', sql.Int, datos.evento === 'FECHA' ? datos.dias ?? 0 : null], ['destinatarios', sql.NVarChar(2000), JSON.stringify(datos.destinatarios)], ['clase', sql.VarChar(6), datos.clase],
  ['activo', sql.Bit, datos.activo], ['usuario', sql.NVarChar(50), usuario],
];

const guardarRegla = async (id, datos, user) => {
  await withTransaction(async (newRequest) => {
    if (datos.etapaId) {
      const [etapa] = await run('SELECT embudo_id FROM dbo.CRM_ETAPAS WHERE id = @id', [['id', sql.Int, datos.etapaId]], newRequest());
      if (!etapa || (datos.embudoId && etapa.embudo_id !== datos.embudoId)) throw httpError(400, 'Esa etapa no es del embudo elegido.');
    }
    const { usuario } = await actorDe(user, newRequest());
    if (!id) {
      await run(`INSERT INTO dbo.APP_ALERTAS_REGLAS (nombre, evento, embudo_id, etapa_id, dias, destinatarios, clase, activo, creado_por)
        VALUES (@nombre, @evento, @embudoId, @etapaId, @dias, @destinatarios, @clase, @activo, @usuario)`, parametrosRegla(datos, usuario), newRequest());
      return;
    }
    const [actual] = await run('SELECT version FROM dbo.APP_ALERTAS_REGLAS WITH (UPDLOCK) WHERE id = @id', [['id', sql.Int, id]], newRequest());
    if (!actual) throw httpError(404, 'La regla no existe.');
    if (actual.version !== datos.version) throw httpError(409, 'Otra persona cambió esta regla. Recarga para ver sus cambios.');
    await run(`UPDATE dbo.APP_ALERTAS_REGLAS SET nombre = @nombre, evento = @evento, embudo_id = @embudoId, etapa_id = @etapaId, dias = @dias, destinatarios = @destinatarios,
        clase = @clase, activo = @activo, version = version + 1, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE id = @id`,
      [...parametrosRegla(datos, usuario), ['id', sql.Int, id]], newRequest());
    // Apagada, sus alertas pendientes dejan de corresponder.
    if (!datos.activo) await run(`UPDATE dbo.APP_ALERTAS SET resuelta_en = SYSUTCDATETIME(), resuelta_por = 'sistema', cantidad = 0 WHERE regla_id = @id AND resuelta_en IS NULL`, [['id', sql.Int, id]], newRequest());
  });
  avisar();
  return listarReglas();
};

/** Cuántas alertas habría dado la regla en los últimos 30 días (o daría hoy, si mira una situación). */
const simular = async (datos) => {
  const regla = { ...datos, id: 0 };
  const personal = await leerPersonal();
  const contar = (fichas) => {
    const personas = new Set();
    let alertas = 0;
    for (const ficha of fichas.filter(item => dom.alcanza(regla, item))) for (const id of dom.destinatariosDe(regla, ficha, personal)) { personas.add(id); alertas += 1; }
    return { alertas, personas: personas.size };
  };
  if (regla.evento === 'DETENIDA') {
    const { alertas, personas } = contar((await run(`SELECT ${FICHA} FROM ${FICHA_DESDE} WHERE ${CONDICION_DETENIDA}`)).map(mapFicha));
    return { periodo: 'hoy', alertas: personas, personas, fichas: alertas };
  }
  if (regla.evento === 'FECHA') {
    const fichas = await run(`SELECT ${FICHA} FROM ${FICHA_DESDE} WHERE n.anulada_en IS NULL AND e.resultado = 'ABIERTA' AND n.fecha_prevista BETWEEN ${HOY} AND DATEADD(day, @dias, ${HOY})`, [['dias', sql.Int, regla.dias ?? 0]]);
    return { periodo: 'hoy', ...contar(fichas.map(mapFicha)) };
  }
  const movimientos = await run(
    `SELECT m.tipo, m.despues, m.nombre, m.etapa_despues, n.responsable_id, e.embudo_id, e.id AS etapa_id FROM dbo.CRM_MOVIMIENTOS m
     JOIN dbo.CRM_NEGOCIACIONES n ON n.id = m.negociacion_id JOIN dbo.CRM_ETAPAS e ON e.id = ISNULL(m.etapa_despues, n.etapa_id)
     WHERE m.registrado_en >= DATEADD(day, -30, SYSUTCDATETIME())`);
  return { periodo: '30 días', ...contar(movimientos.filter(mov => dom.eventosDe(mov).includes(regla.evento)).map(mov => ({ ...dom.leerDatos(mov), embudoId: mov.embudo_id, etapaId: mov.etapa_id, responsableId: mov.responsable_id }))) };
};

module.exports = { avisar, bandeja, guardarRegla, listarReglas, marcarVista, procesar, resolver, simular };

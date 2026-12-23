/**
 * Negociaciones: el tablero, la ficha y sus movimientos (migración 044).
 * Una ficha puede pasar de cualquier etapa a cualquier otra, también de otro
 * embudo: lo único que puede frenarla es un dato que el área marcó como
 * obligatorio en la etapa de destino. Nada se borra: se anula con motivo, y
 * cada paso queda en CRM_MOVIMIENTOS.
 */
const alertas = require('./alertas.service');
const cotizaciones = require('./cotizador.service');
const ordenes = require('./ordenes.service');
const {
  CAMPOS_FICHA, CAMPOS_PEDIBLES, cambiosFicha, diasEnEtapa, estaDetenida, faltantes, httpError,
} = require('./negociaciones.domain');
const { actorDe, leerEmbudos, registrarMovimiento, run, sql, withTransaction } = require('./negociaciones.db');

const FICHAS_POR_ETAPA = 30;
// Una etapa de cierre muestra lo cerrado en estos días; lo anterior se busca.
const DIAS_CERRADAS = 30;

const COLUMNAS = `
  n.id, n.embudo_id, n.etapa_id, n.titulo, n.cliente_codigo, n.planta_codigo, n.empresa, n.contacto, n.telefono, n.correo,
  n.incluye_venta, n.incluye_cal, n.incluye_st, n.monto, n.moneda, n.cotizacion, n.orden_compra,
  CONVERT(varchar(10), n.fecha_prevista, 23) AS fecha_prevista, n.descripcion, n.responsable_id,
  ISNULL(NULLIF(LTRIM(RTRIM(CONCAT(u.nombre1, ' ', u.apellido1))), ''), n.responsable_nombre) AS responsable_nombre,
  n.etapa_desde, n.cerrada_en, n.motivo_perdida, n.anulada_en, n.anulada_motivo, n.bitrix_id, n.bitrix_prospecto_id, n.etapa_desde_exacta, n.editada, n.version,
  n.creado_por, n.creado_en, n.actualizado_por, n.actualizado_en, c.cliente_nombre`;

// DATA_CLIENTES no garantiza un código único: un duplicado no debe repetir la ficha.
const ORIGEN = `
  FROM dbo.CRM_NEGOCIACIONES n
  JOIN dbo.CRM_ETAPAS e ON e.id = n.etapa_id
  LEFT JOIN DATA_USERS u ON u.id = n.responsable_id
  OUTER APPLY (
    SELECT TOP (1) ISNULL(NULLIF(LTRIM(RTRIM(dc.razonsocial)), ''), dc.cliente) AS cliente_nombre
    FROM DATA_CLIENTES dc WHERE dc.codigo_cliente = n.cliente_codigo
  ) c`;

const DETENIDA = `(e.resultado = 'ABIERTA' AND e.dias_aviso IS NOT NULL AND n.etapa_desde <= DATEADD(day, -e.dias_aviso, SYSUTCDATETIME()))`;

const TEXTO_BUSCABLE = `(n.titulo + N' ' + ISNULL(n.empresa, N'') + N' ' + ISNULL(c.cliente_nombre, N'') + N' ' + ISNULL(n.cliente_codigo, N'')
  + N' ' + ISNULL(n.planta_codigo, N'') + N' ' + ISNULL(n.contacto, N'') + N' ' + ISNULL(n.cotizacion, N'') + N' ' + ISNULL(n.orden_compra, N'')
  + N' #' + CAST(n.id AS NVARCHAR(12)) + N' ' + ISNULL(CAST(ISNULL(n.bitrix_id, n.bitrix_prospecto_id) AS NVARCHAR(12)), N'')) COLLATE Latin1_General_CI_AI`;

const patronLike = (palabra) => `%${palabra.replace(/[\\%_[]/g, caracter => `\\${caracter}`)}%`;

/** Condición y parámetros comunes del tablero y de «Ver más». */
const filtrosSql = ({ q, responsable, detenidas }) => {
  const palabras = [...new Set(String(q || '').split(/\s+/).filter(Boolean))].slice(0, 5);
  const condiciones = [
    'n.anulada_en IS NULL',
    ...palabras.map((_, i) => `${TEXTO_BUSCABLE} LIKE @q${i} ESCAPE '\\'`),
    ...(responsable ? ['n.responsable_id = @responsable'] : []),
    ...(detenidas ? [DETENIDA] : []),
    // Al buscar aparecen todas; si no, de lo cerrado solo lo reciente.
    ...(palabras.length ? [] : [`(e.resultado = 'ABIERTA' OR n.cerrada_en >= DATEADD(day, -${DIAS_CERRADAS}, SYSUTCDATETIME()))`]),
  ];
  return {
    where: condiciones.join('\n    AND '),
    params: [
      ...palabras.map((palabra, i) => [`q${i}`, sql.NVarChar(200), patronLike(palabra)]),
      ...(responsable ? [['responsable', sql.Int, responsable]] : []),
    ],
  };
};

const iso = (fecha) => (fecha instanceof Date ? fecha.toISOString() : fecha || null);

const mapFicha = (row, etapa) => ({
  id: row.id,
  embudoId: row.embudo_id,
  etapaId: row.etapa_id,
  titulo: row.titulo,
  clienteCodigo: row.cliente_codigo || null,
  clienteNombre: row.cliente_nombre || null,
  plantaCodigo: row.planta_codigo || null,
  empresa: row.empresa || null,
  contacto: row.contacto || null,
  telefono: row.telefono || null,
  correo: row.correo || null,
  incluyeVenta: Boolean(row.incluye_venta),
  incluyeCal: Boolean(row.incluye_cal),
  incluyeSt: Boolean(row.incluye_st),
  monto: row.monto === null ? null : Number(row.monto),
  moneda: row.moneda,
  cotizacion: row.cotizacion || null,
  ordenCompra: row.orden_compra || null,
  fechaPrevista: row.fecha_prevista || null,
  descripcion: row.descripcion || null,
  responsableId: row.responsable_id ?? null,
  responsableNombre: row.responsable_nombre || null,
  etapaDesde: iso(row.etapa_desde),
  dias: diasEnEtapa(row.etapa_desde),
  detenida: estaDetenida(etapa, row.etapa_desde),
  cerradaEn: iso(row.cerrada_en),
  motivoPerdida: row.motivo_perdida || null,
  anuladaEn: iso(row.anulada_en),
  anuladaMotivo: row.anulada_motivo || null,
  bitrixId: row.bitrix_id ?? null,
  bitrixProspectoId: row.bitrix_prospecto_id ?? null,
  // Sin la copia completa, los días salen de su última modificación en Bitrix24.
  diasAproximados: !row.etapa_desde_exacta,
  version: row.version,
  creadoPor: row.creado_por,
  creadoEn: iso(row.creado_en),
  actualizadoPor: row.actualizado_por || null,
  actualizadoEn: iso(row.actualizado_en),
});

/**
 * Clientes de DataMET por código, nombre, razón social o NIT, sin importar
 * tildes ni mayúsculas: si no aparece uno que existe, se lo cargaría como
 * prospecto. Trae su primer contacto para completar la ficha.
 */
const buscarClientes = async ({ q }) => {
  const palabras = [...new Set(q.split(/\s+/).filter(Boolean))].slice(0, 5);
  if (!palabras.length) return [];
  const texto = `(ISNULL(c.codigo_cliente, N'') + N' ' + ISNULL(c.cliente, N'') + N' ' + ISNULL(c.razonsocial, N'') + N' ' + ISNULL(c.nit, N'')) COLLATE Latin1_General_CI_AI`;
  const rows = await run(
    `SELECT TOP (20) LTRIM(RTRIM(c.codigo_cliente)) AS codigo, ISNULL(NULLIF(LTRIM(RTRIM(c.razonsocial)), ''), c.cliente) AS nombre, c.nit,
       dc.nombre AS contacto, dc.fono_1, dc.email_1
     FROM DATA_CLIENTES c
     OUTER APPLY (SELECT TOP (1) nombre, fono_1, email_1 FROM DATA_CONTACTOS WHERE cliente_id = c.codigo_cliente) dc
     WHERE ${palabras.map((_, i) => `${texto} LIKE @q${i} ESCAPE '\\'`).join(' AND ')}
     ORDER BY CASE WHEN LTRIM(RTRIM(c.codigo_cliente)) = @exacto THEN 0 ELSE 1 END, nombre`,
    [...palabras.map((palabra, i) => [`q${i}`, sql.NVarChar(200), patronLike(palabra)]), ['exacto', sql.NVarChar(20), q.slice(0, 20)]],
  );
  return rows.map(row => ({
    codigo: row.codigo, nombre: row.nombre, nit: row.nit || null, contacto: row.contacto || null, telefono: row.fono_1 || null, correo: row.email_1 || null,
  }));
};

/** Lo que las pantallas necesitan una vez: embudos, personal y datos que puede pedir una etapa. */
const catalogo = async () => {
  const [embudos, personal] = await Promise.all([
    leerEmbudos(),
    run(`SELECT id, LTRIM(RTRIM(CONCAT(nombre1, ' ', apellido1))) AS nombre, area
         FROM DATA_USERS WHERE estado = 'ACTIVO' ORDER BY nombre1, apellido1`),
  ]);
  return {
    embudos,
    personal: personal.map(row => ({ id: row.id, nombre: row.nombre, area: row.area || null })),
    camposPedibles: CAMPOS_PEDIBLES.map(({ clave, nombre }) => ({ clave, nombre })),
    diasCerradas: DIAS_CERRADAS,
  };
};

/** Tablero de un embudo: sus etapas con totales y las primeras fichas de cada una. */
const tablero = async ({ embudo: embudoId, ...filtros }) => {
  const embudos = await leerEmbudos();
  if (!embudos.length) return { embudo: null, otros: [], etapas: [] };
  const embudo = embudoId ? embudos.find(item => item.id === embudoId) : embudos[0];
  if (!embudo) throw httpError(404, 'El embudo no existe o está desactivado.');

  const { where, params } = filtrosSql(filtros);
  const base = [['embudo', sql.Int, embudo.id], ...params];
  const [totales, fichas, otros] = await Promise.all([
    run(`SELECT n.etapa_id, n.moneda, COUNT(*) AS cantidad, SUM(ISNULL(n.monto, 0)) AS monto, SUM(CASE WHEN ${DETENIDA} THEN 1 ELSE 0 END) AS detenidas
         ${ORIGEN} WHERE n.embudo_id = @embudo AND ${where} GROUP BY n.etapa_id, n.moneda`, base),
    run(`SELECT * FROM (
           SELECT ${COLUMNAS}, ROW_NUMBER() OVER (PARTITION BY n.etapa_id ORDER BY n.etapa_desde DESC, n.id DESC) AS fila
           ${ORIGEN} WHERE n.embudo_id = @embudo AND ${where}
         ) x WHERE x.fila <= ${FICHAS_POR_ETAPA} ORDER BY x.etapa_id, x.fila`, base),
    // Al buscar, en qué otros embudos hay resultados.
    filtros.q
      ? run(`SELECT n.embudo_id, COUNT(*) AS cantidad ${ORIGEN} WHERE n.embudo_id <> @embudo AND e.activo = 1 AND ${where} GROUP BY n.embudo_id`, base)
      : [],
  ]);

  return {
    embudo: { id: embudo.id, nombre: embudo.nombre, descripcion: embudo.descripcion },
    otros: embudos.map(item => ({ id: item.id, nombre: item.nombre, cantidad: otros.find(row => row.embudo_id === item.id)?.cantidad || 0 })).filter(item => item.cantidad),
    etapas: embudo.etapas.map((etapa) => {
      const suyos = totales.filter(row => row.etapa_id === etapa.id);
      return {
        ...etapa,
        cantidad: suyos.reduce((suma, row) => suma + row.cantidad, 0),
        detenidas: suyos.reduce((suma, row) => suma + row.detenidas, 0),
        montos: suyos.filter(row => Number(row.monto) > 0).map(row => ({ moneda: row.moneda, monto: Number(row.monto) })),
        fichas: fichas.filter(row => row.etapa_id === etapa.id).map(row => mapFicha(row, etapa)),
      };
    }),
  };
};

/** Las siguientes fichas de una etapa («Ver más» en la columna). */
const masFichas = async (etapaId, { desde, ...filtros }) => {
  const etapa = (await leerEmbudos()).flatMap(embudo => embudo.etapas).find(item => item.id === etapaId);
  if (!etapa) throw httpError(404, 'La etapa no existe o está desactivada.');
  const { where, params } = filtrosSql(filtros);
  const rows = await run(
    `SELECT ${COLUMNAS} ${ORIGEN} WHERE n.etapa_id = @etapa AND ${where}
     ORDER BY n.etapa_desde DESC, n.id DESC OFFSET @desde ROWS FETCH NEXT ${FICHAS_POR_ETAPA} ROWS ONLY`,
    [['etapa', sql.Int, etapaId], ['desde', sql.Int, desde], ...params],
  );
  return rows.map(row => mapFicha(row, etapa));
};

const todasLasEtapas = async (newRequest) => (await leerEmbudos({ todos: true, newRequest }))
  .flatMap(embudo => embudo.etapas.map(etapa => ({ ...etapa, embudoNombre: embudo.nombre, embudoActivo: embudo.activo })));

const getNegociacion = async (id) => {
  const [[row], etapas, movimientos] = await Promise.all([
    run(`SELECT ${COLUMNAS} ${ORIGEN} WHERE n.id = @id`, [['id', sql.Int, id]]),
    todasLasEtapas(),
    run(`SELECT TOP (200) id, tipo, detalle, etapa_antes, etapa_despues, antes, despues, usuario, nombre, registrado_en
         FROM dbo.CRM_MOVIMIENTOS WHERE negociacion_id = @id ORDER BY id DESC`, [['id', sql.Int, id]]),
  ]);
  if (!row) throw httpError(404, 'La negociación no existe.');
  const etapa = etapas.find(item => item.id === row.etapa_id);
  const ficha = mapFicha(row, etapa);
  const pendientes = faltantes(etapa, ficha);
  return {
    ...ficha,
    etapa: { id: etapa.id, nombre: etapa.nombre, color: etapa.color, resultado: etapa.resultado, ayuda: etapa.ayuda },
    embudoNombre: etapa.embudoNombre,
    faltan: [...pendientes.obliga, ...pendientes.avisa].map(item => item.nombre),
    movimientos: movimientos.map(mov => ({
      id: Number(mov.id),
      tipo: mov.tipo,
      detalle: mov.detalle,
      cambios: cambiosDe(mov),
      usuario: mov.nombre || mov.usuario,
      fecha: iso(mov.registrado_en),
    })),
  };
};

/** Cambios de un movimiento de edición, listos para mostrar: campo, antes y después. */
const cambiosDe = (mov) => {
  if (mov.tipo !== 'EDICION' || !mov.antes || !mov.despues) return [];
  try {
    const antes = JSON.parse(mov.antes);
    const despues = JSON.parse(mov.despues);
    return Object.keys(despues).map(campo => ({ campo, nombre: CAMPOS_FICHA[campo] || campo, antes: antes[campo] ?? null, despues: despues[campo] ?? null }));
  } catch {
    return [];
  }
};

/**
 * El cliente, la planta y el responsable tienen que existir en DataMET. Lo que
 * no cambió no se vuelve a exigir: una ficha de alguien que ya no trabaja aquí
 * se tiene que poder seguir editando.
 */
const comprobarEnlaces = async (datos, request, antes = {}) => {
  if (datos.plantaCodigo && !datos.clienteCodigo) throw httpError(400, 'Elige primero el cliente de esa planta.');
  if (datos.clienteCodigo && datos.clienteCodigo !== antes.clienteCodigo) {
    const [cliente] = await run('SELECT TOP (1) 1 AS existe FROM DATA_CLIENTES WHERE codigo_cliente = @codigo', [['codigo', sql.NVarChar(20), datos.clienteCodigo]], request());
    if (!cliente) throw httpError(400, `El cliente ${datos.clienteCodigo} no está en DataMET.`);
  }
  if (datos.plantaCodigo && (datos.plantaCodigo !== antes.plantaCodigo || datos.clienteCodigo !== antes.clienteCodigo)) {
    const [planta] = datos.plantaCodigo.startsWith(`${datos.clienteCodigo}-`)
      ? await run('SELECT TOP (1) 1 AS existe FROM DATA_PLANTAS WHERE codigo_planta = @codigo', [['codigo', sql.NVarChar(20), datos.plantaCodigo]], request())
      : [];
    if (!planta) throw httpError(400, `La planta ${datos.plantaCodigo} no es de ese cliente en DataMET.`);
  }
  if (!datos.responsableId) return null;
  if (Number(datos.responsableId) === antes.responsableId) return antes.responsableNombre;
  const [persona] = await run(
    `SELECT LTRIM(RTRIM(CONCAT(nombre1, ' ', apellido1))) AS nombre FROM DATA_USERS WHERE id = @id AND estado = 'ACTIVO'`,
    [['id', sql.Int, datos.responsableId]], request(),
  );
  if (!persona) throw httpError(400, 'El responsable no es un usuario activo de DataMET.');
  return persona.nombre.slice(0, 120);
};

/** 409 con la lista de lo que falta: la pantalla abre la ficha en esos campos. */
const exigirDatos = (etapa, ficha) => {
  const { obliga, avisa } = faltantes(etapa, ficha);
  if (obliga.length) {
    const nombres = obliga.map(item => item.nombre.toLowerCase()).join(', ');
    throw Object.assign(httpError(409, `«${etapa.nombre}» pide ${nombres}. Complétalo en la ficha para pasarla a esa etapa.`), { code: 'FALTAN_DATOS', faltan: obliga });
  }
  return avisa.map(item => item.nombre);
};

const parametrosFicha = (datos, responsableNombre) => [
  ['titulo', sql.NVarChar(255), datos.titulo],
  ['clienteCodigo', sql.NVarChar(20), datos.clienteCodigo],
  ['plantaCodigo', sql.NVarChar(20), datos.plantaCodigo],
  ['empresa', sql.NVarChar(255), datos.empresa],
  ['contacto', sql.NVarChar(150), datos.contacto],
  ['telefono', sql.NVarChar(60), datos.telefono],
  ['correo', sql.NVarChar(150), datos.correo],
  ['incluyeVenta', sql.Bit, datos.incluyeVenta],
  ['incluyeCal', sql.Bit, datos.incluyeCal],
  ['incluyeSt', sql.Bit, datos.incluyeSt],
  ['monto', sql.Decimal(14, 2), datos.monto],
  ['moneda', sql.VarChar(3), datos.moneda],
  ['cotizacion', sql.NVarChar(400), datos.cotizacion],
  ['ordenCompra', sql.NVarChar(200), datos.ordenCompra],
  ['fechaPrevista', sql.Date, datos.fechaPrevista],
  ['descripcion', sql.NVarChar(2000), datos.descripcion],
  ['responsableId', sql.Int, datos.responsableId],
  ['responsableNombre', sql.NVarChar(120), responsableNombre],
  ['motivoPerdida', sql.NVarChar(300), datos.motivoPerdida],
];

const crear = async (datos, user) => {
  const id = await withTransaction(async (newRequest) => {
    const etapas = (await todasLasEtapas(newRequest)).filter(etapa => etapa.embudoId === datos.embudoId && etapa.embudoActivo && etapa.activo);
    const etapa = datos.etapaId ? etapas.find(item => item.id === datos.etapaId) : etapas.find(item => item.resultado === 'ABIERTA');
    if (!etapa) throw httpError(400, 'Esa etapa no está disponible en el embudo elegido.');
    const responsableNombre = await comprobarEnlaces(datos, newRequest);
    exigirDatos(etapa, datos);
    const actor = await actorDe(user, newRequest());
    const [{ id: nuevo }] = await run(
      `INSERT INTO dbo.CRM_NEGOCIACIONES
         (embudo_id, etapa_id, titulo, cliente_codigo, planta_codigo, empresa, contacto, telefono, correo, incluye_venta, incluye_cal, incluye_st,
          monto, moneda, cotizacion, orden_compra, fecha_prevista, descripcion, responsable_id, responsable_nombre, motivo_perdida, cerrada_en, editada, creado_por)
       OUTPUT INSERTED.id
       VALUES (@embudoId, @etapaId, @titulo, @clienteCodigo, @plantaCodigo, @empresa, @contacto, @telefono, @correo, @incluyeVenta, @incluyeCal, @incluyeSt,
          @monto, @moneda, @cotizacion, @ordenCompra, @fechaPrevista, @descripcion, @responsableId, @responsableNombre, @motivoPerdida,
          CASE WHEN @abierta = 1 THEN NULL ELSE SYSUTCDATETIME() END, 1, @usuario)`,
      [
        ...parametrosFicha(datos, responsableNombre),
        ['embudoId', sql.Int, datos.embudoId],
        ['etapaId', sql.Int, etapa.id],
        ['abierta', sql.Bit, etapa.resultado === 'ABIERTA'],
        ['usuario', sql.NVarChar(50), actor.usuario],
      ], newRequest(),
    );
    await registrarMovimiento(newRequest(), { negociacionId: nuevo, tipo: 'CREACION', detalle: `Creada en «${etapa.nombre}».`, etapaDespues: etapa.id, actor });
    return nuevo;
  });
  alertas.avisar();
  return getNegociacion(id);
};

/** La ficha vigente, reservada hasta el fin de la transacción y sin cambios de otra persona. */
const reservar = async (newRequest, id, version = null) => {
  const [row] = await run(`SELECT ${COLUMNAS} ${ORIGEN.replace('CRM_NEGOCIACIONES n', 'CRM_NEGOCIACIONES n WITH (UPDLOCK, HOLDLOCK)')} WHERE n.id = @id`, [['id', sql.Int, id]], newRequest());
  if (!row) throw httpError(404, 'La negociación no existe.');
  if (row.anulada_en) throw httpError(409, 'La negociación está anulada: ya no se modifica.');
  if (version !== null && row.version !== version) {
    throw httpError(409, 'Otra persona cambió esta negociación mientras la tenías abierta. Recarga para ver sus cambios.');
  }
  return mapFicha(row, null);
};

const editar = async (id, { version, ...datos }, user) => {
  await withTransaction(async (newRequest) => {
    const antes = await reservar(newRequest, id, version);
    const cambios = cambiosFicha(antes, datos);
    if (!cambios) return;
    const nombre = await comprobarEnlaces(datos, newRequest, antes);
    // Un responsable de Bitrix24 sin usuario aquí conserva su nombre mientras no se elija otro.
    const responsableNombre = nombre ?? (antes.responsableId ? null : antes.responsableNombre);
    const actor = await actorDe(user, newRequest());
    await run(
      `UPDATE dbo.CRM_NEGOCIACIONES SET titulo = @titulo, cliente_codigo = @clienteCodigo, planta_codigo = @plantaCodigo, empresa = @empresa,
         contacto = @contacto, telefono = @telefono, correo = @correo, incluye_venta = @incluyeVenta, incluye_cal = @incluyeCal, incluye_st = @incluyeSt,
         monto = @monto, moneda = @moneda, cotizacion = @cotizacion, orden_compra = @ordenCompra, fecha_prevista = @fechaPrevista, descripcion = @descripcion,
         responsable_id = @responsableId, responsable_nombre = @responsableNombre, motivo_perdida = @motivoPerdida,
         editada = 1, version = version + 1, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME()
       WHERE id = @id`,
      [...parametrosFicha(datos, responsableNombre), ['usuario', sql.NVarChar(50), actor.usuario], ['id', sql.Int, id]], newRequest(),
    );
    await registrarMovimiento(newRequest(), { negociacionId: id, tipo: 'EDICION', ...cambios, actor });
  });
  alertas.avisar();
  return getNegociacion(id);
};

/** Pasa la ficha a otra etapa, del mismo embudo o de otro. `avisos` dice qué conviene completar. */
const mover = async (id, { version, etapaId, motivoPerdida, nota }, user) => {
  let avisos = [];
  await withTransaction(async (newRequest) => {
    const ficha = await reservar(newRequest, id, version);
    const etapas = await todasLasEtapas(newRequest);
    const origen = etapas.find(etapa => etapa.id === ficha.etapaId);
    const destino = etapas.find(etapa => etapa.id === etapaId && etapa.activo && etapa.embudoActivo);
    if (!destino) throw httpError(400, 'Esa etapa ya no está disponible. Recarga el tablero.');
    if (destino.id === origen.id) return;
    const motivo = motivoPerdida ?? ficha.motivoPerdida;
    avisos = exigirDatos(destino, { ...ficha, motivoPerdida: motivo });

    const actor = await actorDe(user, newRequest());
    await run(
      `UPDATE dbo.CRM_NEGOCIACIONES SET embudo_id = @embudoId, etapa_id = @etapaId, etapa_desde = SYSUTCDATETIME(), etapa_desde_exacta = 1,
         cerrada_en = CASE WHEN @abierta = 1 THEN NULL ELSE SYSUTCDATETIME() END, motivo_perdida = @motivo,
         editada = 1, version = version + 1, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME()
       WHERE id = @id`,
      [
        ['id', sql.Int, id],
        ['embudoId', sql.Int, destino.embudoId],
        ['etapaId', sql.Int, destino.id],
        ['abierta', sql.Bit, destino.resultado === 'ABIERTA'],
        ['motivo', sql.NVarChar(300), motivo],
        ['usuario', sql.NVarChar(50), actor.usuario],
      ], newRequest(),
    );
    const lugar = (etapa) => (origen.embudoId === destino.embudoId ? `«${etapa.nombre}»` : `«${etapa.nombre}» (${etapa.embudoNombre})`);
    const extra = [destino.resultado === 'PERDIDA' && motivo ? `Motivo: ${motivo}` : null, nota].filter(Boolean).join(' ');
    await registrarMovimiento(newRequest(), {
      negociacionId: id, tipo: 'ETAPA', detalle: `De ${lugar(origen)} a ${lugar(destino)}.${extra ? ` ${extra}` : ''}`,
      etapaAntes: origen.id, etapaDespues: destino.id, actor,
    });
  });
  alertas.avisar();
  return { ...(await getNegociacion(id)), avisos };
};

const agregarNota = async (id, { texto }, user) => {
  await withTransaction(async (newRequest) => {
    await reservar(newRequest, id);
    await registrarMovimiento(newRequest(), { negociacionId: id, tipo: 'NOTA', detalle: texto, actor: await actorDe(user, newRequest()) });
  });
  return getNegociacion(id);
};

const anular = async (id, { version, motivo }, user) => {
  await withTransaction(async (newRequest) => {
    await reservar(newRequest, id, version);
    const actor = await actorDe(user, newRequest());
    await ordenes.cerrarDeNegociacion(newRequest, id, motivo, actor);
    await cotizaciones.cerrarDeNegociacion(newRequest, id, motivo, actor);
    await run(
      `UPDATE dbo.CRM_NEGOCIACIONES SET anulada_en = SYSUTCDATETIME(), anulada_motivo = @motivo, editada = 1, version = version + 1,
         actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE id = @id`,
      [['id', sql.Int, id], ['motivo', sql.NVarChar(300), motivo], ['usuario', sql.NVarChar(50), actor.usuario]], newRequest(),
    );
    await registrarMovimiento(newRequest(), { negociacionId: id, tipo: 'ANULACION', detalle: `Anulada. Motivo: ${motivo}`, actor });
  });
  alertas.avisar();
  return getNegociacion(id);
};

module.exports = { agregarNota, anular, buscarClientes, catalogo, crear, editar, getNegociacion, masFichas, mover, tablero };

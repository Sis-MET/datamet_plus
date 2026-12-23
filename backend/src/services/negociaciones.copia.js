/**
 * Copia completa del CRM de Bitrix24 en CRM_BITRIX_REGISTROS (migración 045):
 * cada registro con todos sus campos, tal como lo entrega Bitrix24. La primera
 * vez copia todo; después, solo lo que cambió. Solo lee: el cliente rechaza
 * cualquier método que no sea de lectura.
 *
 * No incluye las tareas (el webhook no tiene ese permiso) ni el contenido de
 * los archivos adjuntos: guarda sus nombres y a qué ficha pertenecen.
 */
const { createBitrixClient } = require('./bitrix.client');
const { leerConfigBitrix } = require('./comercial.bitrix.config');
const { httpError } = require('./negociaciones.domain');
const { enLotes, filasDe, leerLista, soloLectura } = require('./negociaciones.copia.lectura');
const { run, sql, withTransaction } = require('./negociaciones.db');

const MARGEN_MS = 10 * 60 * 1000;
const POR_ID = { order: { ID: 'ASC' } };
const TODO = { select: ['*', 'UF_*'] };
const CON_CONTACTO = { select: ['*', 'UF_*', 'PHONE', 'EMAIL'] };

/** Tipo de dueño de una actividad en Bitrix24 → entidad de la copia. */
const DUENOS = Object.freeze({ 1: 'LEAD', 2: 'DEAL', 3: 'CONTACT', 4: 'COMPANY', 7: 'QUOTE', 31: 'INVOICE', 1050: 'SEGUIMIENTO', 1054: 'CONTROL' });

const fecha = (valor) => {
  const d = valor ? new Date(valor) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

const propia = (creada) => (fila) => ({ id: fila.ID ?? fila.id, fecha: fecha(fila[creada]) });
const historial = (dueno) => (fila) => ({ id: fila.ID, padre: dueno, padreId: fila.OWNER_ID, fecha: fecha(fila.CREATED_TIME) });
const elemento = (entityTypeId) => ({
  metodo: 'crm.item.list', params: { entityTypeId, select: ['*'], order: { id: 'ASC' } }, cambio: '>updatedTime',
  mapa: fila => ({ ...propia('createdTime')(fila), ...(fila.parentId2 ? { padre: 'DEAL', padreId: fila.parentId2 } : {}) }),
});

/** Qué se copia. `cambio` es el filtro de lo modificado desde una fecha; sin él se lee siempre todo. */
const LISTAS = Object.freeze([
  { entidad: 'LEAD', nombre: 'Prospectos', metodo: 'crm.lead.list', params: { ...CON_CONTACTO, ...POR_ID }, cambio: '>DATE_MODIFY', mapa: propia('DATE_CREATE') },
  { entidad: 'DEAL', nombre: 'Negociaciones', metodo: 'crm.deal.list', params: { ...TODO, ...POR_ID }, cambio: '>DATE_MODIFY', mapa: propia('DATE_CREATE') },
  { entidad: 'COMPANY', nombre: 'Empresas', metodo: 'crm.company.list', params: { ...CON_CONTACTO, ...POR_ID }, cambio: '>DATE_MODIFY', mapa: propia('DATE_CREATE') },
  { entidad: 'CONTACT', nombre: 'Contactos', metodo: 'crm.contact.list', params: { ...CON_CONTACTO, ...POR_ID }, cambio: '>DATE_MODIFY', mapa: propia('DATE_CREATE') },
  { entidad: 'QUOTE', nombre: 'Cotizaciones', metodo: 'crm.quote.list', params: { ...TODO, ...POR_ID }, cambio: '>DATE_MODIFY', mapa: propia('DATE_CREATE') },
  { entidad: 'INVOICE', nombre: 'Facturas del CRM', ...elemento(31) },
  { entidad: 'SEGUIMIENTO', nombre: 'Seguimientos del servicio', ...elemento(1050) },
  { entidad: 'CONTROL', nombre: 'Control administrativo', ...elemento(1054) },
  { entidad: 'REQUISITE', nombre: 'Datos fiscales', metodo: 'crm.requisite.list', params: { ...TODO, ...POR_ID },
    mapa: fila => ({ id: fila.ID, padre: DUENOS[fila.ENTITY_TYPE_ID] || null, padreId: fila.ENTITY_ID, fecha: fecha(fila.DATE_CREATE) }) },
  { entidad: 'ACTIVITY', nombre: 'Actividades', metodo: 'crm.activity.list', params: { select: ['*', 'COMMUNICATIONS'], ...POR_ID }, cambio: '>LAST_UPDATED',
    mapa: fila => ({ id: fila.ID, padre: DUENOS[fila.OWNER_TYPE_ID] || null, padreId: fila.OWNER_ID, fecha: fecha(fila.CREATED) }) },
  { entidad: 'ETAPA_DEAL', nombre: 'Cambios de etapa', metodo: 'crm.stagehistory.list', params: { entityTypeId: 2, ...POR_ID }, cambio: '>CREATED_TIME', mapa: historial('DEAL') },
  { entidad: 'ETAPA_LEAD', nombre: 'Cambios de etapa de prospectos', metodo: 'crm.stagehistory.list', params: { entityTypeId: 1, ...POR_ID }, cambio: '>CREATED_TIME', mapa: historial('LEAD') },
  // De cada usuario, solo lo necesario para nombrarlo.
  { entidad: 'USER', nombre: 'Usuarios', metodo: 'user.get', params: { sort: 'ID', order: 'ASC' },
    mapa: fila => ({ id: fila.ID, fecha: fecha(fila.DATE_REGISTER) }), datos: ({ ID, ACTIVE, NAME, LAST_NAME, WORK_POSITION }) => ({ ID, ACTIVE, NAME, LAST_NAME, WORK_POSITION }) },
  { entidad: 'PRODUCT', nombre: 'Productos del catálogo', metodo: 'crm.product.list', params: { ...POR_ID }, mapa: propia('DATE_CREATE') },
]);

/** Lo que se pide ficha por ficha: contactos, productos y comentarios de cada una. */
const NOMBRES = Object.freeze({
  ...Object.fromEntries(LISTAS.map(lista => [lista.entidad, lista.nombre])),
  DEAL_CONTACTS: 'Negociaciones con contactos', DEAL_PRODUCTS: 'Negociaciones con productos', COMMENTS: 'Fichas con comentarios', META: 'Campos, etapas y embudos',
});

// El número de cada definición en la entidad META.
const META = Object.freeze({
  1: ['crm.deal.fields', {}], 2: ['crm.lead.fields', {}], 3: ['crm.company.fields', {}], 4: ['crm.contact.fields', {}], 5: ['crm.quote.fields', {}],
  6: ['crm.category.list', { entityTypeId: 2 }], 7: ['crm.status.list', {}], 8: ['crm.type.list', {}],
  9: ['crm.item.fields', { entityTypeId: 31 }], 10: ['crm.item.fields', { entityTypeId: 1050 }], 11: ['crm.item.fields', { entityTypeId: 1054 }],
});

// ─── Guardado ──────────────────────────────────────────────────────────────

const GRUPO = 400;

/** Agrega o reemplaza registros, de a grupos y cada grupo entero o nada. Nunca guarda la clave del webhook. */
const guardar = async (entidad, filas) => {
  const { ocultar } = cliente();
  const unicas = [...new Map(filas.filter(fila => Number.isInteger(Number(fila.id)) && Number(fila.id) > 0).map(fila => [Number(fila.id), fila])).values()];
  for (let i = 0; i < unicas.length; i += GRUPO) {
    const tabla = new sql.Table('#CRM_COPIA');
    tabla.create = true;
    tabla.columns.add('bitrix_id', sql.Int, { nullable: false });
    tabla.columns.add('padre', sql.VarChar(20), { nullable: true });
    tabla.columns.add('padre_id', sql.Int, { nullable: true });
    tabla.columns.add('fecha', sql.DateTime2(0), { nullable: true });
    tabla.columns.add('datos', sql.NVarChar(sql.MAX), { nullable: false });
    for (const fila of unicas.slice(i, i + GRUPO)) {
      tabla.rows.add(Number(fila.id), fila.padre || null, Number(fila.padreId) || null, fila.fecha || null, ocultar(JSON.stringify(fila.datos)));
    }
    await withTransaction(async (newRequest) => {
      await newRequest().bulk(tabla);
      await run(
        `UPDATE r SET padre = t.padre COLLATE DATABASE_DEFAULT, padre_id = t.padre_id, fecha = t.fecha, datos = t.datos, copiado_en = SYSUTCDATETIME()
         FROM dbo.CRM_BITRIX_REGISTROS r JOIN #CRM_COPIA t ON t.bitrix_id = r.bitrix_id WHERE r.entidad = @entidad;
         INSERT INTO dbo.CRM_BITRIX_REGISTROS (entidad, bitrix_id, padre, padre_id, fecha, datos)
         SELECT @entidad, t.bitrix_id, t.padre, t.padre_id, t.fecha, t.datos FROM #CRM_COPIA t
         WHERE NOT EXISTS (SELECT 1 FROM dbo.CRM_BITRIX_REGISTROS r WHERE r.entidad = @entidad AND r.bitrix_id = t.bitrix_id);
         DROP TABLE #CRM_COPIA;`,
        [['entidad', sql.VarChar(20), entidad]], newRequest(),
      );
    });
  }
};

/** Junta filas y las guarda de a muchas: una escritura por página sería lenta. */
const acumulador = (entidad) => {
  let pendientes = [];
  const vaciar = async () => { const filas = pendientes; pendientes = []; if (filas.length) await guardar(entidad, filas); };
  return { agregar: async (filas) => { pendientes.push(...filas); if (pendientes.length >= GRUPO) await vaciar(); }, vaciar };
};

// ─── Copia ─────────────────────────────────────────────────────────────────

let clientePropio = null;
const cliente = () => {
  if (clientePropio) return clientePropio;
  const c = leerConfigBitrix(process.env);
  if (!c.configurado) throw httpError(503, c.error || 'Falta el webhook de Bitrix24 (BITRIX_WEBHOOK_URL en backend/.env).');
  clientePropio = soloLectura(createBitrixClient({
    webhookUrl: c.webhookUrl, webhookSecret: c.webhookSecret, timeoutMs: 90000, rateLimitRetries: 8, rateLimitDelayMs: 1500,
    logger: { warn: (m) => console.warn(m), log: () => {} },
  }));
  return clientePropio;
};

/** Para las pruebas: reemplaza el cliente de Bitrix24. */
const _configurar = ({ client } = {}) => { clientePropio = client ? soloLectura(client) : null; };

const copiarLista = async (client, lista, desde) => {
  const incremental = desde && lista.cambio;
  const params = incremental ? { ...lista.params, filter: { [lista.cambio]: desde.toISOString() } } : lista.params;
  const destino = acumulador(lista.entidad);
  const ids = [];
  const { leidos, total } = await leerLista(client, lista.metodo, params, async (filas) => {
    const registros = filas.map(fila => ({ ...lista.mapa(fila), datos: lista.datos ? lista.datos(fila) : fila }));
    ids.push(...registros.map(registro => Number(registro.id)));
    await destino.agregar(registros);
  });
  await destino.vaciar();
  let enBitrix = total;
  if (incremental) enBitrix = Number((await client.call(lista.metodo, { ...lista.params, select: ['ID', 'id'], start: 0 })).total ?? 0);
  return { ids, leidos, enBitrix };
};

/** Contactos y productos de cada negociación que cambió. */
const copiarDetalles = async (client, ids) => {
  const contactos = acumulador('DEAL_CONTACTS');
  const productos = acumulador('DEAL_PRODUCTS');
  const cuenta = { DEAL_CONTACTS: { leidos: 0 }, DEAL_PRODUCTS: { leidos: 0 } };
  const llamadas = ids.flatMap(id => [
    { clave: ['DEAL_CONTACTS', id], metodo: 'crm.deal.contact.items.get', params: { id } },
    { clave: ['DEAL_PRODUCTS', id], metodo: 'crm.deal.productrows.get', params: { id } },
  ]);
  await enLotes(client, llamadas, async ([entidad, id], { resultado }) => {
    const filas = filasDe(resultado);
    if (!filas.length) return;
    cuenta[entidad].leidos += 1;
    await (entidad === 'DEAL_CONTACTS' ? contactos : productos).agregar([{ id, padre: 'DEAL', padreId: id, datos: filas }]);
  }, { lote: 50 });
  await contactos.vaciar();
  await productos.vaciar();
  return cuenta;
};

const comentariosDe = (entidad, id, start = 0) => ({
  clave: [entidad, id], metodo: 'crm.timeline.comment.list', params: { filter: { ENTITY_TYPE: entidad.toLowerCase(), ENTITY_ID: id }, order: { ID: 'ASC' }, start },
});

/**
 * Comentarios de cada ficha, en un registro por ficha: Bitrix24 cuelga un mismo
 * comentario de varias (el prospecto y su negociación) y cada una lo conserva.
 */
const copiarComentarios = async (client, porEntidad) => {
  let comentarios = 0;
  let fichas = 0;
  for (const [entidad, ids] of Object.entries(porEntidad)) {
    const porFicha = new Map();
    let llamadas = ids.map(id => comentariosDe(entidad, id));
    while (llamadas.length) {
      const siguientes = [];
      await enLotes(client, llamadas, ([, id], { resultado, siguiente }) => {
        const filas = filasDe(resultado);
        if (filas.length) porFicha.set(id, [...(porFicha.get(id) || []), ...filas]);
        if (siguiente) siguientes.push(comentariosDe(entidad, id, siguiente));
      }, { lote: 50 });
      llamadas = siguientes;
    }
    await guardar(`COMMENTS_${entidad}`, [...porFicha].map(([id, filas]) => ({ id, padre: entidad, padreId: id, datos: filas })));
    fichas += porFicha.size;
    for (const filas of porFicha.values()) comentarios += filas.length;
  }
  return { leidos: fichas, comentarios };
};

const copiarDefiniciones = async (client) => {
  const registros = [];
  for (const [id, [metodo, params]] of Object.entries(META)) {
    registros.push({ id: Number(id), datos: { metodo, params, resultado: (await client.call(metodo, params)).result } });
  }
  await guardar('META', registros);
  return { leidos: registros.length, enBitrix: registros.length };
};

let enCurso = null;

/**
 * Copia el CRM. Sin una copia anterior correcta, o con `completa`, trae todo; si
 * no, lo que cambió desde la última. Si ya hay una en curso, devuelve esa.
 */
const copiar = ({ por = 'automática', completa = false } = {}) => {
  if (enCurso) return enCurso;
  const client = cliente();
  enCurso = (async () => {
    const [ultima] = await run("SELECT TOP (1) inicio FROM dbo.CRM_BITRIX_COPIAS WHERE estado = 'OK' ORDER BY id DESC");
    const desde = !completa && ultima ? new Date(ultima.inicio.getTime() - MARGEN_MS) : null;
    const [{ id }] = await run(
      `INSERT INTO dbo.CRM_BITRIX_COPIAS (tipo, desde, estado, por) OUTPUT INSERTED.id VALUES (@tipo, @desde, 'EN_CURSO', @por)`,
      [['tipo', sql.VarChar(10), desde ? 'CAMBIOS' : 'COMPLETA'], ['desde', sql.DateTime2(0), desde], ['por', sql.NVarChar(50), String(por).slice(0, 50)]],
    );
    const detalle = {};
    const anotar = (cierre = {}) => run(
      `UPDATE dbo.CRM_BITRIX_COPIAS SET detalle = @detalle, estado = ISNULL(@estado, estado), error = @error, fin = CASE WHEN @estado IS NULL THEN NULL ELSE SYSUTCDATETIME() END WHERE id = @id`,
      [['id', sql.Int, id], ['detalle', sql.NVarChar(sql.MAX), JSON.stringify(detalle)], ['estado', sql.VarChar(10), cierre.estado || null], ['error', sql.NVarChar(1000), cierre.error || null]],
    );
    try {
      detalle.META = await copiarDefiniciones(client);
      const cambiados = {};
      for (const lista of LISTAS) {
        const { ids, leidos, enBitrix } = await copiarLista(client, lista, desde);
        cambiados[lista.entidad] = ids;
        detalle[lista.entidad] = { leidos, enBitrix };
        await anotar();
      }
      Object.assign(detalle, await copiarDetalles(client, cambiados.DEAL));
      await anotar();
      detalle.COMMENTS = await copiarComentarios(client, { DEAL: cambiados.DEAL, LEAD: cambiados.LEAD, COMPANY: cambiados.COMPANY, CONTACT: cambiados.CONTACT });
      const enCopia = await run('SELECT entidad, COUNT(*) AS n FROM dbo.CRM_BITRIX_REGISTROS GROUP BY entidad');
      const guardados = (entidad) => enCopia.filter(row => row.entidad === entidad || (entidad === 'COMMENTS' && row.entidad.startsWith('COMMENTS_'))).reduce((suma, row) => suma + row.n, 0);
      for (const [entidad, cuenta] of Object.entries(detalle)) cuenta.enCopia = guardados(entidad);
      await anotar({ estado: 'OK' });
      return { id, tipo: desde ? 'CAMBIOS' : 'COMPLETA', detalle };
    } catch (error) {
      await anotar({ estado: 'ERROR', error: String(error.message).slice(0, 1000) }).catch(() => {});
      throw error;
    }
  })().finally(() => { enCurso = null; });
  return enCurso;
};

/** Una copia completa por semana: un comentario nuevo no siempre marca la ficha como modificada. */
const tocaCompleta = async () => {
  const [row] = await run("SELECT TOP (1) 1 AS hay FROM dbo.CRM_BITRIX_COPIAS WHERE estado = 'OK' AND tipo = 'COMPLETA' AND inicio > DATEADD(day, -7, SYSUTCDATETIME())");
  return !row;
};

const copiarEnSegundoPlano = ({ por, completa }) => {
  const yaEnCurso = Boolean(enCurso);
  copiar({ por, completa }).catch(error => console.warn(`Copia completa de Bitrix24: ${error.message}`));
  return { iniciada: !yaEnCurso, enCurso: true };
};

/** Cómo está la copia: la última, la última correcta y qué hay de cada cosa. */
const estado = async () => {
  const leer = async (donde) => {
    const [row] = await run(`SELECT TOP (1) id, tipo, inicio, fin, estado, detalle, error, por FROM dbo.CRM_BITRIX_COPIAS ${donde} ORDER BY id DESC`);
    if (!row) return null;
    const detalle = JSON.parse(row.detalle || '{}');
    return {
      id: row.id, tipo: row.tipo, inicio: row.inicio.toISOString(), fin: row.fin?.toISOString() || null, estado: row.estado, error: row.error, por: row.por,
      entidades: Object.entries(detalle).filter(([entidad]) => entidad !== 'META').map(([entidad, cuenta]) => ({ entidad, nombre: NOMBRES[entidad] || entidad, ...cuenta })),
    };
  };
  return {
    configurado: leerConfigBitrix(process.env).configurado, enCurso: Boolean(enCurso), ultima: await leer(''), ultimaCorrecta: await leer("WHERE estado = 'OK'"),
  };
};

module.exports = { DUENOS, _configurar, copiar, copiarEnSegundoPlano, estado, tocaCompleta };

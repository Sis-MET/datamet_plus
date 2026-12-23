/**
 * Tarifas y condiciones del cotizador (migración 047). Cada área mantiene sus
 * servicios, su clasificación de balanzas y sus precios. Un precio no se
 * modifica: el nuevo agrega una fila, y el anterior queda como historia.
 */
const { AREAS, httpError } = require('./cotizador.domain');
const { actorDe, run: consultar, sql, withTransaction } = require('./negociaciones.db');

const run = async (...args) => {
  try {
    return await consultar(...args);
  } catch (error) {
    if (error.statusCode === 503) throw httpError(503, 'Falta aplicar la migración 047 (pnpm migrate en backend): todavía no hay cotizador.');
    throw error;
  }
};

const PRECIO_VIGENTE = `SELECT p.servicio_id, p.categoria_id, p.precio, p.registrado_por, p.registrado_en FROM dbo.CRM_TARIFA_PRECIOS p
  WHERE NOT EXISTS (SELECT 1 FROM dbo.CRM_TARIFA_PRECIOS q WHERE q.servicio_id = p.servicio_id AND ISNULL(q.categoria_id, 0) = ISNULL(p.categoria_id, 0) AND q.id > p.id)`;

/** Todas las tarifas con sus precios vigentes. */
const leer = async (request = null) => {
  const r = () => request?.();
  const tarifas = await run('SELECT area, version, confirmada_por, confirmada_en FROM dbo.CRM_TARIFAS', [], r());
  const servicios = await run('SELECT id, area, codigo, nombre, unidad, por_categoria, orden, activo FROM dbo.CRM_TARIFA_SERVICIOS ORDER BY orden, id', [], r());
  const categorias = await run('SELECT id, area, nombre, detalle, orden, activo FROM dbo.CRM_TARIFA_CATEGORIAS ORDER BY orden, id', [], r());
  const precios = await run(PRECIO_VIGENTE, [], r());
  const factores = await run('SELECT id, nombre, factor, activo FROM dbo.CRM_TARIFA_FACTORES ORDER BY id', [], r());
  return {
    tarifas: Object.keys(AREAS).map((area) => {
      const fila = tarifas.find(item => item.area === area);
      return {
        area, nombre: AREAS[area], version: fila.version, confirmadaPor: fila.confirmada_por, confirmadaEn: fila.confirmada_en?.toISOString() || null,
        servicios: servicios.filter(item => item.area === area).map(item => ({ id: item.id, codigo: item.codigo, nombre: item.nombre, unidad: item.unidad, porCategoria: Boolean(item.por_categoria), activo: Boolean(item.activo) })),
        categorias: categorias.filter(item => item.area === area).map(item => ({ id: item.id, nombre: item.nombre, detalle: item.detalle, activo: Boolean(item.activo) })),
      };
    }),
    precios: precios.filter(item => item.precio !== null).map(item => ({ servicioId: item.servicio_id, categoriaId: item.categoria_id, precio: Number(item.precio) })),
    factores: factores.map(item => ({ id: item.id, nombre: item.nombre, factor: Number(item.factor), activo: Boolean(item.activo) })),
  };
};

/** Para calcular: precios por «servicio|categoría» y factores por id. */
const tablaDePrecios = ({ precios, factores }) => ({
  precios: new Map(precios.map(item => [`${item.servicioId}|${item.categoriaId ?? ''}`, item.precio])), factores: new Map(factores.map(item => [item.id, item.factor])),
});

/** Guarda la lista completa de un área. Las filas nuevas llegan con una `clave` y los precios la usan. */
const guardar = async (area, datos, user) => {
  await withTransaction(async (newRequest) => {
    const [actual] = await run('SELECT version FROM dbo.CRM_TARIFAS WITH (UPDLOCK, HOLDLOCK) WHERE area = @area', [['area', sql.VarChar(3), area]], newRequest());
    if (actual.version !== datos.version) throw httpError(409, 'Otra persona cambió estos precios mientras los editabas. Recarga para ver sus cambios.');
    const actor = await actorDe(user, newRequest());
    const antes = await leer(newRequest);
    const mia = antes.tarifas.find(item => item.area === area);
    const ids = { servicio: new Map(), categoria: new Map() };
    const guardarFilas = async (tipo, tabla, filas, columnas) => {
      const propias = new Set((tipo === 'servicio' ? mia.servicios : mia.categorias).map(item => item.id));
      for (const [indice, fila] of filas.entries()) {
        const params = [['area', sql.VarChar(3), area], ['orden', sql.Int, (indice + 1) * 10], ['activo', sql.Bit, fila.activo], ...columnas.map(([campo, columna, tipoSql]) => [columna, tipoSql, fila[campo]])];
        const nombres = columnas.map(([, columna]) => columna);
        if (fila.id) {
          if (!propias.has(fila.id)) throw httpError(400, 'Uno de los datos no es de esta lista. Recarga y vuelve a intentar.');
          await run(`UPDATE dbo.${tabla} SET orden = @orden, activo = @activo, ${nombres.map(n => `${n} = @${n}`).join(', ')} WHERE id = @id`, [...params, ['id', sql.Int, fila.id]], newRequest());
          ids[tipo].set(fila.clave, fila.id);
        } else {
          const [{ id }] = await run(`INSERT INTO dbo.${tabla} (area, orden, activo, ${nombres.join(', ')}) OUTPUT INSERTED.id VALUES (@area, @orden, @activo, ${nombres.map(n => `@${n}`).join(', ')})`, params, newRequest());
          ids[tipo].set(fila.clave, id);
        }
      }
    };
    await guardarFilas('servicio', 'CRM_TARIFA_SERVICIOS', datos.servicios, [['codigo', 'codigo', sql.VarChar(10)], ['nombre', 'nombre', sql.NVarChar(120)], ['unidad', 'unidad', sql.NVarChar(30)], ['porCategoria', 'por_categoria', sql.Bit]]);
    await guardarFilas('categoria', 'CRM_TARIFA_CATEGORIAS', datos.categorias, [['nombre', 'nombre', sql.NVarChar(80)], ['detalle', 'detalle', sql.NVarChar(200)]]);

    const vigentes = tablaDePrecios(antes).precios;
    const servicioPorId = new Map(datos.servicios.map(item => [ids.servicio.get(item.clave), item]));
    const enviados = new Map();
    for (const precio of datos.precios) {
      const servicioId = ids.servicio.get(precio.servicio);
      const categoriaId = precio.categoria ? ids.categoria.get(precio.categoria) : null;
      if (!servicioId || (precio.categoria && !categoriaId)) throw httpError(400, 'Un precio no corresponde a ningún servicio de la lista.');
      if (servicioPorId.get(servicioId).porCategoria !== Boolean(categoriaId)) continue;
      enviados.set(`${servicioId}|${categoriaId ?? ''}`, { servicioId, categoriaId, precio: precio.precio });
    }
    // Un precio que dejó de venir se da por retirado.
    for (const { id } of mia.servicios) {
      for (const clave of [...vigentes.keys()].filter(item => item.startsWith(`${id}|`) && !enviados.has(item))) {
        enviados.set(clave, { servicioId: id, categoriaId: Number(clave.split('|')[1]) || null, precio: null });
      }
    }
    let cambiados = 0;
    for (const [clave, { servicioId, categoriaId, precio }] of enviados) {
      if ((vigentes.get(clave) ?? null) === precio) continue;
      await run('INSERT INTO dbo.CRM_TARIFA_PRECIOS (servicio_id, categoria_id, precio, registrado_por) VALUES (@s, @c, @p, @u)',
        [['s', sql.Int, servicioId], ['c', sql.Int, categoriaId], ['p', sql.Decimal(12, 2), precio], ['u', sql.NVarChar(50), actor.usuario]], newRequest());
      cambiados += 1;
    }
    // Cambiar un precio o confirmar deja la lista vigente a nombre de quien lo hizo.
    const confirma = cambiados > 0 || datos.confirmar;
    await run(`UPDATE dbo.CRM_TARIFAS SET version = version + 1 ${confirma ? ', confirmada_por = @por, confirmada_en = SYSUTCDATETIME()' : ''} WHERE area = @area`,
      [['area', sql.VarChar(3), area], ['por', sql.NVarChar(120), actor.nombre || actor.usuario]], newRequest());
  });
  return leer();
};

const guardarFactores = async ({ factores }) => {
  await withTransaction(async (newRequest) => {
    for (const factor of factores) {
      const params = [['nombre', sql.NVarChar(80), factor.nombre], ['factor', sql.Decimal(6, 3), factor.factor], ['activo', sql.Bit, factor.activo]];
      if (factor.id) await run('UPDATE dbo.CRM_TARIFA_FACTORES SET nombre = @nombre, factor = @factor, activo = @activo WHERE id = @id', [...params, ['id', sql.Int, factor.id]], newRequest());
      else await run('INSERT INTO dbo.CRM_TARIFA_FACTORES (nombre, factor, activo) VALUES (@nombre, @factor, @activo)', params, newRequest());
    }
  });
  return leer();
};

// ─── Condiciones y ajustes ─────────────────────────────────────────────────

const leerCondiciones = async (request = null) => (await run('SELECT id, area, titulo, texto, orden, predeterminada, activo FROM dbo.CRM_CONDICIONES ORDER BY orden, id', [], request?.()))
  .map(row => ({ id: row.id, area: row.area, titulo: row.titulo, texto: row.texto, predeterminada: Boolean(row.predeterminada), activo: Boolean(row.activo) }));

const guardarCondiciones = async ({ condiciones }, user) => {
  await withTransaction(async (newRequest) => {
    const { usuario } = await actorDe(user, newRequest());
    for (const [indice, item] of condiciones.entries()) {
      const params = [['area', sql.VarChar(5), item.area], ['titulo', sql.NVarChar(150), item.titulo], ['texto', sql.NVarChar(2000), item.texto], ['orden', sql.Int, (indice + 1) * 10],
        ['pred', sql.Bit, item.predeterminada], ['activo', sql.Bit, item.activo], ['usuario', sql.NVarChar(50), usuario]];
      if (item.id) await run('UPDATE dbo.CRM_CONDICIONES SET area = @area, titulo = @titulo, texto = @texto, orden = @orden, predeterminada = @pred, activo = @activo, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE id = @id', [...params, ['id', sql.Int, item.id]], newRequest());
      else await run('INSERT INTO dbo.CRM_CONDICIONES (area, titulo, texto, orden, predeterminada, activo, actualizado_por, actualizado_en) VALUES (@area, @titulo, @texto, @orden, @pred, @activo, @usuario, SYSUTCDATETIME())', params, newRequest());
    }
  });
  return leerCondiciones();
};

const leerAjustes = async (request = null) => {
  const [row] = await run('SELECT validez_dias, revision_cal, revision_st, presentacion, version FROM dbo.CRM_COTIZACION_AJUSTES WHERE id = 1', [], request?.());
  return { validezDias: row.validez_dias, revisionCal: Boolean(row.revision_cal), revisionSt: Boolean(row.revision_st), presentacion: row.presentacion || '', version: row.version };
};

const guardarAjustes = async (datos) => {
  const filas = await run(`UPDATE dbo.CRM_COTIZACION_AJUSTES SET validez_dias = @validez, revision_cal = @cal, revision_st = @st, presentacion = @texto, version = version + 1 OUTPUT INSERTED.id WHERE id = 1 AND version = @version`,
    [['validez', sql.Int, datos.validezDias], ['cal', sql.Bit, datos.revisionCal], ['st', sql.Bit, datos.revisionSt], ['texto', sql.NVarChar(600), datos.presentacion], ['version', sql.Int, datos.version]]);
  if (!filas.length) throw httpError(409, 'Otra persona cambió estos ajustes. Recarga para ver sus cambios.');
  return leerAjustes();
};

// ─── Punto de partida: las tablas de DataMET ───────────────────────────────

const SERVICIOS_ST = Object.freeze({
  dig: 'Diagnóstico', amt: 'Ajustes metrológicos', mpr: 'Mantenimiento preventivo regular', mpa: 'Mantenimiento preventivo avanzado', mcr: 'Mantenimiento correctivo',
  int: 'Instalación', lav: 'Lavado de estructura', ibm: 'Verificación con IBMETRO',
});
const TITULO = (texto) => { const t = String(texto || '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase(); return t ? t[0].toUpperCase() + t.slice(1) : t; };
const kg = (n) => Number(n).toLocaleString('es-BO', { maximumFractionDigits: 2 });

/** Copia los precios y condiciones de DataMET a las tablas nuevas, solo si todavía están vacías. No los da por confirmados. */
const importar = async (user) => {
  const [{ n }] = await run('SELECT (SELECT COUNT(*) FROM dbo.CRM_TARIFA_SERVICIOS) + (SELECT COUNT(*) FROM dbo.CRM_CONDICIONES) AS n');
  if (n) throw httpError(409, 'Ya hay tarifas o condiciones cargadas: no se vuelven a copiar para no pisar lo que las áreas cambiaron.');
  const opcional = async (texto) => { try { return await run(texto); } catch (error) { if (/Invalid object name/i.test(error.message)) return []; throw error; } };
  const [cal, st, st2, logistica, usos, factores, condiciones] = [
    await opcional('SELECT id, tipo, rango_desde, rango_hasta, n, operador, precio FROM DATA_COTIZACION_PRECIOS ORDER BY id'),
    await opcional('SELECT * FROM DATA_COTIZACION_PRECIOS_ST ORDER BY id'),
    await opcional('SELECT id, pmaxKG_desde, pmaxKG_hasta, rango_division FROM DATA_PRECIOS_ST'),
    await opcional('SELECT id_logistica, detalle, costo_unitario, id_sucursal FROM DATA_COTIZACION_LOGISTICA_PRECIOS ORDER BY id'),
    await opcional('SELECT id, categoria FROM DATA_COTIZACION_LOGISTICA_CATEGORIAS'),
    await opcional('SELECT clasificacion, detalle, factor FROM DATA_PRECIOS_FACTORES ORDER BY id'),
    await opcional("SELECT titulo = tipo, texto, area, posicion, grupo, estado FROM DATA_COTIZACION_CONDICIONES WHERE area IN ('G', 'C', 'S') ORDER BY CASE area WHEN 'C' THEN 0 WHEN 'S' THEN 1 ELSE 2 END, grupo, tipo, posicion"),
  ];
  if (!cal.length && !st.length) throw httpError(404, 'No hay precios de DataMET para copiar: carga las tarifas a mano.');

  await withTransaction(async (newRequest) => {
    const { usuario } = await actorDe(user, newRequest());
    const insertar = async (tabla, campos) => (await run(`INSERT INTO dbo.${tabla} (${campos.map(([c]) => c).join(', ')}) OUTPUT INSERTED.id VALUES (${campos.map(([c]) => `@${c}`).join(', ')})`, campos, newRequest()))[0].id;
    const servicio = (area, codigo, nombre, porCategoria, orden, unidad = null) => insertar('CRM_TARIFA_SERVICIOS', [['area', sql.VarChar(3), area], ['codigo', sql.VarChar(10), codigo], ['nombre', sql.NVarChar(120), nombre], ['unidad', sql.NVarChar(30), unidad], ['por_categoria', sql.Bit, porCategoria], ['orden', sql.Int, orden]]);
    const categoria = (area, nombre, detalle, orden) => insertar('CRM_TARIFA_CATEGORIAS', [['area', sql.VarChar(3), area], ['nombre', sql.NVarChar(80), nombre], ['detalle', sql.NVarChar(200), detalle], ['orden', sql.Int, orden]]);
    const precio = (servicioId, categoriaId, valor) => (Number(valor) > 0 ? insertar('CRM_TARIFA_PRECIOS', [['servicio_id', sql.Int, servicioId], ['categoria_id', sql.Int, categoriaId], ['precio', sql.Decimal(12, 2), Number(valor)], ['registrado_por', sql.NVarChar(50), usuario]]) : null);

    const calibracion = await servicio('CAL', 'CAL', 'Calibración de balanza', true, 10, 'balanza');
    for (const [i, fila] of cal.entries()) {
      const divisiones = `${fila.operador === '>=' ? 'desde' : 'menos de'} ${kg(fila.n)} divisiones`;
      await precio(calibracion, await categoria('CAL', `Rango ${String(fila.tipo).trim()}`, `${kg(fila.rango_desde)} a ${kg(fila.rango_hasta)} kg, ${divisiones}`, (i + 1) * 10), fila.precio);
    }
    await servicio('CAL', 'PES', 'Calibración de pesas patrón', false, 20, 'pieza');

    const deSt = new Map();
    for (const [i, [clave, nombre]] of Object.entries(SERVICIOS_ST).entries()) deSt.set(clave, await servicio('ST', clave.toUpperCase(), nombre, true, (i + 1) * 10, 'balanza'));
    for (const [i, fila] of st.entries()) {
      const rango = st2.find(item => item.id === fila.id);
      const id = await categoria('ST', TITULO(fila.categoria), rango ? `${kg(rango.pmaxKG_desde)} a ${kg(rango.pmaxKG_hasta)} kg` : null, (i + 1) * 10);
      for (const [clave, servicioId] of deSt) await precio(servicioId, id, fila[clave]);
    }
    const varias = new Set(logistica.map(fila => `${fila.id_logistica}|${fila.detalle}`).filter((clave, i, todas) => todas.indexOf(clave) !== i));
    for (const [i, fila] of logistica.entries()) {
      const uso = TITULO(usos.find(item => item.id === fila.id_logistica)?.categoria || 'Otros gastos');
      const sucursal = varias.has(`${fila.id_logistica}|${fila.detalle}`) ? ` (sucursal ${fila.id_sucursal})` : '';
      await precio(await servicio('LOG', null, `${uso}: ${String(fila.detalle).trim().toLowerCase()}${sucursal}`, false, (i + 1) * 10), null, fila.costo_unitario);
    }
    for (const fila of factores) await insertar('CRM_TARIFA_FACTORES', [['nombre', sql.NVarChar(80), TITULO(`${fila.clasificacion} ${fila.detalle}`)], ['factor', sql.Decimal(6, 3), Number(fila.factor)]]);
    for (const [i, fila] of condiciones.entries()) {
      await insertar('CRM_CONDICIONES', [['area', sql.VarChar(5), { G: 'TODAS', C: 'CAL', S: 'ST' }[fila.area]], ['titulo', sql.NVarChar(150), String(fila.titulo).replace(/:\s*$/, '').trim()],
        ['texto', sql.NVarChar(2000), String(fila.texto).replace(/^[\s*-]+/, '').trim()], ['orden', sql.Int, (i + 1) * 10], ['predeterminada', sql.Bit, true], ['activo', sql.Bit, !fila.estado || String(fila.estado).trim() === 'ACTIVO']]);
    }
  });
  return leer();
};

module.exports = { guardar, guardarAjustes, guardarCondiciones, guardarFactores, importar, leer, leerAjustes, leerCondiciones, run, tablaDePrecios };

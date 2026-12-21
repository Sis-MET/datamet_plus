/**
 * Lista de informes: una fila por servicio vigente de cada tipo, con sus
 * filtros, la vista agrupada por OTST o por técnico y los conteos de los chips.
 */
const { getPool, sql } = require('../config/db');
const { CLAVES_TIPO, ESTADOS, TIPOS, numeroInforme } = require('./soporte.tipos');
const { text } = require('./soporte.validation');
const { fechaIso, iso } = require('./soporte.columnas');
const { permisos } = require('./soporte.permisos');
const { MEDIOS, etapaSql, hayEntregas } = require('./soporte.entregas');

/** Etapas del seguimiento, en orden (ver soporte.entregas.js). */
const ETAPAS = ['PENDIENTE', 'EN_REVISION', 'DEVUELTO', 'APROBADO', 'EMITIDO', 'ENTREGADO'];

const escapeLike = (value) => String(value).replace(/[\\%_[]/g, (char) => `\\${char}`);

/**
 * El mismo técnico figura con variantes: «Aux. Elvis Villca  .» y
 * «Tec. Elvis Villca  .», o «Tec. Jhonatan Barrau» y «Tec. Jhonatan Barrau F.».
 * Para agrupar y filtrar se quitan el título, el punto final y la inicial
 * del segundo apellido: «Elvis Villca», «Jhonatan Barrau».
 */
const TITULOS_TECNICO = ['Tec.', 'Téc.', 'Aux.', 'Ing.', 'Pas.', 'Lic.', 'Sr.', 'Sra.'];
const claveTecnicoSql = (columna) => `
  CROSS APPLY (SELECT LTRIM(RTRIM(${columna})) AS p0) n0
  CROSS APPLY (SELECT CASE WHEN ${TITULOS_TECNICO.map(t => `n0.p0 LIKE N'${t} %'`).join(' OR ')}
    THEN LTRIM(SUBSTRING(n0.p0, CHARINDEX(N' ', n0.p0) + 1, 200)) ELSE n0.p0 END AS p1) n1
  CROSS APPLY (SELECT CASE WHEN n1.p1 LIKE N'% .' OR n1.p1 = N'.'
    THEN RTRIM(LEFT(n1.p1, LEN(n1.p1) - 1)) ELSE n1.p1 END AS p2) n2a
  CROSS APPLY (SELECT NULLIF(CASE WHEN n2a.p2 LIKE N'% _.'
    THEN RTRIM(LEFT(n2a.p2, LEN(n2a.p2) - 2)) ELSE n2a.p2 END, N'') AS tecnico_clave) n2`;

/** Lo mismo en JavaScript (pruebas y nombres que llegan del navegador). */
const claveTecnico = (nombre) => {
  let valor = text(nombre);
  const titulo = TITULOS_TECNICO.find(t => valor.startsWith(`${t} `));
  if (titulo) valor = valor.slice(titulo.length).trim();
  if (valor.endsWith(' .') || valor === '.') valor = valor.slice(0, -1).trim();
  if (/\s\S\.$/.test(valor)) valor = valor.slice(0, -2).trim();
  return valor || null;
};

/** Fila vigente de cada servicio de un tipo, con las columnas de la lista. */
const fuenteDe = (tipo) => `
  SELECT '${tipo}' AS tipo, x.codigo_registro, x.otst, x.fecha_servicio, x.personal, x.cliente,
    x.planta, x.cod_metrica, x.tipo_equipo, x.marca, x.modelo, x.serie, n2.tecnico_clave
  FROM (
    SELECT t.codigo_registro, t.otst, t.fecha_servicio, t.personal, t.cliente, t.planta,
      t.cod_metrica, t.tipo_equipo, t.marca, t.modelo, t.serie,
      ROW_NUMBER() OVER (PARTITION BY t.codigo_registro ORDER BY t.n DESC) AS rn
    FROM dbo.[${TIPOS[tipo].tabla}] t
    WHERE t.codigo_registro IS NOT NULL AND ISNULL(t.estado_servicio_csv, N'') <> N'ANULADO'
  ) x${claveTecnicoSql('x.personal')}
  WHERE x.rn = 1`;

const NUMERO_SQL = `o.otst + N'-' + CASE WHEN LEN(f.cod_metrica) >= 3 THEN RIGHT(f.cod_metrica, 3) ELSE f.cod_metrica END`;
const ESTADO_SQL = `CASE WHEN i.id IS NULL THEN 'PENDIENTE' ELSE i.estado END`;

/** Agrupaciones de la lista: por OTST o por técnico. Sin dato, clave ''. */
const CLAVE_GRUPO_SQL = {
  otst: `ISNULL(LTRIM(RTRIM(o.otst)), N'')`,
  tecnico: `ISNULL(f.tecnico_clave, N'')`,
};

/**
 * Servicios con su informe. `o.otst` es la OTST vigente: la que corrigió el
 * área (ST_INFORMES.datos.otst) o, si no, la de ServiceMET (`f.otst`). Para
 * quien solo consulta (`consulta`) cuentan la OTST y el número de la revisión
 * emitida (`rv`), no los de una revisión abierta en borrador.
 */
const fromInformes = (tipos, { consulta = false } = {}) => `
  FROM (${tipos.map(fuenteDe).join('\n  UNION ALL')}) f
  LEFT JOIN dbo.ST_INFORMES i ON i.tipo = f.tipo AND i.codigo_registro = f.codigo_registro${consulta ? `
  LEFT JOIN dbo.ST_INFORMES_REVISIONES rv ON rv.informe_id = i.id AND rv.revision = i.revision` : ''}
  CROSS APPLY (SELECT COALESCE(NULLIF(LTRIM(RTRIM(JSON_VALUE(${consulta ? 'COALESCE(rv.datos, i.datos)' : 'i.datos'}, '$.otst'))), N''), f.otst) AS otst) o`;

/** Número del informe; para quien solo consulta, el de la revisión emitida. */
const numeroSql = ({ consulta = false } = {}) => (consulta ? `COALESCE(rv.numero, ${NUMERO_SQL})` : NUMERO_SQL);

/**
 * WHERE de la lista. Con `conTipo` / `conEstado` / `conEtapa` en false omite
 * ese filtro (para contar cuántos hay de cada tipo, estado y etapa).
 * `entregas`: si existen las columnas de la entrega (migración 042).
 */
const buildWhere = (filtros, { conTipo = true, conEstado = true, conEtapa = true, entregas = false } = {}) => {
  const where = [];
  const params = [];
  const add = (name, type, value) => params.push({ name, type, value });

  if (filtros.q) {
    add('q', sql.NVarChar(200), `%${escapeLike(filtros.q)}%`);
    // La OTST anterior también encuentra el informe.
    const columnas = ['f.codigo_registro', 'o.otst', 'f.otst', 'f.cliente', 'f.planta', 'f.cod_metrica', 'f.serie',
      'f.personal', 'f.tipo_equipo', 'f.marca', 'f.modelo', `(${numeroSql(filtros)})`];
    where.push(`(${columnas.map(columna => `${columna} LIKE @q ESCAPE '\\'`).join(' OR ')})`);
  }
  if (filtros.cliente) {
    add('cliente', sql.NVarChar(250), filtros.cliente);
    where.push('f.cliente = @cliente');
  }
  if (filtros.tecnico) {
    add('tecnico', sql.NVarChar(100), claveTecnico(filtros.tecnico));
    where.push('f.tecnico_clave = @tecnico');
  }
  // Informes de un grupo de la lista agrupada.
  if (filtros.por && filtros.grupo !== undefined && filtros.grupo !== null) {
    add('grupo', sql.NVarChar(250), filtros.grupo);
    where.push(`${CLAVE_GRUPO_SQL[filtros.por]} = @grupo`);
  }
  if (filtros.desde) {
    add('desde', sql.Date, new Date(`${filtros.desde}T00:00:00Z`));
    where.push('f.fecha_servicio >= @desde');
  }
  if (filtros.hasta) {
    add('hasta', sql.Date, new Date(`${filtros.hasta}T00:00:00Z`));
    where.push('f.fecha_servicio <= @hasta');
  }
  if (conTipo && filtros.tipo) {
    add('tipo', sql.VarChar(10), filtros.tipo);
    where.push('f.tipo = @tipo');
  }
  if (conEstado && filtros.estado) {
    add('estado', sql.VarChar(20), filtros.estado);
    where.push(`${ESTADO_SQL} = @estado`);
  }
  if (conEtapa && filtros.etapa) {
    add('etapa', sql.VarChar(20), filtros.etapa);
    where.push(`(${etapaSql({ entregas })}) = @etapa`);
  }
  // Quien solo consulta ve los informes emitidos (también con una revisión abierta).
  if (filtros.consulta) where.push(`i.estado IN ('EMITIDO', 'EN_REVISION')`);
  if (filtros.validacion) {
    add('validacion', sql.VarChar(20), filtros.validacion);
    where.push(`ISNULL(i.validacion_estado, 'BORRADOR') = @validacion AND ISNULL(i.estado, 'BORRADOR') <> 'EMITIDO'`);
  }
  return { where: where.length ? `WHERE ${where.join(' AND ')}` : '', params };
};

/** Columnas de la entrega en la lista (con la migración 042). */
const ENTREGA_LISTA = `,
          i.entrega_revision, CONVERT(varchar(10), i.entrega_fecha, 23) AS entrega_fecha, i.entrega_medio, i.entrega_destino`;

/**
 * Página de la lista y conteos por tipo, estado y etapa. `entregas`: si
 * existen las columnas de la entrega (migración 042).
 */
const buildListQuery = (filtros, { entregas = false } = {}) => {
  const { where, params } = buildWhere(filtros, { entregas });
  const conteo = buildWhere(filtros, { conTipo: false, conEstado: false, conEtapa: false, entregas });
  const etapa = etapaSql({ entregas });
  const offset = (filtros.page - 1) * filtros.pageSize;
  const tiposFila = filtros.tipo ? [filtros.tipo] : CLAVES_TIPO;
  return {
    rows: {
      text: `
        SELECT f.tipo, f.codigo_registro, o.otst, f.fecha_servicio, f.personal, f.cliente, f.planta,
          f.cod_metrica, f.tipo_equipo, f.marca, f.modelo, f.serie,
          ${numeroSql(filtros)} AS numero,
          ${ESTADO_SQL} AS estado,
          ${etapa} AS etapa,
          i.id AS informe_id, i.revision, i.actualizado_en, i.emitido_en, i.validacion_estado${entregas ? ENTREGA_LISTA : ''},
          (SELECT COUNT(*) FROM dbo.ST_INFORMES_FOTOS ft WHERE ft.informe_id = i.id AND ft.quitada_en IS NULL) AS fotos,
          COUNT(*) OVER () AS total
        ${fromInformes(tiposFila, filtros)}
        ${where}
        ORDER BY ${filtros.por === 'otst'
          // Dentro de una OTST, en el orden de los instrumentos (001, 002…).
          ? 'f.cod_metrica, f.tipo, f.fecha_servicio DESC'
          : 'f.fecha_servicio DESC, o.otst DESC, f.cod_metrica, f.tipo'}
        OFFSET ${offset} ROWS FETCH NEXT ${filtros.pageSize} ROWS ONLY;`,
      params,
    },
    counts: {
      text: `
        SELECT f.tipo, ${ESTADO_SQL} AS estado, ${etapa} AS etapa, COUNT(*) AS cantidad
        ${fromInformes(CLAVES_TIPO, filtros)}
        ${conteo.where}
        GROUP BY f.tipo, ${ESTADO_SQL}, ${etapa};`,
      params: conteo.params,
    },
  };
};

/**
 * Página de grupos (OTST o técnico) con cuántos informes tiene cada uno en
 * cada estado y en cada etapa y sus fechas; una segunda consulta trae sus
 * clientes, plantas, técnicos y servicios.
 *
 * Con una etapa elegida salen los grupos que tienen algún informe en ella,
 * pero su barra cuenta todos sus informes (el avance de la OTST completa) y
 * `coinciden` dice cuántos están en esa etapa.
 */
const buildGroupsQuery = (filtros, { entregas = false } = {}) => {
  const { where, params } = buildWhere({ ...filtros, grupo: undefined }, { conEtapa: false, entregas });
  const offset = (filtros.page - 1) * filtros.pageSize;
  const clave = CLAVE_GRUPO_SQL[filtros.por];
  const enEtapa = filtros.etapa ? "SUM(CASE WHEN etapa = @etapa THEN 1 ELSE 0 END)" : 'COUNT(*)';
  const paramsGrupos = filtros.etapa ? [...params, { name: 'etapa', type: sql.VarChar(20), value: filtros.etapa }] : params;
  const base = `
    WITH base AS (
      SELECT f.tipo, o.otst, f.tecnico_clave, f.cliente, f.planta, f.fecha_servicio,
        ${clave} AS clave, ${ESTADO_SQL} AS estado, ${etapaSql({ entregas })} AS etapa
      ${fromInformes(filtros.tipo ? [filtros.tipo] : CLAVES_TIPO, filtros)}
      ${where}
    )`;
  return {
    grupos: {
      text: `${base}
        SELECT clave, COUNT(*) AS total,
          SUM(CASE WHEN estado = 'PENDIENTE' THEN 1 ELSE 0 END) AS pendientes,
          SUM(CASE WHEN estado = 'BORRADOR' THEN 1 ELSE 0 END) AS borradores,
          SUM(CASE WHEN estado = 'EMITIDO' THEN 1 ELSE 0 END) AS emitidos,
          SUM(CASE WHEN estado = 'EN_REVISION' THEN 1 ELSE 0 END) AS en_revision,
          ${ETAPAS.map(e => `SUM(CASE WHEN etapa = '${e}' THEN 1 ELSE 0 END) AS etapa_${e.toLowerCase()}`).join(',\n          ')},
          ${enEtapa} AS coinciden,
          MIN(fecha_servicio) AS desde, MAX(fecha_servicio) AS hasta,
          COUNT(DISTINCT otst) AS otsts,
          COUNT(*) OVER () AS total_grupos,
          SUM(${enEtapa}) OVER () AS total_informes
        FROM base
        GROUP BY clave${filtros.etapa ? `
        HAVING ${enEtapa} > 0` : ''}
        ORDER BY ${filtros.por === 'otst' ? 'MAX(fecha_servicio) DESC, clave DESC' : 'clave'}
        OFFSET ${offset} ROWS FETCH NEXT ${filtros.pageSize} ROWS ONLY;`,
      params: paramsGrupos,
    },
    /** Detalle de los grupos de la página (`claves`, de la primera consulta). */
    detalle: (claves) => ({
      text: `${base}
        SELECT DISTINCT clave, tipo, LTRIM(RTRIM(cliente)) AS cliente, LTRIM(RTRIM(planta)) AS planta, tecnico_clave
        FROM base
        WHERE clave IN (${claves.map((_, index) => `@g${index}`).join(', ') || 'NULL'});`,
      params: [
        ...params,
        ...claves.map((valor, index) => ({ name: `g${index}`, type: sql.NVarChar(250), value: valor })),
      ],
    }),
  };
};

const distintos = (lista) => [...new Set(lista.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/** Grupo de la lista con su resumen. */
const mapGrupo = (row, detalle) => {
  const filas = detalle.filter(fila => fila.clave === row.clave);
  return {
    clave: row.clave,
    total: row.total,
    estados: { PENDIENTE: row.pendientes, BORRADOR: row.borradores, EMITIDO: row.emitidos, EN_REVISION: row.en_revision ?? 0 },
    // Todos los informes del grupo por etapa; `coinciden`, los de la etapa elegida.
    etapas: Object.fromEntries(ETAPAS.map(etapa => [etapa, Number(row[`etapa_${etapa.toLowerCase()}`]) || 0])),
    coinciden: row.coinciden ?? row.total,
    desde: fechaIso(row.desde),
    hasta: fechaIso(row.hasta),
    otsts: row.otsts,
    clientes: distintos(filas.map(f => f.cliente)),
    plantas: distintos(filas.map(f => f.planta)),
    tecnicos: distintos(filas.map(f => f.tecnico_clave)),
    tipos: [...new Set(filas.map(f => f.tipo))].sort((a, b) => CLAVES_TIPO.indexOf(a) - CLAVES_TIPO.indexOf(b)),
  };
};

/** Conteos de los chips: cada dimensión respeta los filtros de las otras. */
const mapResumen = (rows, filtros) => {
  const tipos = Object.fromEntries(CLAVES_TIPO.map(tipo => [tipo, 0]));
  const estados = Object.fromEntries(ESTADOS.map(estado => [estado, 0]));
  const etapas = Object.fromEntries(ETAPAS.map(etapa => [etapa, 0]));
  const pasa = (row, sin) => ['tipo', 'estado', 'etapa']
    .every(campo => campo === sin || !filtros[campo] || row[campo] === filtros[campo]);
  let total = 0;
  for (const row of rows) {
    const cantidad = Number(row.cantidad) || 0;
    total += cantidad;
    if (pasa(row, 'tipo')) tipos[row.tipo] = (tipos[row.tipo] || 0) + cantidad;
    if (pasa(row, 'estado')) estados[row.estado] = (estados[row.estado] || 0) + cantidad;
    if (row.etapa && pasa(row, 'etapa')) etapas[row.etapa] = (etapas[row.etapa] || 0) + cantidad;
  }
  return { tipos, estados, etapas, total };
};

const limpio = (value) => (value === null || value === undefined ? null : text(value) || null);

const mapFila = (row) => ({
  tipo: row.tipo,
  tipoLabel: TIPOS[row.tipo]?.etiqueta || row.tipo,
  codigo: row.codigo_registro,
  numero: row.numero || numeroInforme(row.otst, row.cod_metrica),
  otst: limpio(row.otst),
  fechaServicio: fechaIso(row.fecha_servicio),
  tecnico: limpio(row.personal),
  cliente: limpio(row.cliente),
  planta: limpio(row.planta),
  codMetrica: limpio(row.cod_metrica),
  instrumento: {
    tipo: limpio(row.tipo_equipo),
    marca: limpio(row.marca),
    modelo: limpio(row.modelo),
    serie: limpio(row.serie),
  },
  estado: row.estado,
  etapa: row.etapa || 'PENDIENTE',
  validacionEstado: row.validacion_estado || 'BORRADOR',
  revision: row.revision ?? 0,
  // Entrega al cliente de la revisión vigente (migración 042).
  entrega: row.entrega_fecha && row.entrega_revision === (row.revision ?? 0) && ['EMITIDO', 'EN_REVISION'].includes(row.estado) ? {
    fecha: row.entrega_fecha,
    medio: row.entrega_medio,
    medioTexto: MEDIOS[row.entrega_medio] || row.entrega_medio,
    destino: limpio(row.entrega_destino),
  } : null,
  actualizadoEn: iso(row.actualizado_en),
  emitidoEn: iso(row.emitido_en),
  fotos: row.fotos ?? 0,
});

const runQuery = (query, request = getPool().request()) => {
  for (const param of query.params) request.input(param.name, param.type, param.value);
  return request.query(query.text);
};

/**
 * Quien solo consulta (Comercial) ve los informes emitidos y no filtra por
 * estado, validación ni etapa: esos filtros se ignoran.
 */
const filtrosDe = (filtros, actor) => (actor?.consulta
  ? { ...filtros, consulta: true, estado: undefined, validacion: undefined, etapa: undefined }
  : filtros);

/** Para quien consulta, un informe con una revisión en borrador sigue siendo el emitido. */
const comoEmitido = (item) => ({ ...item, estado: 'EMITIDO', validacionEstado: 'BORRADOR', actualizadoEn: item.emitidoEn });
const estadosEmitidos = (estados) => ({
  PENDIENTE: 0, BORRADOR: 0, EMITIDO: (estados.EMITIDO || 0) + (estados.EN_REVISION || 0), EN_REVISION: 0,
});

/** Acciones de la lista: `entregas` (migración 042) y `entregar` (el área). */
const accionesDe = (actor, entregas) => ({
  editar: actor.editar, consulta: actor.consulta, entregas, entregar: Boolean(actor.editar && entregas),
});

const listInformes = async (filtrosPedidos, user) => {
  const [actor, entregas] = await Promise.all([permisos(user), hayEntregas()]);
  const filtros = filtrosDe(filtrosPedidos, actor);
  const query = buildListQuery(filtros, { entregas });
  const [rows, counts] = await Promise.all([runQuery(query.rows), runQuery(query.counts)]);
  const resumen = mapResumen(counts.recordset, filtros);
  return {
    items: rows.recordset.map(mapFila).map(item => (actor.consulta ? comoEmitido(item) : item)),
    total: rows.recordset[0]?.total ?? 0,
    page: filtros.page,
    pageSize: filtros.pageSize,
    resumen: actor.consulta ? { ...resumen, estados: estadosEmitidos(resumen.estados) } : resumen,
    acciones: accionesDe(actor, entregas),
  };
};

/** Lista agrupada por OTST o por técnico. */
const listGrupos = async (filtrosPedidos, user) => {
  const [actor, entregas] = await Promise.all([permisos(user), hayEntregas()]);
  const filtros = filtrosDe(filtrosPedidos, actor);
  const query = buildGroupsQuery(filtros, { entregas });
  const { counts } = buildListQuery({ ...filtros, grupo: undefined }, { entregas });
  const [grupos, conteos] = await Promise.all([runQuery(query.grupos), runQuery(counts)]);
  const claves = grupos.recordset.map(row => row.clave);
  const detalle = claves.length ? (await runQuery(query.detalle(claves))).recordset : [];
  const resumen = mapResumen(conteos.recordset, filtros);
  return {
    por: filtros.por,
    grupos: grupos.recordset.map(row => mapGrupo(row, detalle))
      .map(grupo => (actor.consulta ? { ...grupo, estados: estadosEmitidos(grupo.estados) } : grupo)),
    total: grupos.recordset[0]?.total_grupos ?? 0,
    totalInformes: grupos.recordset[0]?.total_informes ?? 0,
    page: filtros.page,
    pageSize: filtros.pageSize,
    resumen: actor.consulta ? { ...resumen, estados: estadosEmitidos(resumen.estados) } : resumen,
    acciones: accionesDe(actor, entregas),
  };
};

/**
 * Clientes y técnicos con servicios, para el panel de filtros. Para quien
 * solo consulta, los que tienen algún informe emitido.
 */
const getFiltros = async (user) => {
  const actor = user ? await permisos(user) : {};
  const fuente = `(${CLAVES_TIPO.map(fuenteDe).join('\n UNION ALL')}) f${actor.consulta ? `
    INNER JOIN dbo.ST_INFORMES i ON i.tipo = f.tipo AND i.codigo_registro = f.codigo_registro
      AND i.estado IN ('EMITIDO', 'EN_REVISION')` : ''}`;
  const result = await getPool().request().query(`
    SELECT DISTINCT 'cliente' AS clase, LTRIM(RTRIM(f.cliente)) AS valor
    FROM ${fuente} WHERE NULLIF(LTRIM(RTRIM(f.cliente)), N'') IS NOT NULL
    UNION
    SELECT DISTINCT 'tecnico', f.tecnico_clave
    FROM ${fuente} WHERE f.tecnico_clave IS NOT NULL;`);
  const de = (clase) => result.recordset
    .filter(row => row.clase === clase)
    .map(row => row.valor)
    .sort((a, b) => a.localeCompare(b, 'es'));
  return {
    tipos: CLAVES_TIPO.map(tipo => ({ value: tipo, label: TIPOS[tipo].etiqueta })),
    clientes: de('cliente'),
    tecnicos: de('tecnico'),
  };
};

module.exports = {
  ETAPAS,
  buildGroupsQuery,
  buildListQuery,
  claveTecnico,
  claveTecnicoSql,
  filtrosDe,
  fuenteDe,
  getFiltros,
  listGrupos,
  listInformes,
  mapFila,
  mapGrupo,
  mapResumen,
};

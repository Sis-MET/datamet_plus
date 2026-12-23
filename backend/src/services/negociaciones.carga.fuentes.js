/**
 * De dónde sale la carga de Bitrix24 y cómo se traduce cada ficha. Hay dos
 * fuentes: la copia completa (CRM_BITRIX_REGISTROS), que se prefiere, y la de
 * Comercial (COM_BITRIX_*), que solo tiene las negociaciones desde 2025.
 */
const comercialBitrix = require('./comercial.bitrix');
const { CAMPO_CODIGO_EMPRESA, clienteDeEmpresa, mapNegociacion, resolverCampos, semanticaDe } = require('./comercial.bitrix.domain');
const { colorDeEtapa, httpError, incluyeSegunEmbudo, resultadoDeFase, textoPlano } = require('./negociaciones.domain');
const { run, sql } = require('./negociaciones.db');

const PROSPECTOS = 'PROSPECTOS';
const MONEDAS = ['BOB', 'USD', 'EUR'];

const sinCopia = (error) => /Invalid object name '(dbo\.)?COM_BITRIX_/i.test(error?.message || '');
const leer = async (...args) => {
  try {
    return await run(...args);
  } catch (error) {
    if (sinCopia(error)) throw httpError(503, 'DataMET+ todavía no tiene la copia de Bitrix24 (migraciones 035 y 036).');
    throw error;
  }
};

const cortar = (valor, max) => String(valor ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null;
const fecha = (valor) => { const d = valor ? new Date(valor) : null; return d && !Number.isNaN(d.getTime()) ? d : null; };

/** Cliente y planta de DataMET por el «Codigo cliente» de la empresa (0458-11), si existen. */
const enlacesDatamet = (codigo, { clientes, plantas }) => {
  const texto = String(codigo || '').trim();
  const cliente = clienteDeEmpresa(texto);
  const planta = /^(\d{1,4})-(\d+)$/.exec(texto);
  const plantaCodigo = planta && cliente ? `${cliente}-${planta[2]}` : null;
  return {
    clienteCodigo: cliente && clientes.has(cliente) ? cliente : null,
    plantaCodigo: plantaCodigo && plantas.has(plantaCodigo) ? plantaCodigo : null,
  };
};

const importe = (monto, moneda) => ({
  monto: Number(monto) > 0 ? Math.round(Number(monto) * 100) / 100 : null, moneda: MONEDAS.includes(moneda) ? moneda : 'BOB',
});

/**
 * Personas de DataMET por su usuario de Bitrix24: la que confirmó Comercial o,
 * si no, la que se llama igual. Una persona desactivada conserva solo el nombre.
 */
const leerResponsables = async (request) => {
  const activos = new Set((await run("SELECT id FROM DATA_USERS WHERE estado = 'ACTIVO'", [], request())).map(row => row.id));
  const confirmados = new Map((await leer('SELECT bitrix_id, nombre, usuario_id FROM dbo.COM_BITRIX_USUARIOS', [], request())).map(row => [row.bitrix_id, row]));
  const nombres = new Map([...confirmados].map(([id, row]) => [id, row.nombre]));
  const usuarios = await run("SELECT bitrix_id, datos FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = 'USER'", [], request());
  for (const { bitrix_id: id, datos } of usuarios) {
    const { NAME, LAST_NAME } = JSON.parse(datos);
    nombres.set(id, cortar(`${NAME || ''} ${LAST_NAME || ''}`, 120) || nombres.get(id));
  }
  const buscar = comercialBitrix.buscadorDePersonas(await comercialBitrix.personalConClaves());
  return (bitrixId) => {
    const nombre = nombres.get(bitrixId) || null;
    const usuarioId = confirmados.get(bitrixId)?.usuario_id ?? (nombre ? buscar(nombre)?.id : null) ?? null;
    return { responsableId: activos.has(usuarioId) ? usuarioId : null, responsableNombre: nombre };
  };
};

const leerEnlaces = async (request) => {
  const conjunto = async (tabla, columna) => new Set((await run(`SELECT DISTINCT LTRIM(RTRIM(${columna})) AS codigo FROM ${tabla}`, [], request())).map(row => row.codigo));
  return { clientes: await conjunto('DATA_CLIENTES', 'codigo_cliente'), plantas: await conjunto('DATA_PLANTAS', 'codigo_planta') };
};

// ─── Copia de Comercial ────────────────────────────────────────────────────

const deComercial = async (request) => {
  const etapas = await leer('SELECT etapa_id, embudo_id, nombre, fase, orden FROM dbo.COM_BITRIX_ETAPAS ORDER BY embudo_id, orden, etapa_id', [], request());
  if (!etapas.length) throw httpError(409, 'La copia de Bitrix24 no tiene etapas: sincroniza primero en Comercial › Negociaciones Bitrix24.');
  const nombres = new Map((await leer('SELECT embudo_id, MAX(embudo) AS nombre FROM dbo.COM_BITRIX_NEGOCIACIONES GROUP BY embudo_id', [], request())).map(row => [row.embudo_id, row.nombre]));
  const [enlaces, responsable] = [await leerEnlaces(request), await leerResponsables(request)];
  const filas = await leer(`
    SELECT n.deal_id, n.embudo, n.etapa_id, n.titulo, n.monto, n.moneda, n.cotizacion, n.orden_compra, n.creada, n.modificada, n.cierre, n.responsable_id,
      emp.titulo AS empresa, emp.codigo AS empresa_codigo
    FROM dbo.COM_BITRIX_NEGOCIACIONES n LEFT JOIN dbo.COM_BITRIX_EMPRESAS emp ON emp.empresa_id = n.empresa_id`, [], request());
  return {
    origen: 'Comercial',
    embudos: [...new Set(etapas.map(etapa => etapa.embudo_id))].map(id => ({
      bitrixId: id,
      nombre: nombres.get(id) || `Embudo ${id} de Bitrix24`,
      etapas: etapas.filter(etapa => etapa.embudo_id === id).map((etapa, indice) => {
        const resultado = resultadoDeFase(etapa.fase);
        return { codigo: etapa.etapa_id, nombre: etapa.nombre, resultado, color: colorDeEtapa(resultado, indice) };
      }),
    })),
    negociaciones: filas.map(row => ({ ...filaDeComercial(row, enlaces), ...responsable(row.responsable_id) })),
    prospectos: [],
  };
};

const filaDeComercial = (row, enlaces) => ({
  bitrixId: row.deal_id,
  codigoEtapa: row.etapa_id,
  titulo: cortar(row.titulo, 255) || `Negociación ${row.deal_id}`,
  ...enlacesDatamet(row.empresa_codigo, enlaces),
  empresa: row.empresa || null,
  contacto: null, telefono: null, correo: null, descripcion: null,
  ...incluyeSegunEmbudo(row.embudo),
  ...importe(row.monto, row.moneda),
  cotizacion: row.cotizacion || null,
  ordenCompra: row.orden_compra || null,
  desde: row.modificada || row.creada || new Date(),
  exacta: false,
  cerradaEn: row.cierre || row.modificada || row.creada || new Date(),
  creadaEn: row.creada || row.modificada || new Date(),
});

// ─── Copia completa ────────────────────────────────────────────────────────

const META = Object.freeze({ CAMPOS_DEAL: 1, CAMPOS_COMPANY: 3, EMBUDOS: 6, ESTADOS: 7 });

const RESULTADO = Object.freeze({ success: 'GANADA', failure: 'PERDIDA', apology: 'PERDIDA' });

/** Etapas de un embudo de Bitrix24 con su color, desde la lista de estados. */
const etapasDe = (estados, entidad, prefijo = '') => estados.filter(estado => estado.ENTITY_ID === entidad)
  .sort((a, b) => Number(a.SORT) - Number(b.SORT))
  .map((estado, indice) => {
    const resultado = RESULTADO[semanticaDe(estado)] || 'ABIERTA';
    const color = String(estado.COLOR || estado.EXTRA?.COLOR || '').toLowerCase();
    return { codigo: `${prefijo}${estado.STATUS_ID}`, nombre: estado.NAME, resultado, color: /^#[0-9a-f]{6}$/.test(color) ? color : colorDeEtapa(resultado, indice) };
  });

const primero = (lista) => cortar(Array.isArray(lista) ? lista[0]?.VALUE : null, 150);
const persona = (fila) => cortar(`${fila?.NAME || ''} ${fila?.LAST_NAME || ''}`, 150);
/** Un correo de Bitrix24 puede traer cualquier cosa: solo se usa si lo parece. */
const correoDe = (fila) => { const correo = primero(fila?.EMAIL); return correo && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) ? correo : null; };
const contactoDe = (fila) => ({ contacto: persona(fila), telefono: primero(fila?.PHONE)?.slice(0, 60) || null, correo: correoDe(fila) });

const filaDeNegociacion = (deal, { definiciones, empresas, contactos, campoCodigo, enlaces, responsable }) => {
  const { fila } = mapNegociacion(deal, definiciones);
  const empresa = empresas.get(Number(deal.COMPANY_ID));
  const desde = fecha(deal.MOVED_TIME) || fecha(deal.DATE_CREATE) || new Date();
  return {
    bitrixId: fila.deal_id,
    codigoEtapa: fila.etapa_id,
    titulo: cortar(fila.titulo, 255) || `Negociación ${fila.deal_id}`,
    ...enlacesDatamet(campoCodigo ? empresa?.[campoCodigo] : null, enlaces),
    empresa: cortar(empresa?.TITLE, 255),
    ...contactoDe(contactos.get(Number(deal.CONTACT_ID))),
    descripcion: textoPlano(deal.COMMENTS) || null,
    ...incluyeSegunEmbudo(fila.embudo),
    ...importe(fila.monto, fila.moneda),
    cotizacion: fila.cotizacion || null,
    ordenCompra: fila.orden_compra || null,
    ...responsable(Number(deal.ASSIGNED_BY_ID)),
    desde, exacta: true, cerradaEn: desde, creadaEn: fecha(deal.DATE_CREATE) || desde,
  };
};

const filaDeProspecto = (lead, { empresas, campoCodigo, enlaces, responsable }) => {
  const empresa = empresas.get(Number(lead.COMPANY_ID));
  const desde = fecha(lead.MOVED_TIME) || fecha(lead.DATE_CREATE) || new Date();
  return {
    bitrixId: Number(lead.ID),
    codigoEtapa: `LEAD:${lead.STATUS_ID}`,
    titulo: cortar(lead.TITLE, 255) || `Prospecto ${lead.ID}`,
    ...enlacesDatamet(campoCodigo ? empresa?.[campoCodigo] : null, enlaces),
    empresa: cortar(lead.COMPANY_TITLE || empresa?.TITLE, 255),
    ...contactoDe(lead),
    descripcion: [textoPlano(lead.COMMENTS), textoPlano(lead.SOURCE_DESCRIPTION)].filter(Boolean).join('\n').slice(0, 2000) || null,
    incluyeVenta: false, incluyeCal: false, incluyeSt: false,
    ...importe(lead.OPPORTUNITY, lead.CURRENCY_ID),
    cotizacion: null, ordenCompra: null,
    ...responsable(Number(lead.ASSIGNED_BY_ID)),
    desde, exacta: true, cerradaEn: fecha(lead.DATE_CLOSED) || desde, creadaEn: fecha(lead.DATE_CREATE) || desde,
  };
};

const deCopiaCompleta = async (request) => {
  const registros = async (entidad) => (await run('SELECT bitrix_id, datos FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = @entidad',
    [['entidad', sql.VarChar(20), entidad]], request())).map(row => [row.bitrix_id, JSON.parse(row.datos)]);
  const meta = new Map(await registros('META'));
  const estados = meta.get(META.ESTADOS).resultado;
  const categorias = [...meta.get(META.EMBUDOS).resultado.categories].sort((a, b) => a.sort - b.sort);
  const embudos = categorias.map(({ id, name }) => ({ bitrixId: Number(id), nombre: name, etapas: etapasDe(estados, Number(id) ? `DEAL_STAGE_${id}` : 'DEAL_STAGE') }));

  const contexto = {
    definiciones: {
      embudos: new Map(categorias.map(({ id, name }) => [Number(id), name])),
      etapas: new Map(estados.filter(estado => /^DEAL_STAGE/.test(estado.ENTITY_ID)).map(estado => [String(estado.STATUS_ID), { nombre: estado.NAME, semantica: semanticaDe(estado) }])),
      campos: resolverCampos(meta.get(META.CAMPOS_DEAL).resultado),
    },
    campoCodigo: resolverCampos(meta.get(META.CAMPOS_COMPANY).resultado, { codigo: CAMPO_CODIGO_EMPRESA }).mapa.codigo,
    empresas: new Map(await registros('COMPANY')),
    contactos: new Map(await registros('CONTACT')),
    enlaces: await leerEnlaces(request),
    responsable: await leerResponsables(request),
  };
  return {
    origen: 'la copia completa',
    embudos: [{ bitrixId: PROSPECTOS, nombre: 'Prospectos', etapas: etapasDe(estados, 'STATUS', 'LEAD:') }, ...embudos],
    negociaciones: (await registros('DEAL')).map(([, deal]) => filaDeNegociacion(deal, contexto)),
    prospectos: (await registros('LEAD')).map(([, lead]) => filaDeProspecto(lead, contexto)),
  };
};

/** ¿Ya hay una copia completa correcta? */
const hayCopiaCompleta = async (request) => {
  const [row] = await run("SELECT TOP (1) 1 AS hay FROM dbo.CRM_BITRIX_COPIAS WHERE estado = 'OK'", [], request?.());
  return Boolean(row);
};

const leerFuente = async (request) => ((await hayCopiaCompleta(request)) ? deCopiaCompleta(request) : deComercial(request));

module.exports = { PROSPECTOS, enlacesDatamet, etapasDe, filaDeComercial, filaDeNegociacion, filaDeProspecto, hayCopiaCompleta, leer, leerFuente };

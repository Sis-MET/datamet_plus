/**
 * Lo que Bitrix24 sabía de una ficha, desde la copia completa: sus campos con
 * los nombres de allá, sus cambios de etapa, actividades, comentarios,
 * contactos, productos y facturas del CRM. Solo consulta.
 */
const { httpError, textoPlano } = require('./negociaciones.domain');
const { run, sql } = require('./negociaciones.db');

const MAX_FILAS = 300;
const META = Object.freeze({ DEAL: 1, LEAD: 2, ESTADOS: 7 });

// Las definiciones cambian solo con una copia: se leen una vez por copia.
let definiciones = { copia: null };
const leerDefiniciones = async () => {
  const [copia] = await run("SELECT MAX(id) AS id FROM dbo.CRM_BITRIX_COPIAS WHERE estado = 'OK'");
  if (!copia?.id) return null;
  if (definiciones.copia === copia.id) return definiciones;
  const filas = await run("SELECT entidad, bitrix_id, datos FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad IN ('META', 'USER')");
  const meta = new Map(filas.filter(fila => fila.entidad === 'META').map(fila => [fila.bitrix_id, JSON.parse(fila.datos).resultado]));
  const estados = meta.get(META.ESTADOS) || [];
  definiciones = {
    copia: copia.id,
    campos: { DEAL: meta.get(META.DEAL) || {}, LEAD: meta.get(META.LEAD) || {} },
    estado: new Map(estados.map(estado => [`${estado.ENTITY_ID}|${estado.STATUS_ID}`, estado.NAME])),
    etapa: new Map(estados.filter(estado => /^(DEAL_STAGE|STATUS$|SMART_INVOICE_STAGE)/.test(estado.ENTITY_ID)).map(estado => [`${estado.ENTITY_ID === 'STATUS' ? 'LEAD' : 'DEAL'}|${estado.STATUS_ID}`, estado.NAME])),
    usuario: new Map(filas.filter(fila => fila.entidad === 'USER').map(fila => {
      const { NAME, LAST_NAME } = JSON.parse(fila.datos);
      return [fila.bitrix_id, `${NAME || ''} ${LAST_NAME || ''}`.trim() || null];
    })),
  };
  return definiciones;
};

const vacio = (valor) => valor === null || valor === undefined || valor === '' || valor === false || (Array.isArray(valor) && !valor.length);

/** Valor de un campo propio en palabras, según su tipo en Bitrix24. */
const valorCampo = (campo, valor) => {
  const lista = Array.isArray(valor) ? valor : [valor];
  const textos = lista.map((item) => {
    if (vacio(item)) return null;
    if (campo.type === 'enumeration') return campo.items?.find(opcion => String(opcion.ID) === String(item))?.VALUE || String(item);
    if (campo.type === 'boolean') return ['1', 'Y', 'true'].includes(String(item)) ? 'Sí' : null;
    if (campo.type === 'date' || campo.type === 'datetime') return String(item).slice(0, 10).split('-').reverse().join('/');
    if (campo.type === 'url') return String(item).split('|')[0];
    return textoPlano(item, 1000);
  }).filter(Boolean);
  return textos.join(' · ') || null;
};

const etiqueta = (clave, campo) => campo.listLabel || campo.formLabel || campo.title || clave;

/** Campos propios con valor y archivos adjuntos (solo cuántos: su contenido no está en la copia). */
const describirCampos = (campos, registro) => {
  const propios = Object.entries(campos).filter(([clave]) => clave.startsWith('UF_') && !vacio(registro[clave]));
  return {
    campos: propios.filter(([, campo]) => campo.type !== 'file').map(([clave, campo]) => ({ nombre: etiqueta(clave, campo), valor: valorCampo(campo, registro[clave]) })).filter(item => item.valor),
    archivos: propios.filter(([, campo]) => campo.type === 'file').map(([clave, campo]) => ({ nombre: etiqueta(clave, campo), cantidad: [registro[clave]].flat().length })),
  };
};

const TIPOS_ACTIVIDAD = Object.freeze({ 1: 'Reunión', 2: 'Llamada', 3: 'Tarea', 4: 'Correo', 6: 'Actividad' });
const PROVEEDORES = Object.freeze({ CRM_TODO: 'Actividad', CRM_TASKS_TASK: 'Tarea', CRM_TASKS_TASK_COMMENT: 'Comentario de tarea', CRM_WEBFORM: 'Formulario web', IMOPENLINES_SESSION: 'Chat' });

const fechaIso = (valor) => { const d = new Date(valor); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
const iso = (fecha) => (fecha instanceof Date ? fecha.toISOString() : null);
const numero = (valor) => (Number(valor) > 0 ? Number(valor) : null);

const detalle = async (negociacionId) => {
  const [ficha] = await run('SELECT bitrix_id, bitrix_prospecto_id FROM dbo.CRM_NEGOCIACIONES WHERE id = @id', [['id', sql.Int, negociacionId]]);
  if (!ficha) throw httpError(404, 'La negociación no existe.');
  const entidad = ficha.bitrix_id ? 'DEAL' : 'LEAD';
  const bitrixId = ficha.bitrix_id ?? ficha.bitrix_prospecto_id;
  if (!bitrixId) return { disponible: false, motivo: 'Esta ficha se creó en DataMET+.' };
  const def = await leerDefiniciones();
  if (!def) return { disponible: false, motivo: 'Falta la copia completa de Bitrix24.' };

  const params = () => [['entidad', sql.VarChar(20), entidad], ['id', sql.Int, bitrixId]];
  const [[propio], hijos] = await Promise.all([
    run('SELECT datos FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = @entidad AND bitrix_id = @id', params()),
    run(`SELECT TOP (${MAX_FILAS}) entidad, bitrix_id, fecha, datos FROM dbo.CRM_BITRIX_REGISTROS WHERE padre = @entidad AND padre_id = @id ORDER BY fecha DESC, bitrix_id DESC`, params()),
  ]);
  if (!propio) return { disponible: false, motivo: 'La copia completa no tiene esta ficha.' };
  const registro = JSON.parse(propio.datos);
  const de = (nombre) => hijos.filter(hijo => hijo.entidad === nombre).map(hijo => ({ id: hijo.bitrix_id, fecha: iso(hijo.fecha), datos: JSON.parse(hijo.datos) }));

  const ids = [...new Set([Number(registro.CONTACT_ID), ...de('DEAL_CONTACTS').flatMap(({ datos }) => datos.map(item => Number(item.CONTACT_ID)))].filter(Boolean))].slice(0, 50);
  const contactos = ids.length
    ? await run(`SELECT datos FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = 'CONTACT' AND bitrix_id IN (${ids.map((_, i) => `@c${i}`).join(', ')})`, ids.map((id, i) => [`c${i}`, sql.Int, id]))
    : [];
  const valores = (lista) => (lista || []).map(item => item.VALUE).filter(Boolean);

  return {
    disponible: true,
    tipo: entidad === 'DEAL' ? 'negociación' : 'prospecto',
    numero: bitrixId,
    tipoNegociacion: def.estado.get(`DEAL_TYPE|${registro.TYPE_ID}`) || null,
    fuente: def.estado.get(`SOURCE|${registro.SOURCE_ID}`) || null,
    ...describirCampos(def.campos[entidad], registro),
    contactos: contactos.map(({ datos }) => JSON.parse(datos)).map(fila => ({
      nombre: `${fila.NAME || ''} ${fila.LAST_NAME || ''}`.trim() || 'Sin nombre', cargo: fila.POST || null, telefonos: valores(fila.PHONE), correos: valores(fila.EMAIL),
    })),
    productos: de('DEAL_PRODUCTS').flatMap(({ datos }) => datos).map(fila => ({ nombre: fila.PRODUCT_NAME, cantidad: numero(fila.QUANTITY), precio: numero(fila.PRICE) })),
    facturas: de('INVOICE').map(({ id, datos }) => ({ id, titulo: datos.title, monto: numero(datos.opportunity), moneda: datos.currencyId, etapa: def.etapa.get(`DEAL|${datos.stageId}`) || null, fecha: datos.begindate?.slice(0, 10) || null })),
    etapas: de(`ETAPA_${entidad}`).map(({ fecha, datos }) => ({ fecha, etapa: def.etapa.get(`${entidad}|${datos.STAGE_ID ?? datos.STATUS_ID}`) || datos.STAGE_ID || datos.STATUS_ID })),
    comentarios: de(`COMMENTS_${entidad}`).flatMap(({ datos }) => datos).reverse().map(datos => ({
      id: Number(datos.ID), fecha: fechaIso(datos.CREATED), autor: def.usuario.get(Number(datos.AUTHOR_ID)) || null, texto: textoPlano(datos.COMMENT, 4000), archivos: Object.values(datos.FILES || {}).map(archivo => archivo?.name).filter(Boolean),
    })),
    actividades: de('ACTIVITY').map(({ id, fecha, datos }) => ({
      id, fecha, tipo: PROVEEDORES[datos.PROVIDER_ID] || TIPOS_ACTIVIDAD[datos.TYPE_ID] || 'Actividad', asunto: textoPlano(datos.SUBJECT, 300) || null, texto: textoPlano(datos.DESCRIPTION, 3000) || null,
      responsable: def.usuario.get(Number(datos.RESPONSIBLE_ID)) || null, completada: datos.COMPLETED === 'Y',
    })),
    recortado: hijos.length === MAX_FILAS,
  };
};

module.exports = { describirCampos, detalle, valorCampo };

'use strict';

/**
 * Configuración de los equipos de DataMET en las cotizaciones de Bitrix24
 * (Comercial, fase 4), leída de backend/.env. Por omisión está apagada.
 *
 *   BITRIX_EQUIPOS_ESCRITURA     «real» escribe las listas en Bitrix24;
 *                                «prueba» lee Bitrix24 y DataMET y registra lo
 *                                que enviaría, sin escribir nada; sin valor (o
 *                                cualquier otro), desactivada.
 *   BITRIX_EQUIPOS_WEBHOOK_URL   webhook entrante exclusivo de esta función
 *                                (permiso crm), creado por un usuario técnico
 *                                con permisos limitados. No puede ser el de
 *                                BITRIX_WEBHOOK_URL. Es un secreto.
 *   BITRIX_EQUIPOS_CAMPO         campo de la compañía que guarda la lista
 *                                (texto, múltiple), p. ej. UF_CRM_1764000000.
 *   BITRIX_EQUIPOS_CAMPO_CODIGO  campo «Codigo cliente» de la compañía
 *                                (UF_CRM_1551906532214 por omisión).
 *   BITRIX_EQUIPOS_MINUTOS       cada cuántos minutos revisa las cotizaciones
 *                                (1 a 60; 2).
 *   BITRIX_EQUIPOS_DIAS          días sin cotizaciones abiertas tras los que se
 *                                borra la lista de la compañía (7 a 365; 90).
 *   BITRIX_EQUIPOS_MAX_BYTES     tamaño máximo de una lista (5000 a 200000;
 *                                60000). Una planta que lo supera no se envía.
 */
const { resolverWebhook } = require('./comercial.bitrix.config');

const MODOS = ['real', 'prueba'];

const texto = (env, nombre) => String(env[nombre] ?? '').trim();

const entero = (env, nombre, { min, max, omision }) => {
  const valor = Number(texto(env, nombre) || omision);
  return Number.isFinite(valor) ? Math.min(max, Math.max(min, Math.round(valor))) : omision;
};

const leerConfigEquipos = (env = process.env) => {
  const modoTexto = texto(env, 'BITRIX_EQUIPOS_ESCRITURA').toLowerCase();
  const modo = MODOS.includes(modoTexto) ? modoTexto : 'desactivada';
  const webhook = resolverWebhook({ BITRIX_WEBHOOK_URL: texto(env, 'BITRIX_EQUIPOS_WEBHOOK_URL') });
  const general = resolverWebhook({ BITRIX_WEBHOOK_URL: texto(env, 'BITRIX_WEBHOOK_URL') });
  const campo = texto(env, 'BITRIX_EQUIPOS_CAMPO');

  let error = webhook.error ? webhook.error.replace('BITRIX_WEBHOOK_URL', 'BITRIX_EQUIPOS_WEBHOOK_URL') : null;
  if (!error && webhook.url && general.url && webhook.url === general.url) {
    error = 'BITRIX_EQUIPOS_WEBHOOK_URL debe ser un webhook exclusivo, distinto de BITRIX_WEBHOOK_URL.';
  }
  if (!error && modo !== 'desactivada' && !webhook.url) error = 'Falta BITRIX_EQUIPOS_WEBHOOK_URL.';
  if (!error && modo !== 'desactivada' && !campo) error = 'Falta BITRIX_EQUIPOS_CAMPO (el campo de la compañía que guarda la lista).';

  return Object.freeze({
    modo,
    activo: modo !== 'desactivada' && !error,
    error,
    webhookUrl: webhook.url || null,
    webhookSecret: webhook.secret || null,
    portal: webhook.portal || null,
    campo: campo || null,
    campoCodigo: texto(env, 'BITRIX_EQUIPOS_CAMPO_CODIGO') || 'UF_CRM_1551906532214',
    minutos: entero(env, 'BITRIX_EQUIPOS_MINUTOS', { min: 1, max: 60, omision: 2 }),
    dias: entero(env, 'BITRIX_EQUIPOS_DIAS', { min: 7, max: 365, omision: 90 }),
    maxBytes: entero(env, 'BITRIX_EQUIPOS_MAX_BYTES', { min: 5000, max: 200000, omision: 60000 }),
  });
};

module.exports = { leerConfigEquipos };

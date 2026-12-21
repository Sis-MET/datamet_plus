'use strict';

/**
 * Equipos de DataMET en las cotizaciones de Bitrix24 (Comercial, fase 4):
 * un ciclo cada BITRIX_EQUIPOS_MINUTOS (2 por omisión), solo si
 * BITRIX_EQUIPOS_ESCRITURA es «real» o «prueba» y la configuración está
 * completa. Sin la migración 038 espera en silencio.
 */
const equipos = require('./comercial.bitrix.equipos');
const { recordFailure } = require('./system.failures');

let timer = null;
let avisoTablas = false;
let ultimoError = null;

const tick = async () => {
  try {
    const r = await equipos.ciclo();
    ultimoError = null;
    if (r.enviadas || r.borradas || r.errores.length) {
      console.log(`Equipos en cotizaciones (${r.modo}): ${r.enviadas} enviadas, ${r.borradas} borradas, ${r.errores.length} con error.`);
    }
  } catch (error) {
    if (error.statusCode === 503 && /migración 038/.test(error.message)) {
      if (!avisoTablas) {
        console.warn(`Equipos en cotizaciones en espera: ${error.message}`);
        avisoTablas = true;
      }
      return;
    }
    // El mismo error en cada ciclo se registra una vez.
    if (error.message === ultimoError) return;
    ultimoError = error.message;
    console.error('Equipos en cotizaciones:', error.message);
    recordFailure({ origen: 'TAREA', error, mensaje: `Equipos en cotizaciones de Bitrix24: ${error.message}` });
  }
};

const startComercialEquiposScheduler = () => {
  if (timer) return;
  const c = equipos.config();
  if (c.modo === 'desactivada') return;
  if (!c.activo) {
    console.warn(`Equipos en cotizaciones (Bitrix24) sin iniciar: ${c.error}`);
    return;
  }
  timer = setInterval(tick, c.minutos * 60 * 1000);
  timer.unref();
  setTimeout(tick, 30 * 1000).unref();
  console.log(`Equipos en cotizaciones de Bitrix24 cada ${c.minutos} min (modo ${c.modo}).`);
};

const stopComercialEquiposScheduler = () => {
  clearInterval(timer);
  timer = null;
};

module.exports = { startComercialEquiposScheduler, stopComercialEquiposScheduler };

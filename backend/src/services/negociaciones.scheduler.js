/**
 * Tareas de Negociaciones: las alertas, cada minuto; y la copia completa de
 * Bitrix24 con su carga, cada BITRIX_COPIA_HORAS, solo si BITRIX_COPIA_ENABLED
 * es true. Sin sus migraciones esperan en silencio.
 */
const alertas = require('./alertas.service');
const carga = require('./negociaciones.carga');
const copia = require('./negociaciones.copia');
const { recordFailure } = require('./system.failures');

const timers = [];

const tarea = (nombre, trabajo) => async () => {
  try {
    await trabajo();
  } catch (error) {
    if (error.statusCode === 503) return;
    console.error(`${nombre}:`, error.message);
    recordFailure({ origen: 'TAREA', error, mensaje: `${nombre}: ${error.message}` });
  }
};

const repetir = (trabajo, cada, primera) => {
  timers.push(setInterval(trabajo, cada), setTimeout(trabajo, primera));
  for (const timer of timers) timer.unref();
};

const startNegociacionesScheduler = (env = process.env) => {
  if (timers.length) return;
  repetir(tarea('Alertas', alertas.procesar), 60 * 1000, 20 * 1000);
  if (String(env.BITRIX_COPIA_ENABLED || '').trim().toLowerCase() !== 'true') return;
  const horas = Math.min(24, Math.max(1, Number(env.BITRIX_COPIA_HORAS) || 6));
  repetir(tarea('Copia completa de Bitrix24', async () => {
    await copia.copiar({ por: 'automática', completa: await copia.tocaCompleta() });
    await carga.cargar({ usuario: 'automática' });
  }), horas * 60 * 60 * 1000, 5 * 60 * 1000);
  console.log(`Copia completa de Bitrix24 cada ${horas} h.`);
};

const stopNegociacionesScheduler = () => {
  for (const timer of timers.splice(0)) clearTimeout(timer);
};

module.exports = { startNegociacionesScheduler, stopNegociacionesScheduler };

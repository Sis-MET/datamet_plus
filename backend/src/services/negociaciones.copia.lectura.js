/**
 * Lectura de Bitrix24 para la copia completa: páginas en lotes y un cliente
 * que solo admite métodos de lectura. No usa la base de datos.
 */
const { consultaBitrix } = require('./comercial.bitrix.domain');

const PAGINA = 50;
// Llamadas por lote. Bitrix24 admite 50; con todos los campos conviene menos.
const LOTE = 25;
const PAUSA_MS = 400;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const SOLO_LECTURA = /\.(list|get|fields)$/i;

/**
 * Rechaza todo lo que no sea leer, también dentro de un lote. `ocultar` quita
 * de un texto la clave del webhook: Bitrix24 la incluye en los enlaces a los
 * archivos (urlMachine) y no se debe guardar.
 */
const soloLectura = (client) => ({
  ocultar: client.redact || (texto => texto),
  call: async (metodo, params = {}) => {
    const metodos = metodo === 'batch' ? Object.values(params.cmd || {}).map(cmd => String(cmd).split('?')[0]) : [metodo];
    const prohibido = metodos.find(nombre => !SOLO_LECTURA.test(nombre));
    if (prohibido || !metodos.length) throw new Error(`La copia de Bitrix24 solo lee: ${prohibido || 'lote vacío'} no está permitido.`);
    return client.call(metodo, params);
  },
});

/** Las filas de una respuesta: una lista, o la lista dentro de items, tasks… */
const filasDe = (resultado) => {
  if (Array.isArray(resultado)) return resultado;
  if (!resultado || typeof resultado !== 'object') return [];
  return Object.values(resultado).find(Array.isArray) || [];
};

/**
 * Ejecuta muchas llamadas en lotes. `llamadas` es [{ clave, metodo, params }];
 * por cada una llama a `recibir(clave, { resultado, total, siguiente })`. Una que falla dentro
 * del lote se repite sola, y si vuelve a fallar la copia se detiene.
 */
const enLotes = async (client, llamadas, recibir, { lote = LOTE, pausa = PAUSA_MS } = {}) => {
  for (let i = 0; i < llamadas.length; i += lote) {
    const grupo = llamadas.slice(i, i + lote);
    const body = await client.call('batch', {
      halt: 0,
      cmd: Object.fromEntries(grupo.map((llamada, j) => [`c${j}`, `${llamada.metodo}?${consultaBitrix(llamada.params)}`])),
    });
    const respuesta = body?.result || {};
    for (const [j, llamada] of grupo.entries()) {
      const clave = `c${j}`;
      if (respuesta.result_error?.[clave] || respuesta.result?.[clave] === undefined) {
        const sola = await client.call(llamada.metodo, llamada.params);
        await recibir(llamada.clave, { resultado: sola.result, total: sola.total, siguiente: sola.next });
      } else {
        await recibir(llamada.clave, {
          resultado: respuesta.result[clave], total: respuesta.result_total?.[clave], siguiente: respuesta.result_next?.[clave],
        });
      }
    }
    if (i + lote < llamadas.length) await sleep(pausa);
  }
};

/**
 * Todas las filas de un método de lista, en orden de ID. Entrega cada página a
 * `guardar(filas)` y devuelve cuántas leyó y cuántas dice tener Bitrix24.
 */
const leerLista = async (client, metodo, params, guardar, opciones = {}) => {
  const primera = await client.call(metodo, { ...params, start: 0 });
  const filas = filasDe(primera.result);
  const total = Number(primera.total ?? filas.length);
  await guardar(filas);
  let leidos = filas.length;
  const llamadas = [];
  for (let start = PAGINA; start < total; start += PAGINA) llamadas.push({ clave: start, metodo, params: { ...params, start } });
  await enLotes(client, llamadas, async (_, { resultado }) => {
    const pagina = filasDe(resultado);
    leidos += pagina.length;
    await guardar(pagina);
  }, opciones);
  return { leidos, total };
};

module.exports = { enLotes, filasDe, leerLista, soloLectura };

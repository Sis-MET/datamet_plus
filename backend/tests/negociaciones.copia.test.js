const test = require('node:test');
const assert = require('node:assert/strict');
const { createBitrixClient } = require('../src/services/bitrix.client');
const { describirCampos } = require('../src/services/negociaciones.bitrix');
const { enLotes, filasDe, leerLista, soloLectura } = require('../src/services/negociaciones.copia.lectura');

/** Bitrix24 de mentira: 130 registros, páginas de 50 y lotes. `fallar` hace fallar una página dentro del lote. */
const falso = ({ total = 130, fallar = null } = {}) => {
  const llamadas = [];
  const pagina = (start) => ({
    result: Array.from({ length: Math.max(0, Math.min(50, total - start)) }, (_, i) => ({ ID: String(start + i + 1) })), total, ...(start + 50 < total ? { next: start + 50 } : {}),
  });
  return {
    llamadas,
    call: async (metodo, params) => {
      llamadas.push(metodo);
      if (metodo !== 'batch') return pagina(params.start);
      const resultado = { result: {}, result_error: {}, result_total: {}, result_next: {} };
      for (const [clave, cmd] of Object.entries(params.cmd)) {
        const start = Number(/start=(\d+)/.exec(cmd)[1]);
        if (start === fallar) resultado.result_error[clave] = { error: 'X' };
        else { resultado.result[clave] = pagina(start).result; resultado.result_total[clave] = total; }
      }
      return { result: resultado };
    },
  };
};

test('lee todas las páginas en lotes, sin repetir ni saltar', async () => {
  for (const [total, fallar] of [[130, null], [130, 50], [50, null], [0, null]]) {
    const ids = [];
    const client = falso({ total, fallar });
    const cuenta = await leerLista(soloLectura(client), 'crm.deal.list', { order: { ID: 'ASC' } }, async (filas) => { ids.push(...filas.map(fila => Number(fila.ID))); }, { pausa: 0 });
    assert.deepEqual(cuenta, { leidos: total, total });
    assert.deepEqual(ids.sort((a, b) => a - b), Array.from({ length: total }, (_, i) => i + 1));
  }
});

test('el cliente de la copia no puede modificar Bitrix24, tampoco dentro de un lote', async () => {
  const client = falso();
  const seguro = soloLectura(client);
  await assert.rejects(seguro.call('crm.deal.update', { id: 1 }), /solo lee/);
  await assert.rejects(seguro.call('batch', { cmd: { a: 'crm.deal.list?start=0', b: 'crm.deal.delete?id=1' } }), /crm\.deal\.delete/);
  await assert.rejects(enLotes(seguro, [{ clave: 1, metodo: 'crm.deal.add', params: {} }], () => {}), /solo lee/);
  await assert.rejects(seguro.call('batch', {}), /lote vacío/);
  assert.deepEqual(client.llamadas, []);
});

test('la clave del webhook nunca queda en lo que se guarda', () => {
  const client = createBitrixClient({ webhookUrl: 'https://example.com/rest/1/clavesecreta/', webhookSecret: 'clavesecreta', fetchImpl: () => {} });
  const texto = soloLectura(client).ocultar(JSON.stringify({ urlMachine: 'https://example.com/rest/1/clavesecreta/crm.controller.item.getFile/?id=1' }));
  assert.doesNotMatch(texto, /clavesecreta/);
  assert.doesNotThrow(() => JSON.parse(texto));
});

test('el cliente de Bitrix24 admite lotes', async () => {
  const client = createBitrixClient({ webhookUrl: 'https://example.com/rest/1/clave/', fetchImpl: async () => new Response('{"result":{"result":{}}}') });
  assert.deepEqual(await client.call('batch', { cmd: {} }), { result: { result: {} } });
  await assert.rejects(client.call('otro', {}), /inválido/);
});

test('encuentra las filas en cada forma de respuesta y nombra los campos propios', () => {
  assert.deepEqual([filasDe([1]), filasDe({ items: [2] }), filasDe({}), filasDe(null)], [[1], [2], [], []]);
  const campos = {
    TITLE: { type: 'string' },
    UF_CRM_1: { type: 'enumeration', listLabel: 'Regional', items: [{ ID: '7', VALUE: 'La Paz' }, { ID: '8', VALUE: 'Santa Cruz' }] },
    UF_CRM_2: { type: 'date', formLabel: 'Fecha' }, UF_CRM_3: { type: 'boolean', listLabel: '¿Facturado?' }, UF_CRM_4: { type: 'file', listLabel: 'Adjunto' }, UF_CRM_5: { type: 'string', listLabel: 'Vacío' },
  };
  const { campos: valores, archivos } = describirCampos(campos, { TITLE: 'T', UF_CRM_1: ['7', '8'], UF_CRM_2: '2026-12-23T03:00:00+03:00', UF_CRM_3: '1', UF_CRM_4: [{ id: 1 }, { id: 2 }], UF_CRM_5: '' });
  assert.deepEqual(valores, [{ nombre: 'Regional', valor: 'La Paz · Santa Cruz' }, { nombre: 'Fecha', valor: '23/12/2026' }, { nombre: '¿Facturado?', valor: 'Sí' }]);
  assert.deepEqual(archivos, [{ nombre: 'Adjunto', cantidad: 2 }]);
});

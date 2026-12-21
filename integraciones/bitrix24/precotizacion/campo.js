/*
 * Lo que se ve en la ficha de la cotización en lugar de los datos guardados:
 * versión y estado, sin costos. Solo lee; los cambios se hacen en la pestaña.
 *
 * El valor que Bitrix24 pasa al abrir la ficha no siempre llega legible (visto
 * el 01/12/2026), así que se lee la cotización.
 */
(function () {
  'use strict';
  if (!window.BX24) return;
  const N = window.PrecotNucleo;
  const COTIZACION = 7;

  function escribir(texto) {
    document.getElementById('texto').textContent = texto;
    try { BX24.fitWindow(); } catch (err) { /* fuera de Bitrix24 */ }
  }

  function mostrar(doc) {
    escribir('Versión ' + doc.version + ' · ' + N.ESTADOS[doc.estado] + '. Los costos están en la pestaña «Precotización» de la negociación.');
  }

  function opciones() {
    const o = (BX24.placement.info() || {}).options;
    if (typeof o !== 'string') return o || {};
    try { return JSON.parse(o) || {}; } catch (err) { return {}; }
  }

  BX24.init(() => {
    const o = opciones();
    const directo = N.leer(o.VALUE && typeof o.VALUE === 'object' ? JSON.stringify(o.VALUE) : o.VALUE);
    if (directo) return mostrar(directo);
    const id = Number(o.ENTITY_VALUE_ID || (o.ENTITY_DATA || {}).entityId);
    if (!id) return escribir('Se ve en la pestaña «Precotización» de la negociación.');
    BX24.callMethod('crm.item.get', { entityTypeId: COTIZACION, id }, (r) => {
      if (r.error()) return escribir('Se ve en la pestaña «Precotización» de la negociación.');
      const item = (r.data() || {}).item || {};
      const clave = Object.keys(item).find((k) => /precot_?costos$/i.test(k));
      const doc = N.leer(clave && item[clave]);
      if (doc) mostrar(doc);
      else escribir('Sin precotización.');
    });
  });
}());

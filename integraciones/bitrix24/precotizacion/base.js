/* Lo que comparten la pestaña y la configuración: Bitrix24 y la pantalla. */
(function () {
  'use strict';

  const N = window.PrecotNucleo;
  const P = { NEGOCIACION: 2, COMPANIA: 4, COTIZACION: 7, PLACEMENT: 'CRM_DEAL_DETAIL_TAB' };

  P.explicar = function (mensaje) {
    const t = N.texto(mensaje).replace(/<[^>]+>/g, ' ').trim();
    if (/access denied|acceso denegado|insufficient|permission/i.test(t)) return 'No tiene permiso en Bitrix24 para esta acción (' + t + ').';
    return t || 'Bitrix24 no respondió.';
  };

  /** Todo se hace con los permisos de quien usa la pestaña: no hay claves. */
  P.llamar = function (metodo, params) {
    return new Promise((ok, mal) => {
      BX24.callMethod(metodo, params || {}, (r) => {
        const error = r.error();
        if (!error) return ok(r.data());
        const ex = (error && error.ex) || {};
        mal(new Error(P.explicar(ex.error_description || ex.error || String(error))));
      });
    });
  };

  P.opcion = function (nombre) {
    try { return N.texto(BX24.appOption.get(nombre)); } catch (err) { return ''; }
  };

  P.guardarOpcion = function (nombre, valor) {
    return new Promise((ok, mal) => {
      try { BX24.appOption.set(nombre, valor, () => ok()); } catch (err) { mal(err); }
    });
  };

  P.config = function () { return N.leerConfig(P.opcion('config')); };

  P.ajustar = function () {
    try { BX24.fitWindow(); } catch (err) { /* fuera de Bitrix24 */ }
  };

  /** Crea un elemento. Los textos siempre entran como texto, nunca como HTML. */
  P.h = function (etiqueta, props, ...hijos) {
    const el = document.createElement(etiqueta);
    Object.entries(props || {}).forEach(([k, v]) => {
      if (v == null || v === false) return;
      if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (k === 'clase') el.className = v;
      else if (k === 'valor') el.value = v;
      else if (k === 'marcado') el.checked = Boolean(v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    });
    hijos.flat(Infinity).forEach((c) => {
      if (c == null || c === false || c === '') return;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    });
    return el;
  };

  P.boton = function (texto, accion, clase) {
    return P.h('button', { type: 'button', clase: clase || '', onclick: accion }, texto);
  };

  P.pintar = function (...hijos) {
    document.getElementById('app').replaceChildren(...hijos.flat(Infinity).filter(Boolean));
    P.ajustar();
  };

  P.aviso = function (titulo, detalle, tipo, acciones) {
    return P.h('div', { clase: 'aviso ' + (tipo || ''), role: tipo === 'mal' ? 'alert' : null },
      P.h('strong', null, titulo),
      detalle && P.h('p', null, detalle),
      acciones && acciones.length ? P.h('div', { clase: 'acciones' }, acciones) : null);
  };

  window.Precot = P;
}());

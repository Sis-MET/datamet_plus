/*
 * Reglas de la pestaña «Equipos DataMET» sin Bitrix24 ni pantalla, para poder
 * probarlas (backend/tests/comercial.bitrix.equipos.test.js).
 *
 * Cada línea de la lista empieza con el código Métrica del equipo:
 *   0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g
 * Ese código identifica el equipo al agregarlo o quitarlo de la cotización.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.EquiposNucleo = fabrica();
}(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var SEPARADOR = ' · ';

  function texto(valor) {
    return String(valor == null ? '' : valor).trim();
  }

  /** Lo que dice un campo múltiple de Bitrix24, como lista de textos. */
  function valores(valor) {
    return (Array.isArray(valor) ? valor : (valor ? [valor] : [])).map(texto).filter(Boolean);
  }

  function codigoDeLinea(linea) {
    return texto(linea).split(SEPARADOR)[0].trim();
  }

  function partes(linea) {
    var p = texto(linea).split(SEPARADOR);
    return { codigo: p[0].trim(), instrumento: (p[1] || '').trim(), detalle: p.slice(2).join(SEPARADOR) };
  }

  function sinAcentos(valor) {
    return texto(valor).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /** Líneas que contienen todas las palabras buscadas (sin importar tildes). */
  function filtrar(lineas, busqueda) {
    var palabras = sinAcentos(busqueda).split(/\s+/).filter(Boolean);
    var lista = valores(lineas);
    if (!palabras.length) return lista;
    return lista.filter(function (linea) {
      var t = sinAcentos(linea);
      return palabras.every(function (p) { return t.indexOf(p) !== -1; });
    });
  }

  function codigosEn(lineas) {
    var mapa = {};
    valores(lineas).forEach(function (linea) { mapa[codigoDeLinea(linea)] = true; });
    return mapa;
  }

  /**
   * Agrega a lo que ya tiene la cotización las líneas nuevas cuyo código no
   * está. Conserva todo lo anterior, incluido lo escrito a mano.
   */
  function combinar(actuales, nuevas) {
    var lineas = valores(actuales);
    var codigos = codigosEn(lineas);
    var agregadas = 0;
    valores(nuevas).forEach(function (linea) {
      var codigo = codigoDeLinea(linea);
      if (codigos[codigo]) return;
      codigos[codigo] = true;
      lineas.push(linea);
      agregadas += 1;
    });
    return { lineas: lineas, agregadas: agregadas };
  }

  function quitar(actuales, codigo) {
    return valores(actuales).filter(function (linea) { return codigoDeLinea(linea) !== codigo; });
  }

  function iguales(a, b) {
    var x = valores(a);
    var y = valores(b);
    return x.length === y.length && x.every(function (linea, i) { return linea === y[i]; });
  }

  /** UF_CRM_123, ufCrm_123 o uf_crm_123 → UF_CRM_123. */
  function nombreCampo(codigo) {
    var t = texto(codigo);
    var m = /^uf_?crm_?(.+)$/i.exec(t);
    return m ? 'UF_CRM_' + m[1].toUpperCase() : t.toUpperCase();
  }

  /** Busca un campo de crm.item.fields; devuelve su clave camelCase o null. */
  function resolverCampo(campos, codigo) {
    if (!codigo) return null;
    var buscado = nombreCampo(codigo);
    var claves = Object.keys(campos || {});
    for (var i = 0; i < claves.length; i += 1) {
      var def = campos[claves[i]] || {};
      if (claves[i] === codigo || texto(def.upperName).toUpperCase() === buscado) return claves[i];
    }
    return null;
  }

  return {
    SEPARADOR: SEPARADOR,
    codigoDeLinea: codigoDeLinea,
    codigosEn: codigosEn,
    combinar: combinar,
    filtrar: filtrar,
    iguales: iguales,
    nombreCampo: nombreCampo,
    partes: partes,
    quitar: quitar,
    resolverCampo: resolverCampo,
    valores: valores,
  };
}));

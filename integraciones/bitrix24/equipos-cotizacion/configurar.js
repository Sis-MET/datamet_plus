/*
 * Configuración de la app «Equipos DataMET» (solo administradores): qué campo
 * de la compañía guarda la lista y quién ve la pestaña de la cotización.
 * Se usa al instalar (install.html) y al abrir la app desde su menú.
 */
(function () {
  'use strict';

  var PLACEMENT = 'CRM_QUOTE_DETAIL_TAB';
  var $ = function (id) { return document.getElementById(id); };

  function llamar(metodo, params) {
    return new Promise(function (ok, mal) {
      BX24.callMethod(metodo, params || {}, function (r) {
        var error = r.error();
        if (!error) return ok(r.data());
        var ex = (error && error.ex) || {};
        mal(new Error(ex.error_description || ex.error || String(error)));
      });
    });
  }

  function opcion(nombre) {
    try {
      return String(BX24.appOption.get(nombre) || '').trim();
    } catch (err) {
      return '';
    }
  }

  function guardarOpcion(nombre, valor) {
    return new Promise(function (ok, mal) {
      try {
        BX24.appOption.set(nombre, valor, function () { ok(); });
      } catch (err) {
        mal(err);
      }
    });
  }

  function estado(texto, tipo) {
    $('config-estado').textContent = texto || '';
    $('config-estado').className = 'estado' + (tipo ? ' ' + tipo : '');
    try { BX24.fitWindow(); } catch (err) { /* fuera de Bitrix24 */ }
  }

  /** index.html junto a esta página, sin parámetros. */
  function direccionPorOmision() {
    var url = new URL('index.html', window.location.href);
    url.search = '';
    url.hash = '';
    return url.href;
  }

  function ocupado(si) {
    $('guardar').disabled = si;
    $('retirar').disabled = si;
  }

  async function instalar(enInstalacion) {
    var campo = $('campo-lista').value.trim();
    var direccion = $('direccion').value.trim() || direccionPorOmision();
    var soloYo = $('alcance-yo').checked;
    if (!/^uf_?crm_?\w+$/i.test(campo)) return estado('Escriba el código del campo de la compañía (UF_CRM_…).', 'mal');
    if (!/^https:\/\//i.test(direccion)) return estado('La dirección de la pestaña debe empezar con https://.', 'mal');
    ocupado(true);
    estado('Guardando…');
    try {
      var yo = await llamar('profile');
      var campos = (await llamar('crm.item.fields', { entityTypeId: 4 })).fields;
      var clave = window.EquiposNucleo.resolverCampo(campos, campo);
      if (!clave) throw new Error('La compañía no tiene el campo ' + campo + '.');
      if (!campos[clave].isMultiple || campos[clave].type !== 'string') {
        throw new Error('El campo ' + campo + ' debe ser de texto y admitir varios valores.');
      }
      await guardarOpcion('campoLista', campo);
      await guardarOpcion('direccion', direccion);
      await llamar('placement.unbind', { PLACEMENT: PLACEMENT, HANDLER: direccion }).catch(function () {});
      var params = {
        PLACEMENT: PLACEMENT,
        HANDLER: direccion,
        TITLE: 'Equipos DataMET',
        DESCRIPTION: 'Instrumentos del cliente registrados en DataMET',
      };
      if (soloYo) params.USER_ID = Number(yo.ID);
      await llamar('placement.bind', params);
      estado(soloYo
        ? 'Listo. La pestaña «Equipos DataMET» aparece solo para usted en las cotizaciones.'
        : 'Listo. La pestaña «Equipos DataMET» aparece para todos en las cotizaciones.', 'bien');
      if (enInstalacion) BX24.installFinish();
    } catch (err) {
      // Una app local no puede mostrar la pestaña a un solo usuario (USER_ID).
      estado(/user mode is not available/i.test(err.message)
        ? 'Bitrix24 no permite mostrar la pestaña a un solo usuario con esta app. Elija «Todos los usuarios».'
        : 'No se pudo instalar: ' + err.message, 'mal');
    } finally {
      ocupado(false);
    }
  }

  async function retirar() {
    var direccion = opcion('direccion') || $('direccion').value.trim() || direccionPorOmision();
    ocupado(true);
    try {
      await llamar('placement.unbind', { PLACEMENT: PLACEMENT, HANDLER: direccion });
      estado('Se quitó la pestaña de las cotizaciones.', 'bien');
    } catch (err) {
      estado('No se pudo quitar: ' + err.message, 'mal');
    } finally {
      ocupado(false);
    }
  }

  window.EquiposConfig = {
    iniciar: function (enInstalacion) {
      $('config').hidden = false;
      $('campo-lista').value = opcion('campoLista');
      $('direccion').value = opcion('direccion') || direccionPorOmision();
      if (!BX24.isAdmin()) {
        ocupado(true);
        estado('Solo un administrador de Bitrix24 puede configurar esta app.', 'mal');
        return;
      }
      $('guardar').addEventListener('click', function () { instalar(enInstalacion); });
      $('retirar').addEventListener('click', retirar);
      estado('');
    },
  };
}());

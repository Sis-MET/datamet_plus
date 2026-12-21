/* Instalación de la app: la misma configuración, y al terminar avisa a Bitrix24. */
(function () {
  'use strict';
  if (!window.BX24) {
    document.body.textContent = 'Esta página solo funciona dentro de Bitrix24.';
    return;
  }
  BX24.init(function () { window.EquiposConfig.iniciar(true); });
}());

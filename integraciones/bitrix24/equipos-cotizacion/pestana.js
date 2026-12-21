/*
 * Pestaña «Equipos DataMET» de la cotización (CRM_QUOTE_DETAIL_TAB).
 *
 * Lee en la compañía de la cotización la lista que envía DataMET+ y copia a
 * «Datos del instrumento» de la cotización los equipos que el comercial
 * marca. Todo con BX24, es decir, con los permisos de quien usa la pestaña:
 * no guarda claves ni se conecta a DataMET.
 */
(function () {
  'use strict';

  var N = window.EquiposNucleo;
  var COTIZACION = 7;
  var COMPANIA = 4;
  var CAMPO_COTIZACION = 'UF_CRM_692E148F5F5AA'; // «DATOS DEL INSTRUMENTO»
  var CAMPO_CODIGO = 'UF_CRM_1551906532214'; // «Codigo cliente»

  var e = { id: 0, claves: null, disponibles: [], enCotizacion: [], marcados: {}, ocupado: false };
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

  function ajustar() {
    try { BX24.fitWindow(); } catch (err) { /* fuera de Bitrix24 */ }
  }

  function aviso(titulo, texto, opciones) {
    opciones = opciones || {};
    $('contenido').hidden = true;
    $('explicacion').hidden = true;
    $('aviso').hidden = false;
    $('aviso').className = 'aviso' + (opciones.error ? ' mal' : '');
    $('aviso-titulo').textContent = titulo;
    $('aviso-texto').textContent = texto;
    $('reintentar').hidden = !opciones.reintentar;
    ajustar();
  }

  function estado(texto, tipo) {
    $('estado').textContent = texto || '';
    $('estado').className = 'estado' + (tipo ? ' ' + tipo : '');
  }

  async function claves() {
    if (e.claves) return e.claves;
    var cot = (await llamar('crm.item.fields', { entityTypeId: COTIZACION })).fields;
    var emp = (await llamar('crm.item.fields', { entityTypeId: COMPANIA })).fields;
    var campoLista = opcion('campoLista');
    e.claves = {
      campoLista: campoLista,
      cotizacion: N.resolverCampo(cot, CAMPO_COTIZACION),
      lista: N.resolverCampo(emp, campoLista),
      codigo: N.resolverCampo(emp, CAMPO_CODIGO),
    };
    return e.claves;
  }

  async function leerCotizacion() {
    return (await llamar('crm.item.get', { entityTypeId: COTIZACION, id: e.id })).item || {};
  }

  async function cargar() {
    estado('');
    aviso('Cargando…', 'Leyendo la cotización y los equipos de la compañía.');
    try {
      var c = await claves();
      if (!c.campoLista || !c.lista) {
        return aviso('Falta configurar la pestaña', 'Un administrador de Bitrix24 debe indicar, en la app «Equipos DataMET», el campo de la compañía que guarda la lista de equipos.', { error: true });
      }
      if (!c.cotizacion) {
        return aviso('Falta el campo «Datos del instrumento»', 'La cotización no tiene el campo ' + CAMPO_COTIZACION + '.', { error: true });
      }
      var cot = await leerCotizacion();
      e.enCotizacion = N.valores(cot[c.cotizacion]);
      var empresaId = Number(cot.companyId);
      if (!empresaId) {
        return aviso('La cotización no tiene compañía', 'Asigne la compañía del cliente, guarde la cotización y vuelva a esta pestaña.', { reintentar: true });
      }
      var emp = (await llamar('crm.item.get', { entityTypeId: COMPANIA, id: empresaId })).item || {};
      var codigo = c.codigo ? String(emp[c.codigo] || '').trim() : '';
      $('empresa').textContent = emp.title || ('Compañía ' + empresaId);
      $('codigo').textContent = codigo || 'sin código';
      e.disponibles = N.valores(emp[c.lista]);
      if (!codigo) {
        return aviso('La compañía no tiene «Codigo cliente»', 'Sin ese código no se puede saber qué equipos tiene en DataMET. Pida que se lo asignen en la ficha de la compañía.', {});
      }
      if (!e.disponibles.length) {
        return aviso('La lista de equipos todavía no está disponible', 'Aparece uno o dos minutos después de guardar la cotización. Si la planta no tiene equipos activos en DataMET, no aparecerá.', { reintentar: true });
      }
      $('aviso').hidden = true;
      $('explicacion').hidden = false;
      $('contenido').hidden = false;
      pintar();
    } catch (err) {
      aviso('No se pudo cargar la pestaña', err.message, { error: true, reintentar: true });
    }
  }

  function pendientes() {
    var ya = N.codigosEn(e.enCotizacion);
    return e.disponibles.filter(function (linea) {
      var codigo = N.codigoDeLinea(linea);
      return e.marcados[codigo] && !ya[codigo];
    });
  }

  function actualizarBoton() {
    var n = pendientes().length;
    $('agregar').disabled = e.ocupado || n === 0;
    $('agregar').textContent = n ? 'Agregar al anexo (' + n + ')' : 'Agregar al anexo';
  }

  function span(clase, texto) {
    var s = document.createElement('span');
    s.className = clase;
    s.textContent = texto;
    return s;
  }

  function pintarLista() {
    var visibles = N.filtrar(e.disponibles, $('buscar').value);
    var ya = N.codigosEn(e.enCotizacion);
    var lista = $('lista');
    lista.textContent = '';
    visibles.forEach(function (linea) {
      var p = N.partes(linea);
      var agregado = Boolean(ya[p.codigo]);
      var li = document.createElement('li');
      li.className = 'equipo' + (agregado ? ' agregado' : '');
      var box = document.createElement('input');
      box.type = 'checkbox';
      box.id = 'eq-' + e.disponibles.indexOf(linea);
      box.checked = agregado || Boolean(e.marcados[p.codigo]);
      box.disabled = agregado || e.ocupado;
      box.addEventListener('change', function () {
        e.marcados[p.codigo] = box.checked;
        actualizarBoton();
      });
      var label = document.createElement('label');
      label.htmlFor = box.id;
      label.appendChild(span('nombre', p.instrumento || p.codigo));
      label.appendChild(span('detalle', p.codigo + (p.detalle ? N.SEPARADOR + p.detalle : '')));
      if (agregado) label.appendChild(span('marca', 'Ya está en el anexo'));
      li.appendChild(box);
      li.appendChild(label);
      lista.appendChild(li);
    });
    if (!visibles.length) {
      var vacio = document.createElement('li');
      vacio.className = 'nota';
      vacio.textContent = 'Ningún equipo coincide con la búsqueda.';
      lista.appendChild(vacio);
    }
    var total = e.disponibles.length + (e.disponibles.length === 1 ? ' equipo activo' : ' equipos activos') + ' en DataMET';
    $('conteo').textContent = visibles.length === e.disponibles.length ? total : total + ' · ' + visibles.length + ' coinciden';
  }

  function pintarCotizacion() {
    var ul = $('en-cotizacion');
    ul.textContent = '';
    if (!e.enCotizacion.length) {
      var vacio = document.createElement('li');
      vacio.className = 'vacio';
      vacio.textContent = 'Todavía no hay equipos en el anexo.';
      ul.appendChild(vacio);
      return;
    }
    e.enCotizacion.forEach(function (linea) {
      var li = document.createElement('li');
      li.appendChild(span('', linea));
      var quitar = document.createElement('button');
      quitar.type = 'button';
      quitar.className = 'quitar';
      quitar.textContent = 'Quitar';
      quitar.disabled = e.ocupado;
      quitar.setAttribute('aria-label', 'Quitar del anexo: ' + linea);
      quitar.addEventListener('click', function () {
        guardar(function (actual) {
          return { lineas: actual.filter(function (l) { return l !== linea; }) };
        }, function () { return 'Se quitó del anexo.'; });
      });
      li.appendChild(quitar);
      ul.appendChild(li);
    });
  }

  function pintar() {
    pintarLista();
    pintarCotizacion();
    actualizarBoton();
    ajustar();
  }

  async function escribir(clave, lineas) {
    var campos = {};
    campos[clave] = lineas;
    await llamar('crm.item.update', { entityTypeId: COTIZACION, id: e.id, fields: campos });
    var leida = N.valores((await leerCotizacion())[clave]);
    if (!lineas.length && leida.length) {
      // Algunos portales no vacían un campo múltiple con []: se prueba con [''].
      campos[clave] = [''];
      await llamar('crm.item.update', { entityTypeId: COTIZACION, id: e.id, fields: campos });
      leida = N.valores((await leerCotizacion())[clave]);
    }
    return leida;
  }

  /** Relee la cotización, aplica el cambio y confirma que quedó guardado. */
  async function guardar(transformar, mensaje) {
    if (e.ocupado) return;
    e.ocupado = true;
    pintar();
    estado('Guardando en la cotización…');
    try {
      var c = await claves();
      // Se relee para no pisar lo que otra persona haya guardado mientras tanto.
      var actual = N.valores((await leerCotizacion())[c.cotizacion]);
      var nueva = transformar(actual);
      if (N.iguales(actual, nueva.lineas)) {
        e.enCotizacion = actual;
        estado('No había nada nuevo que guardar.', 'bien');
        return;
      }
      var leida = await escribir(c.cotizacion, nueva.lineas);
      e.enCotizacion = leida;
      if (!N.iguales(leida, nueva.lineas)) {
        throw new Error('Bitrix24 no guardó el cambio completo. Recargue la ficha y revise «Datos del instrumento».');
      }
      e.marcados = {};
      estado(mensaje(nueva), 'bien');
    } catch (err) {
      estado('No se guardó: ' + err.message, 'mal');
    } finally {
      e.ocupado = false;
      pintar();
    }
  }

  function agregar() {
    guardar(function (actual) { return N.combinar(actual, pendientes()); }, function (r) {
      return r.agregadas === 1 ? 'Se agregó 1 equipo al anexo.' : 'Se agregaron ' + r.agregadas + ' equipos al anexo.';
    });
  }

  function marcarVisibles() {
    N.filtrar(e.disponibles, $('buscar').value).forEach(function (linea) {
      e.marcados[N.codigoDeLinea(linea)] = true;
    });
    pintar();
  }

  if (!window.BX24) {
    document.body.textContent = 'Esta página solo funciona dentro de Bitrix24.';
    return;
  }

  BX24.init(function () {
    var info = BX24.placement.info() || {};
    var opciones = info.options || {};
    var id = Number(opciones.ID || opciones.id);
    if (info.placement !== 'CRM_QUOTE_DETAIL_TAB' || !id) {
      window.EquiposConfig.iniciar(false);
      return;
    }
    e.id = id;
    $('pestana').hidden = false;
    $('buscar').addEventListener('input', pintar);
    $('agregar').addEventListener('click', agregar);
    $('todos').addEventListener('click', marcarVisibles);
    $('reintentar').addEventListener('click', cargar);
    cargar();
  });
}());

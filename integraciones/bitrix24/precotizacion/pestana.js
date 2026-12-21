/*
 * Pestaña «Precotización» de la negociación (CRM_DEAL_DETAIL_TAB).
 *
 * Cada precotización es una cotización de Bitrix24 vinculada a la negociación.
 * Todo se hace con BX24, es decir, con los permisos de quien usa la pestaña:
 * no guarda claves ni se conecta a DataMET.
 */
(function () {
  'use strict';

  const N = window.PrecotNucleo;
  const P = window.Precot;
  const h = P.h;

  const e = {
    negociacionId: 0, negociacion: null, yo: null, cfg: null, clave: '', claveDatos: '',
    lista: [], id: 0, doc: null, sucio: false, ocupado: false,
    observando: '', motivo: '', confirmando: '', mensaje: ['', ''], conflicto: false,
    // Embudo de servicios: equipos del cliente que envía DataMET+ a la compañía.
    servicio: false, grupos: N.gruposPara(false), equipos: [], equiposAviso: '', compania: '',
    eligiendo: false, busqueda: '', marcados: {},
  };

  /* ---------- Bitrix24 ---------- */

  async function leerCotizacion(id) {
    const r = await P.llamar('crm.item.get', { entityTypeId: P.COTIZACION, id });
    const item = r.item || {};
    return { id: Number(item.id), titulo: item.title, etapa: item.stageId, responsable: Number(item.assignedById), doc: N.leer(item[e.clave]), item };
  }

  /**
   * La lista de equipos de la compañía (campo que escribe DataMET+). Solo
   * lee: Comercial nunca crea ni corrige equipos de DataMET.
   */
  async function cargarEquipos() {
    e.equipos = [];
    e.equiposAviso = '';
    const empresaId = Number(e.negociacion.companyId);
    if (!empresaId) {
      e.equiposAviso = 'La negociación no tiene compañía. Asígnela para ver sus equipos de DataMET.';
      return;
    }
    try {
      const campos = (await P.llamar('crm.item.fields', { entityTypeId: P.COMPANIA })).fields;
      const clave = N.resolverCampo(campos, e.cfg.campoEquipos);
      if (!clave) {
        e.equiposAviso = 'La compañía no tiene el campo ' + e.cfg.campoEquipos + '. Revise la configuración de la app.';
        return;
      }
      const empresa = (await P.llamar('crm.item.get', { entityTypeId: P.COMPANIA, id: empresaId })).item || {};
      e.compania = N.texto(empresa.title);
      e.equipos = N.listaEquipos(empresa[clave]);
      if (!e.equipos.length) {
        e.equiposAviso = 'Todavía no hay equipos de DataMET para ' + (e.compania || 'esta compañía') + '. DataMET+ envía la lista unos minutos después de crear la precotización, si la compañía tiene «Codigo cliente» y su planta tiene equipos activos.';
      }
    } catch (err) {
      e.equiposAviso = 'No se pudo leer la lista de equipos: ' + err.message;
    }
  }

  async function leerLista() {
    const r = await P.llamar('crm.item.list', {
      entityTypeId: P.COTIZACION, filter: { dealId: e.negociacionId }, order: { id: 'DESC' },
      select: ['id', 'title', 'stageId', 'assignedById', e.clave],
    });
    e.lista = (r.items || [])
      .map((x) => ({ id: Number(x.id), titulo: x.title, etapa: x.stageId, responsable: Number(x.assignedById), doc: N.leer(x[e.clave]) }))
      .filter((x) => x.doc)
      .sort((a, b) => b.doc.version - a.doc.version || b.id - a.id);
  }

  function elegida() {
    return e.lista.find((x) => x.id === e.id) || null;
  }

  function abrir(id) {
    const x = e.lista.find((c) => c.id === id) || e.lista[0] || null;
    e.id = x ? x.id : 0;
    e.doc = x ? N.leer(N.escribir(x.doc)) : null;
    e.sucio = false;
    e.observando = '';
    e.motivo = '';
    e.confirmando = '';
    e.conflicto = false;
  }

  /** Deja constancia en la negociación. Si falla, no impide lo demás. */
  async function comentar(texto) {
    try {
      await P.llamar('crm.timeline.comment.add', { fields: { ENTITY_ID: e.negociacionId, ENTITY_TYPE: 'deal', COMMENT: texto } });
      return true;
    } catch (err) {
      return false;
    }
  }

  function mencion(id) {
    return id && id !== e.yo.id ? ' [USER=' + id + ']Responsable[/USER]' : '';
  }

  /**
   * Relee la cotización, comprueba que nadie la cambió, aplica el cambio y
   * confirma que quedó guardado.
   */
  async function cambiar(transformar, opciones) {
    const o = opciones || {};
    const actual = await leerCotizacion(e.id);
    const abierta = elegida();
    if (!actual.doc || actual.doc.rev !== abierta.doc.rev) {
      e.conflicto = true;
      throw new Error('Otra persona cambió esta precotización mientras la tenía abierta. Recargue para ver lo último; los cambios que no guardó se pierden.');
    }
    const nuevo = transformar(actual);
    nuevo.rev = actual.doc.rev + 1;
    const etapa = N.etapa(nuevo, e.cfg);
    const campos = { [e.clave]: N.escribir(nuevo) };
    if (actual.etapa !== etapa) campos.stageId = etapa;
    if (o.antes) await o.antes(nuevo);
    if (o.titulo) campos.title = o.titulo(nuevo);
    if (o.campos) Object.assign(campos, o.campos(nuevo, actual));
    await P.llamar('crm.item.update', { entityTypeId: P.COTIZACION, id: e.id, fields: campos });
    const leida = await leerCotizacion(e.id);
    if (!leida.doc || leida.doc.rev !== nuevo.rev) throw new Error('Bitrix24 no guardó el cambio. Recargue y revise.');
    if (leida.etapa !== etapa) throw new Error('El cambio se guardó, pero Bitrix24 no movió la cotización a su estado. Revise la ficha.');
    let resultado = o.mensaje;
    if (o.comentario && !(await comentar(o.comentario(nuevo, actual)))) {
      resultado += ' No se pudo dejar el comentario en la negociación.';
    }
    await leerLista();
    abrir(e.id);
    return resultado;
  }

  async function hacer(mientras, trabajo) {
    if (e.ocupado) return;
    e.ocupado = true;
    e.mensaje = [mientras, ''];
    pintar();
    try {
      e.mensaje = [await trabajo(), 'bien'];
    } catch (err) {
      e.mensaje = [err.message, 'mal'];
    }
    e.ocupado = false;
    pintar();
  }

  /* ---------- acciones ---------- */

  function titulo(doc, palabra) {
    return palabra + ' V' + doc.version + ' · ' + N.texto(e.negociacion.title);
  }

  function crear(desde) {
    hacer('Creando la precotización…', async () => {
      await leerLista(); // otra persona pudo crear una versión mientras tanto
      const version = N.siguienteVersion(e.lista.map((x) => x.doc));
      let doc = desde ? N.copiar(desde, version) : N.nueva(version, e.negociacion.currencyId);
      doc = N.anotar(doc, e.yo, Date.now(), desde ? 'La creó copiando la versión ' + desde.version + '.' : 'La creó.');
      const r = await P.llamar('crm.item.add', { entityTypeId: P.COTIZACION, fields: {
        title: titulo(doc, 'Precotización'), dealId: e.negociacionId, companyId: e.negociacion.companyId || 0,
        contactIds: e.negociacion.contactIds || [], assignedById: e.yo.id, currencyId: doc.moneda,
        stageId: e.cfg.etapaArmado, [e.clave]: N.escribir(doc),
      } });
      await leerLista();
      abrir(Number(r.item && r.item.id));
      const x = elegida();
      if (!x || x.doc.version !== version) throw new Error('Bitrix24 creó la cotización, pero no guardó la precotización. Revise la pestaña «Cotizaciones».');
      if (x.etapa !== e.cfg.etapaArmado) throw new Error('Se creó, pero Bitrix24 no la dejó en «Precotización». Revise la ficha.');
      return 'Se creó la versión ' + version + '.';
    });
  }

  /** Quita filas vacías y deja los números como números. */
  function limpia() {
    const d = N.leer(N.escribir(e.doc));
    d.lineas = d.lineas.filter((l) => l.nombre || N.numero(l.cantidad) > 0 && N.numero(l.costo) > 0);
    d.tecnicos = N.texto(d.tecnicos) === '' ? 0 : N.numero(d.tecnicos);
    d.dias = N.texto(d.dias) === '' ? 0 : N.numero(d.dias);
    d.notas = N.texto(d.notas).slice(0, 4000);
    return d;
  }

  function conEdicion(actual) {
    const d = limpia();
    const errores = N.validar(d);
    if (errores.length) throw new Error(errores.join(' '));
    return Object.assign(actual.doc, { lineas: d.lineas, tecnicos: d.tecnicos, dias: d.dias, notas: d.notas });
  }

  function guardar() {
    hacer('Guardando…', () => cambiar(conEdicion, { mensaje: 'Guardado.' }));
  }

  function enviar() {
    hacer('Enviando a revisión…', () => cambiar((actual) => N.enviar(conEdicion(actual), e.yo, Date.now(), e.cfg), {
      mensaje: 'Enviada a revisión.',
      comentario: (d) => 'Precotización V' + d.version + ': ' + e.yo.nombre + ' la envió a revisión de Calibración y Soporte Técnico.'
        + (d.venceEn ? ' Vence ' + N.fechaHora(d.venceEn, e.cfg.utc) + '.' : ''),
    }));
  }

  function responder(area, respuesta, nota) {
    hacer('Guardando la respuesta…', () => cambiar((actual) => N.responder(actual.doc, area, respuesta, nota, e.yo, Date.now(), e.cfg), {
      mensaje: 'Respuesta guardada.',
      comentario: (d, actual) => 'Precotización V' + d.version + ': ' + N.areaNombre(area)
        + (respuesta === 'ok' ? ' no tiene observaciones.' : ' observó: ' + N.texto(nota))
        + (d.estado === 'revision' ? '' : mencion(actual.responsable)),
    }));
  }

  function corregir() {
    hacer('Reabriendo…', () => cambiar((actual) => N.corregir(actual.doc, e.yo, Date.now()), {
      mensaje: 'Ya puede corregirla. Las respuestas anteriores dejaron de valer.',
      comentario: (d) => 'Precotización V' + d.version + ': ' + e.yo.nombre + ' la reabrió para corregir.',
    }));
  }

  /** Los equipos cotizados van a «Datos del instrumento», si la cotización no tiene nada escrito ahí. */
  function camposDeEquipos(d, actual) {
    const lineas = N.datosInstrumento(d);
    if (!e.claveDatos || !lineas.length || N.lineasDeTexto(actual.item[e.claveDatos]).length) return {};
    return { [e.claveDatos]: lineas };
  }

  function pasar() {
    hacer('Pasando a cotización…', () => cambiar((actual) => N.pasar(actual.doc, e.yo, Date.now(), e.cfg), {
      mensaje: e.servicio
        ? 'Ya está en «Cotizaciones», con los ítems sin precios y los equipos en «Datos del instrumento».'
        : 'Ya está en «Cotizaciones», con los ítems y sin precios.',
      titulo: (d) => titulo(d, 'Cotización'),
      campos: camposDeEquipos,
      antes: async (d) => {
        const r = await P.llamar('crm.item.productrow.list', { filter: { '=ownerType': 'Q', '=ownerId': e.id } });
        if ((r.productRows || []).length) return; // ya tiene filas: no se tocan
        await P.llamar('crm.item.productrow.set', { ownerType: 'Q', ownerId: e.id, productRows: N.filas(d) });
      },
      comentario: (d) => 'Precotización V' + d.version + ': ' + e.yo.nombre + ' la pasó a cotización'
        + (d.pasoPorPlazo ? ' con el plazo cumplido y sin respuesta de todas las áreas.' : '.'),
    }));
  }

  function recargar() {
    hacer('Actualizando…', async () => {
      if (e.servicio) await cargarEquipos();
      await leerLista();
      abrir(e.id);
      return 'Actualizado.';
    });
  }

  function verFicha() {
    BX24.openPath('/crm/type/' + P.COTIZACION + '/details/' + e.id + '/');
  }

  /* ---------- pantalla ---------- */

  function editar(cambio) {
    cambio();
    if (!e.sucio) {
      e.sucio = true;
      const m = document.getElementById('mensaje');
      if (m) { m.textContent = 'Hay cambios sin guardar.'; m.className = 'estado'; }
      e.mensaje = ['Hay cambios sin guardar.', ''];
    }
    pintarTotales();
  }

  function pintarTotales() {
    const d = N.leer(N.escribir(e.doc));
    const t = N.totales(d);
    d.lineas.forEach((l, i) => {
      const s = document.querySelector('[data-subtotal="' + i + '"]');
      if (s) s.textContent = N.formato(N.subtotal(l));
    });
    e.grupos.forEach((g) => {
      const s = document.querySelector('[data-grupo="' + g.id + '"]');
      if (s) s.textContent = N.formato(t[g.id]);
    });
    const total = document.getElementById('total');
    if (total) total.textContent = N.formato(t.total) + ' ' + e.doc.moneda;
  }

  function numeroEn(l, clave, etiqueta) {
    const v = N.numero(l[clave]);
    return h('input', {
      type: 'text', inputmode: 'decimal', clase: 'num', autocomplete: 'off', 'aria-label': etiqueta, disabled: e.ocupado,
      valor: Number.isNaN(v) ? (typeof l[clave] === 'string' ? l[clave] : '') : N.formato(v),
      oninput: (ev) => editar(() => { l[clave] = ev.target.value; }),
      onchange: (ev) => {
        const n = N.numero(ev.target.value);
        ev.target.classList.toggle('mal', Number.isNaN(n));
        if (!Number.isNaN(n)) { l[clave] = n; ev.target.value = N.formato(n); }
      },
    });
  }

  function fila(l, i, editable) {
    const nombre = l.nombre || 'ítem ' + (i + 1);
    return h('li', { clase: 'item' },
      editable
        ? h('input', { type: 'text', valor: l.nombre, 'aria-label': 'Descripción', placeholder: 'Descripción', 'data-nombre': i, maxlength: 250, disabled: e.ocupado,
          oninput: (ev) => editar(() => { l.nombre = ev.target.value; }) })
        : h('span', { clase: 'nombre' }, l.nombre),
      editable ? numeroEn(l, 'cantidad', 'Cantidad de ' + nombre) : h('span', { clase: 'num' }, N.formato(N.numero(l.cantidad))),
      editable ? numeroEn(l, 'costo', 'Costo unitario de ' + nombre) : h('span', { clase: 'num' }, N.formato(N.numero(l.costo))),
      h('span', { clase: 'num', 'data-subtotal': i }, N.formato(N.subtotal(l))),
      editable
        ? h('button', { type: 'button', clase: 'quitar', 'aria-label': 'Quitar ' + nombre, disabled: e.ocupado,
          onclick: () => { editar(() => { e.doc.lineas.splice(i, 1); }); pintar(); } }, '×')
        : h('span'));
  }

  function agregar(grupo) {
    editar(() => { e.doc.lineas.push(grupo === 'equipo' ? N.lineaNueva() : { grupo, nombre: '', cantidad: 1, costo: '' }); });
    pintar();
    const nuevo = document.querySelector('[data-nombre="' + (e.doc.lineas.length - 1) + '"]');
    if (nuevo) nuevo.focus();
  }

  /* ---------- equipos del cliente ---------- */

  function textoEn(l, clave, opciones) {
    return h('input', Object.assign({
      type: 'text', valor: l[clave], autocomplete: 'off', disabled: e.ocupado,
      oninput: (ev) => editar(() => { l[clave] = ev.target.value; }),
    }, opciones));
  }

  /** Cada equipo ocupa dos líneas: arriba qué equipo es, abajo servicio, costo y subtotal. */
  function filaEquipo(l, i, editable) {
    const nombre = l.nombre || 'equipo ' + (i + 1);
    const nuevo = l.origen !== 'datamet';
    const costo = editable ? numeroEn(l, 'costo', 'Costo de ' + nombre) : h('span', { clase: 'num' }, N.formato(N.numero(l.costo)));
    costo.classList.add('eq-costo');
    return h('li', { clase: 'item equipo' },
      h('div', { clase: 'eq-desc' },
        h('div', { clase: 'eq-cabeza' },
          nuevo ? h('span', { clase: 'marca pendiente' }, 'Por registrar') : h('span', { clase: 'marca ok codigo' }, l.codigo),
          !(editable && nuevo) && h('strong', null, l.nombre)),
        editable && nuevo
          ? h('div', { clase: 'eq-campos' },
            textoEn(l, 'nombre', { 'aria-label': 'Instrumento', placeholder: 'Instrumento (ej.: balanza de precisión)', 'data-nombre': i, maxlength: 120, clase: 'eq-instrumento' }),
            textoEn(l, 'detalle', { 'aria-label': 'Datos del equipo nuevo', placeholder: 'Marca, modelo, serie y capacidad, si se conocen', maxlength: 250, clase: 'eq-datos' }))
          : l.detalle && h('span', { clase: 'nota' }, l.detalle)),
      editable
        ? textoEn(l, 'servicio', { 'aria-label': 'Servicio para ' + nombre, placeholder: 'Servicio', list: 'servicios', maxlength: 80, clase: 'eq-servicio' })
        : h('span', { clase: 'eq-servicio' }, l.servicio || 'Servicio sin indicar'),
      costo,
      h('span', { clase: 'num eq-subtotal', 'data-subtotal': i }, N.formato(N.subtotal(l))),
      editable && h('button', { type: 'button', clase: 'quitar', 'aria-label': 'Quitar ' + nombre, disabled: e.ocupado,
        onclick: () => { editar(() => { e.doc.lineas.splice(i, 1); }); pintar(); } }, '×'));
  }

  function elegidos() {
    return e.equipos.filter((x) => e.marcados[x.codigo]);
  }

  function pintarElegir() {
    const ya = N.codigosEn(e.doc);
    const visibles = N.filtrarEquipos(e.equipos, e.busqueda);
    const lista = document.getElementById('lista-equipos');
    if (lista) {
      lista.replaceChildren(...(visibles.length ? visibles.map((x) => {
        const id = 'eq-' + x.codigo.replace(/[^\w-]/g, '_');
        return h('li', { clase: 'eq-opcion' + (ya[x.codigo] ? ' agregado' : '') },
          h('input', { type: 'checkbox', id, marcado: ya[x.codigo] || e.marcados[x.codigo], disabled: Boolean(ya[x.codigo]),
            onchange: (ev) => { e.marcados[x.codigo] = ev.target.checked; pintarElegir(); } }),
          h('label', { for: id },
            h('span', { clase: 'codigo' }, x.codigo), ' ', h('strong', null, x.instrumento),
            x.detalle && h('span', { clase: 'nota' }, x.detalle),
            ya[x.codigo] && h('span', { clase: 'marca ok' }, 'Ya está')));
      }) : [h('li', { clase: 'nota' }, 'Ningún equipo coincide con la búsqueda.')]));
    }
    const n = elegidos().filter((x) => !ya[x.codigo]).length;
    const boton = document.getElementById('agregar-equipos');
    if (boton) {
      boton.disabled = e.ocupado || !n;
      boton.textContent = n ? 'Agregar ' + n + (n === 1 ? ' equipo' : ' equipos') : 'Agregar';
    }
    const conteo = document.getElementById('conteo-equipos');
    if (conteo) conteo.textContent = e.equipos.length + (e.equipos.length === 1 ? ' equipo activo' : ' equipos activos')
      + (visibles.length === e.equipos.length ? '' : ' · ' + visibles.length + ' coinciden');
    P.ajustar();
  }

  function agregarEquipos() {
    const ya = N.codigosEn(e.doc);
    const nuevos = elegidos().filter((x) => !ya[x.codigo]);
    if (!nuevos.length) return;
    editar(() => { nuevos.forEach((x) => e.doc.lineas.push(N.lineaDeDatamet(x))); });
    e.marcados = {};
    e.eligiendo = false;
    e.mensaje = [nuevos.length === 1 ? 'Se agregó 1 equipo. Complete el servicio y el costo.' : 'Se agregaron ' + nuevos.length + ' equipos. Complete el servicio y el costo.', ''];
    pintar();
  }

  function releerEquipos() {
    hacer('Leyendo los equipos…', async () => {
      await cargarEquipos();
      return e.equipos.length ? 'Lista actualizada.' : 'La lista sigue vacía.';
    });
  }

  function selectorEquipos() {
    return h('div', { clase: 'selector', role: 'group', 'aria-label': 'Equipos de DataMET' },
      h('div', { clase: 'fila' },
        h('strong', null, 'Equipos de DataMET' + (e.compania ? ' · ' + e.compania : '')),
        h('span', { clase: 'nota', id: 'conteo-equipos' })),
      e.equiposAviso
        ? h('p', { clase: 'nota' }, e.equiposAviso)
        : [h('input', { type: 'search', id: 'buscar-equipo', 'aria-label': 'Buscar equipo', placeholder: 'Buscar por código, instrumento, marca, modelo o serie',
          valor: e.busqueda, autocomplete: 'off', oninput: (ev) => { e.busqueda = ev.target.value; pintarElegir(); } }),
        h('ul', { clase: 'lista-equipos', id: 'lista-equipos' })],
      h('div', { clase: 'acciones' },
        !e.equiposAviso && h('button', { type: 'button', id: 'agregar-equipos', disabled: true, onclick: agregarEquipos }, 'Agregar'),
        P.boton('Volver a leer la lista', releerEquipos, 'secundario'),
        P.boton('Cerrar', () => { e.eligiendo = false; e.marcados = {}; pintar(); }, 'secundario')));
  }

  function grupoEquipos(d, ed, t) {
    const filas = d.lineas.map((l, i) => [l, i]).filter(([l]) => l.grupo === 'equipo');
    const r = N.resumenEquipos(d);
    return h('div', { clase: 'grupo' },
      h('div', { clase: 'titulo-grupo' }, h('h2', null, 'Equipos del cliente'), h('span', { clase: 'num', 'data-grupo': 'equipo' }, N.formato(t.equipo))),
      r.total > 0 && h('p', { clase: 'nota' }, r.total + (r.total === 1 ? ' equipo: ' : ' equipos: ') + r.datamet + ' de DataMET'
        + (r.nuevos ? ' y ' + r.nuevos + ' por registrar (el técnico lo registra en DataMET durante el servicio)' : '') + '.'),
      filas.length
        ? [h('div', { clase: 'item equipo cabeza', 'aria-hidden': 'true' }, h('span', null, 'Equipo y servicio'),
          h('span', { clase: 'num' }, 'Costo'), h('span', { clase: 'num' }, 'Subtotal'), h('span')),
        h('ul', { clase: 'items equipos' }, filas.map(([l, i]) => filaEquipo(l, i, ed)))]
        : h('p', { clase: 'nota' }, 'Sin equipos.'),
      ed && h('datalist', { id: 'servicios' }, N.SERVICIOS.map((s) => h('option', { value: s }))),
      ed && e.eligiendo && selectorEquipos(),
      ed && !e.eligiendo && h('div', { clase: 'acciones' },
        h('button', { type: 'button', clase: 'enlace', disabled: e.ocupado, onclick: () => { e.eligiendo = true; e.busqueda = ''; e.marcados = {}; pintar(); } }, '+ Equipo de DataMET'),
        h('button', { type: 'button', clase: 'enlace', disabled: e.ocupado, onclick: () => agregar('equipo') }, '+ Equipo no registrado')));
  }

  function costos() {
    const d = e.doc;
    const ed = N.editable(d);
    const t = N.totales(N.leer(N.escribir(d)));
    return h('section', { clase: 'panel', 'aria-label': 'Costos' },
      e.grupos.map((g) => {
        if (g.id === 'equipo') return grupoEquipos(d, ed, t);
        const filas = d.lineas.map((l, i) => [l, i]).filter(([l]) => l.grupo === g.id);
        return h('div', { clase: 'grupo' },
          h('div', { clase: 'titulo-grupo' }, h('h2', null, g.nombre), h('span', { clase: 'num', 'data-grupo': g.id }, N.formato(t[g.id]))),
          filas.length
            ? [h('div', { clase: 'item cabeza', 'aria-hidden': 'true' }, h('span', null, 'Descripción'), h('span', { clase: 'num' }, 'Cantidad'),
              h('span', { clase: 'num' }, 'Costo unit.'), h('span', { clase: 'num' }, 'Subtotal'), h('span')),
            h('ul', { clase: 'items' }, filas.map(([l, i]) => fila(l, i, ed)))]
            : h('p', { clase: 'nota' }, 'Sin ítems.'),
          ed && h('button', { type: 'button', clase: 'enlace', disabled: e.ocupado, onclick: () => agregar(g.id) }, '+ Agregar ítem'));
      }),
      h('div', { clase: 'total' }, h('span', null, 'Costo total'), h('strong', { id: 'total' }, N.formato(t.total) + ' ' + d.moneda)),
      ed
        ? h('div', { clase: 'tres' },
          h('label', { clase: 'campo' }, h('span', null, 'Técnicos'), numeroEn(d, 'tecnicos', 'Número de técnicos')),
          h('label', { clase: 'campo' }, h('span', null, 'Días de viaje'), numeroEn(d, 'dias', 'Días de viaje')))
        : h('p', { clase: 'nota' }, 'Técnicos: ' + N.formato(d.tecnicos) + ' · Días de viaje: ' + N.formato(d.dias)),
      ed
        ? h('label', { clase: 'campo' }, h('span', null, 'Notas para las áreas (logística, acceso, complejidad)'),
          h('textarea', { rows: 2, maxlength: 4000, disabled: e.ocupado, valor: d.notas, oninput: (ev) => editar(() => { d.notas = ev.target.value; }) }))
        : d.notas && h('p', { clase: 'notas' }, d.notas));
  }

  function revision() {
    const d = e.doc;
    const textos = { pendiente: 'Pendiente', ok: 'Sin observaciones', obs: 'Observó' };
    return h('section', { clase: 'panel lateral', 'aria-label': 'Revisión de las áreas' },
      h('h2', null, 'Revisión de las áreas'),
      N.AREAS.map((a) => {
        const r = d.revisiones[a.id];
        const mia = d.estado === 'revision' && r.estado === 'pendiente' && N.puedeResponder(e.cfg, e.yo.id, a.id);
        const quienes = e.cfg.revisores[a.id].map((p) => p.nombre || ('Usuario ' + p.id)).join(', ');
        return h('div', { clase: 'area' },
          h('div', { clase: 'fila' }, h('span', null, a.nombre), d.estado === 'borrador' ? h('span', { clase: 'nota' }, '—') : h('span', { clase: 'marca ' + r.estado }, textos[r.estado])),
          r.por ? h('p', { clase: 'nota' }, r.por + ' · ' + N.fechaHora(r.en, e.cfg.utc)) : h('p', { clase: 'nota' }, 'Revisa: ' + (quienes || 'sin configurar')),
          r.nota && h('p', { clase: 'notas' }, r.nota),
          mia && e.observando !== a.id && h('div', { clase: 'acciones' },
            P.boton('Sin observaciones', () => responder(a.id, 'ok', '')),
            P.boton('Observar', () => { e.observando = a.id; e.mensaje = ['', '']; pintar(); const c = document.getElementById('motivo'); if (c) c.focus(); }, 'secundario')),
          mia && e.observando === a.id && h('div', { clase: 'grupo' },
            h('label', { clase: 'campo' }, h('span', null, 'Qué se debe corregir'), h('textarea', { id: 'motivo', rows: 3, maxlength: 1000, valor: e.motivo, oninput: (ev) => { e.motivo = ev.target.value; } })),
            h('div', { clase: 'acciones' },
              P.boton('Enviar observación', () => {
                if (!N.texto(e.motivo)) { e.mensaje = ['Escriba qué se debe corregir.', 'mal']; mostrarMensaje(); return; }
                responder(a.id, 'obs', e.motivo);
              }),
              P.boton('Cancelar', () => { e.observando = ''; pintar(); }, 'secundario'))));
      }));
  }

  function mostrarMensaje() {
    const m = document.getElementById('mensaje');
    if (m) { m.textContent = e.mensaje[0]; m.className = 'estado ' + e.mensaje[1]; }
  }

  function confirmar(id, pregunta, si, accion) {
    return h('div', { clase: 'aviso' }, h('p', null, pregunta), h('div', { clase: 'acciones' },
      P.boton(si, () => { e.confirmando = ''; accion(); }),
      P.boton('Cancelar', () => { e.confirmando = ''; pintar(); }, 'secundario')));
  }

  function acciones() {
    const d = e.doc;
    const p = N.puedePasar(d, Date.now(), e.cfg);
    const pedir = (que) => () => { e.confirmando = que; pintar(); };
    if (e.conflicto) return h('div', { clase: 'acciones' }, P.boton('Recargar', recargar));
    if (e.observando) return null;
    if (e.confirmando === 'pasar') {
      return confirmar('pasar', p.porPlazo
        ? 'El plazo se cumplió y no respondieron todas las áreas. Quedará anotado que la pasó usted. Los ítems van sin precios: complételos en la cotización.'
        : 'Los ítems van a la cotización sin costos ni precios: complételos allí. Esta precotización ya no se podrá cambiar.', 'Pasar a cotización', pasar);
    }
    if (e.confirmando === 'corregir') {
      return confirmar('corregir', 'Vuelve a armado y las respuestas de las áreas dejan de valer. Habrá que enviarla a revisión otra vez.', 'Corregir', corregir);
    }
    if (d.estado === 'cotizacion') {
      return h('div', { clase: 'acciones' }, P.boton('Ver la cotización', verFicha), P.boton('Nueva versión con estos datos', () => crear(d), 'secundario'));
    }
    if (N.editable(d)) {
      return h('div', { clase: 'acciones' }, P.boton(d.envios ? 'Reenviar a revisión' : 'Enviar a revisión', enviar), P.boton('Guardar', guardar, 'secundario'));
    }
    return h('div', { clase: 'acciones' },
      p.ok && P.boton('Pasar a cotización', pedir('pasar')),
      P.boton('Corregir', pedir('corregir'), 'secundario'));
  }

  function plazo() {
    const d = e.doc;
    if (d.estado === 'revision' && d.venceEn) {
      const v = N.vencida(d, Date.now());
      return h('span', { clase: 'marca ' + (v ? 'obs' : 'pendiente') }, v ? 'Plazo cumplido el ' + N.fechaHora(d.venceEn, e.cfg.utc) : 'En revisión, vence ' + N.fechaHora(d.venceEn, e.cfg.utc));
    }
    const clases = { borrador: '', observada: 'obs', revisada: 'ok', cotizacion: 'ok', revision: 'pendiente' };
    return h('span', { clase: 'marca ' + clases[d.estado] }, N.ESTADOS[d.estado]);
  }

  function historial() {
    if (!e.doc.historial.length) return null;
    return h('details', { ontoggle: P.ajustar }, h('summary', null, 'Historial'),
      h('ol', { clase: 'historial' }, e.doc.historial.slice().reverse().map((x) => h('li', null,
        h('span', { clase: 'nota' }, N.fechaHora(x.en, e.cfg.utc) + ' · ' + x.por), h('span', null, x.que)))));
  }

  function pintar() {
    if (!e.lista.length) {
      P.pintar(h('div', { clase: 'vacio' }, h('h1', null, 'Precotización'),
        h('p', null, 'Esta negociación todavía no tiene precotizaciones. Arme los costos y envíelos a revisión de Calibración y Soporte Técnico antes de cotizar.'),
        h('div', { clase: 'acciones' }, h('button', { type: 'button', disabled: e.ocupado, onclick: () => crear(null) }, 'Crear precotización')),
        h('p', { id: 'mensaje', clase: 'estado ' + e.mensaje[1], role: 'status', 'aria-live': 'polite' }, e.mensaje[0])));
      return;
    }
    const x = elegida();
    const fuera = e.doc.estado !== 'cotizacion' && x.etapa !== N.etapa(x.doc, e.cfg);
    P.pintar(
      h('div', { clase: 'cabecera' }, h('h1', null, 'Precotización'),
        h('div', { clase: 'versiones', role: 'group', 'aria-label': 'Versiones' }, e.lista.map((c) => h('button', {
          type: 'button', clase: 'version', 'aria-pressed': String(c.id === e.id), disabled: e.ocupado || (e.sucio && c.id !== e.id),
          title: e.sucio && c.id !== e.id ? 'Guarde los cambios antes de abrir otra versión' : null,
          onclick: () => { e.mensaje = ['', '']; abrir(c.id); pintar(); } }, 'Versión ' + c.doc.version + ' · ' + N.ESTADOS[c.doc.estado]))),
        h('button', { type: 'button', clase: 'enlace', disabled: e.ocupado || e.sucio, onclick: recargar }, 'Actualizar')),
      fuera && P.aviso('La cotización se movió desde su ficha', 'Su estado en Bitrix24 no coincide con esta precotización. La próxima acción que haga aquí la devolverá a su lugar.', '', [P.boton('Ver la ficha', verFicha, 'secundario')]),
      h('div', { clase: 'fila' }, h('strong', null, 'Versión ' + e.doc.version), plazo()),
      h('div', { clase: 'columnas' }, costos(), h('div', { clase: 'panel' }, revision(), historial())),
      acciones(),
      h('p', { id: 'mensaje', clase: 'estado ' + e.mensaje[1], role: 'status', 'aria-live': 'polite' }, e.mensaje[0]));
    if (e.eligiendo) pintarElegir();
    if (e.ocupado) document.querySelectorAll('#app button, #app input, #app textarea').forEach((c) => { c.disabled = true; });
  }

  /* ---------- inicio ---------- */

  async function cargar() {
    try {
      e.cfg = P.config();
      const p = await P.llamar('profile');
      e.yo = { id: Number(p.ID), nombre: N.texto(N.texto(p.NAME) + ' ' + N.texto(p.LAST_NAME)) || 'Usuario ' + p.ID };
      e.negociacion = (await P.llamar('crm.item.get', { entityTypeId: P.NEGOCIACION, id: e.negociacionId })).item || {};
      const embudo = Number(e.negociacion.categoryId);
      if (e.cfg.embudos.indexOf(embudo) === -1) {
        P.pintar(P.aviso('Precotización no se usa en este embudo', 'Está disponible en las negociaciones de los embudos elegidos en la configuración de la app.'));
        return;
      }
      e.servicio = e.cfg.embudosServicios.indexOf(embudo) !== -1;
      e.grupos = N.gruposPara(e.servicio);
      const campos = (await P.llamar('crm.item.fields', { entityTypeId: P.COTIZACION })).fields;
      e.clave = N.resolverCampo(campos, e.cfg.campo);
      e.claveDatos = e.servicio ? N.resolverCampo(campos, e.cfg.campoDatosInstrumento) : null;
      if (!e.clave || N.validarConfig(e.cfg).length) {
        P.pintar(P.aviso('Falta configurar la pestaña', 'Pida a un administrador de Bitrix24 que abra la app «Precotización» y complete su configuración.', 'mal'));
        return;
      }
      if (e.servicio) await cargarEquipos();
      await leerLista();
      abrir(0);
      pintar();
    } catch (err) {
      P.pintar(P.aviso('No se pudo cargar la pestaña', err.message, 'mal', [P.boton('Reintentar', cargar, 'secundario')]));
    }
  }

  if (!window.BX24) {
    document.body.textContent = 'Esta página solo funciona dentro de Bitrix24.';
    return;
  }

  BX24.init(() => {
    const info = BX24.placement.info() || {};
    const o = info.options || {};
    const id = Number(o.ID || o.id);
    if (info.placement !== P.PLACEMENT) {
      P.configurar(false);
      return;
    }
    if (!id) {
      P.pintar(P.aviso('Guarde primero la negociación', 'La precotización se arma cuando la negociación ya existe.'));
      return;
    }
    e.negociacionId = id;
    // Pasa a «Plazo cumplido» sin recargar, salvo que alguien esté escribiendo.
    setInterval(() => { if (e.doc && e.doc.estado === 'revision' && !e.ocupado && !e.observando && !e.confirmando) pintar(); }, 60000);
    cargar();
  });
}());

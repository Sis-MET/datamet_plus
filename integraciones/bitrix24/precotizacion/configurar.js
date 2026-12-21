/*
 * Configuración de la app «Precotización» (solo administradores). Se usa al
 * instalar (install.html) y al abrir la app desde su menú. Los plazos, los
 * horarios y quién revisa se cambian aquí, no en el código.
 */
(function () {
  'use strict';

  const N = window.PrecotNucleo;
  const P = window.Precot;
  const h = P.h;

  const DIAS = [[1, 'Lun'], [2, 'Mar'], [3, 'Mié'], [4, 'Jue'], [5, 'Vie'], [6, 'Sáb'], [0, 'Dom']];
  const s = { cfg: null, faltan: [], tipo: null, camposCompania: {}, camposCotizacion: {}, sinCotizacion: false, embudos: [], estado: ['', ''], ocupado: false, instalando: false, terminada: false, direccion: '' };

  /** Una página de la app, junto a esta, sin parámetros. */
  function pagina(nombre) {
    const url = new URL(nombre, window.location.href);
    url.search = '';
    url.hash = '';
    return url.href;
  }

  /** Qué le falta a Bitrix24 para que la pestaña funcione. Solo lee. */
  async function revisar() {
    const campos = (await P.llamar('crm.item.fields', { entityTypeId: P.COTIZACION })).fields;
    s.camposCotizacion = campos;
    s.camposCompania = (await P.llamar('crm.item.fields', { entityTypeId: P.COMPANIA })).fields;
    const hay = (await P.llamar('crm.status.list', { filter: { ENTITY_ID: 'QUOTE_STATUS' } })).map((x) => x.STATUS_ID);
    s.tipo = (await P.llamar('userfieldtype.list')).find((t) => t.USER_TYPE_ID === s.cfg.tipoCampo) || null;
    s.faltan = [];
    if (!s.tipo) {
      s.faltan.push({ tipo: true, nombre: 'Tipo de campo propio, para que los costos no se vean en la ficha' });
    }
    if (!N.resolverCampo(campos, s.cfg.campo)) {
      s.faltan.push({ campo: true, nombre: 'Campo «Precotización», código ' + s.cfg.campo });
    }
    if (hay.indexOf(s.cfg.etapaArmado) === -1) {
      s.faltan.push({ codigo: s.cfg.etapaArmado, titulo: 'Precotización', orden: 12, nombre: 'Estado «Precotización»' });
    }
    if (hay.indexOf(s.cfg.etapaRevision) === -1) {
      s.faltan.push({ codigo: s.cfg.etapaRevision, titulo: 'Precotización en revisión', orden: 14, nombre: 'Estado «Precotización en revisión»' });
    }
    s.sinCotizacion = hay.indexOf(s.cfg.etapaCotizacion) === -1;
  }

  /** Bitrix24 exige también el título al actualizar, aunque solo cambie la dirección. */
  function datosTipo() {
    return {
      USER_TYPE_ID: s.cfg.tipoCampo,
      HANDLER: pagina('campo.html'),
      TITLE: 'Precotización',
      DESCRIPTION: 'Estado de la precotización, sin costos',
      OPTIONS: { height: 48 },
    };
  }

  /** Cada subida del .zip cambia la dirección de las páginas. Si falla, no impide instalar. */
  async function actualizarTipo() {
    if (s.tipo && s.tipo.HANDLER === pagina('campo.html')) return '';
    try {
      await P.llamar('userfieldtype.update', datosTipo());
      return '';
    } catch (err) {
      return ' No se pudo actualizar lo que muestra la ficha de la cotización: ' + err.message;
    }
  }

  async function hacer(mientras, trabajo) {
    if (s.ocupado) return;
    s.ocupado = true;
    s.estado = [mientras, ''];
    pintar();
    try {
      s.estado = [await trabajo(), 'bien'];
    } catch (err) {
      s.estado = [err.message, 'mal'];
    }
    s.ocupado = false;
    pintar();
  }

  function crearFaltantes() {
    hacer('Creando…', async () => {
      for (const f of s.faltan) {
        if (f.tipo) {
          await P.llamar('userfieldtype.add', datosTipo());
        } else if (f.campo) {
          const app = await P.llamar('app.info');
          await P.llamar('crm.quote.userfield.add', { fields: {
            FIELD_NAME: s.cfg.campo.replace(/^UF_CRM_/, ''),
            USER_TYPE_ID: 'rest_' + app.ID + '_' + s.cfg.tipoCampo,
            MULTIPLE: 'N',
            MANDATORY: 'N',
            SHOW_FILTER: 'N',
            SHOW_IN_LIST: 'N',
            EDIT_FORM_LABEL: 'Precotización',
            LIST_COLUMN_LABEL: 'Precotización',
          } });
        } else {
          await P.llamar('crm.status.add', { fields: { ENTITY_ID: 'QUOTE_STATUS', STATUS_ID: f.codigo, NAME: f.titulo, SORT: f.orden } });
        }
      }
      await revisar();
      if (s.faltan.length) throw new Error('Bitrix24 no creó todo. Falta: ' + s.faltan.map((f) => f.nombre).join(', ') + '.');
      return 'Listo: Bitrix24 ya tiene lo necesario.';
    });
  }

  function guardar() {
    hacer('Guardando…', async () => {
      const errores = N.validarConfig(s.cfg);
      if (s.faltan.length) errores.unshift('Primero cree lo que falta en Bitrix24.');
      if (s.cfg.embudosServicios.length) {
        const campo = campoDe(s.camposCompania, s.cfg.campoEquipos);
        if (!campo) errores.push('La compañía no tiene el campo ' + s.cfg.campoEquipos + '.');
        else if (!campo.isMultiple || campo.type !== 'string') errores.push('El campo ' + s.cfg.campoEquipos + ' de la compañía debe ser de texto y admitir varios valores.');
      }
      if (s.sinCotizacion) errores.unshift('No existe el estado de cotización ' + s.cfg.etapaCotizacion + '.');
      if (!/^https:\/\//i.test(s.direccion)) errores.push('La dirección de la pestaña debe empezar con https://.');
      if (errores.length) throw new Error(errores.join(' '));
      const anterior = P.opcion('direccion');
      await P.guardarOpcion('config', JSON.stringify(s.cfg));
      await P.guardarOpcion('direccion', s.direccion);
      for (const d of new Set([anterior, s.direccion].filter(Boolean))) {
        await P.llamar('placement.unbind', { PLACEMENT: P.PLACEMENT, HANDLER: d }).catch(() => {});
      }
      await P.llamar('placement.bind', {
        PLACEMENT: P.PLACEMENT,
        HANDLER: s.direccion,
        TITLE: 'Precotización',
        DESCRIPTION: 'Costos internos y revisión de las áreas antes de cotizar',
      });
      const advertencia = await actualizarTipo();
      if (s.instalando && !s.terminada) {
        s.terminada = true;
        BX24.installFinish();
      }
      return 'Listo. La pestaña «Precotización» aparece en las negociaciones, para todos los usuarios.' + advertencia;
    });
  }

  function retirar() {
    hacer('Quitando…', async () => {
      await P.llamar('placement.unbind', { PLACEMENT: P.PLACEMENT, HANDLER: P.opcion('direccion') || s.direccion });
      return 'Se quitó la pestaña. Las precotizaciones guardadas no se borran.';
    });
  }

  function elegir(area) {
    BX24.selectUsers('Quién revisa por ' + N.areaNombre(area), (lista) => {
      const elegidos = Array.isArray(lista) ? lista : Object.values(lista || {});
      s.cfg.revisores[area] = elegidos.map((u) => ({ id: Number(u.id), nombre: N.texto(u.name) })).filter((u) => u.id > 0);
      pintar();
    });
  }

  /** Definición de un campo por su código UF_, o null. */
  function campoDe(campos, codigo) {
    const clave = N.resolverCampo(campos, codigo);
    return clave ? campos[clave] : null;
  }

  function nombreCampo(campos, codigo) {
    const campo = campoDe(campos, codigo);
    return campo ? '«' + N.texto(campo.title) + '»' : 'no existe';
  }

  /** Embudo de servicios: también queda entre los embudos donde se usa. */
  function servicioEn(id, nombre) {
    const c = s.cfg;
    return casilla(c.embudosServicios.indexOf(id) !== -1, nombre, (si) => {
      c.embudosServicios = c.embudosServicios.filter((x) => x !== id);
      if (si) {
        c.embudosServicios.push(id);
        if (c.embudos.indexOf(id) === -1) c.embudos.push(id);
      }
      pintar();
    });
  }

  function usoEn(id, nombre) {
    const c = s.cfg;
    return casilla(c.embudos.indexOf(id) !== -1, nombre, (si) => {
      c.embudos = c.embudos.filter((x) => x !== id);
      if (si) c.embudos.push(id);
      else c.embudosServicios = c.embudosServicios.filter((x) => x !== id);
      pintar();
    });
  }

  function entrada(etiqueta, valor, poner, opciones) {
    return h('label', { clase: 'campo' }, h('span', null, etiqueta),
      h('input', Object.assign({ type: 'text', valor, autocomplete: 'off', onchange: (ev) => poner(ev.target.value.trim()) }, opciones || {})));
  }

  function casilla(marcado, nombre, cambiar) {
    return h('label', { clase: 'opcion' },
      h('input', { type: 'checkbox', marcado, onchange: (ev) => cambiar(ev.target.checked) }),
      h('span', null, nombre));
  }

  function enLista(lista, valor, nombre) {
    return casilla(lista.indexOf(valor) !== -1, nombre, (si) => {
      const i = lista.indexOf(valor);
      if (si && i === -1) lista.push(valor);
      if (!si && i !== -1) lista.splice(i, 1);
    });
  }

  function pintar() {
    const c = s.cfg;
    P.pintar(h('div', { clase: 'config' },
      h('h1', null, 'Configurar Precotización'),
      h('p', { clase: 'nota' }, 'Agrega a las negociaciones una pestaña con los costos internos y la revisión de Calibración y Soporte Técnico antes de cotizar.'),

      h('fieldset', null, h('legend', null, '1. Lo que necesita Bitrix24'),
        s.faltan.length
          ? [h('p', null, 'Falta crear en las cotizaciones:'),
            h('ul', null, s.faltan.map((f) => h('li', null, f.nombre))),
            h('div', { clase: 'acciones' }, P.boton('Crear lo que falta', crearFaltantes, 'secundario'))]
          : h('p', { clase: 'bien' }, 'El campo y los dos estados ya existen.')),

      h('fieldset', null, h('legend', null, '2. Quién revisa'),
        N.AREAS.map((a) => h('div', { clase: 'fila' },
          h('span', null, a.nombre + ': ', h('strong', null, c.revisores[a.id].map((p) => p.nombre || ('Usuario ' + p.id)).join(', ') || 'sin elegir')),
          P.boton('Elegir', () => elegir(a.id), 'secundario')))),

      h('fieldset', null, h('legend', null, '3. Plazo que muestra la pestaña'),
        h('div', { clase: 'tres' },
          entrada('Horas laborales', String(c.horas), (v) => { c.horas = N.numero(v); }, { inputmode: 'decimal' }),
          entrada('Desde', c.desde, (v) => { c.desde = v; }, { placeholder: '09:00' }),
          entrada('Hasta', c.hasta, (v) => { c.hasta = v; }, { placeholder: '19:00' })),
        h('div', { clase: 'opciones' }, DIAS.map(([n, d]) => enLista(c.dias, n, d))),
        entrada('Feriados, separados por coma', c.feriados.join(', '), (v) => { c.feriados = v.split(',').map(N.texto).filter(Boolean); }, { placeholder: '06/08, 25/12' }),
        casilla(c.vencidoPermite, 'Permitir pasar a cotización si venció el plazo sin respuesta (queda anotado)', (si) => { c.vencidoPermite = si; }),
        h('p', { clase: 'nota' }, 'La alerta la envía una regla de automatización en el estado «Precotización en revisión». Use allí el mismo plazo.')),

      h('fieldset', null, h('legend', null, '4. Embudos donde se usa'),
        h('div', { clase: 'opciones' }, s.embudos.map((e) => usoEn(e.id, e.nombre))),
        h('p', { clase: 'nota' }, 'Embudos de servicios: cotizan los equipos del cliente (de DataMET o no registrados).'),
        h('div', { clase: 'opciones' }, s.embudos.map((e) => servicioEn(e.id, e.nombre)))),

      c.embudosServicios.length > 0 && h('fieldset', null, h('legend', null, '5. Equipos de DataMET'),
        entrada('Campo de la compañía con la lista de equipos (lo escribe DataMET+)', c.campoEquipos, (v) => { c.campoEquipos = v; pintar(); }, { placeholder: 'UF_CRM_…' }),
        h('p', { clase: 'nota' }, 'En esta cuenta: ' + nombreCampo(s.camposCompania, c.campoEquipos) + '.'),
        entrada('Campo de la cotización donde quedan los equipos cotizados', c.campoDatosInstrumento, (v) => { c.campoDatosInstrumento = v; pintar(); }, { placeholder: 'UF_CRM_…' }),
        h('p', { clase: 'nota' }, 'En esta cuenta: ' + nombreCampo(s.camposCotizacion, c.campoDatosInstrumento) + '. Se llena al pasar a cotización, solo si está vacío.')),

      entrada('Dirección de la pestaña (normalmente no se cambia)', s.direccion, (v) => { s.direccion = v; }),
      h('div', { clase: 'acciones' },
        P.boton('Guardar e instalar la pestaña', guardar),
        P.boton('Quitar la pestaña', retirar, 'secundario')),
      h('p', { clase: 'estado ' + s.estado[1], role: 'status', 'aria-live': 'polite' }, s.estado[0])));
    if (s.ocupado) document.querySelectorAll('#app button, #app input').forEach((b) => { b.disabled = true; });
  }

  P.configurar = async function (instalando) {
    s.instalando = instalando;
    if (!BX24.isAdmin()) {
      P.pintar(P.aviso('Precotización', 'Solo un administrador de Bitrix24 puede configurar esta app. Para usarla, abra una negociación de Ventas y entre a la pestaña «Precotización».'));
      return;
    }
    try {
      s.cfg = P.config();
      s.direccion = pagina('index.html');
      const anterior = P.opcion('direccion');
      if (anterior && anterior !== s.direccion) s.estado = ['La app se actualizó. Pulse «Guardar e instalar la pestaña» para usar la versión nueva.', ''];
      const r = await P.llamar('crm.category.list', { entityTypeId: P.NEGOCIACION });
      s.embudos = (r.categories || []).map((x) => ({ id: Number(x.id), nombre: x.name }));
      await revisar();
      pintar();
    } catch (err) {
      P.pintar(P.aviso('No se pudo abrir la configuración', err.message, 'mal', [P.boton('Reintentar', () => P.configurar(instalando), 'secundario')]));
    }
  };
}());

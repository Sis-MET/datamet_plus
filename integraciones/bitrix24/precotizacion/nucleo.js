/*
 * Reglas de la pestaña «Precotización» sin Bitrix24 ni pantalla, para poder
 * probarlas (backend/tests/comercial.bitrix.precotizacion.test.js).
 *
 * Cada precotización es una cotización de Bitrix24. Sus costos y su revisión
 * van en un solo campo, como JSON, y no en la tabla de productos: así el
 * documento para el cliente nunca imprime costos internos. El campo es de un
 * tipo propio de la app (campo.html), que en la ficha no muestra los costos.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.PrecotNucleo = fabrica();
}(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const HORA = 3600000;
  const DIA = 86400000;
  const LIMITE_TEXTO = 60000; // el campo de texto de Bitrix24 guarda hasta 64 KB
  const LIMITE_HISTORIAL = 60;

  const GRUPOS = [
    { id: 'equipo', nombre: 'Equipos del cliente' },
    { id: 'mettler', nombre: 'Catálogo Mettler Toledo' },
    { id: 'almacen', nombre: 'Almacén interno' },
    { id: 'externo', nombre: 'Externos y especiales' },
  ];

  /** Grupos que ve cada embudo: en servicios se cotizan los equipos del cliente. */
  function gruposPara(servicio) {
    return servicio
      ? [GRUPOS[0], { id: 'almacen', nombre: 'Repuestos (almacén interno)' }, GRUPOS[3]]
      : GRUPOS.slice(1);
  }

  // Sugerencias para «Servicio» en cada equipo; se puede escribir otro.
  const SERVICIOS = ['Calibración', 'Mantenimiento preventivo', 'Mantenimiento correctivo', 'Diagnóstico', 'Instalación', 'Ajuste'];

  // Separador de la lista de equipos que envía DataMET+ (fase 4):
  // «0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g».
  const SEPARADOR = ' · ';
  const MAX_LINEA_DATOS = 300;

  const AREAS = [
    { id: 'cal', nombre: 'Calibración' },
    { id: 'st', nombre: 'Soporte Técnico' },
  ];

  const ESTADOS = {
    borrador: 'En armado',
    revision: 'En revisión',
    observada: 'Observada',
    revisada: 'Revisada',
    cotizacion: 'Pasó a cotización',
  };

  const CONFIG = {
    campo: 'UF_CRM_PRECOT_COSTOS',
    tipoCampo: 'precot_datos',
    etapaArmado: 'PRECOT_ARMADO',
    etapaRevision: 'PRECOT_REVISION',
    etapaCotizacion: 'DRAFT',
    embudos: [0],
    // Embudos de servicios: sus precotizaciones cotizan equipos del cliente.
    embudosServicios: [],
    // Campo de la compañía con la lista de equipos de DataMET (fase 4) y
    // campo de la cotización donde quedan los equipos cotizados.
    campoEquipos: 'UF_CRM_1795618071',
    campoDatosInstrumento: 'UF_CRM_692E148F5F5AA',
    revisores: { cal: [], st: [] },
    horas: 6,
    desde: '09:00',
    hasta: '19:00',
    dias: [1, 2, 3, 4, 5],
    feriados: [],
    utc: -4,
    vencidoPermite: true,
  };

  function texto(valor) {
    return String(valor == null ? '' : valor).trim();
  }

  function clonar(valor) {
    return JSON.parse(JSON.stringify(valor));
  }

  /* ---------- números ---------- */

  /** Lee números como se escriben aquí: 4.200 = 4200; 4.200,50; 4200,5; 4200.5 */
  function numero(valor) {
    if (typeof valor === 'number') return Number.isFinite(valor) ? valor : NaN;
    let t = texto(valor).replace(/\s/g, '');
    if (!/^-?[\d.,]*\d[\d.,]*$/.test(t)) return NaN;
    const coma = t.lastIndexOf(',');
    const punto = t.lastIndexOf('.');
    if (coma !== -1 && punto !== -1) {
      t = coma > punto ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    } else if (coma !== -1) {
      t = t.split(',').length > 2 ? t.replace(/,/g, '') : t.replace(',', '.');
    } else if (punto !== -1) {
      const varios = t.split('.').length > 2;
      if (varios || /^-?[1-9]\d{0,2}\.\d{3}$/.test(t)) t = t.replace(/\./g, '');
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  }

  function redondear(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  /** 4200 → «4.200»; 4200.5 → «4.200,50». */
  function formato(n) {
    const v = redondear(Number(n) || 0);
    const signo = v < 0 ? '-' : '';
    const [entero, decimales] = Math.abs(v).toFixed(2).split('.');
    const miles = entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return signo + miles + (decimales === '00' ? '' : ',' + decimales);
  }

  /* ---------- configuración ---------- */

  function ids(valor) {
    const vistos = [];
    texto(valor).split(/[^\d]+/).filter(Boolean).map(Number).forEach((n) => {
      if (n > 0 && vistos.indexOf(n) === -1) vistos.push(n);
    });
    return vistos;
  }

  function minutos(hora) {
    const m = /^([01]?\d|2[0-4]):([0-5]\d)$/.exec(texto(hora));
    if (!m) return NaN;
    const total = Number(m[1]) * 60 + Number(m[2]);
    return total <= 1440 ? total : NaN;
  }

  /** «25/12» o «25/12/2026» → «12-25» o «2026-12-25»; null si no es una fecha. */
  function feriado(valor) {
    const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/.exec(texto(valor));
    if (!m) return null;
    const anio = m[3] ? Number(m[3]) : 2024; // bisiesto: acepta 29/02
    const f = new Date(Date.UTC(anio, Number(m[2]) - 1, Number(m[1])));
    if (f.getUTCMonth() !== Number(m[2]) - 1 || f.getUTCDate() !== Number(m[1])) return null;
    const md = f.toISOString().slice(5, 10);
    return m[3] ? m[3] + '-' + md : md;
  }

  function personas(valor) {
    return (Array.isArray(valor) ? valor : [])
      .map((p) => ({ id: Number(p && p.id), nombre: texto(p && p.nombre) }))
      .filter((p) => p.id > 0);
  }

  function leerConfig(valor) {
    let c = {};
    try { c = typeof valor === 'string' ? JSON.parse(valor || '{}') : (valor || {}); } catch (err) { c = {}; }
    const r = Object.assign(clonar(CONFIG), c && typeof c === 'object' ? c : {});
    const rev = r.revisores || {};
    r.revisores = { cal: personas(rev.cal), st: personas(rev.st) };
    r.embudos = (Array.isArray(r.embudos) ? r.embudos : CONFIG.embudos).map(Number);
    r.embudosServicios = (Array.isArray(r.embudosServicios) ? r.embudosServicios : []).map(Number);
    r.campoEquipos = texto(r.campoEquipos);
    r.campoDatosInstrumento = texto(r.campoDatosInstrumento);
    r.dias = (Array.isArray(r.dias) ? r.dias : CONFIG.dias).map(Number);
    r.feriados = Array.isArray(r.feriados) ? r.feriados.map(texto).filter(Boolean) : [];
    r.horas = Number(r.horas);
    // Códigos que crea la app en Bitrix24: no se configuran.
    ['campo', 'tipoCampo', 'etapaArmado', 'etapaRevision', 'etapaCotizacion'].forEach((k) => { r[k] = CONFIG[k]; });
    return r;
  }

  function validarConfig(c) {
    const e = [];
    if (!(c.horas > 0 && c.horas <= 200)) e.push('El plazo debe ser mayor que cero.');
    if (!(minutos(c.desde) < minutos(c.hasta))) e.push('El horario debe ir de una hora menor a una mayor (ej.: 09:00 a 19:00).');
    if (!c.dias.length) e.push('Elija al menos un día laboral.');
    const malos = c.feriados.filter((f) => !feriado(f));
    if (malos.length) e.push('Estos feriados no son fechas válidas (use 25/12 o 25/12/2026): ' + malos.join(', ') + '.');
    if (!c.embudos.length || c.embudos.some((n) => !Number.isInteger(n) || n < 0)) e.push('Elija al menos un embudo.');
    if (c.embudosServicios.some((n) => c.embudos.indexOf(n) === -1)) e.push('Cada embudo de servicios debe estar también entre los embudos donde se usa.');
    if (c.embudosServicios.length && !/^UF_CRM_\w+$/i.test(c.campoEquipos)) e.push('Indique el campo de la compañía con la lista de equipos (UF_CRM_…).');
    AREAS.forEach((a) => { if (!c.revisores[a.id].length) e.push('Elija quién revisa por ' + a.nombre + '.'); });
    return e;
  }

  /* ---------- fechas ---------- */

  function local(ms, utc) {
    return new Date(ms + utc * HORA);
  }

  function dos(n) {
    return String(n).padStart(2, '0');
  }

  /** «01/12/2026 15:30» en la hora de Bolivia, sin depender de la computadora. */
  function fechaHora(iso, utc) {
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return '';
    const f = local(ms, utc == null ? CONFIG.utc : utc);
    return dos(f.getUTCDate()) + '/' + dos(f.getUTCMonth() + 1) + '/' + f.getUTCFullYear()
      + ' ' + dos(f.getUTCHours()) + ':' + dos(f.getUTCMinutes());
  }

  /** Momento en que se cumplen las horas laborales; null si la configuración no tiene horario. */
  function vencimiento(inicioMs, cfg) {
    const abre = minutos(cfg.desde) * 60000;
    const cierra = minutos(cfg.hasta) * 60000;
    if (!(abre < cierra) || !cfg.dias.length || !(cfg.horas > 0)) return null;
    const feriados = cfg.feriados.map(feriado);
    let resta = cfg.horas * HORA;
    let t = inicioMs;
    for (let i = 0; i < 800; i += 1) {
      const f = local(t, cfg.utc);
      const dia0 = Date.UTC(f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()) - cfg.utc * HORA;
      const iso = f.toISOString().slice(0, 10);
      const laboral = cfg.dias.indexOf(f.getUTCDay()) !== -1
        && feriados.indexOf(iso) === -1 && feriados.indexOf(iso.slice(5)) === -1;
      if (laboral && t < dia0 + cierra) {
        t = Math.max(t, dia0 + abre);
        const libre = dia0 + cierra - t;
        if (resta <= libre) return t + resta;
        resta -= libre;
      }
      t = dia0 + DIA;
    }
    return null;
  }

  /* ---------- la precotización ---------- */

  function revisionesVacias() {
    return { cal: { estado: 'pendiente' }, st: { estado: 'pendiente' } };
  }

  function nueva(version, moneda) {
    return {
      tipo: 'precotizacion', formato: 1, rev: 0, version, estado: 'borrador', moneda: texto(moneda),
      lineas: [], tecnicos: 0, dias: 0, notas: '',
      enviadaEn: '', venceEn: '', envios: 0, revisiones: revisionesVacias(), historial: [],
    };
  }

  function linea(l) {
    const grupo = GRUPOS.some((g) => g.id === (l && l.grupo)) ? l.grupo : 'externo';
    const r = { grupo, nombre: texto(l && l.nombre), cantidad: numero(l && l.cantidad), costo: numero(l && l.costo) };
    if (grupo === 'equipo') {
      r.origen = l.origen === 'datamet' ? 'datamet' : 'nuevo';
      r.codigo = r.origen === 'datamet' ? texto(l.codigo).slice(0, 40) : '';
      r.detalle = texto(l.detalle).slice(0, 250);
      r.servicio = texto(l.servicio).slice(0, 80);
    }
    return r;
  }

  /* ---------- equipos del cliente ---------- */

  function lineasDeTexto(valor) {
    return (Array.isArray(valor) ? valor : (valor ? [valor] : [])).map(texto).filter(Boolean);
  }

  /** Una línea de la lista de DataMET+, en partes. null si no empieza con un código. */
  function partesEquipo(lineaLista) {
    const p = texto(lineaLista).split(SEPARADOR).map(texto);
    if (!p[0] || !/\d/.test(p[0])) return null;
    return { codigo: p[0], instrumento: p[1] || 'Instrumento', detalle: p.slice(2).filter(Boolean).join(SEPARADOR) };
  }

  /** La lista de la compañía, sin líneas inválidas ni códigos repetidos. */
  function listaEquipos(valor) {
    const vistos = {};
    return lineasDeTexto(valor).map(partesEquipo).filter((x) => {
      if (!x || vistos[x.codigo]) return false;
      vistos[x.codigo] = true;
      return true;
    });
  }

  function sinAcentos(valor) {
    return texto(valor).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }

  /** Equipos que contienen todas las palabras buscadas, sin importar tildes. */
  function filtrarEquipos(lista, busqueda) {
    const palabras = sinAcentos(busqueda).split(/\s+/).filter(Boolean);
    if (!palabras.length) return lista.slice();
    return lista.filter((x) => {
      const t = sinAcentos(x.codigo + ' ' + x.instrumento + ' ' + x.detalle);
      return palabras.every((p) => t.indexOf(p) !== -1);
    });
  }

  function lineaDeDatamet(equipo) {
    return { grupo: 'equipo', origen: 'datamet', codigo: equipo.codigo, nombre: equipo.instrumento, detalle: equipo.detalle, servicio: '', cantidad: 1, costo: '' };
  }

  function lineaNueva() {
    return { grupo: 'equipo', origen: 'nuevo', codigo: '', nombre: '', detalle: '', servicio: '', cantidad: 1, costo: '' };
  }

  /** Códigos de DataMET que ya están en la precotización. */
  function codigosEn(doc) {
    const r = {};
    doc.lineas.forEach((l) => { if (l.grupo === 'equipo' && l.origen === 'datamet' && l.codigo) r[l.codigo] = true; });
    return r;
  }

  function resumenEquipos(doc) {
    const eq = doc.lineas.filter((l) => l.grupo === 'equipo');
    const datamet = eq.filter((l) => l.origen === 'datamet').length;
    return { total: eq.length, datamet, nuevos: eq.length - datamet };
  }

  /** Lo que queda en «Datos del instrumento» de la cotización: un equipo por línea. */
  function datosInstrumento(doc) {
    // La línea de DataMET se devuelve como llegó; lo escrito a mano no puede
    // traer el separador, para que el código siga siendo lo primero.
    const libre = (x) => texto(x).replace(/·/g, '-');
    return doc.lineas.filter((l) => l.grupo === 'equipo').map((l) => {
      const partes = l.origen === 'datamet'
        ? [texto(l.codigo), texto(l.nombre), texto(l.detalle)]
        : ['NUEVO', libre(l.nombre), libre(l.detalle), 'por registrar'];
      return partes.filter(Boolean).join(SEPARADOR).slice(0, MAX_LINEA_DATOS);
    });
  }

  /** El contenido del campo; null si la cotización no es una precotización. */
  function leer(valor) {
    let d = null;
    try { d = JSON.parse(texto(valor)); } catch (err) { return null; }
    if (!d || typeof d !== 'object' || d.tipo !== 'precotizacion') return null;
    const r = Object.assign(nueva(1, ''), d);
    r.version = Math.max(1, Math.trunc(Number(r.version)) || 1);
    r.rev = Math.max(0, Math.trunc(Number(r.rev)) || 0);
    if (!ESTADOS[r.estado]) r.estado = 'borrador';
    r.lineas = (Array.isArray(r.lineas) ? r.lineas : []).map(linea);
    r.revisiones = Object.assign(revisionesVacias(), r.revisiones);
    r.historial = Array.isArray(r.historial) ? r.historial : [];
    return r;
  }

  function escribir(doc) {
    const t = JSON.stringify(doc);
    if (t.length > LIMITE_TEXTO) throw new Error('La precotización es demasiado larga para guardarla. Quite ítems o acorte las notas.');
    return t;
  }

  function subtotal(l) {
    const n = numero(l.cantidad) * numero(l.costo);
    return Number.isFinite(n) ? redondear(n) : 0;
  }

  function totales(doc) {
    const r = { total: 0 };
    GRUPOS.forEach((g) => { r[g.id] = 0; });
    doc.lineas.forEach((l) => {
      r[l.grupo] = redondear(r[l.grupo] + subtotal(l));
      r.total = redondear(r.total + subtotal(l));
    });
    return r;
  }

  function entero(valor) {
    const n = numero(valor);
    return Number.isInteger(n) && n >= 0;
  }

  /** Lo que impide guardar. */
  function validar(doc) {
    const e = [];
    const vistos = {};
    doc.lineas.forEach((l, i) => {
      const n = 'Ítem ' + (i + 1) + (l.nombre ? ' («' + l.nombre + '»)' : '') + ': ';
      if (!l.nombre) e.push(n + (l.grupo === 'equipo' ? 'falta el instrumento.' : 'falta la descripción.'));
      if (!(numero(l.cantidad) > 0)) e.push(n + 'la cantidad debe ser mayor que cero.');
      if (!(numero(l.costo) >= 0)) e.push(n + 'el costo debe ser un número.');
      if (l.grupo === 'equipo' && l.origen === 'datamet') {
        if (!l.codigo) e.push(n + 'falta el código de DataMET.');
        else if (vistos[l.codigo]) e.push(n + 'el equipo ' + l.codigo + ' está dos veces.');
        vistos[l.codigo] = true;
      }
    });
    if (!entero(doc.tecnicos)) e.push('El número de técnicos debe ser un entero.');
    if (!entero(doc.dias)) e.push('Los días de viaje deben ser un entero.');
    return e;
  }

  /** Lo que impide enviarla a revisión. */
  function validarEnvio(doc) {
    return (doc.lineas.length ? [] : ['Agregue al menos un ítem.']).concat(validar(doc));
  }

  function editable(doc) {
    return doc.estado === 'borrador' || doc.estado === 'observada';
  }

  function anotar(doc, usuario, ahora, que) {
    doc.historial.push({ en: new Date(ahora).toISOString(), por: texto(usuario.nombre), que });
    doc.historial = doc.historial.slice(-LIMITE_HISTORIAL);
    return doc;
  }

  function exigir(condicion, mensaje) {
    if (!condicion) throw new Error(mensaje);
  }

  function enviar(doc, usuario, ahora, cfg) {
    exigir(editable(doc), 'Esta precotización no se puede enviar en su estado actual.');
    const errores = validarEnvio(doc);
    exigir(!errores.length, errores.join(' '));
    const vence = vencimiento(ahora, cfg);
    const d = clonar(doc);
    d.estado = 'revision';
    d.envios += 1;
    d.enviadaEn = new Date(ahora).toISOString();
    d.venceEn = vence == null ? '' : new Date(vence).toISOString();
    d.revisiones = revisionesVacias();
    return anotar(d, usuario, ahora, d.envios === 1 ? 'Envió a revisión.' : 'Reenvió a revisión (envío ' + d.envios + ').');
  }

  function areaNombre(id) {
    const a = AREAS.find((x) => x.id === id);
    return a ? a.nombre : '';
  }

  function puedeResponder(cfg, usuarioId, area) {
    return (cfg.revisores[area] || []).some((p) => Number(p.id) === Number(usuarioId));
  }

  /** Respuesta de un área: 'ok' (sin observaciones) u 'obs' (observa, con motivo). */
  function responder(doc, area, respuesta, nota, usuario, ahora, cfg) {
    exigir(areaNombre(area), 'Área desconocida.');
    exigir(doc.estado === 'revision', 'La precotización ya no está en revisión.');
    exigir(puedeResponder(cfg, usuario.id, area), 'Solo quien revisa por ' + areaNombre(area) + ' puede responder.');
    exigir(doc.revisiones[area].estado === 'pendiente', areaNombre(area) + ' ya respondió.');
    const motivo = texto(nota).slice(0, 1000);
    exigir(respuesta === 'ok' || motivo, 'Escriba qué se debe corregir.');
    const d = clonar(doc);
    d.revisiones[area] = {
      estado: respuesta === 'ok' ? 'ok' : 'obs', nota: motivo,
      por: texto(usuario.nombre), en: new Date(ahora).toISOString(),
    };
    if (respuesta !== 'ok') d.estado = 'observada';
    else if (AREAS.every((a) => d.revisiones[a.id].estado === 'ok')) d.estado = 'revisada';
    return anotar(d, usuario, ahora, areaNombre(area) + (respuesta === 'ok' ? ': sin observaciones.' : ' observó: ' + motivo));
  }

  /** Vuelve a armado para cambiar algo; las respuestas anteriores dejan de valer. */
  function corregir(doc, usuario, ahora) {
    exigir(doc.estado === 'revision' || doc.estado === 'revisada', 'Esta precotización no necesita reabrirse.');
    const d = clonar(doc);
    d.estado = 'borrador';
    d.enviadaEn = '';
    d.venceEn = '';
    d.revisiones = revisionesVacias();
    return anotar(d, usuario, ahora, 'La reabrió para corregir.');
  }

  function vencida(doc, ahora) {
    return doc.estado === 'revision' && Boolean(doc.venceEn) && ahora >= Date.parse(doc.venceEn);
  }

  /** ¿Se puede pasar a cotización? Nunca pasa sola: siempre la pasa una persona. */
  function puedePasar(doc, ahora, cfg) {
    if (doc.estado === 'revisada') return { ok: true, porPlazo: false, motivo: '' };
    if (vencida(doc, ahora) && cfg.vencidoPermite) return { ok: true, porPlazo: true, motivo: '' };
    const motivos = {
      borrador: 'Primero envíela a revisión.',
      observada: 'Corrija lo observado y reenvíela.',
      revision: 'Está en revisión.',
      cotizacion: 'Ya pasó a cotización.',
    };
    return { ok: false, porPlazo: false, motivo: motivos[doc.estado] || '' };
  }

  function pasar(doc, usuario, ahora, cfg) {
    const p = puedePasar(doc, ahora, cfg);
    exigir(p.ok, p.motivo);
    const d = clonar(doc);
    d.estado = 'cotizacion';
    d.pasoPorPlazo = p.porPlazo;
    const faltan = AREAS.filter((a) => d.revisiones[a.id].estado === 'pendiente').map((a) => a.nombre);
    return anotar(d, usuario, ahora, p.porPlazo
      ? 'La pasó a cotización con el plazo cumplido y sin respuesta de ' + faltan.join(' y ') + '.'
      : 'La pasó a cotización.');
  }

  /** Etapa de la cotización de Bitrix24 que corresponde a cada estado. */
  function etapa(doc, cfg) {
    if (doc.estado === 'revision') return cfg.etapaRevision;
    return doc.estado === 'cotizacion' ? cfg.etapaCotizacion : cfg.etapaArmado;
  }

  /** Descripción de una fila para la cotización, sin costos. */
  function descripcion(l) {
    if (l.grupo !== 'equipo') return l.nombre;
    const partes = [l.servicio || 'Servicio', l.nombre, l.detalle, l.origen === 'datamet' ? 'Cód. ' + l.codigo : 'Equipo nuevo'];
    return partes.map(texto).filter(Boolean).join(SEPARADOR).slice(0, 255);
  }

  /** Filas para la cotización: descripción y cantidad, sin costos. */
  function filas(doc) {
    return doc.lineas.map((l) => ({ productName: descripcion(l), quantity: numero(l.cantidad), price: 0 }));
  }

  function siguienteVersion(docs) {
    return docs.reduce((m, d) => Math.max(m, d.version), 0) + 1;
  }

  function copiar(doc, version) {
    const d = nueva(version, doc.moneda);
    d.lineas = clonar(doc.lineas);
    d.tecnicos = doc.tecnicos;
    d.dias = doc.dias;
    d.notas = doc.notas;
    return d;
  }

  /* ---------- campos de Bitrix24 ---------- */

  /** Busca un campo de crm.item.fields por su código UF_; devuelve su clave o null. */
  function resolverCampo(campos, codigo) {
    const buscado = texto(codigo).toUpperCase();
    if (!buscado) return null;
    return Object.keys(campos || {}).find((k) => k === codigo
      || texto((campos[k] || {}).upperName).toUpperCase() === buscado) || null;
  }

  return {
    AREAS, CONFIG, ESTADOS, GRUPOS, SERVICIOS,
    anotar, areaNombre, codigosEn, copiar, corregir, datosInstrumento, descripcion, editable, enviar,
    escribir, etapa, fechaHora, feriado, filas, filtrarEquipos, formato, gruposPara, ids, leer, leerConfig,
    lineaDeDatamet, lineaNueva, lineasDeTexto, listaEquipos, nueva, numero, partesEquipo, pasar, puedePasar,
    puedeResponder, resolverCampo, responder, resumenEquipos, siguienteVersion, subtotal, texto, totales,
    validar, validarConfig, validarEnvio, vencida, vencimiento,
  };
}));

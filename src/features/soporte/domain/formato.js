/**
 * Formato nuevo del informe de Soporte técnico (docs/soporte-propuesta-informe.md).
 * Sale de la plantilla de cada servicio y, mientras el área lo revisa, solo
 * se ve en la vista previa: el informe se emite y se imprime con el formato
 * actual.
 *
 * Fase A, con los datos que ya trae ServiceMET:
 * - «Datos del Servicio»: la razón social del cliente y la hora de inicio y
 *   de fin con la duración.
 * - «Resultado del Servicio» en la primera hoja: la conclusión (en el
 *   diagnóstico, sus conclusiones y recomendaciones), el próximo servicio
 *   sugerido, la foto general (la foto 1) y el resumen de pruebas antes y
 *   después. Lo que pasa a esta hoja ya no se repite al final.
 * - Preventivo avanzado: también las pruebas iniciales.
 * - Firmas: quién elaboró el informe y quién lo revisó y aprobó.
 * - Un bloque sin datos no se imprime.
 *
 * Fase B, con lo que completa el área en DataMET+ (domain/propios.js) y la
 * configuración del formato:
 * - Las pruebas se evalúan contra la tolerancia de referencia de la clase
 *   (domain/tolerancias.js) con ✓/✗.
 * - Clase y carga mínima; estado al recibir y al entregar; precintos.
 * - Clasificación de la falla, ajustes, repuestos y recomendaciones con
 *   prioridad, según los módulos de cada tipo de informe.
 * - Firma de la persona del cliente que recibió el servicio.
 */
import { calcularPruebas, conUnidad, formatoNumero } from './calculos';
import { filasConDatos } from './plantillas';
import { filasLista, moduloActivo } from './propios';
import { NIVELES, evaluarPruebas, nivelDe, textoTolerancia } from './tolerancias';

export const FORMATOS = [
  { value: 'actual', label: 'Formato actual' },
  { value: 'nuevo', label: 'Formato nuevo' },
];

const vacio = (valor) => valor === null || valor === undefined || String(valor).trim() === '';

// ─── Horas del servicio ────────────────────────────────────────────────────

/** Minutos desde la medianoche de «HH:MM» o «HH:MM:SS»; null si no es una hora. */
const minutosDe = (hora) => {
  const match = /^(\d{1,2}):(\d{2})/.exec(String(hora ?? '').trim());
  if (!match) return null;
  const [h, m] = [Number(match[1]), Number(match[2])];
  return h < 24 && m < 60 ? h * 60 + m : null;
};

/** «HH:MM» de una hora guardada; null si no es una hora. */
export function horaCorta(hora) {
  const minutos = minutosDe(hora);
  if (minutos === null) return null;
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
}

/**
 * Duración entre dos horas del mismo día: «45 min», «2 h», «2 h 44 min».
 * null si falta una, si no avanza (ServiceMET a veces guarda la de fin unos
 * segundos antes que la de inicio) o si pasa de 24 h.
 */
export function duracion(inicio, fin) {
  const desde = minutosDe(inicio);
  const hasta = minutosDe(fin);
  if (desde === null || hasta === null || hasta <= desde) return null;
  const total = hasta - desde;
  if (total < 60) return `${total} min`;
  const horas = Math.floor(total / 60);
  const minutos = total % 60;
  return minutos ? `${horas} h ${minutos} min` : `${horas} h`;
}

// ─── Pruebas ───────────────────────────────────────────────────────────────

/** Lecturas de un bloque de pruebas: solo las filas con datos (al menos una). */
export function lecturasPruebas(esquema, valores) {
  const presentes = new Set(Object.keys(valores));
  const nExc = filasConDatos(esquema.exc, valores, presentes);
  const nRep = filasConDatos(esquema.rep, valores, presentes);
  const nLin = filasConDatos(esquema.lin, valores, presentes);
  const exc = Array.from({ length: nExc }, (_, index) => {
    const i = index + 1;
    const posicion = valores[esquema.exc.posicion(i)];
    return { posicion: vacio(posicion) ? i : posicion, indicacion: valores[esquema.exc.indicacion(i)] };
  });
  const rep = Array.from({ length: nRep }, (_, index) => valores[esquema.rep.indicacion(index + 1)]);
  const lin = Array.from({ length: nLin }, (_, index) => ({
    carga: valores[esquema.lin.carga(index + 1)],
    indicacion: valores[esquema.lin.indicacion(index + 1)],
  }));
  return {
    cargaExc: valores[esquema.exc.carga],
    cargaRep: valores[esquema.rep.carga],
    exc,
    rep,
    lin,
    retorno: valores[esquema.retorno],
    estabilidad: valores[esquema.estabilidad],
  };
}

/** Resultados (diferencias y error máximo) de unas lecturas. */
export function resultadosPruebas(lecturas, contexto, preferida = 'd') {
  return calcularPruebas(
    {
      excentricidad: lecturas.exc.map(e => e.indicacion),
      repetibilidad: lecturas.rep,
      linealidad: lecturas.lin,
      cargas: { excentricidad: lecturas.cargaExc, repetibilidad: lecturas.cargaRep },
    },
    { rangos: contexto.rangos, decimales: contexto.decimales, preferida },
  );
}

const conLecturas = {
  exc: (l) => l.exc.some(e => !vacio(e.indicacion)),
  rep: (l) => l.rep.some(v => !vacio(v)),
  lin: (l) => l.lin.some(p => !vacio(p.carga) && !vacio(p.indicacion)),
  retorno: (l) => !vacio(l.retorno) || !vacio(l.estabilidad),
};

const algunaLectura = (l) => Object.values(conLecturas).some(tiene => tiene(l));

export const COLUMNAS_RESUMEN = {
  antes: 'Antes del servicio',
  despues: 'Después del servicio',
  unico: 'Resultado',
};

const ORDEN_MOMENTOS = Object.keys(COLUMNAS_RESUMEN);

/** Bloques de pruebas de una plantilla con su momento (antes, después o únicas). */
export function fuentesDePruebas(plantilla) {
  return plantilla.bloques
    .filter(bloque => bloque.momento && bloque.esquema)
    .map(bloque => ({ momento: bloque.momento, esquema: bloque.esquema, division: bloque.division || 'd' }))
    .sort((a, b) => ORDEN_MOMENTOS.indexOf(a.momento) - ORDEN_MOMENTOS.indexOf(b.momento));
}

const enDivisiones = (valor, simbolo, preferida, contexto) => (
  valor === null || valor === undefined ? null : `${formatoNumero(valor, preferida === 'e' ? contexto.decimales : 0)} ${simbolo}`
);

/** Mayor carga de linealidad con lectura: hasta dónde se probó. */
const cargaMaxima = (lin) => {
  const cargas = lin.filter(p => !vacio(p.indicacion)).map(p => Number(String(p.carga).replace(',', '.'))).filter(Number.isFinite);
  return cargas.length ? Math.max(...cargas) : null;
};

/** Evaluación de una celda: «✓ dentro de ± 0.10 kg». */
const conEvaluacion = (celda, evaluacion, contexto) => (celda && evaluacion ? {
  ...celda,
  evaluacion: { dentro: evaluacion.dentro, tolerancia: textoTolerancia(evaluacion.tolerancia, contexto) },
} : celda);

const FILAS_RESUMEN = [
  {
    id: 'excentricidad',
    prueba: 'Excentricidad',
    detalle: 'diferencia máxima',
    celda: (l, r, d, contexto) => (conLecturas.exc(l) ? {
      valor: conUnidad(r.excentricidad.diferencia, contexto.decimales, contexto.unidad),
      divisiones: enDivisiones(r.excentricidad.divisiones, r.excentricidad.simbolo, d, contexto),
      nota: vacio(l.cargaExc) ? null : `con ${conUnidad(l.cargaExc, contexto.decimales, contexto.unidad)}`,
    } : null),
  },
  {
    id: 'repetibilidad',
    prueba: 'Repetibilidad',
    detalle: 'diferencia máxima',
    celda: (l, r, d, contexto) => (conLecturas.rep(l) ? {
      valor: conUnidad(r.repetibilidad.diferencia, contexto.decimales, contexto.unidad),
      divisiones: enDivisiones(r.repetibilidad.divisiones, r.repetibilidad.simbolo, d, contexto),
      nota: vacio(l.cargaRep) ? null : `con ${conUnidad(l.cargaRep, contexto.decimales, contexto.unidad)}`,
    } : null),
  },
  {
    id: 'linealidad',
    prueba: 'Error de indicación',
    detalle: 'máximo (linealidad)',
    celda: (l, r, d, contexto) => {
      if (!conLecturas.lin(l)) return null;
      const hasta = cargaMaxima(l.lin);
      return {
        valor: conUnidad(r.linealidad.maximo, contexto.decimales, contexto.unidad),
        divisiones: enDivisiones(r.linealidad.divisiones, r.linealidad.simbolo, d, contexto),
        nota: hasta === null ? null : `hasta ${conUnidad(hasta, contexto.decimales, contexto.unidad)}`,
      };
    },
  },
  {
    id: 'retorno',
    prueba: 'Retorno a cero',
    detalle: null,
    celda: (l) => (vacio(l.retorno) ? null : { valoracion: l.retorno }),
  },
  {
    id: 'estabilidad',
    prueba: 'Estabilidad',
    detalle: null,
    celda: (l) => (vacio(l.estabilidad) ? null : { valoracion: l.estabilidad }),
  },
];

/**
 * Resumen de pruebas de la primera hoja: una columna por momento con
 * lecturas (antes, después o la única) y una fila por prueba con datos. Cada
 * resultado va en la unidad del instrumento y en divisiones (d, o e en el
 * preventivo avanzado). null si el informe no tiene pruebas con lecturas.
 *
 * Con `contexto.criterio` (criterioEvaluacion) cada resultado se evalúa
 * contra la tolerancia de su momento y cada columna tiene su veredicto:
 * 'DENTRO', 'FUERA' o null (nada evaluado). `nota` explica la referencia
 * usada o por qué no se evaluó.
 */
export function resumenPruebas(fuentes, valores, contexto) {
  const criterio = contexto.criterio || { evaluar: false, motivo: 'sinCriterio' };
  const momentos = fuentes
    .map(fuente => ({ ...fuente, lecturas: lecturasPruebas(fuente.esquema, valores) }))
    .filter(fuente => algunaLectura(fuente.lecturas))
    .map(fuente => {
      const resultados = resultadosPruebas(fuente.lecturas, contexto, fuente.division);
      const nivel = criterio.evaluar ? nivelDe(criterio.tolerancias, criterio.tipo, fuente.momento) : null;
      const evaluacion = nivel ? evaluarPruebas(fuente.lecturas, resultados, {
        clase: criterio.clase,
        rangos: contexto.rangos,
        nivel,
        factorServicio: criterio.tolerancias.factorServicio,
        decimales: contexto.decimales,
      }) : {};
      return { ...fuente, resultados, nivel, evaluacion };
    });
  if (momentos.length === 0) return null;
  const filas = FILAS_RESUMEN
    .map(fila => ({
      id: fila.id,
      prueba: fila.prueba,
      detalle: fila.detalle,
      celdas: momentos.map(m => conEvaluacion(fila.celda(m.lecturas, m.resultados, m.division, contexto), m.evaluacion[fila.id], contexto)),
    }))
    .filter(fila => fila.celdas.some(Boolean));
  if (filas.length === 0) return null;
  const veredictos = momentos.map((_, index) => {
    const evaluadas = filas.map(fila => fila.celdas[index]?.evaluacion).filter(Boolean);
    if (evaluadas.length === 0) return null;
    return evaluadas.every(evaluacion => evaluacion.dentro) ? 'DENTRO' : 'FUERA';
  });
  return {
    columnas: momentos.map((m, index) => ({ momento: m.momento, titulo: COLUMNAS_RESUMEN[m.momento], nivel: m.nivel, veredicto: veredictos[index] })),
    filas,
    nota: notaResumen(criterio, momentos, veredictos),
  };
}

/** Bajo el resumen: la referencia con que se evaluó o por qué no se evaluó. */
function notaResumen(criterio, momentos, veredictos) {
  if (!criterio.evaluar) {
    return criterio.motivo === 'sinClase'
      ? 'Resultados sin evaluar: falta la clase de exactitud del instrumento.'
      : 'Resultados sin evaluar contra una tolerancia de referencia.';
  }
  if (veredictos.every(veredicto => veredicto === null)) return 'Resultados sin evaluar: faltan las cargas o la división (e) del instrumento.';
  const niveles = [...new Set(momentos.map(m => m.nivel))];
  const detalle = niveles.length === 1
    ? NIVELES[niveles[0]]
    : momentos.map(m => `${COLUMNAS_RESUMEN[m.momento].toLowerCase()}, ${NIVELES[m.nivel]}`).join('; ');
  return `Tolerancia de referencia: error máximo permitido de OIML R 76-1 para la clase ${criterio.clase} (${detalle}).`;
}

// ─── Bloques ───────────────────────────────────────────────────────────────

const CAMPOS_PROXIMO = new Set(['fecha_prox_servicio', 'recomendacion']);

/** Hasta 3 recomendaciones de prioridad inmediata, para la hoja de resultado. */
const MAX_URGENTES = 3;

/** Recomendaciones de prioridad inmediata (si el tipo usa el módulo), para la primera hoja. */
export function accionesUrgentes(valores, contexto) {
  if (!moduloActivo(contexto.ajustes, 'recomendaciones', contexto.tipo)) return [];
  return filasLista('dm_recomendaciones', valores.dm_recomendaciones)
    .filter(fila => fila.prioridad === 'INMEDIATA')
    .slice(0, MAX_URGENTES);
}

const conDatos = (campos, valores) => (campos || []).some(definicion => !vacio(valores[definicion.campo]));

/**
 * Si un bloque del formato nuevo tiene algo que imprimir. Los demás bloques
 * se imprimen siempre, como en el formato actual.
 */
export function bloqueConDatos(bloque, valores, contexto) {
  if (bloque.modulo && !moduloActivo(contexto.ajustes, bloque.modulo, contexto.tipo)) return false;
  if (bloque.tipo === 'resultado') {
    return conDatos(bloque.texto ? [bloque.texto] : [], valores)
      || conDatos(bloque.conclusion, valores)
      || conDatos(bloque.proximo, valores)
      || conDatos(bloque.estados, valores)
      || (moduloActivo(contexto.ajustes, 'precintos', contexto.tipo) && conDatos(bloque.precintos, valores))
      || accionesUrgentes(valores, contexto).length > 0
      || Boolean(contexto.fotoGeneral)
      || Boolean(resumenPruebas(bloque.pruebas, valores, contexto)?.columnas.some(columna => columna.veredicto));
  }
  if (bloque.tipo === 'resumenPruebas') return resumenPruebas(bloque.pruebas, valores, contexto) !== null;
  if (bloque.tipo === 'falla') return conDatos(bloque.campos, valores);
  if (bloque.tipo === 'listaPropia') return filasLista(bloque.campo, valores[bloque.campo]).length > 0;
  if (!bloque.siHayDatos || !bloque.esquema) return true;
  const lecturas = lecturasPruebas(bloque.esquema, valores);
  switch (bloque.tipo) {
    case 'excentricidadAvanzado': return conLecturas.exc(lecturas);
    case 'repetibilidadAvanzado': return conLecturas.rep(lecturas);
    case 'linealidadAvanzado': return conLecturas.lin(lecturas);
    case 'retornoEstabilidad': return conLecturas.retorno(lecturas);
    default: return algunaLectura(lecturas);
  }
}

/** «Datos del Cliente» con la razón social y las horas del servicio. */
const datosServicio = (cliente) => ({
  ...cliente,
  titulo: 'Datos del Servicio:',
  filas: [
    ...cliente.filas.map(fila => fila.map(definicion => (
      // La razón social (SOCIEDAD MINERA ILLAPA S.A.) en lugar del nombre corto (ILLAPA).
      definicion.campo === 'cliente' ? { ...definicion, campo: 'razon_social', respaldo: 'cliente' } : definicion
    ))),
    [
      { campo: 'hora_inicio', label: 'Hora de inicio:', tipo: 'hora', opcional: true },
      { campo: 'hora_fin', label: 'Hora de fin:', tipo: 'hora', opcional: true, desde: 'hora_inicio' },
    ],
  ],
});

/** «Detalles del Instrumento» con la clase de exactitud y la carga mínima. */
const datosInstrumento = (instrumento) => ({
  ...instrumento,
  filas: [
    ...instrumento.filas,
    [
      { campo: 'dm_clase', label: 'Clase:', opcional: true },
      { campo: 'dm_min', label: 'Carga mínima:', tipo: 'numero', unidad: true, opcional: true },
    ],
    [
      { campo: 'dm_indicador_modelo', label: 'Indicador:', opcional: true },
      { campo: 'dm_indicador_firmware', label: 'Firmware:', opcional: true },
    ],
  ],
});

/** Módulos de la fase B, antes de las firmas; cada uno sale si el tipo lo usa y tiene datos. */
const BLOQUES_PROPIOS = [
  {
    tipo: 'falla',
    id: 'dm-falla',
    modulo: 'falla',
    titulo: 'Clasificación de la Falla:',
    campos: [
      { campo: 'dm_falla_componente', label: 'Componente' },
      { campo: 'dm_falla_tipo', label: 'Falla' },
      { campo: 'dm_falla_causa', label: 'Causa probable' },
    ],
  },
  { tipo: 'listaPropia', id: 'dm-ajustes', modulo: 'ajustes', campo: 'dm_ajustes', titulo: 'Ajustes Realizados:', pie: 'dm_respaldo_config' },
  { tipo: 'listaPropia', id: 'dm-repuestos', modulo: 'repuestos', campo: 'dm_repuestos', titulo: 'Repuestos y Materiales:' },
  { tipo: 'listaPropia', id: 'dm-recomendaciones', modulo: 'recomendaciones', campo: 'dm_recomendaciones', titulo: 'Recomendaciones:' },
];

const cache = new WeakMap();

/**
 * Plantilla del formato nuevo a partir de la de un servicio. La plantilla
 * original no cambia: sigue armando el formulario, los avisos y el formato
 * actual.
 */
export function formatoNuevo(plantilla) {
  if (cache.has(plantilla)) return cache.get(plantilla);
  const conclusion = plantilla.bloques.find(bloque => bloque.id === 'conclusion');
  // Diagnóstico: sin conclusión Físico / Operacional / Metrológico, su
  // resultado son las conclusiones y recomendaciones del técnico.
  const textoConclusion = conclusion ? null : plantilla.bloques.find(bloque => bloque.tipo === 'texto' && bloque.id === 'conclusiones');
  const adicionales = plantilla.bloques.find(bloque => bloque.tipo === 'adicionales');
  // Relevamiento: sus datos adicionales (pesada mínima y máxima) quedan en su lugar.
  const proximo = adicionales?.campos.every(definicion => CAMPOS_PROXIMO.has(definicion.campo)) ? adicionales : null;
  const resultado = {
    tipo: 'resultado',
    id: 'resultado',
    titulo: 'Resultado del Servicio:',
    texto: textoConclusion ? { campo: textoConclusion.campo, label: 'Conclusiones y recomendaciones:' } : null,
    conclusion: conclusion ? [...conclusion.campos, ...(conclusion.extras || [])] : [],
    proximo: proximo ? proximo.campos : [],
    pruebas: fuentesDePruebas(plantilla),
    estados: [
      { campo: 'dm_estado_recibido', label: 'Estado al recibir:' },
      { campo: 'dm_estado_entregado', label: 'Estado al entregar:' },
    ],
    precintos: [
      { campo: 'dm_precinto_encontrado', label: 'encontrado' },
      { campo: 'dm_precinto_colocado', label: 'colocado' },
    ],
  };

  const bloques = [];
  for (const bloque of plantilla.bloques) {
    if (bloque === conclusion || bloque === proximo || bloque === textoConclusion) continue;
    if (bloque.id === 'cliente') bloques.push(datosServicio(bloque));
    else if (bloque.id === 'instrumento') bloques.push(datosInstrumento(bloque));
    else if (bloque.tipo === 'soloEditor') bloques.push(...(bloque.formatoNuevo || []));
    else if (bloque.tipo === 'tecnico') bloques.push(...BLOQUES_PROPIOS, { ...bloque, tipo: 'firmas' });
    else bloques.push(bloque.tituloNuevo ? { ...bloque, titulo: bloque.tituloNuevo } : bloque);
    // El resumen de pruebas es un bloque aparte: si no cabe en la primera
    // hoja, pasa a la siguiente sin llevarse el resultado.
    if (bloque.tipo === 'rangos') bloques.push(resultado, { tipo: 'resumenPruebas', id: 'resumen', pruebas: resultado.pruebas });
  }
  // Sin los saltos de página fijos de las plantillas Excel: con la hoja de
  // resultado dejaban hojas casi vacías. Un bloque que no cabe pasa entero a
  // la hoja siguiente.
  const nueva = {
    ...plantilla,
    formato: 'nuevo',
    bloques: bloques.map(bloque => (bloque.nuevaPagina ? { ...bloque, nuevaPagina: false } : bloque)),
  };
  cache.set(plantilla, nueva);
  return nueva;
}

/** Quién revisó y aprobó el informe (la validación aprobada); null si nadie aún. */
export function revisadoDe(informe) {
  const validacion = informe?.validacion;
  if (validacion?.estado !== 'APROBADO' || !validacion.resueltaPor) return null;
  const persona = validacion.resueltaPor;
  return { nombre: persona.nombre || persona.usuario, fecha: validacion.resueltaEn || null };
}

/**
 * Estructura del formato nuevo del informe: títulos en tipo oración, el
 * número de cada sección y los rangos del instrumento con datos.
 */

const vacio = (valor) => valor === null || valor === undefined || String(valor).trim() === '';

/** Sin los dos puntos de las plantillas Excel: «Código Interno:» → «Código Interno». */
export const etiqueta = (label) => String(label ?? '').trim().replace(/:$/, '');

/**
 * Título de una plantilla en tipo oración: «Detalles del Instrumento:» →
 * «Detalles del instrumento». Las siglas (USP, IBMETRO) quedan igual.
 */
export function tituloLimpio(titulo) {
  return etiqueta(titulo)
    .split(/\s+/)
    .map((palabra, index) => (index > 0 && /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]+$/.test(palabra) ? palabra.toLowerCase() : palabra))
    .join(' ');
}

const PRUEBAS_POR_PARTES = new Set(['excentricidadAvanzado', 'repetibilidadAvanzado', 'linealidadAvanzado', 'retornoEstabilidad']);
const PARTE_DE_PRUEBAS = /^Pruebas Metrológicas (Iniciales|Finales)?/i;

/**
 * Preventivo avanzado: la plantilla trae cada prueba en su bloque
 * («Pruebas Metrológicas Iniciales de Excentricidad», «… de Repetibilidad»…).
 * El formato nuevo las une en un bloque de pruebas por momento, con las
 * tablas lado a lado como en el preventivo regular.
 */
export function unirPruebasPorPartes(bloques) {
  const unidos = [];
  for (const bloque of bloques) {
    if (!PRUEBAS_POR_PARTES.has(bloque.tipo) || !bloque.esquema) {
      unidos.push(bloque);
      continue;
    }
    const anterior = unidos[unidos.length - 1];
    if (anterior?.partes && anterior.esquema === bloque.esquema) {
      anterior.partes.push(bloque.id);
      continue;
    }
    const momento = PARTE_DE_PRUEBAS.exec(etiqueta(bloque.titulo))?.[1];
    unidos.push({
      tipo: 'pruebas',
      id: bloque.id,
      titulo: momento ? `Pruebas Metrológicas ${momento}` : 'Pruebas Metrológicas',
      esquema: bloque.esquema,
      division: bloque.division || 'e',
      siHayDatos: true,
      partes: [bloque.id],
    });
  }
  return unidos;
}

/** Sección de un bloque: `clave` agrupa bloques seguidos bajo un mismo número. */
function seccionDe(bloque) {
  switch (bloque.tipo) {
    case 'encabezado':
    case 'firmas':
      return null;
    case 'rangos':
      return { clave: 'instrumento', titulo: 'Detalles del instrumento', subtitulo: 'Capacidad y división' };
    case 'resumenPruebas':
      return { clave: 'resultado', titulo: 'Resultado del servicio', subtitulo: 'Resumen de pruebas' };
    case 'checklist':
    case 'checklist3':
      return { clave: 'inspeccion', titulo: 'Inspección', subtitulo: tituloLimpio(bloque.titulo) };
    default:
      return { clave: bloque.id, titulo: tituloLimpio(bloque.titulo) };
  }
}

/**
 * Número y títulos de cada bloque: cada sección nueva lleva el número
 * siguiente; los bloques seguidos de una misma sección (las tablas de
 * inspección, las partes de las pruebas del preventivo avanzado) solo su
 * subtítulo. Devuelve también el número que seguiría.
 */
export function numerarSecciones(bloques) {
  let numero = 0;
  let anterior = null;
  const secciones = bloques.map(bloque => {
    const seccion = seccionDe(bloque);
    if (!seccion) {
      anterior = null;
      return null;
    }
    if (seccion.clave === anterior) return { numero: null, titulo: null, subtitulo: seccion.subtitulo || null };
    numero += 1;
    anterior = seccion.clave;
    return { numero: String(numero), titulo: seccion.titulo, subtitulo: seccion.subtitulo || null };
  });
  return { secciones, siguiente: numero + 1 };
}

/** Capacidad, d o e de un rango; 0 o vacío no es un dato. */
export const valorRango = (valor) => (vacio(valor) || Number(valor) === 0 ? null : String(valor));

/** Rangos del instrumento con algún dato (1, 2, 3). */
export function rangosConDatos(bloque, valores) {
  return Array.from({ length: bloque.filas }, (_, index) => index + 1)
    .filter(i => valorRango(valores[`cap_max${i}`]) || valorRango(valores[`d${i}`]) || valorRango(valores[`e${i}`]));
}


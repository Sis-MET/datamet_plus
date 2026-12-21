/**
 * Tolerancia de referencia de las pruebas del formato nuevo (fase B,
 * docs/soporte-propuesta-informe.md §8): el error máximo permitido (emp) de
 * OIML R 76-1 según la clase de exactitud, el que aplica IBMETRO al
 * verificar. Así el cliente sabe si su balanza pasaría la verificación. Es
 * una referencia: Soporte técnico no es un servicio acreditado.
 *
 * - emp de verificación inicial por escalones e (R 76-1, Tabla 6): 0,5 e,
 *   1 e o 1,5 e. Es la misma tabla del motor de Calibración
 *   (backend/src/services/calibracion/motor/tolerancia.js).
 * - emp en servicio: el de verificación inicial por un factor (2 por omisión,
 *   R 76-1 3.5.2). Cuál rige antes y después del servicio lo fija la
 *   configuración del formato; por omisión, después de un ajuste (preventivo
 *   avanzado, ajustes metrológicos) la de verificación inicial (R 76-1, 8.4).
 * - Excentricidad y repetibilidad: la diferencia máxima ≤ emp de su carga.
 * - Error de indicación: cada punto |E| ≤ emp de su carga.
 *
 * Sin e se usa d. Cada carga usa la e del rango que la cubre.
 */
import { aNumero, conUnidad, rangoPara, redondear } from './calculos';

/** Clases de exactitud de OIML R 76-1. */
export const CLASES = [
  { value: 'I', label: 'I (especial)' },
  { value: 'II', label: 'II (fina)' },
  { value: 'III', label: 'III (media)' },
  { value: 'IIII', label: 'IIII (ordinaria)' },
];

// Límites en escalones e de la Tabla 6: hasta l1 → 0,5 e; hasta l2 → 1 e; más → 1,5 e.
const LIMITES_R76 = { I: [50000, 200000], II: [5000, 20000], III: [500, 2000], IIII: [50, 200] };

/** emp de verificación inicial (R 76-1, Tabla 6) de una carga, en la unidad de e; null sin clase o e. */
export function empVerificacion(carga, clase, e) {
  const limites = LIMITES_R76[clase];
  const valor = aNumero(carga);
  if (!limites || !(e > 0) || valor === null) return null;
  const escalones = Math.abs(valor) / e;
  if (escalones <= limites[0] + 1e-9) return 0.5 * e;
  if (escalones <= limites[1] + 1e-9) return e;
  return 1.5 * e;
}

export const NIVELES = {
  SERVICIO: 'en servicio',
  INICIAL: 'de verificación inicial',
};

/**
 * Qué tolerancia rige en un momento de las pruebas de un tipo de informe:
 * 'SERVICIO' o 'INICIAL'. Las pruebas únicas (instalación, verificaciones)
 * siguen la regla de después del servicio.
 */
export function nivelDe(tolerancias, tipo, momento) {
  if (momento === 'antes') return tolerancias.antes;
  return (tolerancias.tiposConAjuste || []).includes(tipo) ? tolerancias.despuesConAjuste : tolerancias.despues;
}

/** Tolerancia (emp) de una carga, en la unidad del instrumento; null si no se puede calcular. */
export function toleranciaDe(carga, { clase, rangos, nivel, factorServicio }) {
  const rango = rangoPara(rangos, carga);
  if (!rango) return null;
  const e = rango.e > 0 ? rango.e : rango.d;
  const emp = empVerificacion(carga, clase, e);
  if (emp === null) return null;
  return nivel === 'SERVICIO' ? emp * factorServicio : emp;
}

const dentroDe = (valor, tolerancia) => Math.abs(valor) <= tolerancia * (1 + 1e-9) + 1e-12;

const mayorLectura = (lecturas) => {
  const numeros = lecturas.map(aNumero).filter(numero => numero !== null);
  return numeros.length ? Math.max(...numeros.map(Math.abs)) : null;
};

/**
 * Evaluación de las pruebas de un momento contra la tolerancia. Cada prueba:
 * { dentro, tolerancia } (la tolerancia en la unidad del instrumento), o null
 * si no tiene lecturas o no se puede calcular su tolerancia.
 * opciones: { clase, rangos, nivel, factorServicio, decimales }
 */
export function evaluarPruebas(lecturas, resultados, opciones) {
  const diferencia = (valor, carga, indicaciones) => {
    if (valor === null || valor === undefined) return null;
    const tolerancia = toleranciaDe(aNumero(carga) ?? mayorLectura(indicaciones), opciones);
    if (tolerancia === null) return null;
    return { dentro: dentroDe(valor, tolerancia), tolerancia: redondear(tolerancia, opciones.decimales + 2) };
  };

  // Error de indicación: cada punto con la tolerancia de su carga. Se informa
  // la del punto más exigido (el de mayor |E| / emp).
  const puntos = [];
  resultados.linealidad.errores.forEach((error, index) => {
    if (error === null) return;
    const tolerancia = toleranciaDe(lecturas.lin[index].carga, opciones);
    if (!(tolerancia > 0)) return;
    puntos.push({ dentro: dentroDe(error, tolerancia), tolerancia, proporcion: Math.abs(error) / tolerancia });
  });
  const exigido = puntos.reduce((max, punto) => (max === null || punto.proporcion > max.proporcion ? punto : max), null);

  return {
    excentricidad: diferencia(resultados.excentricidad.diferencia, lecturas.cargaExc, lecturas.exc.map(e => e.indicacion)),
    repetibilidad: diferencia(resultados.repetibilidad.diferencia, lecturas.cargaRep, lecturas.rep),
    linealidad: exigido && {
      dentro: puntos.every(punto => punto.dentro),
      tolerancia: redondear(exigido.tolerancia, opciones.decimales + 2),
    },
  };
}

/** «± 0.10 kg» */
export const textoTolerancia = (tolerancia, contexto) => `± ${conUnidad(tolerancia, contexto.decimales, contexto.unidad)}`;

/**
 * Cómo evaluar las pruebas de un informe: la configuración del formato, el
 * tipo y la clase que registró el área. `motivo` dice por qué no se evalúa.
 */
export function criterioEvaluacion(ajustes, tipo, clase) {
  const tolerancias = ajustes?.tolerancias;
  if (!tolerancias?.evaluar) return { evaluar: false, motivo: 'sinCriterio' };
  if (!LIMITES_R76[clase]) return { evaluar: false, motivo: 'sinClase' };
  return { evaluar: true, clase, tipo, tolerancias };
}

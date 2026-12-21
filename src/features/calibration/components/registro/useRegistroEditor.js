import { useCallback, useMemo, useState } from 'react';
import { aTexto } from '../../domain/registro';

const tiene = (objeto, clave) => Object.prototype.hasOwnProperty.call(objeto || {}, clave);
/** Texto comparable: sin espacios a los lados y con punto decimal. */
const comparable = (texto) => String(texto ?? '').trim().replace(',', '.');

/**
 * Lo que el laboratorio decide en el registro mientras se edita: la clase del
 * instrumento y las tolerancias del cliente por rango, con lo guardado más lo
 * que aún no se guarda. Los datos que registró el técnico en ServiceMET no se
 * editan: `estado` da el valor de cada uno y, si un registro antiguo tiene una
 * corrección guardada, el original de ServiceMET.
 */
export function useRegistroEditor(data) {
  // undefined: sin cambio; null: quitar la clase; { valor, origen }: nueva.
  const [clase, setClase] = useState(undefined);
  // Tolerancias del cliente por rango como texto mientras se escriben; undefined: sin cambio.
  const [tolerancias, setTolerancias] = useState(undefined);

  const fuente = useMemo(() => data?.fuente || {}, [data]);
  const guardadas = useMemo(() => data?.datos?.columnas || {}, [data]);

  /** Valor de una columna (la corrección de un registro antiguo o ServiceMET), como texto. */
  const valor = useCallback((columna) => aTexto(tiene(guardadas, columna) ? guardadas[columna] : fuente[columna]), [fuente, guardadas]);

  const estado = useCallback((columna) => {
    const actual = valor(columna);
    const original = aTexto(fuente[columna]);
    return { valor: actual, original, distinto: comparable(actual) !== comparable(original) };
  }, [fuente, valor]);

  const claseGuardada = data?.datos?.clase || null;
  const claseActual = clase === undefined ? claseGuardada : clase;
  const cambiarClase = useCallback((nueva) => {
    const igual = (a, b) => (a?.valor || null) === (b?.valor || null) && (a?.origen || null) === (b?.origen || null);
    setClase(igual(nueva, claseGuardada) ? undefined : nueva);
  }, [claseGuardada]);

  // en: 'MASA' (la unidad de la balanza) o 'D' (divisiones: 1 d en todo el rango).
  const toleranciasGuardadas = useMemo(() => (data?.datos?.tolerancias || []).map(t => ({
    hasta: t.hasta == null ? '' : String(t.hasta).replace('.', ','), tolerancia: String(t.tolerancia).replace('.', ','), en: t.en === 'D' ? 'D' : 'MASA',
  })), [data]);
  const toleranciasActuales = tolerancias === undefined ? toleranciasGuardadas : tolerancias;
  const cambiarTolerancias = useCallback((filas) => {
    const normal = lista => JSON.stringify(lista.map(f => [comparable(f.hasta), comparable(f.tolerancia), f.en === 'D' ? 'D' : 'MASA']));
    setTolerancias(normal(filas) === normal(toleranciasGuardadas) ? undefined : filas);
  }, [toleranciasGuardadas]);

  const cantidad = (clase === undefined ? 0 : 1) + (tolerancias === undefined ? 0 : 1);

  /** Lo que se manda al guardar (y a la vista previa en vivo). */
  const cambios = useMemo(() => {
    // Solo las filas que se leen: «hasta» vacío = en adelante; las incompletas no se mandan.
    const numero = texto => (comparable(texto) === '' ? null : Number(comparable(texto)));
    const filas = tolerancias === undefined ? undefined : tolerancias
      .map(f => ({ hasta: numero(f.hasta), tolerancia: numero(f.tolerancia), ...(f.en === 'D' ? { en: 'D' } : {}) }))
      .filter(f => f.tolerancia > 0 && (f.hasta == null || f.hasta > 0));
    return {
      ...(clase === undefined ? {} : { clase: clase && clase.valor ? clase : null }),
      ...(filas === undefined ? {} : { tolerancias: filas }),
    };
  }, [clase, tolerancias]);

  const descartar = useCallback(() => {
    setClase(undefined);
    setTolerancias(undefined);
  }, []);

  return {
    valor, estado, cantidad, cambios, descartar,
    clase: claseActual, claseGuardada, cambiarClase, clasePendiente: clase !== undefined,
    tolerancias: toleranciasActuales, cambiarTolerancias, toleranciasPendientes: tolerancias !== undefined,
  };
}

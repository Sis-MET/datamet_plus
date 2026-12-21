import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { cn } from '../utils/cn';
import { safeStorage } from '../utils/storage';

// Lo que tarda la columna en abrirse o cerrarse (igual que duration-[420ms]).
const DURACION = 420;
// Rejilla abierta: 1 parte el contenido y 0,92 la vista previa, con 20 px (gap-5) entre ellas.
const anchoAbierta = (rejilla) => (rejilla ? ((rejilla.clientWidth - 20) * 0.92) / 1.92 : null);

// La vista previa va al costado desde el ancho xl de Tailwind; más angosto
// queda oculta y no tiene que redibujarse con cada cambio.
const PANTALLA_ANCHA = '(min-width: 1280px)';
const suscribirAncho = (avisar) => {
  const consulta = window.matchMedia?.(PANTALLA_ANCHA);
  consulta?.addEventListener('change', avisar);
  return () => consulta?.removeEventListener('change', avisar);
};
const esPantallaAncha = () => Boolean(window.matchMedia?.(PANTALLA_ANCHA).matches);

/**
 * Vista previa al costado de un formulario (pantallas anchas) que se puede
 * ocultar para darle todo el ancho a los datos; la preferencia se recuerda en
 * `clave`. La columna se abre y se cierra deslizándose. Cerrada sigue montada
 * (con ancho 0 y sin redibujarse) para que abrirla no espere a dibujar el
 * documento; `anchoFijo` fija su ancho mientras está cerrada o en movimiento,
 * así no se vuelve a escalar en cada cuadro. `congelada` dice cuándo no hace
 * falta redibujarla (ver Congelable). Con `listo` (los datos ya en pantalla)
 * se prepara la que empieza cerrada, cuando la página está libre.
 */
export function usePreviaLateral(clave, listo = true) {
  const [abierta, setAbierta] = useState(() => safeStorage.getItem(clave) !== 'oculta');
  const [montada, setMontada] = useState(abierta);
  const [anchoFijo, setAnchoFijo] = useState(null);
  const pantallaAncha = useSyncExternalStore(suscribirAncho, esPantallaAncha, () => false);
  const rejillaRef = useRef(null);
  const objetivo = useRef(abierta);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (montada || !listo) return undefined;
    const preparar = () => {
      if (!rejillaRef.current) return;
      setAnchoFijo(anchoAbierta(rejillaRef.current));
      setMontada(true);
    };
    if (window.requestIdleCallback) {
      const id = window.requestIdleCallback(preparar, { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(preparar, 1200);
    return () => window.clearTimeout(id);
  }, [montada, listo]);

  const alternar = useCallback(() => {
    const abrir = !objetivo.current;
    objetivo.current = abrir;
    safeStorage.setItem(clave, abrir ? 'visible' : 'oculta');
    clearTimeout(timer.current);
    setAnchoFijo(anchoAbierta(rejillaRef.current));
    if (abrir && montada) {
      setAbierta(true);
    } else if (abrir) {
      // Si aún no estaba preparada, entra con ancho 0 y en el cuadro
      // siguiente se abre: así también se anima.
      setMontada(true);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (objetivo.current) setAbierta(true);
      }));
    }
    if (abrir) {
      // Abierta, el documento vuelve a seguir el ancho de su columna.
      timer.current = setTimeout(() => setAnchoFijo(null), DURACION + 80);
    } else {
      setAbierta(false);
    }
  }, [clave, montada]);

  return {
    abierta, montada, anchoFijo, rejillaRef, alternar,
    congelada: !abierta || anchoFijo !== null || !pantallaAncha,
  };
}

/**
 * Clases de la rejilla contenido + vista previa. `activa`: la página muestra
 * la columna (no, por ejemplo, en la pestaña de la vista previa completa).
 */
export const clasesRejillaPrevia = ({ activa, montada, abierta }) => cn(
  'grid gap-5',
  activa && montada && 'transition-[grid-template-columns,column-gap] duration-[420ms] ease-expo motion-reduce:transition-none',
  activa && montada && (abierta
    ? 'xl:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]'
    : 'xl:grid-cols-[minmax(0,1fr)_minmax(0,0fr)] xl:gap-x-0'),
);

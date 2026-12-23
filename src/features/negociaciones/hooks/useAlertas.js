import { useCallback, useEffect, useState } from 'react';
import { negociacionesApi } from '../api/negociaciones';

const CADA_MS = 60 * 1000;
const VACIA = { items: [], porHacer: 0, sinVer: 0 };

/** Bandeja de alertas de la persona; se pone al día cada minuto y al volver a la ventana. */
export function useAlertas(activa) {
  const [bandeja, setBandeja] = useState(VACIA);

  const actualizar = useCallback((pedido) => pedido.then(setBandeja).catch(() => {}), []);

  useEffect(() => {
    if (!activa) return undefined;
    const leer = () => { if (document.visibilityState === 'visible') actualizar(negociacionesApi.alertas()); };
    leer();
    const timer = setInterval(leer, CADA_MS);
    document.addEventListener('visibilitychange', leer);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', leer);
    };
  }, [activa, actualizar]);

  return { bandeja: activa ? bandeja : VACIA, actualizar };
}

import { useCallback, useState } from 'react';

const CLAVE_FORMATO = 'datamet.soporte.formatoInforme';

/** Formato de la vista previa (el actual o el nuevo, en prueba), recordado en esta computadora. */
export function useFormatoVista() {
  const [formato, setFormato] = useState(() => {
    try {
      return window.localStorage.getItem(CLAVE_FORMATO) === 'nuevo' ? 'nuevo' : 'actual';
    } catch {
      return 'actual';
    }
  });
  const cambiar = useCallback((valor) => {
    setFormato(valor);
    try {
      window.localStorage.setItem(CLAVE_FORMATO, valor);
    } catch {
      // Sin almacenamiento local: el formato vale hasta cerrar el informe.
    }
  }, []);
  return [formato, cambiar];
}

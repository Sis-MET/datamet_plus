import { useEffect, useState } from 'react';
import { soporteApi } from '../api/soporte';

// Una sola lectura por sesión: la configuración cambia rara vez.
let pendiente = null;

const leer = () => {
  pendiente = pendiente || soporteApi.formato().catch((error) => {
    pendiente = null;
    throw error;
  });
  return pendiente;
};

/** Tras guardar la configuración: la próxima lectura trae la nueva. */
export const olvidarAjustesFormato = () => {
  pendiente = null;
};

/**
 * Configuración del formato nuevo del informe (tolerancias, listas y
 * módulos), solo mientras `activo`. null hasta que llega o si no se pudo leer:
 * entonces las pruebas salen sin evaluar y el formulario ofrece todos los
 * módulos.
 */
export function useAjustesFormato(activo = true) {
  const [ajustes, setAjustes] = useState(null);
  useEffect(() => {
    if (!activo) return undefined;
    let vigente = true;
    leer().then(
      (data) => { if (vigente) setAjustes(data.contenido); },
      () => { if (vigente) setAjustes(null); },
    );
    return () => {
      vigente = false;
    };
  }, [activo]);
  return activo ? ajustes : null;
}

import { useEffect, useState } from 'react';
import { negociacionesApi } from '../api/negociaciones';

/** Plantas del cliente elegido, con su dirección. */
export function usePlantas(codigo) {
  const [estado, setEstado] = useState({ codigo: null, plantas: [] });
  useEffect(() => {
    if (!codigo) return undefined;
    let vigente = true;
    negociacionesApi.plantas(codigo)
      .then((plantas) => { if (vigente) setEstado({ codigo, plantas }); })
      .catch(() => { if (vigente) setEstado({ codigo, plantas: [] }); });
    return () => { vigente = false; };
  }, [codigo]);
  return estado.codigo === codigo ? estado.plantas : [];
}

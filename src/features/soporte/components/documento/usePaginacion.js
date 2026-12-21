import { useLayoutEffect, useState } from 'react';
import { paginar } from '../../domain/paginacion';

/**
 * Reparte los bloques del informe en hojas A4. El medidor (`medidorRef`) es
 * una hoja fuera de pantalla, sin escala, con todos los bloques: cada uno
 * lleva `data-bloque` y `.st-cuerpo` es el alto disponible. Un bloque con
 * `nuevaPagina` empieza hoja; uno con `conAnterior` no queda solo en una.
 * Se mide en cada cambio de datos, así el informe se pagina como se
 * imprimirá.
 *
 * Devuelve los índices de los bloques de cada hoja.
 */
export function usePaginacion(medidorRef, bloques) {
  const [paginas, setPaginas] = useState(null);

  useLayoutEffect(() => {
    const medidor = medidorRef.current;
    if (!medidor) return undefined;
    const medir = () => {
      const cuerpo = medidor.querySelector('.st-cuerpo');
      const disponible = cuerpo?.clientHeight || 0;
      // Al imprimir el medidor queda oculto (y la app puede redibujarse por
      // el cambio de ancho): sin medidas válidas se conserva la paginación.
      if (disponible === 0) return;
      const alturas = [...medidor.querySelectorAll('[data-bloque]')].map(nodo => nodo.offsetHeight);
      const saltos = bloques.map(bloque => Boolean(bloque.nuevaPagina));
      const conAnterior = bloques.map(bloque => Boolean(bloque.conAnterior));
      const nuevas = paginar(alturas, disponible, saltos, conAnterior);
      setPaginas(actual => (JSON.stringify(actual) === JSON.stringify(nuevas) ? actual : nuevas));
    };
    medir();
    // La fuente puede cargar después: se vuelve a medir.
    let activo = true;
    document.fonts?.ready?.then(() => {
      if (activo) medir();
    });
    return () => {
      activo = false;
    };
  });

  // Paginación de la medición anterior: solo índices que siguen existiendo.
  return (paginas || [bloques.map((_, index) => index)])
    .map(indices => indices.filter(index => index < bloques.length))
    .filter(indices => indices.length > 0);
}

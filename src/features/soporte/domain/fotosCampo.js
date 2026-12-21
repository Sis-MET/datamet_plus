/**
 * Fotos de campo (fase C del formato nuevo): las que el técnico toma en
 * ServiceMET junto a cada parámetro de la inspección (`<parámetro>_foto`) y
 * la vista general del equipo (`foto_balanza`). El área elige cuáles van al
 * informe; ahí cada una recuerda de qué parámetro sale, para citarla.
 */

export const FOTO_GENERAL = 'foto_balanza';

const parametroDe = (campo) => String(campo ?? '').replace(/_(estado|valor|foto)$/, '');

/** Campo de la foto de campo de un parámetro de la inspección. */
export const campoFotoDe = (campoEstado) => `${parametroDe(campoEstado)}_foto`;

const sinDosPuntos = (label) => String(label ?? '').replace(/:\s*$/, '').trim();

/** Nombre del parámetro de cada foto de campo, según la plantilla del servicio. */
export function etiquetasFotosCampo(plantilla) {
  const etiquetas = new Map();
  const agregar = (campo, label) => {
    const clave = campoFotoDe(campo);
    if (!etiquetas.has(clave) && sinDosPuntos(label)) etiquetas.set(clave, sinDosPuntos(label));
  };
  for (const bloque of plantilla?.bloques || []) {
    const editor = bloque.editor || bloque;
    if (editor.tipo === 'checklist') (editor.items || []).forEach(item => agregar(item.estado, item.label));
    if (editor.tipo === 'checklist3') (editor.columnas || []).flat().forEach(definicion => agregar(definicion.campo, definicion.label));
  }
  return etiquetas;
}

const legible = (campo) => {
  const texto = parametroDe(campo).replace(/_/g, ' ').trim();
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : 'Foto de campo';
};

/** Descripción sugerida: la que trae la foto o el parámetro de la inspección. */
export function descripcionFotoCampo(foto, etiquetas = new Map()) {
  if (foto.descripcion) return foto.descripcion;
  if (foto.campo === FOTO_GENERAL) return foto.orden > 1 ? `Vista general del equipo (${foto.orden})` : 'Vista general del equipo';
  const nombre = etiquetas.get(foto.campo) || legible(foto.campo);
  return foto.orden > 1 ? `${nombre} (${foto.orden})` : nombre;
}

/**
 * Números con que se imprimen las fotos de cada parámetro (la primera foto
 * del informe es la 1). La vista general no se cita.
 */
export function fotosPorCampo(fotos = []) {
  const mapa = new Map();
  fotos.forEach((foto, index) => {
    if (!foto.campo || foto.campo === FOTO_GENERAL) return;
    mapa.set(foto.campo, [...(mapa.get(foto.campo) || []), index + 1]);
  });
  return mapa;
}

/** «Foto 3», «Fotos 3 y 4», «Fotos 3, 4 y 5»; sin fotos, null. */
export function citaFotos(numeros = []) {
  if (numeros.length === 0) return null;
  if (numeros.length === 1) return `Foto ${numeros[0]}`;
  return `Fotos ${numeros.slice(0, -1).join(', ')} y ${numeros.at(-1)}`;
}

/**
 * Las fotos de campo que se pueden elegir: las que no están en el informe,
 * con su descripción sugerida; marcadas las que caben.
 */
export function eleccionInicial(fotos, libres, etiquetas) {
  return fotos.map((foto, index) => ({
    ...foto,
    descripcion: descripcionFotoCampo(foto, etiquetas),
    elegida: index < libres,
  }));
}

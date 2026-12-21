/**
 * Reparte los bloques en hojas A4: mide cada bloque y empieza una hoja
 * nueva cuando no cabe o cuando la plantilla Excel empezaba una ahí.
 *
 * `conAnterior`: bloques que no quedan solos en una hoja nueva (las firmas
 * del formato nuevo). Si no caben, se llevan el bloque anterior con ellos,
 * siempre que los dos quepan juntos.
 */
export function paginar(alturas, disponible, saltos, conAnterior = []) {
  const paginas = [[]];
  let usado = 0;
  alturas.forEach((altura, index) => {
    const actual = paginas[paginas.length - 1];
    const forzar = saltos[index] && actual.length > 0;
    if (actual.length > 0 && (forzar || usado + altura > disponible)) {
      const previo = actual[actual.length - 1];
      if (!forzar && conAnterior[index] && actual.length > 1 && alturas[previo] + altura <= disponible) {
        actual.pop();
        paginas.push([previo, index]);
        usado = alturas[previo] + altura;
      } else {
        paginas.push([index]);
        usado = altura;
      }
    } else {
      actual.push(index);
      usado += altura;
    }
  });
  return paginas;
}

import { describe, expect, it } from 'vitest';
import { paginar } from './paginacion';

describe('paginación del informe', () => {
  it('pasa a la hoja siguiente lo que no cabe', () => {
    expect(paginar([300, 300, 300, 300], 700, [false, false, false, false])).toEqual([[0, 1], [2, 3]]);
  });

  it('respeta los saltos de hoja de la plantilla', () => {
    expect(paginar([100, 100, 100], 900, [false, true, false])).toEqual([[0], [1, 2]]);
  });

  it('un bloque más alto que la hoja ocupa una hoja propia', () => {
    expect(paginar([1200, 100], 900, [false, false])).toEqual([[0], [1]]);
    expect(paginar([100, 1200], 900, [false, false])).toEqual([[0], [1]]);
  });

  it('las firmas no quedan solas: se llevan el bloque anterior', () => {
    expect(paginar([400, 300, 150], 800, [false, false, false], [false, false, true])).toEqual([[0], [1, 2]]);
    // Si los dos no caben juntos, las firmas pasan solas.
    expect(paginar([400, 300, 150], 420, [false, false, false], [false, false, true])).toEqual([[0], [1], [2]]);
    // Sin otro bloque en la hoja, no hay nada que llevar.
    expect(paginar([700, 150], 800, [false, false], [false, true])).toEqual([[0], [1]]);
  });
});

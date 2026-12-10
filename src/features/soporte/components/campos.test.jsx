import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Control } from './campos';

const parrafo = { campo: 'reporte', label: 'Reporte de Falla', tipo: 'parrafo' };
const dibujar = (texto, maxLength = 4000) => renderToStaticMarkup(
  <Control id="campo" definicion={parrafo} value={texto} onChange={() => {}} maxLength={maxLength} />,
);

describe('párrafo del informe', () => {
  it('admite el largo que da el servidor, no el de la columna de ServiceMET', () => {
    expect(dibujar('Falla en la celda')).toContain('maxLength="4000"');
  });

  it('cerca del límite dice cuántos caracteres lleva', () => {
    expect(dibujar('a'.repeat(3199))).not.toContain('caracteres');
    expect(dibujar('a'.repeat(3200))).toContain('3200 de 4000 caracteres');
    expect(dibujar('a'.repeat(4000))).toContain('text-danger');
  });
});

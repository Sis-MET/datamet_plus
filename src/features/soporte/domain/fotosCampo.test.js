import { describe, expect, it } from 'vitest';
import { PLANTILLAS } from './plantillas';
import {
  campoFotoDe, citaFotos, descripcionFotoCampo, eleccionInicial, etiquetasFotosCampo, fotosPorCampo,
} from './fotosCampo';

describe('fotos de campo (ServiceMET)', () => {
  it('cada parámetro de la inspección tiene su foto de campo', () => {
    expect(campoFotoDe('vibracion_estado')).toBe('vibracion_foto');
    expect(campoFotoDe('vibracion_externa_valor')).toBe('vibracion_externa_foto');
    expect(campoFotoDe('carcasa')).toBe('carcasa_foto');
  });

  it('la descripción sugerida sale del parámetro de la plantilla', () => {
    const etiquetas = etiquetasFotosCampo(PLANTILLAS.MPR);
    expect(etiquetas.get('vibracion_foto')).toBe('Vibración');
    expect(etiquetasFotosCampo(PLANTILLAS.RVD).get('carcasa_foto')).toBe('Carcasa');
    expect(descripcionFotoCampo({ campo: 'vibracion_foto', orden: 1 }, etiquetas)).toBe('Vibración');
    expect(descripcionFotoCampo({ campo: 'vibracion_foto', orden: 2 }, etiquetas)).toBe('Vibración (2)');
    expect(descripcionFotoCampo({ campo: 'foto_balanza', orden: 1 }, etiquetas)).toBe('Vista general del equipo');
    expect(descripcionFotoCampo({ campo: 'tuerca_rara_foto', orden: 1 }, etiquetas)).toBe('Tuerca rara');
    expect(descripcionFotoCampo({ campo: 'vibracion_foto', orden: 1, descripcion: 'Fosa con agua' }, etiquetas)).toBe('Fosa con agua');
  });

  it('cita las fotos de cada parámetro con su número impreso', () => {
    const fotos = [{ campo: 'foto_balanza' }, { campo: null }, { campo: 'vibracion_foto' }, { campo: 'vibracion_foto' }, { campo: 'cables_foto' }];
    const mapa = fotosPorCampo(fotos);
    expect(mapa.get('vibracion_foto')).toEqual([3, 4]);
    expect(mapa.has('foto_balanza')).toBe(false);
    expect(citaFotos(mapa.get('cables_foto'))).toBe('Foto 5');
    expect(citaFotos([3, 4])).toBe('Fotos 3 y 4');
    expect(citaFotos([3, 4, 5])).toBe('Fotos 3, 4 y 5');
    expect(citaFotos([])).toBeNull();
  });

  it('marca para agregar solo las que caben en el informe', () => {
    const fotos = [{ uuid: 'a', campo: 'foto_balanza', orden: 1 }, { uuid: 'b', campo: 'vibracion_foto', orden: 1 }];
    expect(eleccionInicial(fotos, 1, new Map()).map(foto => [foto.uuid, foto.elegida, foto.descripcion]))
      .toEqual([['a', true, 'Vista general del equipo'], ['b', false, 'Vibracion']]);
  });
});

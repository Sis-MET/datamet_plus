import { describe, expect, it } from 'vitest';
import { seccionesEditor, PLANTILLAS } from './plantillas';
import {
  conSeccionesPropias, filasLista, guardarLista, leerLista, moduloActivo, seccionesPropias, textoLista,
} from './propios';

const AJUSTES = {
  listas: {
    estados: ['Operativo', 'Fuera de servicio'],
    componentes: ['Celda de carga'],
    fallas: ['Deriva'],
    causas: ['Humedad o corrosión'],
    ajustes: ['Cero', 'Span'],
  },
  modulos: {
    falla: ['MPR', 'MCR', 'DIG'],
    ajustes: ['MPR', 'INT'],
    repuestos: ['MCR'],
    precintos: ['MPR'],
    recomendaciones: ['MPR', 'MCR', 'INT'],
  },
};

const ids = (secciones) => secciones.map(seccion => seccion.id);

describe('listas del formato nuevo', () => {
  it('lee lo guardado y tolera lo que no es una lista', () => {
    expect(leerLista('[{"texto":"Nivelar"}]')).toEqual([{ texto: 'Nivelar' }]);
    expect(leerLista([{ texto: 'x' }])).toEqual([{ texto: 'x' }]);
    expect(leerLista(null)).toEqual([]);
    expect(leerLista('no es json')).toEqual([]);
    expect(leerLista('{"texto":"x"}')).toEqual([]);
  });

  it('se edita con la fila nueva vacía; cuentan las filas con su dato principal', () => {
    const json = guardarLista('dm_recomendaciones', [{ texto: 'Nivelar', prioridad: 'MEJORA' }, {}]);
    expect(JSON.parse(json)).toEqual([
      { texto: 'Nivelar', prioridad: 'MEJORA', responsable: null },
      { texto: null, prioridad: null, responsable: null },
    ]);
    expect(filasLista('dm_recomendaciones', json)).toHaveLength(1);
    expect(guardarLista('dm_recomendaciones', [])).toBeNull();
    expect(textoLista('dm_recomendaciones', json)).toBe('Nivelar');
    expect(textoLista('dm_recomendaciones', null)).toBeNull();
  });
});

describe('secciones del formulario', () => {
  it('ofrece los módulos que usa cada tipo de informe', () => {
    expect(ids(seccionesPropias('MPR', AJUSTES))).toEqual(['dm-resultado', 'dm-falla', 'dm-ajustes', 'dm-recomendaciones']);
    expect(ids(seccionesPropias('MCR', AJUSTES))).toEqual(['dm-resultado', 'dm-falla', 'dm-repuestos', 'dm-recomendaciones']);
    expect(ids(seccionesPropias('VFI', AJUSTES))).toEqual(['dm-resultado']);
    // Sin configuración (no se pudo leer), todos.
    expect(ids(seccionesPropias('VFI', null))).toEqual(['dm-resultado', 'dm-falla', 'dm-ajustes', 'dm-repuestos', 'dm-recomendaciones']);
  });

  it('los precintos y las opciones salen de la configuración', () => {
    const campos = (tipo) => seccionesPropias(tipo, AJUSTES)[0].campos;
    expect(campos('MPR').map(c => c.campo)).toContain('dm_precinto_encontrado');
    expect(campos('MCR').map(c => c.campo)).not.toContain('dm_precinto_encontrado');
    expect(campos('MPR').find(c => c.campo === 'dm_estado_recibido').opciones).toEqual(['Operativo', 'Fuera de servicio']);
    const falla = seccionesPropias('MPR', AJUSTES).find(s => s.id === 'dm-falla');
    expect(falla.campos.map(c => c.opciones)).toEqual([['Celda de carga'], ['Deriva'], ['Humedad o corrosión']]);
    const ajustes = seccionesPropias('MPR', AJUSTES).find(s => s.id === 'dm-ajustes');
    expect(ajustes.campos.map(c => c.campo)).toEqual(['dm_ajustes', 'dm_respaldo_config']);
  });

  it('el resultado va después de los rangos y los demás antes de la firma del técnico', () => {
    const base = seccionesEditor(PLANTILLAS.MPR);
    const todas = ids(conSeccionesPropias(base, seccionesPropias('MPR', AJUSTES)));
    expect(todas.indexOf('dm-resultado')).toBe(todas.indexOf('rangos') + 1);
    const tecnico = todas.indexOf('tecnico');
    expect(todas.slice(tecnico - 3, tecnico + 1)).toEqual(['dm-falla', 'dm-ajustes', 'dm-recomendaciones', 'tecnico']);
    expect(todas).toHaveLength(base.length + 4);
  });

  it('un módulo sin configuración vale para todos', () => {
    expect(moduloActivo(null, 'falla', 'VFI')).toBe(true);
    expect(moduloActivo(AJUSTES, 'falla', 'VFI')).toBe(false);
    expect(moduloActivo({ modulos: {} }, 'falla', 'VFI')).toBe(true);
  });
});

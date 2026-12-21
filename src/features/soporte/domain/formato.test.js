import { describe, expect, it } from 'vitest';
import { decimalesInstrumento, rangosInstrumento } from './calculos';
import {
  bloqueConDatos, duracion, formatoNuevo, fuentesDePruebas, horaCorta, resumenPruebas, revisadoDe,
} from './formato';
import { PLANTILLAS } from './plantillas';
import { criterioEvaluacion } from './tolerancias';

const contextoDe = (valores, extra = {}) => ({
  rangos: rangosInstrumento(valores),
  decimales: decimalesInstrumento(valores),
  unidad: String(valores.unidades ?? '').trim(),
  fotoGeneral: null,
  ...extra,
});

const ids = (plantilla) => plantilla.bloques.map(bloque => bloque.id);

describe('horas del servicio', () => {
  it('muestra la hora corta y la duración', () => {
    expect(horaCorta('10:50:00')).toBe('10:50');
    expect(horaCorta('9:05')).toBe('09:05');
    expect(horaCorta('sin hora')).toBeNull();
    expect(duracion('10:50', '11:23:46')).toBe('33 min');
    expect(duracion('11:35', '14:19')).toBe('2 h 44 min');
    expect(duracion('08:00', '10:00')).toBe('2 h');
  });

  it('no inventa una duración si la hora de fin no avanza o falta', () => {
    // ServiceMET a veces guarda la de fin unos segundos antes que la de inicio.
    expect(duracion('14:49', '14:47')).toBeNull();
    expect(duracion('14:49', '14:49')).toBeNull();
    expect(duracion('14:49', null)).toBeNull();
  });
});

describe('formato nuevo', () => {
  it('pone el resultado en la primera hoja y no repite la conclusión al final', () => {
    const mpr = formatoNuevo(PLANTILLAS.MPR);
    const orden = ids(mpr);
    expect(orden.slice(0, 4)).toEqual(['cliente', 'instrumento', 'rangos', 'resultado']);
    expect(orden).not.toContain('conclusion');
    expect(orden).not.toContain('adicionales');
    expect(mpr.bloques.at(-1).tipo).toBe('firmas');

    const datos = mpr.bloques[0];
    expect(datos.titulo).toBe('Datos del Servicio:');
    expect(datos.filas.flat().map(c => c.campo)).toEqual(expect.arrayContaining(['razon_social', 'hora_inicio', 'hora_fin']));
    expect(datos.filas[0][0]).toMatchObject({ campo: 'razon_social', respaldo: 'cliente' });

    const resultado = mpr.bloques[3];
    expect(resultado.conclusion.map(c => c.campo)).toEqual(
      ['estado_fisico', 'estado_operacional', 'estado_metrologico', 'estado_final', 'personal_apoyo'],
    );
    expect(resultado.proximo.map(c => c.campo)).toEqual(['fecha_prox_servicio', 'recomendacion']);
    expect(resultado.pruebas.map(p => p.momento)).toEqual(['antes', 'despues']);
  });

  it('no cambia la plantilla del formato actual y se arma una sola vez', () => {
    const antes = ids(PLANTILLAS.MPR);
    expect(formatoNuevo(PLANTILLAS.MPR)).toBe(formatoNuevo(PLANTILLAS.MPR));
    expect(ids(PLANTILLAS.MPR)).toEqual(antes);
    expect(PLANTILLAS.MPR.bloques[0].titulo).toBe('Datos del Cliente:');
  });

  it('imprime las pruebas iniciales del preventivo avanzado antes de las finales', () => {
    const mpa = formatoNuevo(PLANTILLAS.MPA);
    const orden = ids(mpa);
    expect(orden.indexOf('excentricidad-inicial')).toBeGreaterThan(-1);
    expect(orden.indexOf('excentricidad-inicial')).toBeLessThan(orden.indexOf('excentricidad'));
    expect(mpa.bloques.some(bloque => bloque.tipo === 'soloEditor')).toBe(false);
    expect(mpa.bloques.find(b => b.id === 'excentricidad').titulo).toBe('Pruebas Metrológicas Finales de Excentricidad');
    // El formato actual conserva sus títulos.
    expect(PLANTILLAS.MPA.bloques.find(b => b.id === 'excentricidad').titulo).toBe('Pruebas Metrológicas de Excentricidad');
    expect(fuentesDePruebas(PLANTILLAS.MPA).map(p => [p.momento, p.division])).toEqual([['antes', 'e'], ['despues', 'e']]);
  });

  it('deja en su lugar los datos adicionales del relevamiento', () => {
    const rvd = formatoNuevo(PLANTILLAS.RVD);
    expect(ids(rvd)).toContain('adicionales');
    const resultado = rvd.bloques.find(b => b.id === 'resultado');
    expect(resultado.proximo).toEqual([]);
    expect(resultado.pruebas.map(p => p.momento)).toEqual(['unico']);
  });

  it('cada servicio tiene su hoja de resultado y sus firmas', () => {
    for (const plantilla of Object.values(PLANTILLAS)) {
      const nueva = formatoNuevo(plantilla);
      expect(ids(nueva)).toContain('resultado');
      expect(nueva.bloques.filter(b => b.tipo === 'firmas')).toHaveLength(1);
      expect(nueva.bloques.filter(b => b.tipo === 'tecnico')).toHaveLength(0);
    }
  });
});

describe('resumen de pruebas', () => {
  const valores = {
    d1: 0.1,
    unidades: 'kg',
    carga_exc_inicial: 10,
    indicacion_inicial_1: 10,
    indicacion_inicial_2: 10.2,
    indicacion_inicial_3: 10.1,
    lin_inicial_1: 5,
    ind_inicial_1: 5.1,
    lin_inicial_2: 10,
    ind_inicial_2: 10.3,
    retorno_cero_inicial_valoracion: 'Regular',
    carga_exc_final: 10,
    indicacion_final_1: 10,
    indicacion_final_2: 10,
    indicacion_final_3: 10,
    retorno_cero_final_valoracion: 'Bueno',
  };

  it('compara antes y después con el valor en la unidad y en divisiones', () => {
    const resumen = resumenPruebas(fuentesDePruebas(PLANTILLAS.MPR), valores, contextoDe(valores));
    expect(resumen.columnas.map(c => c.titulo)).toEqual(['Antes del servicio', 'Después del servicio']);
    expect(resumen.filas.map(f => f.id)).toEqual(['excentricidad', 'linealidad', 'retorno']);

    const [exc, lin, retorno] = resumen.filas;
    expect(exc.celdas[0]).toEqual({ valor: '0.2 kg', divisiones: '2 d', nota: 'con 10.0 kg' });
    expect(exc.celdas[1]).toEqual({ valor: '0.0 kg', divisiones: '0 d', nota: 'con 10.0 kg' });
    expect(lin.celdas[0]).toEqual({ valor: '0.3 kg', divisiones: '3 d', nota: 'hasta 10.0 kg' });
    // Sin linealidad final: la celda queda vacía, la fila se conserva.
    expect(lin.celdas[1]).toBeNull();
    expect(retorno.celdas).toEqual([{ valoracion: 'Regular' }, { valoracion: 'Bueno' }]);
  });

  it('un momento sin lecturas no tiene columna y sin pruebas no hay resumen', () => {
    const soloFinal = { d1: 0.1, unidades: 'kg', indicacion_final_1: 10, indicacion_final_2: 10.1 };
    const resumen = resumenPruebas(fuentesDePruebas(PLANTILLAS.MPR), soloFinal, contextoDe(soloFinal));
    expect(resumen.columnas.map(c => c.momento)).toEqual(['despues']);
    expect(resumen.filas[0].celdas).toEqual([{ valor: '0.1 kg', divisiones: '1 d', nota: null }]);

    expect(resumenPruebas(fuentesDePruebas(PLANTILLAS.MPR), { d1: 0.1 }, contextoDe({ d1: 0.1 }))).toBeNull();
    expect(resumenPruebas(fuentesDePruebas(PLANTILLAS.DIG), valores, contextoDe(valores))).toBeNull();
  });

  it('el preventivo avanzado expresa los resultados en e', () => {
    const mpa = { d1: 0.1, e1: 1, unidades: 'kg', carga_exc_final: 100, indicacion_final_1: 100, indicacion_final_2: 102 };
    const resumen = resumenPruebas(fuentesDePruebas(PLANTILLAS.MPA), mpa, contextoDe(mpa));
    expect(resumen.filas[0].celdas).toEqual([{ valor: '2.0 kg', divisiones: '2.0 e', nota: 'con 100.0 kg' }]);
  });
});

describe('evaluación contra la tolerancia (fase B)', () => {
  const AJUSTES = {
    tolerancias: {
      evaluar: true, factorServicio: 2, antes: 'SERVICIO', despues: 'SERVICIO', despuesConAjuste: 'INICIAL', tiposConAjuste: ['MPA', 'IBM'],
    },
  };
  // Clase III, e = d = 0.1 kg: 10 kg son 100 e → emp 0.05 kg, en servicio 0.1 kg.
  const valores = {
    d1: 0.1,
    e1: 0.1,
    unidades: 'kg',
    carga_exc_inicial: 10,
    indicacion_inicial_1: 10,
    indicacion_inicial_2: 10.2,
    lin_inicial_1: 5,
    ind_inicial_1: 5.1,
    lin_inicial_2: 10,
    ind_inicial_2: 10.3,
    carga_exc_final: 10,
    indicacion_final_1: 10,
    indicacion_final_2: 10.1,
  };
  const evaluar = (tipo, datos, clase = 'III') => resumenPruebas(
    fuentesDePruebas(PLANTILLAS[tipo]),
    datos,
    contextoDe(datos, { criterio: criterioEvaluacion(AJUSTES, tipo, clase) }),
  );

  it('marca cada resultado dentro o fuera y da el veredicto de cada momento', () => {
    const resumen = evaluar('MPR', valores);
    const [exc, lin] = resumen.filas;
    expect(exc.celdas[0].evaluacion).toEqual({ dentro: false, tolerancia: '± 0.1 kg' });
    expect(exc.celdas[1].evaluacion).toEqual({ dentro: true, tolerancia: '± 0.1 kg' });
    // El punto de 10 kg (0.3 kg) está fuera.
    expect(lin.celdas[0].evaluacion).toEqual({ dentro: false, tolerancia: '± 0.1 kg' });
    expect(resumen.columnas.map(c => [c.momento, c.nivel, c.veredicto])).toEqual([
      ['antes', 'SERVICIO', 'FUERA'],
      ['despues', 'SERVICIO', 'DENTRO'],
    ]);
    expect(resumen.nota).toBe('Tolerancia de referencia: error máximo permitido de OIML R 76-1 para la clase III (en servicio).');
  });

  it('después de un ajuste usa la de verificación inicial y lo dice', () => {
    const mpa = {
      d1: 0.1, e1: 1, unidades: 'kg',
      carga_exc_inicial: 100, indicacion_inicial_1: 100, indicacion_inicial_2: 100.8,
      carga_exc_final: 100, indicacion_final_1: 100, indicacion_final_2: 100.4,
    };
    const resumen = evaluar('MPA', mpa);
    // 100 kg = 100 e: antes, en servicio 1 kg; después, de verificación inicial 0.5 kg.
    expect(resumen.filas[0].celdas.map(c => c.evaluacion)).toEqual([
      { dentro: true, tolerancia: '± 1.0 kg' },
      { dentro: true, tolerancia: '± 0.5 kg' },
    ]);
    expect(resumen.nota).toBe('Tolerancia de referencia: error máximo permitido de OIML R 76-1 para la clase III '
      + '(antes del servicio, en servicio; después del servicio, de verificación inicial).');
  });

  it('sin clase o sin criterio, sin evaluar y lo dice', () => {
    const sinClase = evaluar('MPR', valores, null);
    expect(sinClase.filas[0].celdas[0].evaluacion).toBeUndefined();
    expect(sinClase.columnas.every(c => c.veredicto === null)).toBe(true);
    expect(sinClase.nota).toBe('Resultados sin evaluar: falta la clase de exactitud del instrumento.');
    expect(resumenPruebas(fuentesDePruebas(PLANTILLAS.MPR), valores, contextoDe(valores)).nota)
      .toBe('Resultados sin evaluar contra una tolerancia de referencia.');
  });

  it('las valoraciones (retorno a cero, estabilidad) no se evalúan', () => {
    const conRetorno = { ...valores, retorno_cero_inicial_valoracion: 'Malo' };
    const retorno = evaluar('MPR', conRetorno).filas.find(f => f.id === 'retorno');
    expect(retorno.celdas[0]).toEqual({ valoracion: 'Malo' });
  });
});

describe('módulos de la fase B', () => {
  const AJUSTES = { modulos: { falla: ['MCR', 'DIG'], ajustes: ['MPR'], repuestos: ['MCR'], precintos: ['MPR'], recomendaciones: ['MPR', 'MCR'] } };

  it('van antes de las firmas, con la clase en los datos del instrumento', () => {
    const mpr = formatoNuevo(PLANTILLAS.MPR);
    expect(ids(mpr).slice(-5)).toEqual(['dm-falla', 'dm-ajustes', 'dm-repuestos', 'dm-recomendaciones', 'tecnico']);
    expect(mpr.bloques.at(-1).tipo).toBe('firmas');
    const instrumento = mpr.bloques.find(b => b.id === 'instrumento');
    expect(instrumento.filas.slice(-2).map(fila => fila.map(c => c.campo))).toEqual([
      ['dm_clase', 'dm_min'],
      // Fase C: el indicador, también desde ServiceMET.
      ['dm_indicador_modelo', 'dm_indicador_firmware'],
    ]);
    // El formato actual no los tiene.
    expect(PLANTILLAS.MPR.bloques.find(b => b.id === 'instrumento').filas.flat().map(c => c.campo)).not.toContain('dm_clase');
  });

  it('salen si el tipo los usa y tienen datos', () => {
    const bloque = (id) => formatoNuevo(PLANTILLAS.MPR).bloques.find(b => b.id === id);
    const contexto = (tipo) => contextoDe({}, { ajustes: AJUSTES, tipo });
    const recomendaciones = { dm_recomendaciones: '[{"texto":"Nivelar","prioridad":"MEJORA","responsable":"CLIENTE"}]' };
    expect(bloqueConDatos(bloque('dm-recomendaciones'), recomendaciones, contexto('MPR'))).toBe(true);
    expect(bloqueConDatos(bloque('dm-recomendaciones'), recomendaciones, contexto('VFI'))).toBe(false);
    expect(bloqueConDatos(bloque('dm-recomendaciones'), { dm_recomendaciones: '[{"texto":null}]' }, contexto('MPR'))).toBe(false);
    expect(bloqueConDatos(bloque('dm-falla'), { dm_falla_causa: 'Humedad' }, contexto('MCR'))).toBe(true);
    expect(bloqueConDatos(bloque('dm-falla'), { dm_falla_causa: 'Humedad' }, contexto('MPR'))).toBe(false);
    expect(bloqueConDatos(bloque('dm-falla'), {}, contexto('MCR'))).toBe(false);
  });

  it('el estado al recibir basta para la hoja de resultado; los precintos, si el tipo los usa', () => {
    const resultado = formatoNuevo(PLANTILLAS.DIG).bloques.find(b => b.id === 'resultado');
    expect(bloqueConDatos(resultado, { dm_estado_recibido: 'Fuera de servicio' }, contextoDe({}, { ajustes: AJUSTES, tipo: 'DIG' }))).toBe(true);
    expect(bloqueConDatos(resultado, { dm_precinto_encontrado: '01234' }, contextoDe({}, { ajustes: AJUSTES, tipo: 'DIG' }))).toBe(false);
    expect(bloqueConDatos(resultado, { dm_precinto_encontrado: '01234' }, contextoDe({}, { ajustes: AJUSTES, tipo: 'MPR' }))).toBe(true);
  });
});

describe('bloques con datos', () => {
  it('las pruebas iniciales del avanzado salen solo si tienen lecturas', () => {
    const inicial = formatoNuevo(PLANTILLAS.MPA).bloques.find(b => b.id === 'excentricidad-inicial');
    const final = formatoNuevo(PLANTILLAS.MPA).bloques.find(b => b.id === 'excentricidad');
    expect(bloqueConDatos(inicial, {}, contextoDe({}))).toBe(false);
    expect(bloqueConDatos(inicial, { indicacion_inicial_1: 100 }, contextoDe({}))).toBe(true);
    // Las finales se imprimen siempre, como en el formato actual.
    expect(bloqueConDatos(final, {}, contextoDe({}))).toBe(true);
  });

  it('el resultado de un diagnóstico son sus conclusiones y la foto general', () => {
    const dig = formatoNuevo(PLANTILLAS.DIG);
    const resultado = dig.bloques.find(b => b.id === 'resultado');
    expect(resultado.texto).toEqual({ campo: 'comentario_general', label: 'Conclusiones y recomendaciones:' });
    expect(ids(dig)).not.toContain('conclusiones');
    expect(bloqueConDatos(resultado, {}, contextoDe({}))).toBe(false);
    expect(bloqueConDatos(resultado, { comentario_general: 'Cambiar la fuente.' }, contextoDe({}))).toBe(true);
    expect(bloqueConDatos(resultado, {}, contextoDe({}, { fotoGeneral: { url: 'x.jpg' } }))).toBe(true);
    // El preventivo regular tiene su conclusión: sus «Conclusiones:» quedan en su lugar.
    expect(formatoNuevo(PLANTILLAS.MPR).bloques.find(b => b.id === 'resultado').texto).toBeNull();
    expect(ids(formatoNuevo(PLANTILLAS.MPR))).toContain('conclusiones');
  });
});

describe('revisado por', () => {
  it('es quien aprobó la validación', () => {
    const informe = {
      validacion: { estado: 'APROBADO', resueltaPor: { usuario: 'mlopez', nombre: 'María López' }, resueltaEn: '2026-12-12T15:00:00Z' },
    };
    expect(revisadoDe(informe)).toEqual({ nombre: 'María López', fecha: '2026-12-12T15:00:00Z' });
    expect(revisadoDe({ validacion: { estado: 'PENDIENTE', resueltaPor: null } })).toBeNull();
    expect(revisadoDe({ validacion: { estado: 'APROBADO', resueltaPor: null } })).toBeNull();
  });
});

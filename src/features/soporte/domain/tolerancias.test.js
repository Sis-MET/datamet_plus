import { describe, expect, it } from 'vitest';
import { erroresLinealidad, rangosInstrumento } from './calculos';
import { criterioEvaluacion, empVerificacion, evaluarPruebas, nivelDe, toleranciaDe } from './tolerancias';

const TOLERANCIAS = {
  evaluar: true,
  factorServicio: 2,
  antes: 'SERVICIO',
  despues: 'SERVICIO',
  despuesConAjuste: 'INICIAL',
  tiposConAjuste: ['MPA', 'IBM'],
};

describe('emp de OIML R 76-1 (Tabla 6)', () => {
  it('sube de 0,5 e a 1 e y a 1,5 e en los límites de cada clase', () => {
    expect(empVerificacion(500, 'III', 1)).toBe(0.5);
    expect(empVerificacion(501, 'III', 1)).toBe(1);
    expect(empVerificacion(2000, 'III', 1)).toBe(1);
    expect(empVerificacion(2001, 'III', 1)).toBe(1.5);
    expect(empVerificacion(50, 'II', 0.01)).toBeCloseTo(0.005);
    expect(empVerificacion(51, 'II', 0.01)).toBeCloseTo(0.01);
    expect(empVerificacion(50, 'IIII', 1)).toBe(0.5);
    expect(empVerificacion(201, 'IIII', 1)).toBe(1.5);
    expect(empVerificacion(-600, 'III', 1)).toBe(1);
  });

  it('sin clase, sin e o sin carga no hay tolerancia', () => {
    expect(empVerificacion(100, null, 1)).toBeNull();
    expect(empVerificacion(100, 'V', 1)).toBeNull();
    expect(empVerificacion(100, 'III', 0)).toBeNull();
    expect(empVerificacion(null, 'III', 1)).toBeNull();
  });
});

describe('tolerancia de cada momento', () => {
  it('después de un ajuste rige la de verificación inicial', () => {
    expect(nivelDe(TOLERANCIAS, 'MPR', 'antes')).toBe('SERVICIO');
    expect(nivelDe(TOLERANCIAS, 'MPR', 'despues')).toBe('SERVICIO');
    expect(nivelDe(TOLERANCIAS, 'MPA', 'antes')).toBe('SERVICIO');
    expect(nivelDe(TOLERANCIAS, 'MPA', 'despues')).toBe('INICIAL');
    expect(nivelDe(TOLERANCIAS, 'IBM', 'unico')).toBe('INICIAL');
    expect(nivelDe(TOLERANCIAS, 'VFI', 'unico')).toBe('SERVICIO');
  });

  it('usa la e del rango que cubre la carga y, sin e, la d', () => {
    const rangos = rangosInstrumento({ cap_max1: 30, d1: 0.01, e1: 0.01, cap_max2: 60, d2: 0.02, e2: 0.02 });
    const opciones = { clase: 'III', rangos, nivel: 'SERVICIO', factorServicio: 2 };
    // 20 kg en el rango 1: 2000 e → 1 e = 0.01, en servicio 0.02.
    expect(toleranciaDe(20, opciones)).toBeCloseTo(0.02);
    // 50 kg en el rango 2: 2500 e → 1,5 e = 0.03, en servicio 0.06.
    expect(toleranciaDe(50, opciones)).toBeCloseTo(0.06);
    expect(toleranciaDe(50, { ...opciones, nivel: 'INICIAL' })).toBeCloseTo(0.03);
    const sinE = rangosInstrumento({ cap_max1: 60, d1: 0.1 });
    expect(toleranciaDe(10, { ...opciones, rangos: sinE })).toBeCloseTo(0.1);
  });
});

describe('evaluación de las pruebas', () => {
  const rangos = rangosInstrumento({ cap_max1: 60, d1: 0.1, e1: 0.1 });
  const opciones = { clase: 'III', rangos, nivel: 'SERVICIO', factorServicio: 2, decimales: 1 };
  const lecturas = (lin) => ({ cargaExc: 10, cargaRep: null, exc: [], rep: ['20', '20.1'], lin });
  const resultados = (lin, extra = {}) => ({
    excentricidad: { diferencia: 0.1 },
    repetibilidad: { diferencia: 0.1 },
    linealidad: { errores: erroresLinealidad(lin, 1) },
    ...extra,
  });

  it('compara cada resultado con el emp de su carga', () => {
    const lin = [{ carga: 5, indicacion: 5.1 }, { carga: 10, indicacion: 10.1 }];
    const evaluacion = evaluarPruebas(lecturas(lin), resultados(lin), opciones);
    // 10 kg = 100 e → 0,5 e = 0.05, en servicio 0.1: 0.1 está dentro.
    expect(evaluacion.excentricidad).toEqual({ dentro: true, tolerancia: 0.1 });
    // Repetibilidad sin carga: la de la mayor lectura (20.1 kg = 201 e → 0,5 e, en servicio 0.1).
    expect(evaluacion.repetibilidad).toEqual({ dentro: true, tolerancia: 0.1 });
    expect(evaluacion.linealidad).toEqual({ dentro: true, tolerancia: 0.1 });
  });

  it('un punto fuera basta, y se informa la tolerancia del punto más exigido', () => {
    const lin = [{ carga: 5, indicacion: 5.3 }, { carga: 60, indicacion: 60.1 }];
    const evaluacion = evaluarPruebas(lecturas(lin), resultados(lin, { excentricidad: { diferencia: 0.2 } }), opciones);
    expect(evaluacion.excentricidad.dentro).toBe(false);
    expect(evaluacion.linealidad).toEqual({ dentro: false, tolerancia: 0.1 });
  });

  it('sin lecturas o sin tolerancia no hay evaluación', () => {
    const evaluacion = evaluarPruebas(
      { cargaExc: null, cargaRep: null, exc: [], rep: [], lin: [] },
      { excentricidad: { diferencia: null }, repetibilidad: { diferencia: null }, linealidad: { errores: [] } },
      opciones,
    );
    expect(evaluacion).toEqual({ excentricidad: null, repetibilidad: null, linealidad: null });
  });
});

describe('criterio de evaluación', () => {
  it('pide la clase y que la configuración evalúe', () => {
    const ajustes = { tolerancias: TOLERANCIAS };
    expect(criterioEvaluacion(ajustes, 'MPR', 'III')).toEqual({ evaluar: true, clase: 'III', tipo: 'MPR', tolerancias: TOLERANCIAS });
    expect(criterioEvaluacion(ajustes, 'MPR', null)).toEqual({ evaluar: false, motivo: 'sinClase' });
    expect(criterioEvaluacion({ tolerancias: { ...TOLERANCIAS, evaluar: false } }, 'MPR', 'III').motivo).toBe('sinCriterio');
    expect(criterioEvaluacion(null, 'MPR', 'III').motivo).toBe('sinCriterio');
  });
});

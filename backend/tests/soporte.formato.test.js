const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/config/db');
const transacciones = require('../src/services/calibration.db');
const permisosSoporte = require('../src/services/soporte.permisos');
const { coercer, columnasEditables, planCambios } = require('../src/services/soporte.columnas');
const { CAMPOS_PROPIOS } = require('../src/services/soporte.propios');

// ─── Campos que agrega DataMET+ ────────────────────────────────────────────

const columnas = new Map([
  ['comentario_general', { tipo: 'texto', max: 4000 }],
  ['d1', { tipo: 'decimal', max: null }],
]);

test('los campos propios se editan aunque la tabla de ServiceMET no los tenga', () => {
  const plan = planCambios({
    fuente: { comentario_general: 'Original', d1: 0.01 },
    datos: {},
    entrantes: { dm_clase: 'iii', dm_min: '0,2', dm_estado_recibido: ' Operativo ', comentario_general: 'Corregido' },
    columnas,
  });
  assert.deepEqual(plan.datos, {
    comentario_general: 'Corregido',
    dm_clase: 'III',
    dm_estado_recibido: 'Operativo',
    dm_min: 0.2,
  });
  assert.deepEqual(plan.cambios.find(c => c.campo === 'dm_clase'), { campo: 'dm_clase', antes: null, despues: 'III' });
  assert.throws(
    () => planCambios({ fuente: {}, datos: {}, entrantes: { columna_inventada: 'x' }, columnas }),
    /no se puede editar/,
  );
});

test('una opción fuera de su lista se rechaza', () => {
  assert.throws(() => coercer('dm_clase', CAMPOS_PROPIOS.get('dm_clase'), 'V'), /debe ser I, II, III, IIII/);
  assert.equal(coercer('dm_respaldo_config', CAMPOS_PROPIOS.get('dm_respaldo_config'), 'si'), 'SI');
});

test('las listas guardan sus columnas, descartan filas sin dato principal y vacías son null', () => {
  const meta = CAMPOS_PROPIOS.get('dm_recomendaciones');
  const guardado = coercer('dm_recomendaciones', meta, [
    { texto: ' Cambiar la celda 2 ', prioridad: 'inmediata', responsable: 'METRICA', otra: 'se ignora' },
    { texto: '', prioridad: 'MEJORA' },
    { texto: 'Nivelar la plataforma', prioridad: null, responsable: 'CLIENTE' },
  ]);
  assert.deepEqual(JSON.parse(guardado), [
    { texto: 'Cambiar la celda 2', prioridad: 'INMEDIATA', responsable: 'METRICA' },
    { texto: 'Nivelar la plataforma', prioridad: null, responsable: 'CLIENTE' },
  ]);
  // También llega como el JSON que se guardó.
  assert.equal(coercer('dm_recomendaciones', meta, guardado), guardado);
  assert.equal(coercer('dm_recomendaciones', meta, []), null);
  assert.equal(coercer('dm_recomendaciones', meta, '[{"texto":"  "}]'), null);
  assert.throws(() => coercer('dm_recomendaciones', meta, 'no es json'), /debe ser una lista/);
  assert.throws(() => coercer('dm_recomendaciones', meta, [{ texto: 'x', prioridad: 'URGENTE' }]), /fila 1, prioridad/);
  assert.throws(
    () => coercer('dm_recomendaciones', meta, Array.from({ length: 11 }, (_, i) => ({ texto: `R${i}` }))),
    /como máximo 10 filas/,
  );
  assert.throws(() => coercer('dm_repuestos', CAMPOS_PROPIOS.get('dm_repuestos'), [{ descripcion: 'a'.repeat(201) }]), /200 caracteres/);
});

test('el formulario recibe los campos propios marcados', () => {
  const editables = columnasEditables(columnas);
  assert.deepEqual(editables.d1, { tipo: 'decimal', max: null });
  assert.deepEqual(editables.dm_clase, { tipo: 'opcion', max: null, propio: true });
  assert.deepEqual(editables.dm_falla_causa, { tipo: 'texto', max: 120, propio: true });
  assert.deepEqual(editables.dm_ajustes, { tipo: 'lista', max: null, propio: true });
});

// ─── Configuración del formato ─────────────────────────────────────────────

let fila;
let historial;
let tabla = true;
const ACTORES = {
  jefe: { editar: true, consulta: false, configurarAprobadores: true, nombre: 'Jefe QA' },
  tecnico: { editar: true, consulta: false, configurarAprobadores: false, nombre: 'Ana QA' },
  comercial: { editar: false, consulta: true, configurarAprobadores: false, nombre: 'Luis QA' },
  otro: { editar: false, consulta: false, configurarAprobadores: false, nombre: null },
};
permisosSoporte.permisos = async user => ACTORES[user.usuario];

class Request {
  constructor() { this.p = {}; }
  input(key, _tipo, value) { this.p[key] = value; return this; }
  async query(query) {
    if (!tabla) throw new Error("Invalid object name 'dbo.ST_FORMATO_AJUSTES'.");
    if (query.includes('UPDATE dbo.ST_FORMATO_AJUSTES')) {
      fila = { ...fila, version: this.p.version, contenido: this.p.contenido, actualizado_por: this.p.usuario,
        actualizado_nombre: this.p.nombre, actualizado_en: '2026-12-16T12:00:00Z' };
      historial.push({ ...this.p });
      return { recordset: [] };
    }
    if (query.includes('FROM dbo.ST_FORMATO_AJUSTES')) return { recordset: [structuredClone(fila)] };
    throw new Error(`SQL inesperado: ${query}`);
  }
}
db.getPool = () => ({ request: () => new Request() });
transacciones.withTransaction = async fn => fn(() => new Request());

const formato = require('../src/services/soporte.formato');

const reset = () => {
  tabla = true;
  historial = [];
  fila = { version: 1, contenido: null, actualizado_por: null, actualizado_nombre: null, actualizado_en: null };
};

test('sin configuración guardada rigen los valores por defecto', async () => {
  reset();
  const leida = await formato.obtener({ usuario: 'tecnico' });
  assert.deepEqual(leida.contenido, formato.AJUSTES_INICIALES);
  assert.equal(leida.version, 1);
  assert.equal(leida.personalizado, false);
  assert.equal(leida.puedeEditar, false);
  assert.equal((await formato.obtener({ usuario: 'jefe' })).puedeEditar, true);
  assert.equal((await formato.obtener({ usuario: 'comercial' })).migracion, true);
  await assert.rejects(formato.obtener({ usuario: 'otro' }), /área de Soporte Técnico/);
});

test('sin la migración 043 se leen los valores por defecto y no se guarda', async () => {
  reset();
  tabla = false;
  const leida = await formato.obtener({ usuario: 'jefe' });
  assert.equal(leida.migracion, false);
  assert.equal(leida.puedeEditar, false);
  assert.deepEqual(leida.contenido.tolerancias, formato.AJUSTES_INICIALES.tolerancias);
  await assert.rejects(
    formato.guardar({ version: 1, contenido: formato.AJUSTES_INICIALES }, { usuario: 'jefe' }),
    error => error.statusCode === 503 && /migración 043/.test(error.message),
  );
});

test('solo el jefe guarda, contra la versión que editó, y queda en el historial', async () => {
  reset();
  const contenido = structuredClone(formato.AJUSTES_INICIALES);
  contenido.tolerancias.factorServicio = 1.5;
  contenido.listas.causas = [' Humedad ', 'Humedad', '', 'Roedores'];
  contenido.modulos.falla = ['DIG', 'MCR', 'DIG'];

  await assert.rejects(formato.guardar({ version: 1, contenido }, { usuario: 'tecnico' }), error => error.statusCode === 403);
  await assert.rejects(formato.guardar({ version: 3, contenido }, { usuario: 'jefe' }), error => error.statusCode === 409);

  const guardada = await formato.guardar({ version: 1, contenido }, { usuario: 'jefe' });
  assert.equal(guardada.version, 2);
  assert.equal(guardada.personalizado, true);
  assert.equal(guardada.actualizadoPor, 'Jefe QA');
  assert.equal(guardada.contenido.tolerancias.factorServicio, 1.5);
  assert.deepEqual(guardada.contenido.listas.causas, ['Humedad', 'Roedores']);
  // En el orden de los tipos, sin repetidos.
  assert.deepEqual(guardada.contenido.modulos.falla, ['MCR', 'DIG']);
  assert.equal(historial.length, 1);
  assert.equal(JSON.parse(historial[0].anterior).tolerancias.factorServicio, 2);

  // Lo mismo otra vez: no sube la versión.
  const igual = await formato.guardar({ version: 2, contenido: guardada.contenido }, { usuario: 'jefe' });
  assert.equal(igual.version, 2);
  assert.equal(historial.length, 1);

  // Volver a los valores por defecto guarda vacío.
  const vuelta = await formato.guardar({ version: 2, contenido: formato.AJUSTES_INICIALES }, { usuario: 'jefe' });
  assert.equal(fila.contenido, null);
  assert.equal(vuelta.personalizado, false);
});

test('una configuración inválida no se guarda', async () => {
  reset();
  const contenido = structuredClone(formato.AJUSTES_INICIALES);
  contenido.tolerancias.factorServicio = 5;
  await assert.rejects(formato.guardar({ version: 1, contenido }, { usuario: 'jefe' }), /factor en servicio va de 1 a 3/);
  const sinOpciones = structuredClone(formato.AJUSTES_INICIALES);
  sinOpciones.listas.estados = ['  '];
  await assert.rejects(formato.guardar({ version: 1, contenido: sinOpciones }, { usuario: 'jefe' }), /«estados» necesita al menos una opción/);
});

test('una sección guardada inválida vale la de omisión; las demás se respetan', () => {
  const leida = formato.normalizar({
    tolerancias: { factorServicio: 9 },
    listas: { estados: ['Operativo', 'Fuera de servicio'] },
  });
  assert.deepEqual(leida.tolerancias, formato.AJUSTES_INICIALES.tolerancias);
  assert.deepEqual(leida.listas.estados, ['Operativo', 'Fuera de servicio']);
  assert.deepEqual(leida.listas.causas, formato.AJUSTES_INICIALES.listas.causas);
  assert.deepEqual(leida.modulos, formato.AJUSTES_INICIALES.modulos);
});

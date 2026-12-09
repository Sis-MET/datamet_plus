const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { CLASES, empR111 } = require('../src/services/calibration.patrones');

// La vista que lee el Excel de Calibración repite la Tabla 1 de la OIML R111
// en SQL: tiene que decir lo mismo que la que usa DataMET+.
const sqlMigracion = fs.readFileSync(
  path.join(__dirname, '../src/config/migrations/039_calibracion_pesas_excel.sql'),
  'utf8'
);

const tablaSql = () => {
  const inicio = sqlMigracion.indexOf('-- emp-r111:inicio');
  const fin = sqlMigracion.indexOf('-- emp-r111:fin');
  assert.ok(inicio > 0 && fin > inicio, 'faltan las marcas de la tabla emp en la migración 039');
  return sqlMigracion.slice(inicio, fin)
    .split('\n')
    .map(linea => linea.trim().match(/^\((.+)\),?$/))
    .filter(Boolean)
    .map(([, fila]) => fila.split(',').map(celda => (celda.trim() === 'NULL' ? null : Number(celda))));
};

test('las columnas de la tabla emp de la vista siguen el orden de las clases de la app', () => {
  const alias = sqlMigracion.match(/AS r \(nominal_mg, ([^)]+)\)/);
  assert.ok(alias, 'no se encontró la lista de columnas de la tabla emp');
  const columnas = alias[1].split(',').map(nombre => nombre.trim().toUpperCase().replace('_', '-'));
  assert.deepEqual(columnas, CLASES);
  for (const clase of CLASES) {
    const columna = clase.toLowerCase().replace('-', '_');
    assert.ok(sqlMigracion.includes(`WHEN ''${clase}'' THEN r.${columna}`), `la clase ${clase} no elige la columna ${columna}`);
  }
});

test('la tabla emp de la vista es la Tabla 1 de la OIML R111 que usa DataMET+', () => {
  const filas = tablaSql();
  assert.equal(filas.length, 30);
  assert.equal(new Set(filas.map(([nominal]) => nominal)).size, 30, 'valores nominales repetidos');
  for (const [nominal, ...emps] of filas) {
    CLASES.forEach((clase, i) => {
      assert.equal(emps[i], empR111(clase, nominal), `emp de ${clase} para ${nominal} mg`);
    });
  }
});

test('las condiciones 5.2 y 5.3 de la vista equivalen a las de la app, sin dividir', () => {
  // 5.2: 2U/k <= emp/3  ⇔  6U <= emp·k.  5.3: |c| <= emp − 2U/k  ⇔  |c|·k + 2U <= emp·k.
  // SQL Server lo calcula en decimal exacto: aquí, en enteros (µg de mg y centésimas de k).
  const entero = (valor, escala) => Math.round(valor * escala);
  const vista = ({ emp, c, u, k }) => {
    const [E, C, U, K] = [entero(emp, 1e6), entero(Math.abs(c), 1e6), entero(u, 1e6), entero(k, 100)];
    return { cumpleU: 6 * U * 100 <= E * K, cumpleCorreccion: C * K + 2 * U * 100 <= E * K };
  };
  // Las piezas de la ficha del certificado LP-CC-M-0217-2026 (juego E2).
  const casos = [
    { nominal: 500, c: 0.023, u: 0.008, k: 2 },
    { nominal: 200, c: 0.014, u: 0.006, k: 2 },
    { nominal: 50, c: 0.012, u: 0.004, k: 2 },
    { nominal: 10, c: 0.001, u: 0.003, k: 2 },
    { nominal: 5, c: 0.005, u: 0.003, k: 2 },
    { nominal: 1000, c: -0.02, u: 0.009, k: 2.05 },
  ];
  for (const { nominal, c, u, k } of casos) {
    const emp = empR111('E2', nominal);
    const u2 = (u / k) * 2;
    const esperado = { cumpleU: u2 <= emp / 3 + 1e-12, cumpleCorreccion: Math.abs(c) <= emp - u2 + 1e-12 };
    assert.deepEqual(vista({ emp, c, u, k }), esperado, `${nominal} mg`);
  }
});

test('la consulta del Excel solo ve valores verificados del certificado vigente', () => {
  const vigentes = sqlMigracion.slice(sqlMigracion.indexOf('ALTER VIEW dbo.VW_CAL_PESAS_VIGENTES'));
  assert.match(vigentes, /WHERE vigente = 1 AND verificado = 1 AND equipo_activo = 1 AND pieza_activa = 1/);
  // El rol solo puede leer las dos vistas.
  const grants = sqlMigracion.match(/GRANT [^;]+;/g);
  assert.deepEqual(grants, [
    'GRANT SELECT ON dbo.VW_CAL_PESAS_VIGENTES TO CalibracionPatronesLectura;',
    'GRANT SELECT ON dbo.VW_CAL_PESAS_HISTORIAL TO CalibracionPatronesLectura;',
  ]);
});

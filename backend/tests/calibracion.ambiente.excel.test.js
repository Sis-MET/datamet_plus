const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

// Las vistas que lee el Excel de Calibración para los termohigrómetros.
const sqlMigracion = fs.readFileSync(
  path.join(__dirname, '../src/config/migrations/040_calibracion_ambiente_excel.sql'),
  'utf8'
);

test('la consulta del Excel solo ve puntos verificados del certificado vigente de instrumentos activos', () => {
  const vigentes = sqlMigracion.slice(sqlMigracion.indexOf('ALTER VIEW dbo.VW_CAL_AMBIENTE_VIGENTES'));
  assert.match(vigentes, /WHERE vigente = 1 AND verificado = 1 AND equipo_activo = 1;/);
  // El rol de la 039 solo puede leer las dos vistas nuevas.
  assert.deepEqual(sqlMigracion.match(/GRANT [^;]+;/g), [
    'GRANT SELECT ON dbo.VW_CAL_AMBIENTE_VIGENTES TO CalibracionPatronesLectura;',
    'GRANT SELECT ON dbo.VW_CAL_AMBIENTE_HISTORIAL TO CalibracionPatronesLectura;',
  ]);
});

test('el valor como lo escribe el certificado: el error es la corrección con el signo cambiado', () => {
  // Así lo guarda la ficha (calibration.validation, migración 024).
  assert.match(sqlMigracion, /CASE WHEN pt\.expresado_como = ''ERROR'' THEN -pt\.correccion ELSE pt\.correccion END AS valor_certificado/);
  // La corrección que usa el cálculo sale tal cual, sin cambiar el signo.
  assert.match(sqlMigracion, /\n {2}pt\.correccion,\n/);
});

test('las magnitudes de la vista son las que acepta la ficha, con sus unidades', () => {
  const magnitudes = [...sqlMigracion.matchAll(/WHEN ''(T|HR)'' THEN N''([^']+)''/g)].map(([, magnitud, texto]) => `${magnitud}:${texto}`);
  assert.deepEqual(magnitudes, ['T:Temperatura', 'HR:Humedad relativa', 'T:°C', 'HR:%HR']);
  assert.match(sqlMigracion, /ELSE N''Presión'' END AS magnitud_nombre/);
  assert.match(sqlMigracion, /ELSE N''hPa'' END AS unidad/);
});

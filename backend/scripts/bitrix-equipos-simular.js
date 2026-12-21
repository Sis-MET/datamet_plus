/**
 * Simula las listas de equipos que DataMET+ enviaría a Bitrix24 (Comercial,
 * fase 4). No se conecta a Bitrix24 ni escribe nada: lee DATA_EQUIPOS, arma
 * la lista de cada planta y resume su tamaño y los estados de equipo.
 *
 *   pnpm bitrix:equipos:simular:prueba             → con backend/.env.test (DataMET_prueba)
 *   pnpm bitrix:equipos:simular                    → con backend/.env
 *   ... -- --max-bytes 60000                       → otro límite de tamaño
 *   ... -- --muestra 0458-11                       → las líneas de esa planta (datos reales: no compartir)
 *   ... -- --json                                  → el resumen en JSON
 */
const { connectDB } = require('../src/config/db');
const { leerTodosLosEquipos } = require('../src/services/comercial.bitrix.equipos');
const { leerConfigEquipos } = require('../src/services/comercial.bitrix.equipos.config');
const dom = require('../src/services/comercial.bitrix.equipos.domain');

const argumento = (nombre) => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : null;
};

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

const main = async () => {
  const cfg = leerConfigEquipos(process.env);
  const maxBytes = Number(argumento('max-bytes')) || cfg.maxBytes;
  await connectDB();
  const filas = await leerTodosLosEquipos();

  const muestra = argumento('muestra');
  if (muestra) {
    const codigo = dom.normalizarCodigo(muestra);
    if (!codigo) throw new Error(`«${muestra}» no es un código de planta o cliente (por ejemplo 0458-11).`);
    const propias = filas.filter(f => codigo.prefijos.some(p => String(f.cod_metrica || '').startsWith(p)));
    const lista = dom.construirLista(propias, { maxBytes });
    console.log(`\nPlanta ${codigo.codigo}: ${lista.equipos} equipos activos, ${lista.inactivos} fuera por su estado, ${kb(lista.bytes)}.`);
    console.log('Datos reales de DataMET: no compartir fuera de la empresa.\n');
    for (const linea of lista.lineas) console.log(`  ${linea}`);
    return;
  }

  const r = dom.resumenSimulacion(filas, { maxBytes });
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
    return;
  }
  console.log(`\nBase de datos: ${process.env.DB_DATABASE || '(sin DB_DATABASE)'} · no se envió nada a Bitrix24.`);
  console.log(`Equipos leídos: ${r.filas} (${r.sinPlanta} sin código de planta reconocible).`);
  console.log(`Plantas: ${r.plantas}, con equipos activos: ${r.plantasConEquipos}.`);
  console.log(`Equipos activos: ${r.equiposActivos} · fuera de la lista por su estado: ${r.equiposInactivos}.`);
  console.log(`\nTamaño de la lista por planta (máximo permitido ${kb(r.maxBytes)}):`);
  console.log(`  mediana ${kb(r.bytes.mediana)} · 95 % de las plantas hasta ${kb(r.bytes.p95)} · la mayor ${kb(r.bytes.maximo)}`);
  console.log(`Equipos por planta: mediana ${r.equiposPorPlanta.mediana} · 95 % hasta ${r.equiposPorPlanta.p95} · la mayor ${r.equiposPorPlanta.maximo}`);
  console.log(`\nPlantas que superan el máximo (no se enviarían): ${r.excedidas.length}`);
  for (const p of r.excedidas.slice(0, 20)) console.log(`  ${p.codigo}: ${p.equipos} equipos, ${kb(p.bytes)}`);
  console.log('\nLas 10 listas más grandes:');
  for (const p of r.mayores) console.log(`  ${p.codigo}: ${p.equipos} equipos, ${kb(p.bytes)}`);
  console.log('\nEstados de equipo en DATA_EQUIPOS (confirme cuáles deben quedar fuera):');
  for (const e of r.estados) console.log(`  ${e.quedaFuera ? 'fuera  ' : 'entra  '} ${e.estado}: ${e.cantidad}`);
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(`\nNo se pudo simular: ${error.message}`);
    process.exit(1);
  });

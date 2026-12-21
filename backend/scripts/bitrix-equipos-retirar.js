/**
 * Apagado total de los equipos en cotizaciones (Comercial, fase 4): retira de
 * Bitrix24 todas las listas que DataMET+ envió de verdad. Las cotizaciones
 * conservan los instrumentos que ya se eligieron.
 *
 * Antes, desactive la función (BITRIX_EQUIPOS_ESCRITURA vacío) y reinicie el
 * servidor, para que no las vuelva a enviar.
 *
 *   pnpm bitrix:equipos:retirar                    → solo muestra qué compañías tocaría
 *   pnpm bitrix:equipos:retirar -- --confirmar     → las borra en Bitrix24
 */
const { connectDB } = require('../src/config/db');
const equipos = require('../src/services/comercial.bitrix.equipos');

const main = async () => {
  const confirmar = process.argv.includes('--confirmar');
  await connectDB();
  const r = await equipos.retirar({ confirmar });
  if (!confirmar) {
    console.log(`\nCompañías con lista en Bitrix24: ${r.encontradas}. No se cambió nada.`);
    for (const c of r.companias.slice(0, 50)) console.log(`  compañía ${c.empresaId} (${c.codigo || 'sin código'})`);
    if (r.encontradas) console.log('\nPara borrarlas: pnpm bitrix:equipos:retirar -- --confirmar');
    return;
  }
  console.log(`\nListas retiradas: ${r.retiradas} de ${r.encontradas}.`);
  for (const e of r.errores) console.log(`  compañía ${e.empresaId}: ${e.mensaje}`);
  if (r.errores.length) process.exitCode = 1;
};

main()
  .then(() => process.exit(process.exitCode || 0))
  .catch((error) => {
    console.error(`\nNo se pudieron retirar las listas: ${error.message}`);
    process.exit(1);
  });

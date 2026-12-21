'use strict';

// Revisa una aplicación ya copiada, con sus propios módulos y su .env, antes de
// ponerla en marcha. Solo lee: no aplica migraciones ni escribe en la base.
//
//   node comprobar-app.cjs datamet    <carpeta backend>
//   node comprobar-app.cjs servicemet <carpeta backend>
//   node comprobar-app.cjs certificado <puerto> <huella SHA-256 esperada>
//
// Sale con 1 si hay algún ERROR. Nunca imprime contraseñas ni claves.

const fs = require('node:fs');
const path = require('node:path');

let errores = 0;
const ok = texto => console.log(`  OK     ${texto}`);
const aviso = texto => console.log(`  AVISO  ${texto}`);
const error = texto => { errores += 1; console.log(`  ERROR  ${texto}`); };

const desde = (carpeta, modulo) => require(path.join(carpeta, modulo));

function revisarArchivoEnv(carpeta) {
  const archivo = path.join(carpeta, '.env');
  if (!fs.existsSync(archivo)) {
    error(`Falta ${archivo}`);
    return false;
  }
  const bytes = fs.readFileSync(archivo);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    error('El .env está guardado en UTF-16: guárdelo como UTF-8');
    return false;
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb) {
    error('El .env está guardado como «UTF-8 con BOM»: guárdelo como UTF-8 (sin BOM)');
    return false;
  }
  return true;
}

function revisarClaveJwt(clave) {
  if (/cambiar|reemplazar/i.test(clave)) error('JWT_SECRET todavía tiene el texto de ejemplo');
  else if (clave.length < 32) aviso('JWT_SECRET tiene menos de 32 caracteres');
}

function explicarErrorSql(e, servidor, puerto) {
  if (e.code === 'ELOGIN') return `SQL Server rechazó el usuario o la base: ${e.message}`;
  if (/^(localhost|127\.0\.0\.1|::1|\.)$/i.test(servidor)) {
    return `El .env busca SQL Server en este mismo equipo (${servidor}) y aquí no responde. `
      + 'Si está en otro, ponga su IP en DB_SERVER (DataMET+) o DB_HOST (ServiceMET).';
  }
  return `No se pudo conectar a SQL Server en ${servidor}:${puerto} (${e.code || 'error'}): ${e.message}. `
    + 'Revise que SQL Server esté iniciado, con TCP/IP habilitado en el puerto 1433.';
}

async function conectar(sql, config) {
  const pool = new sql.ConnectionPool({ ...config, connectionTimeout: 15000, pool: { max: 1, min: 0 } });
  await pool.connect();
  return pool;
}

async function revisarMigraciones(pool, carpeta) {
  const archivos = fs.readdirSync(path.join(carpeta, 'src/config/migrations')).filter(f => /^\d+_.+\.sql$/i.test(f));
  const existe = await pool.request().query("SELECT OBJECT_ID('dbo.SCHEMA_MIGRATIONS', 'U') AS id");
  if (!existe.recordset[0].id) {
    aviso('La base no tiene SCHEMA_MIGRATIONS: no se aplicó ninguna migración de DataMET+');
    return;
  }
  const filas = await pool.request().query('SELECT version FROM dbo.SCHEMA_MIGRATIONS');
  const aplicadas = new Set(filas.recordset.map(f => String(f.version)));
  const pendientes = archivos.filter(f => !aplicadas.has(f.split('_')[0])).sort();
  if (pendientes.length === 0) ok('La base tiene todas las migraciones de esta versión');
  else aviso(`Migraciones sin aplicar (el instalador no las aplica): ${pendientes.join(', ')}`);
}

function revisarCarpeta(nombre, ruta) {
  if (!ruta) return;
  if (fs.existsSync(ruta)) ok(`${nombre}: ${ruta}`);
  else aviso(`${nombre}: no existe ${ruta}. Debe tener la misma ruta que en el servidor anterior`);
}

async function datamet(carpeta) {
  if (!revisarArchivoEnv(carpeta)) return;
  // env.js termina el proceso si falta una variable obligatoria y dice cuál.
  const env = desde(carpeta, 'src/config/env');
  ok(`Configuración leída (puerto ${env.port})`);
  revisarClaveJwt(env.jwt.secret);
  if (/prueba/i.test(env.db.database)) aviso(`DB_DATABASE es ${env.db.database}: es la base de pruebas, no la de producción`);
  if (!fs.existsSync(path.join(carpeta, 'dist/index.html'))) error('Falta la aplicación web compilada (dist/index.html)');
  // Módulo compilado para Windows: si la copia se dañó, falla aquí y no al iniciar sesión.
  desde(carpeta, 'node_modules/bcrypt').hashSync('prueba', 4);
  ok('bcrypt funciona con esta versión de Node');
  revisarCarpeta('ST_DOCUMENTOS_DIR', env.soporte.documentosDir);
  revisarCarpeta('CAL_DOCUMENTOS_DIR', env.calibration.documentosDir);

  const sql = desde(carpeta, 'node_modules/mssql');
  let pool;
  try {
    pool = await conectar(sql, env.db);
  } catch (e) {
    error(explicarErrorSql(e, env.db.server, env.db.port));
    return;
  }
  try {
    ok(`SQL Server responde en ${env.db.server}, base ${env.db.database}`);
    await revisarMigraciones(pool, carpeta);
  } finally {
    await pool.close();
  }
}

async function servicemet(carpeta) {
  if (!revisarArchivoEnv(carpeta)) return;
  const config = desde(carpeta, 'src/config').getConfig();
  const esquema = desde(carpeta, 'src/schema');
  esquema.loadTableSchema();
  esquema.loadSupportSchemas();
  ok(`Configuración leída (puerto ${config.port})`);
  revisarClaveJwt(config.jwtSecret);
  if (/prueba/i.test(config.database.database)) aviso(`DB_NAME es ${config.database.database}: es la base de pruebas, no la de producción`);

  if (!config.tls.enabled) {
    error('HTTPS está apagado (TLS_ENABLED o NODE_ENV): la app de los teléfonos solo acepta HTTPS');
  } else if (!fs.existsSync(config.tls.pfxPath)) {
    error(`Falta el certificado ${config.tls.pfxPath}. Debe ser el mismo del servidor anterior`);
  } else {
    try {
      require('node:tls').createSecureContext({
        pfx: fs.readFileSync(config.tls.pfxPath),
        passphrase: config.tls.pfxPassword,
      });
      ok('El certificado HTTPS se abre con su contraseña');
    } catch (e) {
      error(`No se pudo abrir el certificado HTTPS: ${e.message}. Revise TLS_PFX_PASSWORD`);
    }
  }

  const sql = desde(carpeta, 'node_modules/mssql');
  let pool;
  try {
    pool = await conectar(sql, config.database);
  } catch (e) {
    error(explicarErrorSql(e, config.database.server, config.database.port));
    return;
  }
  ok(`SQL Server responde en ${config.database.server}, base ${config.database.database}`);
  await pool.close();
}

// La app de los técnicos lleva fija la huella de este certificado: con otro,
// ningún teléfono puede conectarse hasta publicar una versión nueva.
function certificado(puerto, esperada) {
  return new Promise(resolve => {
    const socket = require('node:tls').connect(
      { host: '127.0.0.1', port: Number(puerto), rejectUnauthorized: false, timeout: 10000 },
      () => {
        const cert = socket.getPeerCertificate();
        const huella = String(cert.fingerprint256 || '').replace(/:/g, '').toUpperCase();
        if (huella === String(esperada).toUpperCase()) ok(`El certificado es el que espera la app (vence: ${cert.valid_to})`);
        else error(`El certificado no es el que espera la app de los teléfonos. Huella servida: ${huella}`);
        socket.destroy();
        resolve();
      },
    );
    socket.on('error', e => { error(`No se pudo leer el certificado en el puerto ${puerto}: ${e.message}`); resolve(); });
    socket.on('timeout', () => { socket.destroy(new Error('sin respuesta')); });
  });
}

const [modo, ...argumentos] = process.argv.slice(2);
const modos = { datamet, servicemet, certificado };
if (!modos[modo]) {
  console.error('Uso: node comprobar-app.cjs datamet|servicemet <carpeta> | certificado <puerto> <huella>');
  process.exit(2);
}
// Las rutas relativas del .env se resuelven igual que en el servicio.
if (modo !== 'certificado') process.chdir(argumentos[0] = path.resolve(argumentos[0]));
modos[modo](...argumentos)
  .catch(e => error(e.message))
  .finally(() => { process.exitCode = errores > 0 ? 1 : 0; });

'use strict';

// Arranca las dos aplicaciones desde el paquete, con sus propias dependencias y
// valores ficticios: comprueba que no falte ningún archivo ni módulo. No usa
// ningún .env ni llega a una base real (apunta al puerto 1 de esta PC).
//
//   node probar-paquete.cjs <carpeta del paquete>

const { spawn } = require('node:child_process');
const http = require('node:http');
const path = require('node:path');

const paquete = path.resolve(process.argv[2] || '');
const pausa = ms => new Promise(resolve => setTimeout(resolve, ms));

// Solo lo indispensable de Windows: que no se cuele configuración de esta PC.
const entornoBase = Object.fromEntries(
  ['SystemRoot', 'SystemDrive', 'TEMP', 'TMP', 'PATH', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA']
    .filter(nombre => process.env[nombre])
    .map(nombre => [nombre, process.env[nombre]]),
);

function pedir(puerto, ruta) {
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: puerto, path: ruta, timeout: 40000 }, res => {
      let cuerpo = '';
      res.on('data', parte => { cuerpo += parte; });
      res.on('end', () => resolve({ estado: res.statusCode, cuerpo }));
    }).on('error', reject);
  });
}

async function probar({ nombre, carpeta, argumentos, env, puerto, rutas }) {
  const proceso = spawn(process.execPath, argumentos, { cwd: carpeta, env: { ...entornoBase, ...env } });
  let salida = '';
  let terminado = false;
  proceso.stdout.on('data', d => { salida += d; });
  proceso.stderr.on('data', d => { salida += d; });
  proceso.on('exit', () => { terminado = true; });
  try {
    for (const { ruta, estados, contiene } of rutas) {
      let respuesta;
      for (let intento = 0; intento < 60 && !respuesta && !terminado; intento += 1) {
        respuesta = await pedir(puerto, ruta).catch(() => null);
        if (!respuesta) await pausa(250);
      }
      if (!respuesta) throw new Error(`${nombre} no respondió en ${ruta}`);
      if (!estados.includes(respuesta.estado)) throw new Error(`${nombre} ${ruta}: HTTP ${respuesta.estado} ${respuesta.cuerpo.slice(0, 300)}`);
      if (contiene && !respuesta.cuerpo.includes(contiene)) throw new Error(`${nombre} ${ruta}: respuesta inesperada`);
    }
    console.log(`${nombre}: arranca desde el paquete.`);
  } catch (error) {
    console.error(salida);
    throw error;
  } finally {
    proceso.kill();
  }
}

(async () => {
  const sinBase = { DB_USER: 'prueba', DB_PASSWORD: 'prueba', JWT_SECRET: 'x'.repeat(40) };
  // server.js de DataMET+ se cierra sin base: se prueba la aplicación Express,
  // que carga todas las rutas y sirve la web.
  await probar({
    nombre: 'DataMET+',
    carpeta: path.join(paquete, 'apps/DataMET_plus/backend'),
    argumentos: ['-e', "require('bcrypt').hashSync('prueba', 4); require('./src/app').listen(3997, '127.0.0.1')"],
    env: { ...sinBase, PORT: '3997', DB_SERVER: '127.0.0.1', DB_DATABASE: 'ninguna', JWT_EXPIRES_IN: '1h', NODE_ENV: 'production' },
    puerto: 3997,
    rutas: [
      { ruta: '/', estados: [200], contiene: '<div id="root">' },
      { ruta: '/api/health', estados: [503] },
      { ruta: '/api/soporte/informes', estados: [401, 403] },
    ],
  });
  await probar({
    nombre: 'ServiceMET',
    carpeta: path.join(paquete, 'apps/ServiceMET/backend'),
    argumentos: ['src/server.js'],
    env: { ...sinBase, PORT: '3996', DB_HOST: '127.0.0.1', DB_PORT: '1', DB_NAME: 'ninguna', NODE_ENV: 'development', TLS_ENABLED: 'false' },
    puerto: 3996,
    rutas: [
      { ruta: '/health', estados: [500, 503] },
      { ruta: '/api/bootstrap', estados: [401] },
    ],
  });
  process.exit(0);
})().catch(error => {
  console.error(`${error.message}`);
  process.exit(1);
});

// Procesos del servidor. La carpeta se instala en C:\Proyectos\servidor y las
// aplicaciones quedan a su lado (C:\Proyectos\DataMET_plus y \ServiceMET).
const path = require('node:path');

const raiz = path.resolve(__dirname, '..');
const registros = path.join(__dirname, 'logs');

const proceso = (name, carpeta) => ({
  name,
  script: 'src/server.js',
  // El mismo Node.js con el que pm2.cmd ejecuta PM2, no el primero que haya en el PATH.
  interpreter: process.execPath,
  cwd: path.join(raiz, carpeta, 'backend'),
  instances: 1,
  exec_mode: 'fork',
  autorestart: true,
  // Tras un reinicio de Windows, SQL Server puede tardar más que la API. Con
  // los valores por omisión, PM2 se rinde a los 15 intentos y la deja caída:
  // aquí espera cada vez más (hasta 15 s) y sigue intentando.
  exp_backoff_restart_delay: 1000,
  max_restarts: 1000000,
  log_date_format: 'YYYY-MM-DD HH:mm:ss',
  out_file: path.join(registros, `${name}.log`),
  error_file: path.join(registros, `${name}-errores.log`),
  env: { NODE_ENV: 'production' },
});

module.exports = {
  apps: [
    // Conserva el nombre del servidor anterior: los procedimientos de docs/ lo usan.
    proceso('cronomet-api', 'DataMET_plus'),
    proceso('servicemet-api', 'ServiceMET'),
  ],
};

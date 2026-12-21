'use strict';
// Lista los procesos de PM2: nombre, carpeta, script y estado, separados por tabulador.
// «pm2 jlist» incluye las variables de entorno con contraseñas: aquí no se imprimen.
const { execSync } = require('node:child_process');
const texto = execSync('pm2 jlist', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
// PM2 puede escribir avisos antes de la lista.
const inicio = texto.search(/\[\s*(\{|\])/);
for (const p of JSON.parse(texto.slice(inicio))) {
  console.log([p.name, p.pm2_env.pm_cwd, p.pm2_env.pm_exec_path, p.pm2_env.status].join('\t'));
}

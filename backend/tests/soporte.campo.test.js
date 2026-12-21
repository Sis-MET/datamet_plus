const test = require('node:test');
const assert = require('node:assert/strict');
const db = require('../src/config/db');
const transacciones = require('../src/services/calibration.db');

// Fase C: el cierre y las fotos de campo que envía ServiceMET (script 020).
// Doble de la base: el servicio, el informe, sus fotos y las dos tablas de campo.
let base;
const FIRMA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const UUID_GENERAL = '1b4e28ba-2fa1-11d2-883f-0016d3cca427';
const UUID_VIBRACION = '6fa459ea-ee8a-3ca4-894e-db77e160355e';
const UUID_VIEJA = '9c5b94b1-35ad-49bb-b118-8e8fc24abf80';

const reiniciar = ({ tablas = true } = {}) => {
  base = {
    tablas,
    fuente: { n: 7, codigo_registro: '26-0090-MPR.BL-0090-07', otst: '26-0090', cod_metrica: '0090-07', cap_max1: 60000 },
    cierres: [],
    fotosCampo: [],
    informe: null,
    fotos: [],
    historial: [],
  };
};

class Request {
  constructor() { this.params = {}; }
  input(nombre, _tipo, valor) { this.params[nombre] = valor; return this; }
  async query(sql) {
    const p = this.params;
    const result = rows => ({ recordset: structuredClone(rows) });
    if (sql.includes('OBJECT_ID')) return result([{ cierre_campo: base.tablas ? 1 : 0, fotos_campo: base.tablas ? 1 : 0 }]);
    if (sql.includes('INFORMATION_SCHEMA.COLUMNS')) return result(Object.keys(base.fuente).map(campo => ({
      COLUMN_NAME: campo, DATA_TYPE: campo === 'cap_max1' ? 'decimal' : 'nvarchar', CHARACTER_MAXIMUM_LENGTH: 4000,
    })));
    if (sql.includes('FROM DATA_USERS')) return result(sql.includes('WHERE id =')
      ? [{ area: 'Soporte Técnico', cargo: 'Técnico', nombre: 'Técnico', activo: true }] : [{ usuario: 'tecnico', nombre: 'Técnico' }]);
    if (sql.includes('FROM dbo.APP_PERMISOS_CONCESIONES')) return result([]);
    if (sql.includes('FROM dbo.form_soporte_cierre')) {
      return result(base.cierres.filter(c => c.codigo_registro === p.codigo).slice(-1));
    }
    if (sql.includes('FROM dbo.form_soporte_fotos')) {
      return result(base.fotosCampo.filter(f => f.codigo_registro === p.codigoCampo)
        .map(({ contenido, ...fila }) => ({ ...fila, bytes: contenido.length, ...(sql.includes(', contenido') ? { contenido } : {}) })));
    }
    if (sql.includes('DATA_SERVICIOS_DATOS_')) return result([base.fuente]);
    if (sql.includes('INSERT INTO dbo.ST_INFORMES_HISTORIAL')) { base.historial.push({ ...p }); return result([]); }
    if (sql.includes('INSERT INTO dbo.ST_INFORMES_FOTOS')) {
      base.fotos.push({ id: base.fotos.length + 1, informe_id: p.id, orden: p.orden, descripcion: p.descripcion, nombre: p.nombre,
        tipo: p.tipo, contenido: p.contenido, subido_por: p.usuario, subido_en: new Date(), quitada_en: null });
      return result([]);
    }
    if (sql.includes('FROM dbo.ST_INFORMES_FOTOS')) {
      let filas = base.fotos;
      if (sql.includes('quitada_en IS NULL')) filas = filas.filter(f => !f.quitada_en);
      if (sql.includes("LIKE N'servicemet-%'")) filas = filas.filter(f => String(f.nombre).startsWith('servicemet-'));
      return result(filas);
    }
    if (sql.includes('FROM dbo.ST_INFORMES_HISTORIAL') || sql.includes('FROM dbo.ST_INFORMES_REVISIONES')) return result([]);
    if (sql.includes('INSERT INTO dbo.ST_INFORMES ')) {
      base.informe = { id: 1, tipo: p.tipo, codigo_registro: p.codigo, numero: p.numero, datos: p.datos,
        estado: p.estado, revision: 0, version: 1, validacion_estado: 'BORRADOR' };
      return result([base.informe]);
    }
    if (sql.includes('UPDATE dbo.ST_INFORMES')) return result([]);
    if (sql.includes('FROM dbo.ST_INFORMES')) return result(base.informe ? [base.informe] : []);
    throw new Error(`Consulta no simulada: ${sql}`);
  }
}
db.getPool = () => ({ request: () => new Request() });
transacciones.withTransaction = async trabajo => {
  const antes = structuredClone(base);
  try { return await trabajo(() => new Request()); }
  catch (error) { base = antes; throw error; }
};

const campo = require('../src/services/soporte.campo');
const informes = require('../src/services/soporte.informes');
const { leerFuente } = require('../src/services/soporte.detalle');
const usuario = { id: 1, usuario: 'tecnico', acceso_cron: 1 };
const CODIGO = '26-0090-MPR.BL-0090-07';

const cierre = (datos, extra = {}) => ({
  codigo_registro: CODIGO,
  datos: JSON.stringify(datos),
  firma_recibido: null,
  firmado_en: null,
  ...extra,
});

const fotoCampo = (id, uuid, nombreCampo, orden = 1) => ({
  id, foto_uuid: uuid.toUpperCase(), codigo_registro: CODIGO, campo: nombreCampo, orden, descripcion: null,
  tipo: 'image/jpeg', contenido: Buffer.from([0xff, 0xd8, 0xff, id]), tomada_en: null, registrado_en: new Date('2026-12-12T17:30:00Z'),
});

test.beforeEach(() => {
  reiniciar();
  campo.olvidarTablas();
});

test('el cierre llega como campos dm_*, con el mismo formato que si lo escribiera el área', () => {
  const campos = campo.camposDelCierre(cierre({
    clase: 'iii',
    min: '0,2',
    estado_entregado: ' Operativo ',
    indicador_modelo: 'Rice Lake 920i',
    precinto_colocado: 'N° 01290',
    recibido_nombre: 'Carla Mamani',
    repuestos: [{ descripcion: 'Cable home run', cantidad: '1', uso: 'usado' }, { descripcion: '', cantidad: '2' }],
    respaldo_config: 'tal vez',
    desconocido: 'no entra',
  }, { firma_recibido: FIRMA, firmado_en: new Date('2026-12-12T17:23:00Z') }));
  assert.deepEqual(campos, {
    dm_clase: 'III',
    dm_min: 0.2,
    dm_estado_entregado: 'Operativo',
    dm_indicador_modelo: 'Rice Lake 920i',
    dm_precinto_colocado: 'N° 01290',
    dm_recibido_nombre: 'Carla Mamani',
    dm_repuestos: JSON.stringify([{ descripcion: 'Cable home run', cantidad: '1', uso: 'USADO' }]),
    dm_firma_recibido: `data:image/png;base64,${FIRMA.toString('base64')}`,
    dm_firmado_en: '2026-12-12T17:23:00.000Z',
    dm_firma_nombre: 'Carla Mamani',
  });
});

test('la fuente del informe trae el último cierre; sin las tablas del script 020, como antes', async () => {
  base.cierres.push(cierre({ clase: 'II' }), cierre({ clase: 'III', precinto_colocado: 'N° 01290' }));
  const fuente = await leerFuente('MPR', CODIGO, await informes.columnasDe('MPR'));
  assert.equal(fuente.cod_metrica, '0090-07');
  assert.equal(fuente.dm_clase, 'III');
  assert.equal(fuente.dm_precinto_colocado, 'N° 01290');

  reiniciar({ tablas: false });
  campo.olvidarTablas();
  base.cierres.push(cierre({ clase: 'III' }));
  const sinTablas = await leerFuente('MPR', CODIGO, await informes.columnasDe('MPR'));
  assert.equal(sinTablas.dm_clase, undefined);
});

test('lo que el área corrige reemplaza al cierre de campo, y volver al valor de campo no es corrección', () => {
  const fuente = { dm_clase: 'III' };
  const corregido = informes.planCambios({ fuente, datos: {}, entrantes: { dm_clase: 'II' }, columnas: new Map() });
  assert.deepEqual(corregido.datos, { dm_clase: 'II' });
  const devuelto = informes.planCambios({ fuente, datos: corregido.datos, entrantes: { dm_clase: 'III' }, columnas: new Map() });
  assert.deepEqual(devuelto.datos, {});
});

test('fotos de campo: la general primero; una foto vuelta a tomar reemplaza a la anterior', async () => {
  base.fotosCampo.push(
    fotoCampo(1, UUID_VIEJA, 'vibracion_foto'),
    fotoCampo(2, UUID_GENERAL, 'foto_balanza'),
    fotoCampo(3, UUID_VIBRACION, 'vibracion_foto'),
  );
  const fotos = await campo.fotosDeCampo(CODIGO);
  assert.deepEqual(fotos.map(foto => [foto.uuid, foto.campo]), [[UUID_GENERAL, 'foto_balanza'], [UUID_VIBRACION, 'vibracion_foto']]);
  assert.equal(fotos[0].bytes, 4);

  const nombre = campo.nombreFotoCampo(fotos[1]);
  assert.equal(nombre, `servicemet-vibracion_foto-${UUID_VIBRACION}.jpg`);
  assert.deepEqual(campo.deNombre(nombre), { campo: 'vibracion_foto', uuid: UUID_VIBRACION });
  assert.equal(campo.deNombre('foto.jpg'), null);
});

test('el área agrega fotos de campo al informe una sola vez, con su descripción', async () => {
  base.fotosCampo.push(fotoCampo(1, UUID_GENERAL, 'foto_balanza'), fotoCampo(2, UUID_VIBRACION, 'vibracion_foto'));

  const antes = await informes.getInforme('MPR', CODIGO, usuario);
  assert.deepEqual(antes.fotosCampo.map(foto => [foto.campo, foto.agregada]), [['foto_balanza', false], ['vibracion_foto', false]]);
  const pendientes = await informes.fotosCampoPendientes('MPR', CODIGO, usuario);
  assert.equal(pendientes.fotos.length, 2);
  assert.match(pendientes.fotos[0].url, /^data:image\/jpeg;base64,/);

  const detalle = await informes.agregarFotosCampo('MPR', CODIGO, {
    motivo: null,
    fotos: [{ uuid: UUID_GENERAL, descripcion: 'Vista general del equipo' }, { uuid: UUID_VIBRACION, descripcion: 'Vibración' }],
  }, usuario);
  assert.deepEqual(detalle.fotos.map(foto => [foto.orden, foto.descripcion, foto.campo]), [
    [1, 'Vista general del equipo', 'foto_balanza'],
    [2, 'Vibración', 'vibracion_foto'],
  ]);
  assert.ok(detalle.fotosCampo.every(foto => foto.agregada));
  assert.equal(base.historial.at(-1).accion, 'FOTO_AGREGADA');
  assert.equal(base.historial.at(-1).detalle, 'Fotos 1 a 2, de ServiceMET');

  // Una foto quitada por el área no se vuelve a ofrecer ni a agregar.
  base.fotos[1].quitada_en = new Date();
  assert.equal((await informes.fotosCampoPendientes('MPR', CODIGO, usuario)).fotos.length, 0);
  await assert.rejects(
    informes.agregarFotosCampo('MPR', CODIGO, { motivo: null, fotos: [{ uuid: UUID_VIBRACION, descripcion: null }] }, usuario),
    { statusCode: 409 },
  );
});

test('las fotos de campo respetan el máximo de fotos del informe', async () => {
  base.fotosCampo.push(fotoCampo(1, UUID_GENERAL, 'foto_balanza'), fotoCampo(2, UUID_VIBRACION, 'vibracion_foto'));
  base.informe = { id: 1, tipo: 'MPR', codigo_registro: CODIGO, numero: 'X', datos: '{}', estado: 'BORRADOR', revision: 0, version: 1, validacion_estado: 'BORRADOR' };
  for (let orden = 1; orden <= 11; orden++) {
    base.fotos.push({ id: orden, informe_id: 1, orden, descripcion: null, nombre: `f${orden}.jpg`, tipo: 'image/jpeg', contenido: Buffer.from([1]), quitada_en: null });
  }
  await assert.rejects(
    informes.agregarFotosCampo('MPR', CODIGO, {
      motivo: null, fotos: [{ uuid: UUID_GENERAL, descripcion: null }, { uuid: UUID_VIBRACION, descripcion: null }],
    }, usuario),
    { statusCode: 400, message: /como máximo 1/ },
  );
  assert.equal(base.fotos.length, 11);
});

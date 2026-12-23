/**
 * Configuración de los embudos: cada área crea, renombra, ordena y desactiva
 * sus etapas desde la pantalla. Nada se borra: una etapa o un embudo que ya no
 * se usa se desactiva, y sus fichas pasan antes a otra etapa. Cada cambio
 * queda en CRM_CONFIG_HISTORIAL con el antes y el después.
 */
const { httpError, validarEmbudo } = require('./negociaciones.domain');
const { actorDe, leerEmbudos, registrarConfiguracion, run, sql, withTransaction } = require('./negociaciones.db');

const listar = () => leerEmbudos({ todos: true });

const unEmbudo = async (id, newRequest, bloquear = false) => {
  const [embudo] = await leerEmbudos({ todos: true, id, newRequest, bloquear });
  if (!embudo) throw httpError(404, 'El embudo no existe.');
  return embudo;
};

const parametrosEtapa = (etapa, orden) => [
  ['nombre', sql.NVarChar(80), etapa.nombre],
  ['ayuda', sql.NVarChar(300), etapa.ayuda],
  ['color', sql.Char(7), etapa.color],
  ['orden', sql.Int, orden],
  ['resultado', sql.VarChar(10), etapa.resultado],
  ['diasAviso', sql.Int, etapa.diasAviso],
  ['pide', sql.NVarChar(1000), etapa.pide.length ? JSON.stringify(etapa.pide) : null],
  ['activo', sql.Bit, etapa.activo],
];

const guardarEtapas = async (newRequest, embudoId, etapas) => {
  for (const [indice, etapa] of etapas.entries()) {
    const params = parametrosEtapa(etapa, (indice + 1) * 10);
    if (etapa.id) {
      await run(
        `UPDATE dbo.CRM_ETAPAS SET nombre = @nombre, ayuda = @ayuda, color = @color, orden = @orden, resultado = @resultado,
           dias_aviso = @diasAviso, pide = @pide, activo = @activo WHERE id = @id`,
        [...params, ['id', sql.Int, etapa.id]], newRequest(),
      );
    } else {
      await run(
        `INSERT INTO dbo.CRM_ETAPAS (embudo_id, nombre, ayuda, color, orden, resultado, dias_aviso, pide, activo)
         VALUES (@embudoId, @nombre, @ayuda, @color, @orden, @resultado, @diasAviso, @pide, @activo)`,
        [...params, ['embudoId', sql.Int, embudoId]], newRequest(),
      );
    }
  }
};

/** Pasa las fichas de una etapa que se desactiva a la que eligió la persona. */
const trasladarFichas = async (newRequest, etapa, destino, actor) => {
  const params = () => [
    ['origen', sql.Int, etapa.id],
    ['destino', sql.Int, destino.id],
    ['usuario', sql.NVarChar(50), actor.usuario],
  ];
  await run(
    `INSERT INTO dbo.CRM_MOVIMIENTOS (negociacion_id, tipo, detalle, etapa_antes, etapa_despues, usuario, nombre)
     SELECT id, 'ETAPA', @detalle, @origen, @destino, @usuario, @nombre FROM dbo.CRM_NEGOCIACIONES WHERE etapa_id = @origen`,
    [
      ...params(),
      ['detalle', sql.NVarChar(2000), `De «${etapa.nombre}» a «${destino.nombre}»: la etapa anterior se desactivó.`],
      ['nombre', sql.NVarChar(120), actor.nombre],
    ], newRequest(),
  );
  await run(
    `UPDATE dbo.CRM_NEGOCIACIONES SET etapa_id = @destino, etapa_desde = SYSUTCDATETIME(), etapa_desde_exacta = 1, editada = 1, version = version + 1,
       actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE etapa_id = @origen`,
    params(), newRequest(),
  );
};

/** El cierre de cada ficha sigue al resultado de su etapa, que pudo cambiar. */
const ajustarCierres = (newRequest, embudoId) => run(
  `UPDATE n SET cerrada_en = CASE WHEN e.resultado = 'ABIERTA' THEN NULL ELSE SYSUTCDATETIME() END
   FROM dbo.CRM_NEGOCIACIONES n JOIN dbo.CRM_ETAPAS e ON e.id = n.etapa_id
   WHERE n.embudo_id = @embudoId
     AND ((e.resultado = 'ABIERTA' AND n.cerrada_en IS NOT NULL) OR (e.resultado <> 'ABIERTA' AND n.cerrada_en IS NULL))`,
  [['embudoId', sql.Int, embudoId]], newRequest(),
);

const crear = (datos, user) => withTransaction(async (newRequest) => {
  validarEmbudo({ etapas: datos.etapas.map(etapa => ({ ...etapa, id: null })) });
  const actor = await actorDe(user, newRequest());
  const [{ id }] = await run(
    `INSERT INTO dbo.CRM_EMBUDOS (nombre, descripcion, orden, activo, creado_por)
     OUTPUT INSERTED.id
     SELECT @nombre, @descripcion, ISNULL(MAX(orden), 0) + 10, @activo, @usuario FROM dbo.CRM_EMBUDOS WITH (UPDLOCK, HOLDLOCK)`,
    [
      ['nombre', sql.NVarChar(80), datos.nombre],
      ['descripcion', sql.NVarChar(300), datos.descripcion],
      ['activo', sql.Bit, datos.activo],
      ['usuario', sql.NVarChar(50), actor.usuario],
    ], newRequest(),
  );
  await guardarEtapas(newRequest, id, datos.etapas.map(etapa => ({ ...etapa, id: null })));
  const despues = await unEmbudo(id, newRequest);
  await registrarConfiguracion(newRequest(), { embudoId: id, accion: 'CREACION', detalle: `Creó el embudo «${datos.nombre}» con ${datos.etapas.length} etapas.`, despues, actor });
  return despues;
});

const editar = (id, datos, user) => withTransaction(async (newRequest) => {
  const antes = await unEmbudo(id, newRequest, true);
  if (antes.version !== datos.version) throw httpError(409, 'Otra persona cambió este embudo mientras lo editabas. Recarga para ver sus cambios.');
  validarEmbudo(datos, antes.etapas);
  if (!datos.activo) {
    const abiertas = antes.etapas.filter(etapa => etapa.resultado === 'ABIERTA').reduce((suma, etapa) => suma + etapa.fichas, 0);
    if (abiertas) throw httpError(409, `El embudo tiene ${abiertas} negociaciones abiertas: ciérralas o pásalas a otro embudo antes de desactivarlo.`);
  }
  const actor = await actorDe(user, newRequest());
  await guardarEtapas(newRequest, id, datos.etapas);
  const porId = new Map(datos.etapas.filter(etapa => etapa.id).map(etapa => [etapa.id, etapa]));
  for (const etapa of antes.etapas) {
    const nueva = porId.get(etapa.id);
    if (!nueva.activo && etapa.fichas) await trasladarFichas(newRequest, etapa, porId.get(nueva.moverA), actor);
  }
  await ajustarCierres(newRequest, id);
  await run(
    `UPDATE dbo.CRM_EMBUDOS SET nombre = @nombre, descripcion = @descripcion, activo = @activo, version = version + 1,
       actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME() WHERE id = @id`,
    [
      ['id', sql.Int, id],
      ['nombre', sql.NVarChar(80), datos.nombre],
      ['descripcion', sql.NVarChar(300), datos.descripcion],
      ['activo', sql.Bit, datos.activo],
      ['usuario', sql.NVarChar(50), actor.usuario],
    ], newRequest(),
  );
  const despues = await unEmbudo(id, newRequest);
  await registrarConfiguracion(newRequest(), { embudoId: id, accion: 'EDICION', detalle: `Cambió el embudo «${datos.nombre}».`, antes, despues, actor });
  return despues;
});

/** Orden en que se ven los embudos: la lista completa de ids. */
const ordenar = ({ ids }, user) => withTransaction(async (newRequest) => {
  const actuales = await leerEmbudos({ todos: true, newRequest, bloquear: true });
  if (new Set(ids).size !== actuales.length || actuales.some(embudo => !ids.includes(embudo.id))) {
    throw httpError(409, 'La lista de embudos cambió. Recarga y vuelve a ordenar.');
  }
  for (const [indice, id] of ids.entries()) {
    await run('UPDATE dbo.CRM_EMBUDOS SET orden = @orden WHERE id = @id', [['orden', sql.Int, (indice + 1) * 10], ['id', sql.Int, id]], newRequest());
  }
  const actor = await actorDe(user, newRequest());
  await registrarConfiguracion(newRequest(), { accion: 'ORDEN', detalle: 'Cambió el orden de los embudos.', antes: actuales.map(e => e.id), despues: ids, actor });
  return leerEmbudos({ todos: true, newRequest });
});

module.exports = { crear, editar, listar, ordenar };

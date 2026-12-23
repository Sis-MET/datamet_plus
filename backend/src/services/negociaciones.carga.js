/**
 * Carga de los embudos, las etapas y las fichas de Bitrix24 desde la copia que
 * guarda DataMET+ (negociaciones.carga.fuentes.js). No llama a Bitrix24. Se
 * puede repetir mientras se siga usando Bitrix24:
 *
 *   - Un embudo o una etapa que ya se cargó no se toca: el área pudo cambiarle
 *     el nombre, el orden o el color.
 *   - Una ficha que alguien modificó en DataMET+ (`editada`) no se reemplaza.
 *   - Las demás se ponen al día con la copia.
 *
 * Los prospectos entran como un embudo más, «Prospectos».
 */
const { actorDe, registrarConfiguracion, run, sql, withTransaction } = require('./negociaciones.db');
const { PROSPECTOS, hayCopiaCompleta, leer, leerFuente } = require('./negociaciones.carga.fuentes');

/** Qué hay para cargar y qué se cargó ya. */
const estado = async () => {
  const completa = await hayCopiaCompleta();
  const [copia] = completa
    ? await run(`SELECT (SELECT COUNT(*) FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = 'DEAL') AS negociaciones,
        (SELECT COUNT(*) FROM dbo.CRM_BITRIX_REGISTROS WHERE entidad = 'LEAD') AS prospectos,
        (SELECT MAX(fin) FROM dbo.CRM_BITRIX_COPIAS WHERE estado = 'OK') AS sincronizada_en`)
    : await leer(`SELECT (SELECT COUNT(*) FROM dbo.COM_BITRIX_NEGOCIACIONES) AS negociaciones, 0 AS prospectos,
        (SELECT MAX(fin) FROM dbo.COM_BITRIX_SINCRONIZACIONES WHERE estado = 'OK') AS sincronizada_en`);
  const [cargado] = await run(`
    SELECT COUNT(*) AS fichas, SUM(CASE WHEN editada = 1 THEN 1 ELSE 0 END) AS editadas
    FROM dbo.CRM_NEGOCIACIONES WHERE bitrix_id IS NOT NULL OR bitrix_prospecto_id IS NOT NULL`);
  const [ultima] = await run(`SELECT TOP (1) detalle, nombre, usuario, registrado_en FROM dbo.CRM_CONFIG_HISTORIAL WHERE accion = 'CARGA' ORDER BY id DESC`);
  return {
    copia: { completa, negociaciones: copia.negociaciones, prospectos: copia.prospectos, sincronizadaEn: copia.sincronizada_en?.toISOString() || null },
    cargadas: cargado.fichas,
    editadas: cargado.editadas || 0,
    ultima: ultima ? { detalle: ultima.detalle, por: ultima.nombre || ultima.usuario, en: ultima.registrado_en.toISOString() } : null,
  };
};

const cargarEmbudos = async (newRequest, embudos, actor) => {
  const existentes = await run('SELECT id, bitrix_id, de_prospectos, actualizado_en FROM dbo.CRM_EMBUDOS WITH (UPDLOCK, HOLDLOCK)', [], newRequest());
  const codigos = new Set((await run('SELECT bitrix_codigo FROM dbo.CRM_ETAPAS WITH (HOLDLOCK) WHERE bitrix_codigo IS NOT NULL', [], newRequest())).map(row => row.bitrix_codigo));
  let nuevos = 0;
  for (const embudo of embudos) {
    const prospectos = embudo.bitrixId === PROSPECTOS;
    const existente = existentes.find(row => (prospectos ? row.de_prospectos : row.bitrix_id === embudo.bitrixId));
    let id = existente?.id;
    if (!id) {
      [{ id }] = await run(
        `INSERT INTO dbo.CRM_EMBUDOS (nombre, orden, bitrix_id, de_prospectos, creado_por) OUTPUT INSERTED.id
         SELECT @nombre, CASE WHEN @prospectos = 1 THEN ISNULL(MIN(orden), 10) - 10 ELSE ISNULL(MAX(orden), 0) + 10 END, @bitrixId, @prospectos, @usuario FROM dbo.CRM_EMBUDOS`,
        [
          ['nombre', sql.NVarChar(80), String(embudo.nombre).slice(0, 80)],
          ['bitrixId', sql.Int, prospectos ? null : embudo.bitrixId],
          ['prospectos', sql.Bit, prospectos],
          ['usuario', sql.NVarChar(50), actor.usuario],
        ], newRequest(),
      );
      nuevos += 1;
    }
    for (const [indice, etapa] of embudo.etapas.entries()) {
      const params = [['codigo', sql.VarChar(50), etapa.codigo], ['color', sql.Char(7), etapa.color]];
      if (codigos.has(etapa.codigo)) {
        // Los colores de Bitrix24 llegan con la copia completa: se usan si nadie configuró el embudo.
        if (existente && !existente.actualizado_en) await run('UPDATE dbo.CRM_ETAPAS SET color = @color WHERE bitrix_codigo = @codigo AND color <> @color', params, newRequest());
        continue;
      }
      await run(
        `INSERT INTO dbo.CRM_ETAPAS (embudo_id, nombre, color, orden, resultado, bitrix_codigo) VALUES (@embudoId, @nombre, @color, @orden, @resultado, @codigo)`,
        [
          ...params,
          ['embudoId', sql.Int, id],
          ['nombre', sql.NVarChar(80), String(etapa.nombre).slice(0, 80)],
          ['orden', sql.Int, (indice + 1) * 10],
          ['resultado', sql.VarChar(10), etapa.resultado],
        ], newRequest(),
      );
    }
  }
  return nuevos;
};

const TEMPORAL = '#CRM_CARGA';

// Campo de la fila, columna, tipo y si admite vacío. Los que van en `comparar`
// son los que ponen al día una ficha ya cargada.
const COLUMNAS = [
  ['titulo', 'titulo', sql.NVarChar(255), false], ['clienteCodigo', 'cliente_codigo', sql.NVarChar(20), true], ['plantaCodigo', 'planta_codigo', sql.NVarChar(20), true],
  ['empresa', 'empresa', sql.NVarChar(255), true], ['contacto', 'contacto', sql.NVarChar(150), true], ['telefono', 'telefono', sql.NVarChar(60), true],
  ['correo', 'correo', sql.NVarChar(150), true], ['descripcion', 'descripcion', sql.NVarChar(2000), true], ['monto', 'monto', sql.Decimal(14, 2), true],
  ['moneda', 'moneda', sql.VarChar(3), false], ['cotizacion', 'cotizacion', sql.NVarChar(400), true], ['ordenCompra', 'orden_compra', sql.NVarChar(200), true],
  ['responsableId', 'responsable_id', sql.Int, true], ['responsableNombre', 'responsable_nombre', sql.NVarChar(120), true],
];
const EXTRAS = [
  ['bitrixId', 'numero', sql.Int, false], ['codigoEtapa', 'codigo_etapa', sql.VarChar(50), false],
  ['incluyeVenta', 'incluye_venta', sql.Bit, false], ['incluyeCal', 'incluye_cal', sql.Bit, false], ['incluyeSt', 'incluye_st', sql.Bit, false],
  ['desde', 'desde', sql.DateTime2(0), false], ['exacta', 'exacta', sql.Bit, false], ['cerradaEn', 'cerrada_en', sql.DateTime2(0), false], ['creadaEn', 'creada_en', sql.DateTime2(0), false],
];
const SIN_TEXTO = new Set(['monto', 'responsable_id']);
const COMPARADAS = COLUMNAS.map(([, columna]) => columna);
const deTemporal = (columna) => `t.${columna}${SIN_TEXTO.has(columna) ? '' : ' COLLATE DATABASE_DEFAULT'}`;
const ORIGEN = `FROM ${TEMPORAL} t JOIN dbo.CRM_ETAPAS e ON e.bitrix_codigo = t.codigo_etapa COLLATE DATABASE_DEFAULT`;

const subirFilas = async (newRequest, filas) => {
  const tabla = new sql.Table(TEMPORAL);
  tabla.create = true;
  const todas = [...EXTRAS, ...COLUMNAS];
  for (const [, nombre, tipo, nullable] of todas) tabla.columns.add(nombre, tipo, { nullable });
  for (const fila of filas) tabla.rows.add(...todas.map(([campo]) => fila[campo] ?? null));
  await newRequest().bulk(tabla);
};

/** `columna` es bitrix_id o bitrix_prospecto_id: dónde se guarda el número de Bitrix24. */
const cargarFichas = async (newRequest, filas, { columna, nombre }, actor) => {
  if (!filas.length) return { nuevas: 0, actualizadas: 0, conservadas: 0, sinEtapa: 0 };
  await subirFilas(newRequest, filas);
  const usuario = [['usuario', sql.NVarChar(50), actor.usuario]];
  const [{ sinEtapa }] = await run(`SELECT COUNT(*) AS sinEtapa FROM ${TEMPORAL} t WHERE NOT EXISTS (SELECT 1 FROM dbo.CRM_ETAPAS e WHERE e.bitrix_codigo = t.codigo_etapa COLLATE DATABASE_DEFAULT)`, [], newRequest());

  // Cambió de etapa en Bitrix24: se anota antes de actualizar.
  await run(
    `INSERT INTO dbo.CRM_MOVIMIENTOS (negociacion_id, tipo, detalle, etapa_antes, etapa_despues, usuario, nombre)
     SELECT n.id, 'ETAPA', N'De «' + a.nombre + N'» a «' + e.nombre + N'», en Bitrix24.', n.etapa_id, e.id, @usuario, N'Carga de Bitrix24'
     ${ORIGEN} JOIN dbo.CRM_NEGOCIACIONES n ON n.${columna} = t.numero JOIN dbo.CRM_ETAPAS a ON a.id = n.etapa_id
     WHERE n.editada = 0 AND n.etapa_id <> e.id`, usuario, newRequest(),
  );
  const actualizadas = await run(
    `UPDATE n SET embudo_id = e.embudo_id, etapa_id = e.id, ${COMPARADAS.map(c => `${c} = ${deTemporal(c)}`).join(', ')},
       etapa_desde = CASE WHEN n.etapa_id <> e.id OR t.exacta = 1 THEN t.desde ELSE n.etapa_desde END, etapa_desde_exacta = t.exacta,
       cerrada_en = CASE WHEN e.resultado = 'ABIERTA' THEN NULL WHEN t.exacta = 1 THEN t.cerrada_en ELSE ISNULL(n.cerrada_en, t.cerrada_en) END,
       version = n.version + 1, actualizado_por = @usuario, actualizado_en = SYSUTCDATETIME()
     OUTPUT INSERTED.id
     ${ORIGEN} JOIN dbo.CRM_NEGOCIACIONES n ON n.${columna} = t.numero
     WHERE n.editada = 0 AND (n.etapa_id <> e.id OR n.etapa_desde_exacta <> t.exacta OR EXISTS (
       SELECT ${COMPARADAS.map(deTemporal).join(', ')} EXCEPT SELECT ${COMPARADAS.map(c => `n.${c}`).join(', ')}))`,
    usuario, newRequest(),
  );
  const nuevas = await run(
    `INSERT INTO dbo.CRM_NEGOCIACIONES (embudo_id, etapa_id, ${COMPARADAS.join(', ')}, incluye_venta, incluye_cal, incluye_st, etapa_desde, etapa_desde_exacta, cerrada_en, ${columna}, creado_por, creado_en)
     OUTPUT INSERTED.id
     SELECT e.embudo_id, e.id, ${COMPARADAS.map(deTemporal).join(', ')}, t.incluye_venta, t.incluye_cal, t.incluye_st, t.desde, t.exacta,
       CASE WHEN e.resultado = 'ABIERTA' THEN NULL ELSE t.cerrada_en END, t.numero, @usuario, t.creada_en
     ${ORIGEN} WHERE NOT EXISTS (SELECT 1 FROM dbo.CRM_NEGOCIACIONES n WHERE n.${columna} = t.numero)`, usuario, newRequest(),
  );
  if (nuevas.length) {
    await run(
      `INSERT INTO dbo.CRM_MOVIMIENTOS (negociacion_id, tipo, detalle, etapa_despues, usuario, nombre)
       SELECT n.id, 'CREACION', N'Cargada desde Bitrix24 (${nombre} ' + CAST(n.${columna} AS NVARCHAR(12)) + N').', n.etapa_id, @usuario, N'Carga de Bitrix24'
       FROM dbo.CRM_NEGOCIACIONES n
       WHERE n.${columna} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.CRM_MOVIMIENTOS m WHERE m.negociacion_id = n.id AND m.tipo = 'CREACION')`,
      usuario, newRequest(),
    );
  }
  const [{ conservadas }] = await run(`SELECT COUNT(*) AS conservadas FROM dbo.CRM_NEGOCIACIONES n JOIN ${TEMPORAL} t ON t.numero = n.${columna} WHERE n.editada = 1`, [], newRequest());
  await run(`DROP TABLE ${TEMPORAL}`, [], newRequest());
  return { nuevas: nuevas.length, actualizadas: actualizadas.length, conservadas, sinEtapa };
};

const cargar = async (user) => {
  const resultado = await withTransaction(async (newRequest) => {
    const actor = await actorDe(user, newRequest());
    const fuente = await leerFuente(newRequest);
    const embudos = await cargarEmbudos(newRequest, fuente.embudos, actor);
    const partes = [
      await cargarFichas(newRequest, fuente.negociaciones, { columna: 'bitrix_id', nombre: 'negociación' }, actor),
      await cargarFichas(newRequest, fuente.prospectos, { columna: 'bitrix_prospecto_id', nombre: 'prospecto' }, actor),
    ];
    const fichas = Object.fromEntries(['nuevas', 'actualizadas', 'conservadas', 'sinEtapa'].map(clave => [clave, partes[0][clave] + partes[1][clave]]));
    const detalle = `Carga de Bitrix24 desde ${fuente.origen === 'Comercial' ? 'la copia de Comercial' : fuente.origen}: ${embudos} embudos nuevos, ${fichas.nuevas} fichas nuevas, ${fichas.actualizadas} actualizadas y ${fichas.conservadas} conservadas como están en DataMET+.`
      + (fichas.sinEtapa ? ` ${fichas.sinEtapa} quedaron fuera porque su etapa no está en la copia.` : '');
    await registrarConfiguracion(newRequest(), { accion: 'CARGA', detalle, despues: { embudos, ...fichas }, actor });
    return { embudos, ...fichas, detalle };
  });
  return { ...resultado, estado: await estado() };
};

module.exports = { cargar, estado };

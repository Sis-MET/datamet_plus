-- ========================================================================
-- MIGRACIÓN 040: CONSULTA DESDE EXCEL DE LOS PUNTOS DE LOS TERMOHIGRÓMETROS
-- ========================================================================
-- Igual que la 039 para las pesas, para los patrones que no son pesas: los
-- instrumentos de condiciones ambientales (termohigrómetros, barómetros,
-- termohigrobarómetros). El libro F-VMET-02-7.2 los lee en otra hoja, en
-- lugar de copiarlos de Access (EQTE).
--
-- VW_CAL_AMBIENTE_HISTORIAL : una fila por punto calibrado (temperatura,
--                             humedad o presión) y certificado no anulado,
--                             verificado o no, con la marca «vigente».
-- VW_CAL_AMBIENTE_VIGENTES  : los puntos del certificado vigente de cada
--                             instrumento activo, solo si otra persona ya
--                             los verificó contra el original (NB/ISO/IEC
--                             17025, 7.11.6).
--
-- «correccion» es la que usa el cálculo (se suma a la lectura). Si el
-- certificado daba el error de indicación (expresado_como = ERROR, migración
-- 024), «valor_certificado» lo muestra tal como está escrito: −corrección.
-- La temperatura de un punto de humedad es la de su calibración.
--
-- Concede SELECT sobre las dos vistas al rol CalibracionPatronesLectura
-- (migración 039). Solo lectura: no cambia tablas ni datos. Registra el
-- cambio en Control de cambios. Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.VW_CAL_AMBIENTE_HISTORIAL', 'V') IS NULL
  EXEC('CREATE VIEW dbo.VW_CAL_AMBIENTE_HISTORIAL AS SELECT 1 AS pendiente;');

EXEC(N'ALTER VIEW dbo.VW_CAL_AMBIENTE_HISTORIAL AS
SELECT
  c.equipo_id,
  eq.codigo,
  eq.instrumento,
  CAST(eq.activo AS bit) AS equipo_activo,
  pat.tipo,
  c.id AS certificado_id,
  NULLIF(LTRIM(RTRIM(REPLACE(c.certificado, NCHAR(160), N'' ''))), N'''') AS certificado,
  c.cert_fecha AS emitido,
  c.cert_fechaven AS vence,
  NULLIF(LTRIM(RTRIM(REPLACE(c.ente_calibrador, NCHAR(160), N'' ''))), N'''') AS ente_calibrador,
  CAST(CASE WHEN vig.id = c.id THEN 1 ELSE 0 END AS bit) AS vigente,
  CAST(CASE WHEN c.cert_fechaven < hoy.fecha THEN 1 ELSE 0 END AS bit) AS vencido,
  CAST(CASE WHEN c.revisado_por IS NULL THEN 0 ELSE 1 END AS bit) AS verificado,
  c.revisado_por AS verificado_por,
  CAST(DATEADD(hour, -4, c.revisado_en) AS datetime2(0)) AS verificado_en,
  t.transcrito_por,
  CAST(DATEADD(hour, -4, t.transcrito_en) AS datetime2(0)) AS transcrito_en,
  pt.id AS punto_id,
  pt.magnitud,
  CASE pt.magnitud WHEN ''T'' THEN N''Temperatura'' WHEN ''HR'' THEN N''Humedad relativa'' ELSE N''Presión'' END AS magnitud_nombre,
  CASE pt.magnitud WHEN ''T'' THEN N''°C'' WHEN ''HR'' THEN N''%HR'' ELSE N''hPa'' END AS unidad,
  pt.temperatura AS temperatura_c,
  pt.punto,
  pt.correccion,
  pt.expresado_como,
  CASE WHEN pt.expresado_como = ''ERROR'' THEN -pt.correccion ELSE pt.correccion END AS valor_certificado,
  pt.u,
  pt.k,
  CAST(pt.u / pt.k AS decimal(18, 9)) AS u_estandar,
  pt.documento,
  t.observaciones
FROM dbo.CAL_CERT_PUNTOS pt
JOIN dbo.CAL_CERTIFICADOS c ON c.id = pt.certificado_id AND c.anulado = 0
LEFT JOIN dbo.CAL_CERT_TRANSCRIPCION t ON t.certificado_id = c.id
LEFT JOIN dbo.CAL_PATRONES pat ON pat.equipo_id = c.equipo_id
CROSS JOIN (SELECT CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date) AS fecha) hoy
-- DATA_EQUIPOS_CAL no tiene clave primaria: una sola fila por equipo. Sus textos
-- traen espacios duros (NCHAR(160)) pegados desde Excel, que la app quita al leer.
OUTER APPLY (
  SELECT TOP 1
    LTRIM(RTRIM(REPLACE(e.cod_instrumento, NCHAR(160), N'' ''))) AS codigo,
    LTRIM(RTRIM(REPLACE(e.instrumento, NCHAR(160), N'' ''))) AS instrumento,
    LTRIM(RTRIM(REPLACE(e.certificado, NCHAR(160), N'' ''))) AS certificado,
    e.cert_fecha,
    CASE WHEN UPPER(LTRIM(RTRIM(ISNULL(e.estado, N''ACTIVO'')))) = N''ACTIVO'' THEN 1 ELSE 0 END AS activo
  FROM dbo.DATA_EQUIPOS_CAL e
  WHERE e.id = c.equipo_id
  ORDER BY e.cert_fecha DESC
) eq
-- El certificado vigente es el que DATA_EQUIPOS_CAL tiene en el equipo (como findVigente).
OUTER APPLY (
  SELECT TOP 1 c2.id
  FROM dbo.CAL_CERTIFICADOS c2
  WHERE c2.equipo_id = c.equipo_id AND c2.cert_fecha = eq.cert_fecha AND c2.anulado = 0
    AND ISNULL(c2.certificado, N'''') = ISNULL(eq.certificado, N'''')
  ORDER BY c2.id DESC
) vig;');

IF OBJECT_ID('dbo.VW_CAL_AMBIENTE_VIGENTES', 'V') IS NULL
  EXEC('CREATE VIEW dbo.VW_CAL_AMBIENTE_VIGENTES AS SELECT 1 AS pendiente;');

EXEC(N'ALTER VIEW dbo.VW_CAL_AMBIENTE_VIGENTES AS
SELECT
  equipo_id, codigo, instrumento, tipo,
  certificado_id, certificado, emitido, vence, ente_calibrador, vencido,
  verificado_por, verificado_en, transcrito_por, transcrito_en,
  punto_id, magnitud, magnitud_nombre, unidad, temperatura_c, punto,
  correccion, expresado_como, valor_certificado, u, k, u_estandar,
  documento, observaciones
FROM dbo.VW_CAL_AMBIENTE_HISTORIAL
WHERE vigente = 1 AND verificado = 1 AND equipo_activo = 1;');

-- ─── Lectura para el rol de la migración 039 ──────────────────────────────
IF DATABASE_PRINCIPAL_ID('CalibracionPatronesLectura') IS NULL
  EXEC('CREATE ROLE CalibracionPatronesLectura;');

EXEC('GRANT SELECT ON dbo.VW_CAL_AMBIENTE_VIGENTES TO CalibracionPatronesLectura;');
EXEC('GRANT SELECT ON dbo.VW_CAL_AMBIENTE_HISTORIAL TO CalibracionPatronesLectura;');

-- ─── Control de cambios (NB/ISO/IEC 17025, 7.11.2) ─────────────────────────
IF OBJECT_ID('dbo.APP_CAMBIOS', 'U') IS NOT NULL
BEGIN
  DECLARE @titulo NVARCHAR(150) = N'Calibración: consulta desde Excel de los puntos de los termohigrómetros';
  IF NOT EXISTS (SELECT 1 FROM dbo.APP_CAMBIOS WHERE titulo = @titulo)
  BEGIN
    DECLARE @anio CHAR(4) = CONVERT(char(4), YEAR(DATEADD(hour, -4, SYSUTCDATETIME())));
    DECLARE @ultimo INT;
    SELECT @ultimo = ISNULL(MAX(CAST(RIGHT(codigo, 3) AS INT)), 0)
    FROM dbo.APP_CAMBIOS WITH (UPDLOCK, HOLDLOCK)
    WHERE codigo LIKE 'CC-' + @anio + '-[0-9][0-9][0-9]';

    INSERT INTO dbo.APP_CAMBIOS
      (codigo, version, titulo, tipo, modulos, descripcion, impacto, referencias, fecha_cambio,
       estado, a_posteriori, registrado_por)
    VALUES (
      'CC-' + @anio + '-' + RIGHT('00' + CAST(@ultimo + 1 AS varchar(10)), 3), NULL, @titulo, 'BASE_DATOS', N'Calibración',
      N'El libro de Calibración (F-VMET-02-7.2) puede leer con Power Query, en otra hoja, los puntos que la ficha de cada instrumento de condiciones ambientales (termohigrómetro, barómetro, termohigrobarómetro) transcribe de su certificado, como ya lo hace con las pesas (migración 039). VW_CAL_AMBIENTE_VIGENTES da, por instrumento activo, cada punto de temperatura, humedad y presión de su certificado vigente solo si ya fue verificado contra el original: corrección (la que usa el cálculo), el valor como lo escribe el certificado (corrección o error), U, k, U/k y la temperatura de los puntos de humedad. VW_CAL_AMBIENTE_HISTORIAL da los de todos los certificados no anulados, verificados o no.',
      N'Solo lectura: dos vistas con SELECT para el rol CalibracionPatronesLectura (migración 039), sin acceso a las tablas. No cambia tablas, datos ni la aplicación (migración 040).',
      N'Migración 040; docs/calibracion-consulta-excel-pesas.md; tests/calibracion.ambiente.excel.test.js.',
      CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date), 'REGISTRADO', 0, N'migración 040'
    );

    INSERT INTO dbo.APP_CAMBIOS_HISTORIAL (cambio_id, accion, detalle, usuario)
    VALUES (SCOPE_IDENTITY(), 'REGISTRO', N'Registrado con la migración 040', N'migración 040');
  END;
END;

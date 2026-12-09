-- ========================================================================
-- MIGRACIÓN 039: CONSULTA DESDE EXCEL DE LOS VALORES DE LAS PESAS PATRÓN
-- ========================================================================
-- Calibración pidió leer desde su libro de Excel (F-VMET-02-7.2, Power Query
-- sobre SQL DataMET) lo que la ficha de cada juego de pesas transcribe de su
-- certificado: corrección, U y k de cada pieza. Reemplaza la hoja
-- EQUI_VIGENTE que el libro copia de Access.
--
-- VW_CAL_PESAS_HISTORIAL : una fila por pieza y certificado no anulado con
--                          valores transcritos, verificados o no, con la
--                          marca «vigente» del certificado actual del equipo.
-- VW_CAL_PESAS_VIGENTES  : las piezas activas de los juegos activos con los
--                          valores de su certificado vigente, solo si otra
--                          persona ya los verificó contra el original
--                          (NB/ISO/IEC 17025, 7.11.6): lo que el libro puede
--                          usar en un cálculo.
--
-- Agrega lo que el libro calcula a mano: masa convencional, U con k = 2,
-- u estándar (U/k, sin suponer k = 2), el emp de la clase del juego (OIML
-- R111, Tabla 1; la misma tabla que calibration.patrones.js, comprobada por
-- tests/calibracion.pesas.excel.test.js), las condiciones 5.2 y 5.3 y si la
-- pieza es apta con el criterio de aptitud del método vigente, como la ficha
-- (R111: 5.2 y 5.3; SUMA_EMP: solo la 5.3).
-- Las fechas y horas van en hora de Bolivia (UTC−4).
--
-- CalibracionPatronesLectura: rol con SELECT sobre las dos vistas y nada más
-- (no lee las tablas: la vista es de dbo y encadena la propiedad). Sistemas
-- agrega a él el usuario con el que se conecta el libro; ver
-- docs/calibracion-consulta-excel-pesas.md.
--
-- Solo lectura: no cambia tablas ni datos. Registra el cambio en Control de
-- cambios. Es idempotente: vuelve a escribir las vistas sin perder permisos.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.VW_CAL_PESAS_HISTORIAL', 'V') IS NULL
  EXEC('CREATE VIEW dbo.VW_CAL_PESAS_HISTORIAL AS SELECT 1 AS pendiente;');

EXEC(N'ALTER VIEW dbo.VW_CAL_PESAS_HISTORIAL AS
SELECT
  c.equipo_id,
  eq.codigo,
  eq.instrumento,
  CAST(eq.activo AS bit) AS equipo_activo,
  pat.clase,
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
  p.id AS pieza_id,
  nom.texto + CASE WHEN p.identificacion = N'''' THEN N'''' ELSE N'' '' + p.identificacion END AS pieza,
  p.nominal_mg,
  CAST(p.nominal_mg / 1000 AS decimal(18, 9)) AS nominal_g,
  p.identificacion,
  p.activa AS pieza_activa,
  v.documento,
  v.correccion_mg,
  v.u_mg,
  v.k,
  CAST(v.u_mg / v.k AS decimal(18, 9)) AS u_estandar_mg,
  CAST(2 * v.u_mg / v.k AS decimal(18, 9)) AS u_k2_mg,
  p.nominal_mg + v.correccion_mg AS masa_convencional_mg,
  emp.emp_mg,
  CAST(apt.c52 AS bit) AS cumple_5_2,
  CAST(apt.c53 AS bit) AS cumple_5_3,
  crit.aptitud AS criterio_aptitud,
  CAST(CASE
    WHEN apt.c53 IS NULL THEN NULL
    WHEN crit.aptitud = ''SUMA_EMP'' THEN apt.c53
    WHEN apt.c52 = 1 AND apt.c53 = 1 THEN 1 ELSE 0
  END AS bit) AS apta,
  p.material,
  p.densidad AS densidad_kg_m3,
  p.densidad_u AS densidad_u_kg_m3,
  p.densidad_k,
  p.densidad_origen,
  t.temperatura AS cal_temperatura_c,
  t.temperatura_u AS cal_temperatura_u_c,
  t.humedad AS cal_humedad_pct,
  t.humedad_u AS cal_humedad_u_pct,
  t.presion AS cal_presion_hpa,
  t.presion_u AS cal_presion_u_hpa,
  t.condiciones_k AS cal_condiciones_k,
  t.observaciones
FROM dbo.CAL_CERT_VALORES v
JOIN dbo.CAL_CERTIFICADOS c ON c.id = v.certificado_id AND c.anulado = 0
JOIN dbo.CAL_PATRON_PIEZAS p ON p.id = v.pieza_id
LEFT JOIN dbo.CAL_CERT_TRANSCRIPCION t ON t.certificado_id = c.id
LEFT JOIN dbo.CAL_PATRONES pat ON pat.equipo_id = c.equipo_id
CROSS JOIN (SELECT CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date) AS fecha) hoy
-- Criterio de aptitud de las pesas del método vigente (como configuracionVigente; R111 si no lo dice).
CROSS JOIN (
  SELECT ISNULL((
    SELECT TOP 1 JSON_VALUE(m.contenido, ''$.parametros.pesas.aptitud'')
    FROM dbo.CAL_METODO_VERSIONES m WHERE m.estado = ''VIGENTE''
  ), ''R111'') AS aptitud
) crit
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
) vig
-- «500 mg», «1 g», «20 kg», como la ficha.
OUTER APPLY (
  SELECT CASE
    WHEN p.nominal_mg >= 1000000 THEN FORMAT(p.nominal_mg / 1000000, N''0.######'', N''es-ES'') + N'' kg''
    WHEN p.nominal_mg >= 1000 THEN FORMAT(p.nominal_mg / 1000, N''0.######'', N''es-ES'') + N'' g''
    ELSE FORMAT(p.nominal_mg, N''0.######'', N''es-ES'') + N'' mg''
  END AS texto
) nom
-- OIML R111-1, Tabla 1: emp (± mg) por valor nominal (mg) y clase. NULL: la clase no tiene ese valor.
OUTER APPLY (
  SELECT CAST(CASE pat.clase
      WHEN ''E1'' THEN r.e1 WHEN ''E2'' THEN r.e2 WHEN ''F1'' THEN r.f1 WHEN ''F2'' THEN r.f2
      WHEN ''M1'' THEN r.m1 WHEN ''M1-2'' THEN r.m1_2 WHEN ''M2'' THEN r.m2 WHEN ''M2-3'' THEN r.m2_3
      WHEN ''M3'' THEN r.m3
    END AS decimal(18, 6)) AS emp_mg
  FROM (VALUES
    -- emp-r111:inicio
    (5000000000, NULL, NULL, 25000, 80000, 250000, 500000, 800000, 1600000, 2500000),
    (2000000000, NULL, NULL, 10000, 30000, 100000, 200000, 300000, 600000, 1000000),
    (1000000000, NULL, 1600, 5000, 16000, 50000, 100000, 160000, 300000, 500000),
    (500000000, NULL, 800, 2500, 8000, 25000, 50000, 80000, 160000, 250000),
    (200000000, NULL, 300, 1000, 3000, 10000, 20000, 30000, 60000, 100000),
    (100000000, NULL, 160, 500, 1600, 5000, 10000, 16000, 30000, 50000),
    (50000000, 25, 80, 250, 800, 2500, 5000, 8000, 16000, 25000),
    (20000000, 10, 30, 100, 300, 1000, NULL, 3000, NULL, 10000),
    (10000000, 5, 16, 50, 160, 500, NULL, 1600, NULL, 5000),
    (5000000, 2.5, 8, 25, 80, 250, NULL, 800, NULL, 2500),
    (2000000, 1, 3, 10, 30, 100, NULL, 300, NULL, 1000),
    (1000000, 0.5, 1.6, 5, 16, 50, NULL, 160, NULL, 500),
    (500000, 0.25, 0.8, 2.5, 8, 25, NULL, 80, NULL, 250),
    (200000, 0.1, 0.3, 1, 3, 10, NULL, 30, NULL, 100),
    (100000, 0.05, 0.16, 0.5, 1.6, 5, NULL, 16, NULL, 50),
    (50000, 0.03, 0.1, 0.3, 1, 3, NULL, 10, NULL, 30),
    (20000, 0.025, 0.08, 0.25, 0.8, 2.5, NULL, 8, NULL, 25),
    (10000, 0.02, 0.06, 0.2, 0.6, 2, NULL, 6, NULL, 20),
    (5000, 0.016, 0.05, 0.16, 0.5, 1.6, NULL, 5, NULL, 16),
    (2000, 0.012, 0.04, 0.12, 0.4, 1.2, NULL, 4, NULL, 12),
    (1000, 0.01, 0.03, 0.1, 0.3, 1, NULL, 3, NULL, 10),
    (500, 0.008, 0.025, 0.08, 0.25, 0.8, NULL, 2.5, NULL, NULL),
    (200, 0.006, 0.02, 0.06, 0.2, 0.6, NULL, 2, NULL, NULL),
    (100, 0.005, 0.016, 0.05, 0.16, 0.5, NULL, 1.6, NULL, NULL),
    (50, 0.004, 0.012, 0.04, 0.12, 0.4, NULL, NULL, NULL, NULL),
    (20, 0.003, 0.01, 0.03, 0.1, 0.3, NULL, NULL, NULL, NULL),
    (10, 0.003, 0.008, 0.025, 0.08, 0.25, NULL, NULL, NULL, NULL),
    (5, 0.003, 0.006, 0.02, 0.06, 0.2, NULL, NULL, NULL, NULL),
    (2, 0.003, 0.006, 0.02, 0.06, 0.2, NULL, NULL, NULL, NULL),
    (1, 0.003, 0.006, 0.02, 0.06, 0.2, NULL, NULL, NULL, NULL)
    -- emp-r111:fin
  ) AS r (nominal_mg, e1, e2, f1, f2, m1, m1_2, m2, m2_3, m3)
  WHERE r.nominal_mg = p.nominal_mg
) emp
-- 5.2: U (k = 2) <= emp/3, es decir 6·U <= emp·k. 5.3: |corrección| <= emp − U (k = 2),
-- es decir |corrección|·k + 2·U <= emp·k. Sin dividir: decimal exacto.
CROSS APPLY (
  SELECT
    CASE WHEN emp.emp_mg IS NULL THEN NULL WHEN 6 * v.u_mg <= emp.emp_mg * v.k THEN 1 ELSE 0 END AS c52,
    CASE WHEN emp.emp_mg IS NULL THEN NULL WHEN ABS(v.correccion_mg) * v.k + 2 * v.u_mg <= emp.emp_mg * v.k THEN 1 ELSE 0 END AS c53
) apt;');

IF OBJECT_ID('dbo.VW_CAL_PESAS_VIGENTES', 'V') IS NULL
  EXEC('CREATE VIEW dbo.VW_CAL_PESAS_VIGENTES AS SELECT 1 AS pendiente;');

EXEC(N'ALTER VIEW dbo.VW_CAL_PESAS_VIGENTES AS
SELECT
  equipo_id, codigo, instrumento, clase,
  certificado_id, certificado, emitido, vence, ente_calibrador, vencido,
  verificado_por, verificado_en, transcrito_por, transcrito_en,
  pieza_id, pieza, nominal_mg, nominal_g, identificacion,
  documento, correccion_mg, u_mg, k, u_estandar_mg, u_k2_mg, masa_convencional_mg,
  emp_mg, cumple_5_2, cumple_5_3, criterio_aptitud, apta,
  material, densidad_kg_m3, densidad_u_kg_m3, densidad_k, densidad_origen,
  cal_temperatura_c, cal_temperatura_u_c, cal_humedad_pct, cal_humedad_u_pct,
  cal_presion_hpa, cal_presion_u_hpa, cal_condiciones_k, observaciones
FROM dbo.VW_CAL_PESAS_HISTORIAL
WHERE vigente = 1 AND verificado = 1 AND equipo_activo = 1 AND pieza_activa = 1;');

-- ─── Rol de solo lectura ───────────────────────────────────────────────────
IF DATABASE_PRINCIPAL_ID('CalibracionPatronesLectura') IS NULL
  EXEC('CREATE ROLE CalibracionPatronesLectura;');

EXEC('GRANT SELECT ON dbo.VW_CAL_PESAS_VIGENTES TO CalibracionPatronesLectura;');
EXEC('GRANT SELECT ON dbo.VW_CAL_PESAS_HISTORIAL TO CalibracionPatronesLectura;');

-- ─── Control de cambios (NB/ISO/IEC 17025, 7.11.2) ─────────────────────────
IF OBJECT_ID('dbo.APP_CAMBIOS', 'U') IS NOT NULL
BEGIN
  DECLARE @titulo NVARCHAR(150) = N'Calibración: consulta desde Excel de los valores de las pesas patrón';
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
      N'El libro de Calibración (F-VMET-02-7.2) puede leer con Power Query los valores que la ficha de cada juego de pesas transcribe de su certificado, en lugar de copiarlos de Access (EQUI_VIGENTE). VW_CAL_PESAS_VIGENTES da, por pieza activa de cada juego activo, la corrección, la U y el k de su certificado vigente solo si ya fueron verificados contra el original, con la masa convencional, la u estándar (U/k), el emp de la clase del juego (OIML R111, Tabla 1), las condiciones 5.2 y 5.3, si es apta con el criterio del método vigente (como la ficha), la densidad y las condiciones de calibración del juego. VW_CAL_PESAS_HISTORIAL da los de todos los certificados no anulados, verificados o no.',
      N'Solo lectura: dos vistas y el rol CalibracionPatronesLectura, con SELECT sobre ellas y sin acceso a las tablas. No cambia tablas, datos ni la aplicación. Sistemas decide qué usuario de SQL Server entra al rol (migración 039).',
      N'Migración 039; docs/calibracion-consulta-excel-pesas.md; tests/calibracion.pesas.excel.test.js.',
      CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date), 'REGISTRADO', 0, N'migración 039'
    );

    INSERT INTO dbo.APP_CAMBIOS_HISTORIAL (cambio_id, accion, detalle, usuario)
    VALUES (SCOPE_IDENTITY(), 'REGISTRO', N'Registrado con la migración 039', N'migración 039');
  END;
END;

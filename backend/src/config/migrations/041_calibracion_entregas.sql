-- ========================================================================
-- MIGRACIÓN 041: ENTREGA AL CLIENTE DE LOS CERTIFICADOS DE CALIBRACIÓN
-- ========================================================================
-- Último paso del seguimiento de cada certificado (Registro y emisión):
-- pendiente → en revisión (o devuelto) → aprobado → emitido → entregado.
--
-- La entrega es de una emisión firmada (CAL_EMISIONES en EMITIDO o, después,
-- REEMPLAZADO): cuándo y cómo llegó al cliente (correo, impreso, otro), a
-- quién y quién lo registró. Una reemisión (02, 03…) se entrega aparte: la
-- emisión nueva empieza sin entrega.
--
-- Corregir una entrega exige motivo y queda en el historial del registro con
-- el valor anterior y el nuevo (NB/ISO/IEC 17025, 7.5.2 y 8.4). Nada se borra.
--
-- Sin esta migración la aplicación funciona igual: el paso «Entregado» no se
-- muestra y no se puede registrar. Es idempotente.
-- ========================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF COL_LENGTH('dbo.CAL_EMISIONES', 'entrega_fecha') IS NULL
  ALTER TABLE dbo.CAL_EMISIONES ADD
    entrega_fecha    DATE           NULL,
    -- CORREO, IMPRESO u OTRO.
    entrega_medio    VARCHAR(10)    NULL,
    -- A quién o a qué dirección se entregó.
    entrega_destino  NVARCHAR(200)  NULL,
    entrega_obs      NVARCHAR(300)  NULL,
    entregado_por    NVARCHAR(50)   NULL,
    entregado_nombre NVARCHAR(120)  NULL,
    entregado_en     DATETIME2      NULL;

-- Solo se entrega una emisión firmada, con fecha, medio y quién lo registró.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_CAL_EMISIONES_ENTREGA')
  EXEC(N'ALTER TABLE dbo.CAL_EMISIONES ADD CONSTRAINT CK_CAL_EMISIONES_ENTREGA CHECK (
    entrega_fecha IS NULL
    OR (estado IN (''EMITIDO'', ''REEMPLAZADO'') AND entrega_medio IN (''CORREO'', ''IMPRESO'', ''OTRO'')
        AND entregado_por IS NOT NULL AND entregado_en IS NOT NULL AND entrega_fecha >= firma_fecha)
  )');

-- Acción nueva del historial del registro.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_CAL_REGISTROS_HISTORIAL_ACCION')
  ALTER TABLE dbo.CAL_REGISTROS_HISTORIAL DROP CONSTRAINT CK_CAL_REGISTROS_HISTORIAL_ACCION;
ALTER TABLE dbo.CAL_REGISTROS_HISTORIAL ADD CONSTRAINT CK_CAL_REGISTROS_HISTORIAL_ACCION CHECK (accion IN (
  'CREACION', 'EDICION', 'ENVIO', 'RETIRO', 'APROBACION', 'OBSERVACION', 'REAPERTURA',
  'AUTORIZACION', 'ANULACION', 'EMISION', 'REVISION', 'ENTREGA'
));

-- ─── Control de cambios (NB/ISO/IEC 17025, 7.11.2) ─────────────────────────
IF OBJECT_ID('dbo.APP_CAMBIOS', 'U') IS NOT NULL
BEGIN
  DECLARE @titulo NVARCHAR(150) = N'Calibración: seguimiento de los certificados y entrega al cliente';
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
      'CC-' + @anio + '-' + RIGHT('00' + CAST(@ultimo + 1 AS varchar(10)), 3), NULL, @titulo, 'MEJORA', N'Calibración',
      N'Registro y emisión muestra cuántos certificados hay en cada etapa (pendiente, en revisión, devuelto, aprobado, emitido, entregado), en total, por SECA y por balanza. El personal de Calibración registra la entrega al cliente de cada emisión firmada (fecha, medio y destinatario), también de varios certificados de un SECA a la vez. Los resultados de un registro aprobado o emitido se muestran tal como se aprobaron: un certificado nuevo de un patrón no los cambia.',
      N'Agrega a CAL_EMISIONES las columnas de la entrega y la acción ENTREGA al historial de los registros (migración 041). Corregir una entrega exige motivo y deja el valor anterior y el nuevo (7.5.2). No cambia datos existentes.',
      N'Migración 041; calibration.entregas.js; calibration.servicios.js; calibration.registros.js; tests/calibration.seguimiento.test.js.',
      CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date), 'REGISTRADO', 0, N'migración 041'
    );

    INSERT INTO dbo.APP_CAMBIOS_HISTORIAL (cambio_id, accion, detalle, usuario)
    VALUES (SCOPE_IDENTITY(), 'REGISTRO', N'Registrado con la migración 041', N'migración 041');
  END;
END;

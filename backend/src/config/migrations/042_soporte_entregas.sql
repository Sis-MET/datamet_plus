-- ========================================================================
-- MIGRACIÓN 042: ENTREGA AL CLIENTE DE LOS INFORMES DE SOPORTE TÉCNICO
-- ========================================================================
-- Último paso del seguimiento de cada informe, igual que en Calibración:
-- pendiente → en revisión (validación) o devuelto → aprobado → emitido →
-- entregado.
--
-- La entrega es de la revisión emitida vigente (ST_INFORMES.revision):
-- cuándo y cómo llegó al cliente (correo, impreso, otro), a quién y quién lo
-- registró. `entrega_revision` dice qué revisión se entregó: al reemitir el
-- informe (Rev. 1, 2…) la revisión nueva queda sin entregar hasta que se
-- registre su entrega. Las entregas anteriores quedan en el historial.
--
-- Corregir una entrega exige motivo y queda en ST_INFORMES_HISTORIAL con el
-- valor anterior y el nuevo. Nada se borra.
--
-- Sin esta migración la aplicación funciona igual: el paso «Entregado» no se
-- muestra y no se puede registrar. Es idempotente.
-- ========================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF COL_LENGTH('dbo.ST_INFORMES', 'entrega_revision') IS NULL
  ALTER TABLE dbo.ST_INFORMES ADD
    -- Revisión que recibió el cliente.
    entrega_revision INT            NULL,
    entrega_fecha    DATE           NULL,
    -- CORREO, IMPRESO u OTRO.
    entrega_medio    VARCHAR(10)    NULL,
    -- A quién o a qué dirección se entregó.
    entrega_destino  NVARCHAR(200)  NULL,
    entrega_obs      NVARCHAR(300)  NULL,
    entregado_por    NVARCHAR(50)   NULL,
    entregado_nombre NVARCHAR(120)  NULL,
    entregado_en     DATETIME2      NULL;

-- Solo se entrega un informe emitido (también con una revisión abierta),
-- con fecha, medio y quién lo registró.
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_ST_INFORMES_ENTREGA')
  EXEC(N'ALTER TABLE dbo.ST_INFORMES ADD CONSTRAINT CK_ST_INFORMES_ENTREGA CHECK (
    entrega_revision IS NULL
    OR (estado IN (''EMITIDO'', ''EN_REVISION'') AND entrega_revision <= revision AND entrega_fecha IS NOT NULL
        AND entrega_medio IN (''CORREO'', ''IMPRESO'', ''OTRO'') AND entregado_por IS NOT NULL AND entregado_en IS NOT NULL)
  )');

-- Acción nueva del historial del informe.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_ST_INFORMES_HISTORIAL_ACCION')
  ALTER TABLE dbo.ST_INFORMES_HISTORIAL DROP CONSTRAINT CK_ST_INFORMES_HISTORIAL_ACCION;
ALTER TABLE dbo.ST_INFORMES_HISTORIAL ADD CONSTRAINT CK_ST_INFORMES_HISTORIAL_ACCION CHECK (accion IN (
  'EDICION', 'CORRECCION', 'EMISION', 'FOTO_AGREGADA', 'FOTO_EDITADA', 'FOTO_QUITADA', 'FOTOS_ORDEN',
  'REVISION_ABIERTA', 'REEMISION', 'REVISION_CANCELADA',
  'VALIDACION_ENVIADA', 'VALIDACION_APROBADA', 'VALIDACION_OBSERVADA', 'VALIDACION_RETIRADA',
  'OTST_CAMBIADA', 'ENTREGA'
));

-- ─── Control de cambios (NB/ISO/IEC 17025, 7.11.2) ─────────────────────────
IF OBJECT_ID('dbo.APP_CAMBIOS', 'U') IS NOT NULL
BEGIN
  DECLARE @titulo NVARCHAR(150) = N'Soporte técnico: seguimiento de los informes y entrega al cliente';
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
      'CC-' + @anio + '-' + RIGHT('00' + CAST(@ultimo + 1 AS varchar(10)), 3), NULL, @titulo, 'MEJORA', N'Soporte técnico',
      N'La lista de informes muestra cuántos hay en cada etapa (pendiente, en revisión, devuelto, aprobado, emitido, entregado), en total, por OTST o por técnico y por informe. El área registra la entrega al cliente de la revisión emitida (fecha, medio y destinatario), también de varios informes de una OTST a la vez.',
      N'Agrega a ST_INFORMES las columnas de la entrega y la acción ENTREGA al historial de los informes (migración 042). Corregir una entrega exige motivo y deja el valor anterior y el nuevo. No cambia datos existentes.',
      N'Migración 042; soporte.entregas.js; soporte.lista.js; soporte.detalle.js; tests/soporte.seguimiento.test.js.',
      CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date), 'REGISTRADO', 0, N'migración 042'
    );

    INSERT INTO dbo.APP_CAMBIOS_HISTORIAL (cambio_id, accion, detalle, usuario)
    VALUES (SCOPE_IDENTITY(), 'REGISTRO', N'Registrado con la migración 042', N'migración 042');
  END;
END;

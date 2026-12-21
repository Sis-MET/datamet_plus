-- ========================================================================
-- MIGRACIÓN 043: CONFIGURACIÓN DEL FORMATO NUEVO DEL INFORME DE SOPORTE
-- ========================================================================
-- Fase B de docs/soporte-propuesta-informe.md. El jefe de Soporte Técnico
-- ajusta en Configuración:
--   - la tolerancia de referencia con que se evalúan las pruebas (la de uso
--     o la de verificación inicial de OIML R 76-1, y el factor en servicio);
--   - las listas del formulario: estados de entrega, componentes, fallas,
--     causas probables y tipos de ajuste;
--   - qué módulos usa cada tipo de informe (falla, ajustes, repuestos,
--     precintos y recomendaciones).
--
-- ST_FORMATO_AJUSTES    una sola fila. `contenido` NULL: rigen los valores
--                       por defecto de soporte.formato.js. `version` sube con
--                       cada cambio y evita pisar lo que guardó otra persona.
-- ST_FORMATO_HISTORIAL  cada cambio con la configuración anterior y la nueva,
--                       quién y cuándo. Nada se borra.
--
-- Los campos que el área completa en cada informe (clase, estados, falla,
-- ajustes, repuestos, recomendaciones, precintos y quién recibió) se guardan
-- en ST_INFORMES.datos como las correcciones: no necesitan columnas nuevas.
--
-- Sin esta migración la aplicación funciona igual con los valores por
-- defecto; solo no se pueden cambiar. Es idempotente.
-- ========================================================================

SET NOCOUNT ON;
SET XACT_ABORT ON;

IF OBJECT_ID('dbo.ST_FORMATO_AJUSTES', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.ST_FORMATO_AJUSTES (
    id                 INT            NOT NULL CONSTRAINT PK_ST_FORMATO_AJUSTES PRIMARY KEY,
    version            INT            NOT NULL CONSTRAINT DF_ST_FORMATO_AJUSTES_VERSION DEFAULT 1,
    -- Tolerancias, listas y módulos (JSON). NULL: los valores por defecto.
    contenido          NVARCHAR(MAX)  NULL,
    actualizado_por    NVARCHAR(50)   NULL,
    actualizado_nombre NVARCHAR(120)  NULL,
    actualizado_en     DATETIME2      NULL,
    CONSTRAINT CK_ST_FORMATO_AJUSTES_UNICA CHECK (id = 1),
    CONSTRAINT CK_ST_FORMATO_AJUSTES_JSON CHECK (contenido IS NULL OR ISJSON(contenido) = 1)
  );
END;

IF NOT EXISTS (SELECT 1 FROM dbo.ST_FORMATO_AJUSTES WHERE id = 1)
  INSERT INTO dbo.ST_FORMATO_AJUSTES (id, version) VALUES (1, 1);

IF OBJECT_ID('dbo.ST_FORMATO_HISTORIAL', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.ST_FORMATO_HISTORIAL (
    id       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_ST_FORMATO_HISTORIAL PRIMARY KEY,
    version  INT            NOT NULL,
    anterior NVARCHAR(MAX)  NOT NULL,
    nuevo    NVARCHAR(MAX)  NOT NULL,
    usuario  NVARCHAR(50)   NOT NULL,
    nombre   NVARCHAR(120)  NULL,
    fecha    DATETIME2      NOT NULL CONSTRAINT DF_ST_FORMATO_HISTORIAL_FECHA DEFAULT SYSUTCDATETIME()
  );
END;

-- ─── Control de cambios (NB/ISO/IEC 17025, 7.11.2) ─────────────────────────
IF OBJECT_ID('dbo.APP_CAMBIOS', 'U') IS NOT NULL
BEGIN
  DECLARE @titulo NVARCHAR(150) = N'Soporte técnico: formato nuevo del informe en prueba (fases A y B)';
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
      N'La vista previa del informe ofrece un formato nuevo, en prueba: hoja de resultado con el resumen de pruebas antes y después evaluado contra una tolerancia de referencia (OIML R 76-1 según la clase), estados al recibir y al entregar, clasificación de la falla, ajustes, repuestos, recomendaciones con prioridad, precintos y firmas de quien elaboró, revisó y recibió. El jefe de área configura la tolerancia, las listas y los módulos de cada tipo de informe.',
      N'Crea ST_FORMATO_AJUSTES y ST_FORMATO_HISTORIAL (migración 043). Los datos nuevos de cada informe van en ST_INFORMES.datos con su historial. El informe se sigue emitiendo e imprimiendo con el formato actual. No cambia datos existentes.',
      N'docs/soporte-propuesta-informe.md; migración 043; soporte.formato.js; soporte.propios.js.',
      CAST(DATEADD(hour, -4, SYSUTCDATETIME()) AS date), 'REGISTRADO', 0, N'migración 043'
    );

    INSERT INTO dbo.APP_CAMBIOS_HISTORIAL (cambio_id, accion, detalle, usuario)
    VALUES (SCOPE_IDENTITY(), 'REGISTRO', N'Registrado con la migración 043', N'migración 043');
  END;
END;

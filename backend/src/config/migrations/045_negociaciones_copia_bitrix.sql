-- ========================================================================
-- MIGRACIÓN 045: NEGOCIACIONES — COPIA COMPLETA DE BITRIX24
-- ========================================================================
-- Guarda cada registro del CRM de Bitrix24 tal como está allá, con todos sus
-- campos, para que nada se pierda cuando la cuenta deje de conectarse. La
-- copia de Comercial (COM_BITRIX_*) no cambia: tiene solo lo que usan las
-- facturas, desde 2025.
--
-- CRM_BITRIX_REGISTROS  una fila por registro (negociación, prospecto, empresa,
--                       contacto, actividad, cambio de etapa, comentario…). `datos`
--                       es el JSON que entregó Bitrix24. `padre` dice de qué
--                       ficha es una actividad, un comentario o un cambio de etapa.
-- CRM_BITRIX_COPIAS     cada copia: cuándo, qué trajo, cuántos registros
--                       dice tener Bitrix24 y cuántos hay aquí.
--
-- CRM_NEGOCIACIONES     bitrix_prospecto_id: prospecto (lead) de Bitrix24 del que
--                       se cargó. Los números de prospectos y de
--                       negociaciones se repiten, por eso van aparte.
-- CRM_EMBUDOS           de_prospectos: el embudo donde entran los prospectos.
--
-- Solo lee Bitrix24. Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.CRM_BITRIX_REGISTROS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_BITRIX_REGISTROS (
    entidad     VARCHAR(20)    NOT NULL,
    bitrix_id   INT            NOT NULL,
    padre       VARCHAR(20)    NULL,
    padre_id    INT            NULL,
    -- Cuándo ocurrió o se creó, según Bitrix24 (UTC).
    fecha       DATETIME2(0)   NULL,
    datos       NVARCHAR(MAX)  NOT NULL,
    copiado_en  DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_BITRIX_REGISTROS_EN DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_CRM_BITRIX_REGISTROS PRIMARY KEY (entidad, bitrix_id)
  );
  CREATE INDEX IX_CRM_BITRIX_REGISTROS_PADRE ON dbo.CRM_BITRIX_REGISTROS (padre, padre_id, entidad) INCLUDE (fecha);
END;

IF OBJECT_ID('dbo.CRM_BITRIX_COPIAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_BITRIX_COPIAS (
    id       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_BITRIX_COPIAS PRIMARY KEY,
    tipo     VARCHAR(10)    NOT NULL CONSTRAINT CK_CRM_BITRIX_COPIAS_TIPO CHECK (tipo IN ('COMPLETA', 'CAMBIOS')),
    desde    DATETIME2(0)   NULL,
    inicio   DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_BITRIX_COPIAS_INICIO DEFAULT SYSUTCDATETIME(),
    fin      DATETIME2(0)   NULL,
    estado   VARCHAR(10)    NOT NULL CONSTRAINT CK_CRM_BITRIX_COPIAS_ESTADO CHECK (estado IN ('EN_CURSO', 'OK', 'ERROR')),
    -- JSON por entidad: { "DEAL": { "leidos": 6409, "enBitrix": 6409, "enCopia": 6409 } }.
    detalle  NVARCHAR(MAX)  NULL,
    error    NVARCHAR(1000) NULL,
    por      NVARCHAR(50)   NOT NULL
  );
END;

IF COL_LENGTH('dbo.CRM_EMBUDOS', 'de_prospectos') IS NULL
  ALTER TABLE dbo.CRM_EMBUDOS ADD de_prospectos BIT NOT NULL CONSTRAINT DF_CRM_EMBUDOS_PROSPECTOS DEFAULT 0;

IF COL_LENGTH('dbo.CRM_NEGOCIACIONES', 'bitrix_prospecto_id') IS NULL
  ALTER TABLE dbo.CRM_NEGOCIACIONES ADD bitrix_prospecto_id INT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_NEGOCIACIONES_BITRIX_PROSPECTO')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_NEGOCIACIONES_BITRIX_PROSPECTO ON dbo.CRM_NEGOCIACIONES (bitrix_prospecto_id) WHERE bitrix_prospecto_id IS NOT NULL');

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_EMBUDOS_PROSPECTOS')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_EMBUDOS_PROSPECTOS ON dbo.CRM_EMBUDOS (de_prospectos) WHERE de_prospectos = 1');

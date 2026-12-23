-- ========================================================================
-- MIGRACIÓN 046: ALERTAS ENTRE MÓDULOS (PRIMERA ENTREGA: NEGOCIACIONES)
-- ========================================================================
-- Un movimiento (CRM_MOVIMIENTOS) o una situación (una negociación detenida)
-- genera alertas según reglas que se configuran en pantalla.
--
-- APP_ALERTAS_REGLAS     qué evento, en qué embudo o etapa, a quién y de qué
--                        clase: HACER queda en la bandeja hasta resolverla;
--                        SABER se da por vista al abrirla.
-- APP_ALERTAS            una fila por alerta y persona. `clave` impide que lo
--                        mismo avise dos veces a la misma persona.
-- APP_ALERTAS_CURSOR     hasta qué movimiento ya se revisó.
--
-- CRM_NEGOCIACIONES      etapa_desde_exacta: 1 si la fecha de entrada a la
--                        etapa es la real; 0 si se dedujo de la última
--                        modificación en Bitrix24.
-- Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF COL_LENGTH('dbo.CRM_NEGOCIACIONES', 'etapa_desde_exacta') IS NULL
  ALTER TABLE dbo.CRM_NEGOCIACIONES ADD etapa_desde_exacta BIT NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_EXACTA DEFAULT 1;

-- Lo cargado antes de esta migración vino de la copia de Comercial.
EXEC(N'UPDATE dbo.CRM_NEGOCIACIONES SET etapa_desde_exacta = 0 WHERE bitrix_id IS NOT NULL AND editada = 0');

IF OBJECT_ID('dbo.APP_ALERTAS_REGLAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.APP_ALERTAS_REGLAS (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_APP_ALERTAS_REGLAS PRIMARY KEY,
    nombre          NVARCHAR(120)  NOT NULL,
    evento          VARCHAR(20)    NOT NULL CONSTRAINT CK_APP_ALERTAS_REGLAS_EVENTO CHECK (evento IN ('NUEVA', 'ETAPA', 'ASIGNADA', 'DETENIDA', 'FECHA')),
    -- NULL: cualquier embudo o etapa.
    embudo_id       INT            NULL CONSTRAINT FK_APP_ALERTAS_REGLAS_EMBUDO REFERENCES dbo.CRM_EMBUDOS (id),
    etapa_id        INT            NULL CONSTRAINT FK_APP_ALERTAS_REGLAS_ETAPA REFERENCES dbo.CRM_ETAPAS (id),
    -- Solo para FECHA: días antes de la fecha prevista.
    dias            INT            NULL CONSTRAINT CK_APP_ALERTAS_REGLAS_DIAS CHECK (dias BETWEEN 0 AND 90),
    -- JSON: [{ "tipo": "RESPONSABLE" }, { "tipo": "PERSONA", "usuarioId": 3 }, { "tipo": "GRUPO", "area": "calibracion", "cargo": "jefe de area" }].
    destinatarios   NVARCHAR(2000) NOT NULL,
    clase           VARCHAR(6)     NOT NULL CONSTRAINT CK_APP_ALERTAS_REGLAS_CLASE CHECK (clase IN ('HACER', 'SABER')),
    activo          BIT            NOT NULL CONSTRAINT DF_APP_ALERTAS_REGLAS_ACTIVO DEFAULT 1,
    version         INT            NOT NULL CONSTRAINT DF_APP_ALERTAS_REGLAS_VERSION DEFAULT 1,
    creado_por      NVARCHAR(50)   NOT NULL,
    creado_en       DATETIME2(0)   NOT NULL CONSTRAINT DF_APP_ALERTAS_REGLAS_CREADO DEFAULT SYSUTCDATETIME(),
    actualizado_por NVARCHAR(50)   NULL,
    actualizado_en  DATETIME2(0)   NULL
  );
END;

IF OBJECT_ID('dbo.APP_ALERTAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.APP_ALERTAS (
    id           BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_APP_ALERTAS PRIMARY KEY,
    regla_id     INT            NOT NULL CONSTRAINT FK_APP_ALERTAS_REGLA REFERENCES dbo.APP_ALERTAS_REGLAS (id),
    usuario_id   INT            NOT NULL,
    clase        VARCHAR(6)     NOT NULL,
    titulo       NVARCHAR(200)  NOT NULL,
    detalle      NVARCHAR(500)  NULL,
    enlace       NVARCHAR(200)  NOT NULL,
    negociacion_id INT          NULL,
    -- En un resumen («Tienes 5 negociaciones detenidas»), cuántas junta.
    cantidad     INT            NULL,
    clave        VARCHAR(120)   NOT NULL,
    creada_en    DATETIME2(0)   NOT NULL CONSTRAINT DF_APP_ALERTAS_CREADA DEFAULT SYSUTCDATETIME(),
    vista_en     DATETIME2(0)   NULL,
    resuelta_en  DATETIME2(0)   NULL,
    -- Quién la resolvió; «sistema» si dejó de corresponder.
    resuelta_por NVARCHAR(50)   NULL
  );
  CREATE UNIQUE INDEX UX_APP_ALERTAS_CLAVE ON dbo.APP_ALERTAS (usuario_id, clave);
  CREATE INDEX IX_APP_ALERTAS_NEGOCIACION ON dbo.APP_ALERTAS (negociacion_id);
END;

IF OBJECT_ID('dbo.APP_ALERTAS_CURSOR', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.APP_ALERTAS_CURSOR (
    id          INT     NOT NULL CONSTRAINT PK_APP_ALERTAS_CURSOR PRIMARY KEY CONSTRAINT CK_APP_ALERTAS_CURSOR CHECK (id = 1),
    movimiento  BIGINT  NOT NULL
  );
  -- Lo anterior a las alertas no avisa.
  INSERT INTO dbo.APP_ALERTAS_CURSOR (id, movimiento) SELECT 1, ISNULL(MAX(id), 0) FROM dbo.CRM_MOVIMIENTOS;
END;

-- Dos reglas para empezar. «Detenida» no avisa hasta que un área ponga los días en sus etapas.
IF NOT EXISTS (SELECT 1 FROM dbo.APP_ALERTAS_REGLAS)
  INSERT INTO dbo.APP_ALERTAS_REGLAS (nombre, evento, destinatarios, clase, creado_por) VALUES
    (N'Te asignaron una negociación', 'ASIGNADA', N'[{"tipo":"RESPONSABLE"}]', 'SABER', N'migración 046'),
    (N'Negociación detenida', 'DETENIDA', N'[{"tipo":"RESPONSABLE"}]', 'HACER', N'migración 046');

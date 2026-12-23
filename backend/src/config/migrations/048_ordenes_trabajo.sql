-- ========================================================================
-- MIGRACIÓN 048: ÓRDENES DE TRABAJO Y SALIDAS DE CADA ÁREA
-- ========================================================================
-- CRM_ORDENES           una por área y planta. Nace como PREORDEN al aceptarse la
--                       cotización, o la crea el área como salida directa (sin
--                       negociación). El jefe la confirma: recibe su código
--                       (SECA u OTST) y sus tareas aparecen en el Cronograma.
-- CRM_ORDEN_EQUIPOS     qué se le hace a qué balanza.
-- CRM_ORDEN_HISTORIAL   cada paso, con quién y cuándo. Solo se agregan filas.
--
-- Las fechas, las personas y el vehículo de una orden confirmada NO se guardan
-- aquí: son las tareas de DATA_CRONOGRAMA con su mismo `grupo_id`. Así el
-- cronograma del área y el general son el mismo dato y no se contradicen.
-- Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.CRM_ORDENES', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_ORDENES (
    id               INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_ORDENES PRIMARY KEY,
    area             VARCHAR(3)     NOT NULL CONSTRAINT CK_CRM_ORDENES_AREA CHECK (area IN ('CAL', 'ST')),
    estado           VARCHAR(10)    NOT NULL CONSTRAINT CK_CRM_ORDENES_ESTADO CHECK (estado IN ('PREORDEN', 'CONFIRMADA', 'CONCLUIDA', 'ANULADA')),
    negociacion_id   INT            NULL CONSTRAINT FK_CRM_ORDENES_NEGOCIACION REFERENCES dbo.CRM_NEGOCIACIONES (id),
    cotizacion_id    INT            NULL CONSTRAINT FK_CRM_ORDENES_COTIZACION REFERENCES dbo.CRM_COTIZACIONES (id),
    -- SECA (0726-11-C01-26) u OTST (26-0726-11-S01); vacío en la preorden.
    codigo           VARCHAR(30)    NULL,
    cliente_codigo   NVARCHAR(20)   NULL,
    planta_codigo    NVARCHAR(20)   NULL,
    cliente          NVARCHAR(255)  NOT NULL,
    servicio         NVARCHAR(300)  NOT NULL,
    lugar            VARCHAR(6)     NOT NULL CONSTRAINT DF_CRM_ORDENES_LUGAR DEFAULT 'PLANTA' CONSTRAINT CK_CRM_ORDENES_LUGAR CHECK (lugar IN ('PLANTA', 'TALLER')),
    -- La que propuso Comercial; la definitiva es la del Cronograma.
    fecha_solicitada DATE           NULL,
    nota             NVARCHAR(1000) NULL,
    -- Une la orden con sus tareas de DATA_CRONOGRAMA.
    grupo_id         VARCHAR(36)    NOT NULL,
    confirmada_por   NVARCHAR(120)  NULL,
    confirmada_en    DATETIME2(0)   NULL,
    concluida_en     DATETIME2(0)   NULL,
    motivo           NVARCHAR(300)  NULL,
    version          INT            NOT NULL CONSTRAINT DF_CRM_ORDENES_VERSION DEFAULT 1,
    creado_por       NVARCHAR(50)   NOT NULL,
    creado_en        DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_ORDENES_CREADO DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_CRM_ORDENES_AREA ON dbo.CRM_ORDENES (area, estado, id DESC);
  CREATE INDEX IX_CRM_ORDENES_NEGOCIACION ON dbo.CRM_ORDENES (negociacion_id);
  CREATE UNIQUE INDEX UX_CRM_ORDENES_GRUPO ON dbo.CRM_ORDENES (grupo_id);
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_ORDENES_CODIGO')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_ORDENES_CODIGO ON dbo.CRM_ORDENES (codigo) WHERE codigo IS NOT NULL');

IF OBJECT_ID('dbo.CRM_ORDEN_EQUIPOS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_ORDEN_EQUIPOS (
    id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_ORDEN_EQUIPOS PRIMARY KEY,
    orden_id    INT           NOT NULL CONSTRAINT FK_CRM_ORDEN_EQUIPOS_ORDEN REFERENCES dbo.CRM_ORDENES (id),
    -- Vacío: cotizado por categoría y todavía sin balanza asignada.
    cod_metrica NVARCHAR(30)  NULL,
    descripcion NVARCHAR(300) NOT NULL,
    servicio    NVARCHAR(200) NOT NULL
  );
  CREATE INDEX IX_CRM_ORDEN_EQUIPOS_ORDEN ON dbo.CRM_ORDEN_EQUIPOS (orden_id);
END;

IF OBJECT_ID('dbo.CRM_ORDEN_HISTORIAL', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_ORDEN_HISTORIAL (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_ORDEN_HISTORIAL PRIMARY KEY,
    orden_id      INT            NOT NULL CONSTRAINT FK_CRM_ORDEN_HISTORIAL_ORDEN REFERENCES dbo.CRM_ORDENES (id),
    detalle       NVARCHAR(2000) NOT NULL,
    usuario       NVARCHAR(50)   NOT NULL,
    nombre        NVARCHAR(120)  NULL,
    registrado_en DATETIME2      NOT NULL CONSTRAINT DF_CRM_ORDEN_HISTORIAL_EN DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_CRM_ORDEN_HISTORIAL_ORDEN ON dbo.CRM_ORDEN_HISTORIAL (orden_id, id DESC);
END;

IF OBJECT_ID('dbo.TR_CRM_ORDEN_HISTORIAL_SOLO_AGREGAR', 'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.TR_CRM_ORDEN_HISTORIAL_SOLO_AGREGAR ON dbo.CRM_ORDEN_HISTORIAL INSTEAD OF UPDATE, DELETE AS
    BEGIN SET NOCOUNT ON; THROW 51048, N''El historial de una orden no se modifica ni se borra.'', 1; END');

IF NOT EXISTS (SELECT 1 FROM dbo.APP_ALERTAS_REGLAS WHERE evento IN ('PREORDEN', 'ORDEN', 'CONCLUIDA'))
  INSERT INTO dbo.APP_ALERTAS_REGLAS (nombre, evento, destinatarios, clase, creado_por) VALUES
    (N'Orden de trabajo por confirmar', 'PREORDEN', N'[{"tipo":"JEFE_AREA"}]', 'HACER', N'migración 048'),
    (N'Servicio programado', 'ORDEN', N'[{"tipo":"TECNICOS"},{"tipo":"RESPONSABLE"}]', 'SABER', N'migración 048'),
    (N'Servicio concluido', 'CONCLUIDA', N'[{"tipo":"RESPONSABLE"}]', 'SABER', N'migración 048');

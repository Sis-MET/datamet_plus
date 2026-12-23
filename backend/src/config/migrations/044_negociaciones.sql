-- ========================================================================
-- MIGRACIÓN 044: NEGOCIACIONES — EMBUDOS CONFIGURABLES Y MOVIMIENTOS
-- ========================================================================
-- Primera pieza del CRM propio de DataMET+. Las etapas no están en el código:
-- cada área las crea, renombra, ordena y desactiva en pantalla, para que el
-- sistema siga su procedimiento y no al revés.
--
-- CRM_EMBUDOS            los tableros de trabajo (Ventas, Calibración…).
-- CRM_ETAPAS             las columnas de cada embudo: qué significa cada una,
--                        a los cuántos días sin moverse se avisa y qué datos
--                        conviene (AVISA) o hace falta (OBLIGA) tener.
-- CRM_NEGOCIACIONES      una fila por negociación, unida al cliente y la
--                        planta de DataMET si ya los tiene. Un prospecto lleva
--                        solo el nombre de la empresa.
-- CRM_MOVIMIENTOS        todo lo que pasó con cada negociación. Solo se
--                        agregan filas. De aquí saldrán las alertas.
-- CRM_CONFIG_HISTORIAL   cada cambio de los embudos, con antes y después.
--                        Solo se agregan filas.
--
-- Los embudos, las etapas y las fichas de Bitrix24 se cargan desde la copia
-- que DataMET+ ya tiene (COM_BITRIX_*): `bitrix_id` y `bitrix_codigo` dicen de
-- dónde vino cada uno. No modifica las tablas DATA_* ni Bitrix24.
--
-- Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.CRM_EMBUDOS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_EMBUDOS (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_EMBUDOS PRIMARY KEY,
    nombre          NVARCHAR(80)   NOT NULL,
    descripcion     NVARCHAR(300)  NULL,
    orden           INT            NOT NULL,
    activo          BIT            NOT NULL CONSTRAINT DF_CRM_EMBUDOS_ACTIVO DEFAULT 1,
    -- Embudo de Bitrix24 del que se cargó (0 es Ventas).
    bitrix_id       INT            NULL,
    version         INT            NOT NULL CONSTRAINT DF_CRM_EMBUDOS_VERSION DEFAULT 1,
    creado_por      NVARCHAR(50)   NOT NULL,
    creado_en       DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_EMBUDOS_CREADO DEFAULT SYSUTCDATETIME(),
    actualizado_por NVARCHAR(50)   NULL,
    actualizado_en  DATETIME2(0)   NULL
  );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_EMBUDOS_BITRIX')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_EMBUDOS_BITRIX ON dbo.CRM_EMBUDOS (bitrix_id) WHERE bitrix_id IS NOT NULL');

IF OBJECT_ID('dbo.CRM_ETAPAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_ETAPAS (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_ETAPAS PRIMARY KEY,
    embudo_id       INT            NOT NULL CONSTRAINT FK_CRM_ETAPAS_EMBUDO REFERENCES dbo.CRM_EMBUDOS (id),
    nombre          NVARCHAR(80)   NOT NULL,
    -- Qué significa estar en esta etapa, en palabras del área.
    ayuda           NVARCHAR(300)  NULL,
    color           CHAR(7)        NOT NULL CONSTRAINT CK_CRM_ETAPAS_COLOR
                                   CHECK (color LIKE '#[0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f][0-9a-f]'),
    orden           INT            NOT NULL,
    resultado       VARCHAR(10)    NOT NULL CONSTRAINT CK_CRM_ETAPAS_RESULTADO CHECK (resultado IN ('ABIERTA', 'GANADA', 'PERDIDA')),
    -- Días en la etapa desde los que la ficha se marca como detenida (NULL: nunca).
    dias_aviso      INT            NULL CONSTRAINT CK_CRM_ETAPAS_DIAS CHECK (dias_aviso BETWEEN 1 AND 365),
    -- Datos que pide al entrar: JSON [{ "campo": "monto", "modo": "AVISA" | "OBLIGA" }].
    pide            NVARCHAR(1000) NULL,
    activo          BIT            NOT NULL CONSTRAINT DF_CRM_ETAPAS_ACTIVO DEFAULT 1,
    bitrix_codigo   VARCHAR(50)    NULL
  );
  CREATE INDEX IX_CRM_ETAPAS_EMBUDO ON dbo.CRM_ETAPAS (embudo_id, orden);
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_ETAPAS_BITRIX')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_ETAPAS_BITRIX ON dbo.CRM_ETAPAS (bitrix_codigo) WHERE bitrix_codigo IS NOT NULL');

IF OBJECT_ID('dbo.CRM_NEGOCIACIONES', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_NEGOCIACIONES (
    id                 INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_NEGOCIACIONES PRIMARY KEY,
    embudo_id          INT            NOT NULL CONSTRAINT FK_CRM_NEGOCIACIONES_EMBUDO REFERENCES dbo.CRM_EMBUDOS (id),
    etapa_id           INT            NOT NULL CONSTRAINT FK_CRM_NEGOCIACIONES_ETAPA REFERENCES dbo.CRM_ETAPAS (id),
    titulo             NVARCHAR(255)  NOT NULL,
    -- Código de DATA_CLIENTES y de DATA_PLANTAS; NULL si todavía es un prospecto.
    cliente_codigo     NVARCHAR(20)   NULL,
    planta_codigo      NVARCHAR(20)   NULL,
    empresa            NVARCHAR(255)  NULL,
    contacto           NVARCHAR(150)  NULL,
    telefono           NVARCHAR(60)   NULL,
    correo             NVARCHAR(150)  NULL,
    -- Qué incluye: VENTA, CAL y ST pueden ir juntos.
    incluye_venta      BIT            NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_VENTA DEFAULT 0,
    incluye_cal        BIT            NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_CAL DEFAULT 0,
    incluye_st         BIT            NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_ST DEFAULT 0,
    monto              DECIMAL(14, 2) NULL,
    moneda             VARCHAR(3)     NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_MONEDA DEFAULT 'BOB'
                                      CONSTRAINT CK_CRM_NEGOCIACIONES_MONEDA CHECK (moneda IN ('BOB', 'USD', 'EUR')),
    cotizacion         NVARCHAR(400)  NULL,
    orden_compra       NVARCHAR(200)  NULL,
    fecha_prevista     DATE           NULL,
    descripcion        NVARCHAR(2000) NULL,
    -- DATA_USERS.id; el nombre queda para los responsables de Bitrix24 sin usuario aquí.
    responsable_id     INT            NULL,
    responsable_nombre NVARCHAR(120)  NULL,
    etapa_desde        DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_DESDE DEFAULT SYSUTCDATETIME(),
    cerrada_en         DATETIME2(0)   NULL,
    motivo_perdida     NVARCHAR(300)  NULL,
    anulada_en         DATETIME2(0)   NULL,
    anulada_motivo     NVARCHAR(300)  NULL,
    bitrix_id          INT            NULL,
    -- 1 si alguien la tocó en DataMET+: la carga desde Bitrix24 ya no la reemplaza.
    editada            BIT            NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_EDITADA DEFAULT 0,
    version            INT            NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_VERSION DEFAULT 1,
    creado_por         NVARCHAR(50)   NOT NULL,
    creado_en          DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_NEGOCIACIONES_CREADO DEFAULT SYSUTCDATETIME(),
    actualizado_por    NVARCHAR(50)   NULL,
    actualizado_en     DATETIME2(0)   NULL
  );
  CREATE INDEX IX_CRM_NEGOCIACIONES_ETAPA ON dbo.CRM_NEGOCIACIONES (etapa_id, etapa_desde DESC) INCLUDE (monto, moneda, anulada_en, responsable_id);
  CREATE INDEX IX_CRM_NEGOCIACIONES_CLIENTE ON dbo.CRM_NEGOCIACIONES (cliente_codigo);
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'UX_CRM_NEGOCIACIONES_BITRIX')
  EXEC(N'CREATE UNIQUE INDEX UX_CRM_NEGOCIACIONES_BITRIX ON dbo.CRM_NEGOCIACIONES (bitrix_id) WHERE bitrix_id IS NOT NULL');

IF OBJECT_ID('dbo.CRM_MOVIMIENTOS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_MOVIMIENTOS (
    id              BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_MOVIMIENTOS PRIMARY KEY,
    negociacion_id  INT            NOT NULL CONSTRAINT FK_CRM_MOVIMIENTOS_NEGOCIACION REFERENCES dbo.CRM_NEGOCIACIONES (id),
    tipo            VARCHAR(12)    NOT NULL CONSTRAINT CK_CRM_MOVIMIENTOS_TIPO CHECK (tipo IN ('CREACION', 'ETAPA', 'EDICION', 'NOTA', 'ANULACION')),
    detalle         NVARCHAR(2000) NOT NULL,
    etapa_antes     INT            NULL,
    etapa_despues   INT            NULL,
    -- Valores de los campos que cambiaron (JSON).
    antes           NVARCHAR(MAX)  NULL,
    despues         NVARCHAR(MAX)  NULL,
    usuario         NVARCHAR(50)   NOT NULL,
    nombre          NVARCHAR(120)  NULL,
    registrado_en   DATETIME2      NOT NULL CONSTRAINT DF_CRM_MOVIMIENTOS_EN DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_CRM_MOVIMIENTOS_NEGOCIACION ON dbo.CRM_MOVIMIENTOS (negociacion_id, id DESC);
END;

IF OBJECT_ID('dbo.CRM_CONFIG_HISTORIAL', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_CONFIG_HISTORIAL (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_CONFIG_HISTORIAL PRIMARY KEY,
    embudo_id       INT            NULL,
    accion          VARCHAR(12)    NOT NULL CONSTRAINT CK_CRM_CONFIG_HISTORIAL_ACCION CHECK (accion IN ('CREACION', 'EDICION', 'ORDEN', 'CARGA')),
    detalle         NVARCHAR(2000) NOT NULL,
    antes           NVARCHAR(MAX)  NULL,
    despues         NVARCHAR(MAX)  NULL,
    usuario         NVARCHAR(50)   NOT NULL,
    nombre          NVARCHAR(120)  NULL,
    registrado_en   DATETIME2      NOT NULL CONSTRAINT DF_CRM_CONFIG_HISTORIAL_EN DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_CRM_CONFIG_HISTORIAL_EMBUDO ON dbo.CRM_CONFIG_HISTORIAL (embudo_id, id DESC);
END;

-- Los dos historiales solo crecen: la base rechaza modificar o borrar filas.
IF OBJECT_ID('dbo.TR_CRM_MOVIMIENTOS_SOLO_AGREGAR', 'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.TR_CRM_MOVIMIENTOS_SOLO_AGREGAR
    ON dbo.CRM_MOVIMIENTOS INSTEAD OF UPDATE, DELETE
    AS
    BEGIN
      SET NOCOUNT ON;
      THROW 51044, N''Los movimientos de una negociación no se modifican ni se borran.'', 1;
    END');

IF OBJECT_ID('dbo.TR_CRM_CONFIG_HISTORIAL_SOLO_AGREGAR', 'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.TR_CRM_CONFIG_HISTORIAL_SOLO_AGREGAR
    ON dbo.CRM_CONFIG_HISTORIAL INSTEAD OF UPDATE, DELETE
    AS
    BEGIN
      SET NOCOUNT ON;
      THROW 51044, N''El historial de los embudos no se modifica ni se borra.'', 1;
    END');

-- Permiso para configurar los embudos: los jefes de área.
IF OBJECT_ID('dbo.APP_PERMISOS_CONCESIONES', 'U') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.APP_PERMISOS_CONCESIONES WHERE permiso = 'negociaciones.configurar')
BEGIN
  DECLARE @motivo NVARCHAR(300) = N'Cada área ajusta las etapas de sus embudos a su procedimiento.';

  INSERT INTO dbo.APP_PERMISOS_CONCESIONES (permiso, usuario_id, area, cargo, motivo, concedido_por)
  VALUES ('negociaciones.configurar', NULL, NULL, N'jefe de area', @motivo, N'migración 044');

  INSERT INTO dbo.APP_PERMISOS_HISTORIAL (accion, permiso, concesion_id, sujeto, anteriores, nuevos, motivo, usuario, nombre)
  SELECT 'CONCEDER', permiso, id, N'Jefes de área de todas las áreas', N'[]', N'["Jefes de área de todas las áreas"]',
    @motivo, N'migración 044', N'Migración 044'
  FROM dbo.APP_PERMISOS_CONCESIONES WHERE permiso = 'negociaciones.configurar';
END;

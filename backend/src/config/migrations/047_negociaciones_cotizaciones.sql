-- ========================================================================
-- MIGRACIÓN 047: NEGOCIACIONES — COTIZADOR DE SERVICIOS
-- ========================================================================
-- CRM_TARIFAS             una fila por lista de precios (CAL, ST, LOG, COM), con quién
--                         confirmó que sus precios están vigentes.
-- CRM_TARIFA_SERVICIOS    qué se cobra en cada lista.
-- CRM_TARIFA_CATEGORIAS   la clasificación de balanzas de cada área: la suya, sin
--                         obligar a que todas usen la misma.
-- CRM_TARIFA_PRECIOS      precio de un servicio por categoría. No se modifica: un
--                         precio nuevo agrega una fila y rige desde su fecha.
-- CRM_TARIFA_FACTORES     recargos que multiplican (multiplataforma, emergencia…).
-- CRM_CONDICIONES         textos de la cotización, por área.
-- CRM_COTIZACION_AJUSTES  validez, si la revisión del área es obligatoria…
-- CRM_COTIZACIONES        una fila por revisión (0726-S01-1-26, 0726-S01-2-26).
--                         Guarda el texto de las condiciones que se envió.
-- CRM_COTIZACION_LINEAS   detalle, con el precio de lista y el cobrado.
-- CRM_COTIZACION_REVISIONES  lo que respondió cada área antes de enviarla.
--
-- Los precios y condiciones iniciales se copian desde la pantalla de las tablas
-- DATA_COTIZACION_* y DATA_PRECIOS_* de DataMET, que solo se leen.
-- Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.CRM_TARIFAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_TARIFAS (
    area           VARCHAR(3)    NOT NULL CONSTRAINT PK_CRM_TARIFAS PRIMARY KEY CONSTRAINT CK_CRM_TARIFAS_AREA CHECK (area IN ('CAL', 'ST', 'LOG', 'COM')),
    version        INT           NOT NULL CONSTRAINT DF_CRM_TARIFAS_VERSION DEFAULT 1,
    -- Vacío: los precios vienen de DataMET y el área todavía no los confirmó.
    confirmada_por NVARCHAR(120) NULL,
    confirmada_en  DATETIME2(0)  NULL
  );
  INSERT INTO dbo.CRM_TARIFAS (area) VALUES ('CAL'), ('ST'), ('LOG'), ('COM');
END;

IF OBJECT_ID('dbo.CRM_TARIFA_SERVICIOS', 'U') IS NULL
  CREATE TABLE dbo.CRM_TARIFA_SERVICIOS (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_TARIFA_SERVICIOS PRIMARY KEY,
    area          VARCHAR(3)    NOT NULL CONSTRAINT FK_CRM_TARIFA_SERVICIOS_AREA REFERENCES dbo.CRM_TARIFAS (area),
    codigo        VARCHAR(10)   NULL,
    nombre        NVARCHAR(120) NOT NULL,
    unidad        NVARCHAR(30)  NULL,
    -- 1: tiene un precio por categoría; 0: un solo precio.
    por_categoria BIT           NOT NULL CONSTRAINT DF_CRM_TARIFA_SERVICIOS_CAT DEFAULT 1,
    orden         INT           NOT NULL,
    activo        BIT           NOT NULL CONSTRAINT DF_CRM_TARIFA_SERVICIOS_ACTIVO DEFAULT 1
  );

IF OBJECT_ID('dbo.CRM_TARIFA_CATEGORIAS', 'U') IS NULL
  CREATE TABLE dbo.CRM_TARIFA_CATEGORIAS (
    id      INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_TARIFA_CATEGORIAS PRIMARY KEY,
    area    VARCHAR(3)    NOT NULL CONSTRAINT FK_CRM_TARIFA_CATEGORIAS_AREA REFERENCES dbo.CRM_TARIFAS (area),
    nombre  NVARCHAR(80)  NOT NULL,
    detalle NVARCHAR(200) NULL,
    orden   INT           NOT NULL,
    activo  BIT           NOT NULL CONSTRAINT DF_CRM_TARIFA_CATEGORIAS_ACTIVO DEFAULT 1
  );

IF OBJECT_ID('dbo.CRM_TARIFA_PRECIOS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_TARIFA_PRECIOS (
    id            INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_TARIFA_PRECIOS PRIMARY KEY,
    servicio_id   INT            NOT NULL CONSTRAINT FK_CRM_TARIFA_PRECIOS_SERVICIO REFERENCES dbo.CRM_TARIFA_SERVICIOS (id),
    categoria_id  INT            NULL CONSTRAINT FK_CRM_TARIFA_PRECIOS_CATEGORIA REFERENCES dbo.CRM_TARIFA_CATEGORIAS (id),
    -- En bolivianos. NULL: desde esa fecha el servicio no se ofrece en esa categoría.
    precio        DECIMAL(12, 2) NULL CONSTRAINT CK_CRM_TARIFA_PRECIOS_PRECIO CHECK (precio >= 0),
    registrado_por NVARCHAR(50)  NOT NULL,
    registrado_en DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_TARIFA_PRECIOS_EN DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_CRM_TARIFA_PRECIOS_VIGENTE ON dbo.CRM_TARIFA_PRECIOS (servicio_id, categoria_id, id DESC) INCLUDE (precio);
END;

IF OBJECT_ID('dbo.TR_CRM_TARIFA_PRECIOS_SOLO_AGREGAR', 'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.TR_CRM_TARIFA_PRECIOS_SOLO_AGREGAR ON dbo.CRM_TARIFA_PRECIOS INSTEAD OF UPDATE, DELETE AS
    BEGIN SET NOCOUNT ON; THROW 51047, N''Un precio no se modifica ni se borra: se registra el nuevo.'', 1; END');

IF OBJECT_ID('dbo.CRM_TARIFA_FACTORES', 'U') IS NULL
  CREATE TABLE dbo.CRM_TARIFA_FACTORES (
    id     INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_TARIFA_FACTORES PRIMARY KEY,
    nombre NVARCHAR(80)  NOT NULL,
    factor DECIMAL(6, 3) NOT NULL CONSTRAINT CK_CRM_TARIFA_FACTORES_FACTOR CHECK (factor > 0 AND factor <= 20),
    activo BIT           NOT NULL CONSTRAINT DF_CRM_TARIFA_FACTORES_ACTIVO DEFAULT 1
  );

IF OBJECT_ID('dbo.CRM_CONDICIONES', 'U') IS NULL
  CREATE TABLE dbo.CRM_CONDICIONES (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_CONDICIONES PRIMARY KEY,
    -- TODAS: va en cualquier cotización; si no, solo cuando incluye esa área.
    area            VARCHAR(5)     NOT NULL CONSTRAINT CK_CRM_CONDICIONES_AREA CHECK (area IN ('TODAS', 'CAL', 'ST', 'COM')),
    titulo          NVARCHAR(150)  NOT NULL,
    texto           NVARCHAR(2000) NOT NULL,
    orden           INT            NOT NULL,
    -- 0: no entra sola; se elige en la cotización.
    predeterminada  BIT            NOT NULL CONSTRAINT DF_CRM_CONDICIONES_PRED DEFAULT 1,
    activo          BIT            NOT NULL CONSTRAINT DF_CRM_CONDICIONES_ACTIVO DEFAULT 1,
    actualizado_por NVARCHAR(50)   NULL,
    actualizado_en  DATETIME2(0)   NULL
  );

IF OBJECT_ID('dbo.CRM_COTIZACION_AJUSTES', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_COTIZACION_AJUSTES (
    id              INT           NOT NULL CONSTRAINT PK_CRM_COTIZACION_AJUSTES PRIMARY KEY CONSTRAINT CK_CRM_COTIZACION_AJUSTES CHECK (id = 1),
    validez_dias    INT           NOT NULL CONSTRAINT DF_CRM_COTIZACION_AJUSTES_VALIDEZ DEFAULT 20,
    -- 1: no se puede enviar sin que el área la revise.
    revision_cal    BIT           NOT NULL CONSTRAINT DF_CRM_COTIZACION_AJUSTES_CAL DEFAULT 0,
    revision_st     BIT           NOT NULL CONSTRAINT DF_CRM_COTIZACION_AJUSTES_ST DEFAULT 0,
    presentacion    NVARCHAR(600) NULL,
    version         INT           NOT NULL CONSTRAINT DF_CRM_COTIZACION_AJUSTES_VERSION DEFAULT 1
  );
  INSERT INTO dbo.CRM_COTIZACION_AJUSTES (id, presentacion) VALUES (1, N'De acuerdo con su solicitud, ponemos a su consideración la siguiente cotización:');
END;

IF OBJECT_ID('dbo.CRM_COTIZACIONES', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_COTIZACIONES (
    id              INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_COTIZACIONES PRIMARY KEY,
    negociacion_id  INT            NOT NULL CONSTRAINT FK_CRM_COTIZACIONES_NEGOCIACION REFERENCES dbo.CRM_NEGOCIACIONES (id),
    -- El código de Métrica: cliente, letra (C o S), número del año y revisión.
    codigo          VARCHAR(30)    NOT NULL,
    cliente_numero  CHAR(4)        NOT NULL,
    letra           CHAR(1)        NOT NULL CONSTRAINT CK_CRM_COTIZACIONES_LETRA CHECK (letra IN ('C', 'S')),
    secuencia       INT            NOT NULL,
    gestion         INT            NOT NULL,
    revision        INT            NOT NULL,
    estado          VARCHAR(12)    NOT NULL CONSTRAINT CK_CRM_COTIZACIONES_ESTADO
                                   CHECK (estado IN ('BORRADOR', 'REVISION', 'OBSERVADA', 'REVISADA', 'ENVIADA', 'ACEPTADA', 'RECHAZADA', 'REEMPLAZADA', 'ANULADA')),
    moneda          VARCHAR(3)     NOT NULL CONSTRAINT CK_CRM_COTIZACIONES_MONEDA CHECK (moneda IN ('BOB', 'USD')),
    -- Bolivianos por dólar, para llevar los precios de lista a dólares.
    tipo_cambio     DECIMAL(8, 4)  NULL,
    descuento_pct   DECIMAL(5, 2)  NOT NULL CONSTRAINT DF_CRM_COTIZACIONES_DESC DEFAULT 0 CONSTRAINT CK_CRM_COTIZACIONES_DESC CHECK (descuento_pct BETWEEN 0 AND 100),
    subtotal        DECIMAL(14, 2) NOT NULL,
    total           DECIMAL(14, 2) NOT NULL,
    validez_dias    INT            NOT NULL,
    presentacion    NVARCHAR(600)  NULL,
    nota            NVARCHAR(1000) NULL,
    -- Tal como se envió: el cliente (JSON) y las condiciones (JSON [{titulo, texto}]).
    cliente         NVARCHAR(MAX)  NOT NULL,
    condiciones     NVARCHAR(MAX)  NOT NULL,
    enviada_en      DATETIME2(0)   NULL,
    enviada_por     NVARCHAR(120)  NULL,
    respondida_en   DATETIME2(0)   NULL,
    orden_compra    NVARCHAR(200)  NULL,
    motivo          NVARCHAR(300)  NULL,
    version         INT            NOT NULL CONSTRAINT DF_CRM_COTIZACIONES_VERSION DEFAULT 1,
    creado_por      NVARCHAR(50)   NOT NULL,
    creado_nombre   NVARCHAR(120)  NULL,
    creado_en       DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_COTIZACIONES_CREADO DEFAULT SYSUTCDATETIME(),
    actualizado_por NVARCHAR(50)   NULL,
    actualizado_en  DATETIME2(0)   NULL,
    CONSTRAINT UQ_CRM_COTIZACIONES_CODIGO UNIQUE (cliente_numero, letra, gestion, secuencia, revision)
  );
  CREATE INDEX IX_CRM_COTIZACIONES_NEGOCIACION ON dbo.CRM_COTIZACIONES (negociacion_id, id DESC);
  CREATE INDEX IX_CRM_COTIZACIONES_ESTADO ON dbo.CRM_COTIZACIONES (estado, id DESC);
END;

IF OBJECT_ID('dbo.CRM_COTIZACION_LINEAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.CRM_COTIZACION_LINEAS (
    id             INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_CRM_COTIZACION_LINEAS PRIMARY KEY,
    cotizacion_id  INT            NOT NULL CONSTRAINT FK_CRM_COTIZACION_LINEAS_COTIZACION REFERENCES dbo.CRM_COTIZACIONES (id),
    orden          INT            NOT NULL,
    area           VARCHAR(3)     NOT NULL CONSTRAINT CK_CRM_COTIZACION_LINEAS_AREA CHECK (area IN ('CAL', 'ST', 'LOG', 'COM')),
    servicio_id    INT            NULL CONSTRAINT FK_CRM_COTIZACION_LINEAS_SERVICIO REFERENCES dbo.CRM_TARIFA_SERVICIOS (id),
    categoria_id   INT            NULL CONSTRAINT FK_CRM_COTIZACION_LINEAS_CATEGORIA REFERENCES dbo.CRM_TARIFA_CATEGORIAS (id),
    descripcion    NVARCHAR(500)  NOT NULL,
    cantidad       DECIMAL(10, 2) NOT NULL CONSTRAINT CK_CRM_COTIZACION_LINEAS_CANTIDAD CHECK (cantidad > 0),
    -- Lo que sugería la tarifa ese día (NULL si no hay precio) y lo que se cobra.
    precio_lista   DECIMAL(12, 2) NULL,
    precio         DECIMAL(12, 2) NOT NULL CONSTRAINT CK_CRM_COTIZACION_LINEAS_PRECIO CHECK (precio >= 0),
    factores       NVARCHAR(500)  NULL,
    -- JSON [{ codMetrica, descripcion }]: las balanzas de DataMET que entran en la línea.
    equipos        NVARCHAR(MAX)  NULL
  );
  CREATE INDEX IX_CRM_COTIZACION_LINEAS_COTIZACION ON dbo.CRM_COTIZACION_LINEAS (cotizacion_id, orden);
END;

IF OBJECT_ID('dbo.CRM_COTIZACION_REVISIONES', 'U') IS NULL
  CREATE TABLE dbo.CRM_COTIZACION_REVISIONES (
    cotizacion_id  INT            NOT NULL CONSTRAINT FK_CRM_COTIZACION_REVISIONES_COTIZACION REFERENCES dbo.CRM_COTIZACIONES (id),
    area           VARCHAR(3)     NOT NULL CONSTRAINT CK_CRM_COTIZACION_REVISIONES_AREA CHECK (area IN ('CAL', 'ST')),
    estado         VARCHAR(10)    NOT NULL CONSTRAINT CK_CRM_COTIZACION_REVISIONES_ESTADO CHECK (estado IN ('PENDIENTE', 'APROBADA', 'OBSERVADA')),
    nota           NVARCHAR(1000) NULL,
    pedida_en      DATETIME2(0)   NOT NULL CONSTRAINT DF_CRM_COTIZACION_REVISIONES_EN DEFAULT SYSUTCDATETIME(),
    respondida_por NVARCHAR(120)  NULL,
    respondida_en  DATETIME2(0)   NULL,
    CONSTRAINT PK_CRM_COTIZACION_REVISIONES PRIMARY KEY (cotizacion_id, area)
  );

-- Los movimientos y las alertas ahora también son de cotizaciones y órdenes.
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_CRM_MOVIMIENTOS_TIPO' AND definition NOT LIKE '%COTIZACION%')
BEGIN
  ALTER TABLE dbo.CRM_MOVIMIENTOS DROP CONSTRAINT CK_CRM_MOVIMIENTOS_TIPO;
  ALTER TABLE dbo.CRM_MOVIMIENTOS ADD CONSTRAINT CK_CRM_MOVIMIENTOS_TIPO CHECK (tipo IN ('CREACION', 'ETAPA', 'EDICION', 'NOTA', 'ANULACION', 'COTIZACION', 'ORDEN'));
END;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = 'CK_APP_ALERTAS_REGLAS_EVENTO' AND definition NOT LIKE '%PREORDEN%')
BEGIN
  ALTER TABLE dbo.APP_ALERTAS_REGLAS DROP CONSTRAINT CK_APP_ALERTAS_REGLAS_EVENTO;
  ALTER TABLE dbo.APP_ALERTAS_REGLAS ADD CONSTRAINT CK_APP_ALERTAS_REGLAS_EVENTO
    CHECK (evento IN ('NUEVA', 'ETAPA', 'ASIGNADA', 'DETENIDA', 'FECHA', 'REVISION', 'REVISADA', 'ACEPTADA', 'PREORDEN', 'ORDEN', 'CONCLUIDA'));
END;

IF NOT EXISTS (SELECT 1 FROM dbo.APP_ALERTAS_REGLAS WHERE evento IN ('REVISION', 'REVISADA'))
  INSERT INTO dbo.APP_ALERTAS_REGLAS (nombre, evento, destinatarios, clase, creado_por) VALUES
    (N'Cotización por revisar', 'REVISION', N'[{"tipo":"JEFE_AREA"}]', 'HACER', N'migración 047'),
    (N'El área respondió la revisión', 'REVISADA', N'[{"tipo":"AUTOR"}]', 'SABER', N'migración 047');

-- Tarifas, condiciones y ajustes: los jefes de área.
IF OBJECT_ID('dbo.APP_PERMISOS_CONCESIONES', 'U') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM dbo.APP_PERMISOS_CONCESIONES WHERE permiso = 'negociaciones.tarifas')
BEGIN
  DECLARE @motivo NVARCHAR(300) = N'Cada área mantiene sus precios, su clasificación de balanzas y sus condiciones.';
  INSERT INTO dbo.APP_PERMISOS_CONCESIONES (permiso, usuario_id, area, cargo, motivo, concedido_por)
  VALUES ('negociaciones.tarifas', NULL, NULL, N'jefe de area', @motivo, N'migración 047');
  INSERT INTO dbo.APP_PERMISOS_HISTORIAL (accion, permiso, concesion_id, sujeto, anteriores, nuevos, motivo, usuario, nombre)
  SELECT 'CONCEDER', permiso, id, N'Jefes de área de todas las áreas', N'[]', N'["Jefes de área de todas las áreas"]', @motivo, N'migración 047', N'Migración 047'
  FROM dbo.APP_PERMISOS_CONCESIONES WHERE permiso = 'negociaciones.tarifas';
END;

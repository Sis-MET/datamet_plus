-- ========================================================================
-- MIGRACIÓN 038: COMERCIAL, FASE 4 — EQUIPOS DE DATAMET EN LAS COTIZACIONES
-- ========================================================================
-- DataMET+ envía a cada compañía de Bitrix24 con cotizaciones abiertas la
-- lista mínima de los equipos activos de su planta (código, instrumento,
-- marca, modelo, serie, capacidad y división), y la borra cuando la compañía
-- pasa BITRIX_EQUIPOS_DIAS sin cotizaciones abiertas
-- (docs/comercial-equipos-cotizacion.md).
--
-- COM_BITRIX_EQUIPOS_EMPRESAS  una fila por compañía revisada: su código, si
--                              Bitrix24 tiene su lista (con_lista), la huella
--                              de lo último enviado y la fecha de su
--                              cotización abierta más reciente.
-- COM_BITRIX_EQUIPOS_ENVIOS    registro de cada envío y cada borrado (o su
--                              simulación). Solo crece.
--
-- No guarda las listas: se rearman desde DATA_EQUIPOS. Es idempotente.
-- ========================================================================

SET XACT_ABORT ON;

IF OBJECT_ID('dbo.COM_BITRIX_EQUIPOS_EMPRESAS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.COM_BITRIX_EQUIPOS_EMPRESAS (
    empresa_id         INT            NOT NULL CONSTRAINT PK_COM_BITRIX_EQUIPOS_EMPRESAS PRIMARY KEY,
    titulo             NVARCHAR(255)  NULL,
    codigo             NVARCHAR(50)   NULL,
    -- ENVIADA (Bitrix24 tiene la lista), SIMULADA (modo prueba), BORRADA,
    -- SIN_CODIGO, SIN_EQUIPOS, DEMASIADO (supera BITRIX_EQUIPOS_MAX_BYTES) o
    -- ERROR (con el motivo en «error»).
    estado             VARCHAR(12)    NOT NULL CONSTRAINT CK_COM_BITRIX_EQUIPOS_EMPRESAS_ESTADO
                                      CHECK (estado IN ('ENVIADA', 'SIMULADA', 'BORRADA', 'SIN_CODIGO', 'SIN_EQUIPOS', 'DEMASIADO', 'ERROR')),
    con_lista          BIT            NOT NULL CONSTRAINT DF_COM_BITRIX_EQUIPOS_EMPRESAS_CON_LISTA DEFAULT 0,
    modo               VARCHAR(10)    NULL CONSTRAINT CK_COM_BITRIX_EQUIPOS_EMPRESAS_MODO CHECK (modo IN ('real', 'prueba')),
    huella             CHAR(64)       NULL,
    equipos            INT            NULL,
    bytes              INT            NULL,
    ultima_cotizacion  DATETIME2(0)   NULL,
    enviada_en         DATETIME2(0)   NULL,
    -- Última vez que se releyó en Bitrix24 y coincidía (una vez al día).
    verificada_en      DATETIME2(0)   NULL,
    revisada_en        DATETIME2(0)   NOT NULL CONSTRAINT DF_COM_BITRIX_EQUIPOS_EMPRESAS_REV DEFAULT SYSUTCDATETIME(),
    error              NVARCHAR(400)  NULL
  );
  CREATE INDEX IX_COM_BITRIX_EQUIPOS_EMPRESAS_LISTA ON dbo.COM_BITRIX_EQUIPOS_EMPRESAS (con_lista, ultima_cotizacion);
END;

IF OBJECT_ID('dbo.COM_BITRIX_EQUIPOS_ENVIOS', 'U') IS NULL
BEGIN
  CREATE TABLE dbo.COM_BITRIX_EQUIPOS_ENVIOS (
    id          INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_COM_BITRIX_EQUIPOS_ENVIOS PRIMARY KEY,
    empresa_id  INT            NOT NULL,
    codigo      NVARCHAR(50)   NULL,
    accion      VARCHAR(10)    NOT NULL CONSTRAINT CK_COM_BITRIX_EQUIPOS_ENVIOS_ACCION CHECK (accion IN ('ENVIO', 'BORRADO')),
    modo        VARCHAR(10)    NOT NULL CONSTRAINT CK_COM_BITRIX_EQUIPOS_ENVIOS_MODO CHECK (modo IN ('real', 'prueba')),
    equipos     INT            NOT NULL CONSTRAINT DF_COM_BITRIX_EQUIPOS_ENVIOS_EQUIPOS DEFAULT 0,
    bytes       INT            NOT NULL CONSTRAINT DF_COM_BITRIX_EQUIPOS_ENVIOS_BYTES DEFAULT 0,
    huella      CHAR(64)       NULL,
    motivo      NVARCHAR(200)  NULL,
    fecha       DATETIME2(0)   NOT NULL CONSTRAINT DF_COM_BITRIX_EQUIPOS_ENVIOS_FECHA DEFAULT SYSUTCDATETIME()
  );
  CREATE INDEX IX_COM_BITRIX_EQUIPOS_ENVIOS_EMPRESA ON dbo.COM_BITRIX_EQUIPOS_ENVIOS (empresa_id, id);
END;

-- El registro de envíos solo crece.
IF OBJECT_ID('dbo.TR_COM_BITRIX_EQUIPOS_ENVIOS_SOLO_AGREGAR', 'TR') IS NULL
  EXEC(N'CREATE TRIGGER dbo.TR_COM_BITRIX_EQUIPOS_ENVIOS_SOLO_AGREGAR
    ON dbo.COM_BITRIX_EQUIPOS_ENVIOS INSTEAD OF UPDATE, DELETE
    AS
    BEGIN
      SET NOCOUNT ON;
      THROW 51038, N''El registro de envíos de equipos a Bitrix24 no se modifica ni se borra.'', 1;
    END');

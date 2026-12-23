# Embudo «Servicios» en Bitrix24 (Calibración y Soporte Técnico)

Creado el 02/12/2026 en la **cuenta de prueba** (`b24-9nm4xi`), para mostrarlo a Comercial. El 08/12/2026 se creó también en la **cuenta real** (embudo 57, ver «Para la cuenta real»).

Reemplaza a cuatro embudos: Soporte Técnico, Ejecución de ST, Calibración y Ejecución de CAL, que sumaban 51 etapas. La precotización y la cotización van en las pestañas de la negociación, no como etapas: ver [comercial-precotizacion-bitrix.md](comercial-precotizacion-bitrix.md).

## Etapas

Cada etapa tiene en Bitrix24 una descripción con lo que hay que hacer al entrar en ella.

| # | Etapa | Qué pasa | Reemplaza a (embudos viejos) |
|---|---|---|---|
| 1 | Solicitud | Se registra el pedido: área, planta y contacto | Solicitud; Solicitudes internas; Para atención (garantías) |
| 2 | Evaluación técnica | Relevamiento en planta o diagnóstico para definir qué se cotiza | Evaluación; Relevamientos; Informes relevamiento |
| 3 | En cotización | Precotización revisada por las áreas y cotización (pestañas) | Cotizado; Cotizados; Para cotizar |
| 4 | Cotización enviada | Seguimiento hasta la aceptación o una nueva versión | Caliente |
| 5 | Aceptado (orden de compra) | Se anotan el número y la fecha de la orden: venta lograda | Aprobados; Aprobado/confirmado |
| 6 | Por programar | El área elige fecha y técnicos | Para programar |
| 7 | Programado | Fecha confirmada; aparece en el cronograma | Programados en cronograma; OT; Solicitud de asignaciones |
| 8 | En ejecución | Trabajo en planta o en taller; equipos nuevos se registran aquí | Ejecución; En ejecución; Taller Métrica; Ejecución taller; Pendientes de ejecución; Reprocesos |
| 9 | Documentos en elaboración | DataMET+ calcula, revisa y firma certificados e informes | Pendiente de CERT; CERTs para revisión / corregir / firma / firmados; Informes pendientes / para revisar |
| 10 | Documentos enviados al cliente | DataMET+ adjunta los PDF firmados | CERTs enviados; Concluido; Servicio concluido |
| 11 | Por facturar | Contabilidad factura desde la cotización aceptada | Para facturar; Pre-factura |
| 12 | Facturado, pendiente de pago | Factura emitida y vinculada | Facturado; Pendiente de pago |
| — | Cerrado ganado (pagado) | Se cobró | Cerrado ganado |
| — | Cerrado perdido · Analizar la falla | No se concretó | Cerrado perdido · Analizar la falla |

Lo que antes eran etapas aparte ahora son campos:

- **Área:** se usa el campo que ya existe, «Tipo de oportunidad» (Venta, Soporte técnico, Calibración; admite varios).
- **Lugar del servicio** (nuevo): En planta del cliente / Taller Métrica.
- **En espera del cliente** (nuevo, sí/no): reemplaza «A espera de una respuesta del cliente».
- «Derivado a MANT» deja de ser un paso: en un solo embudo, la negociación suma el área Soporte.

## Qué se hizo en la cuenta de prueba

- Se creó el embudo «Servicios» (n.º 18) con las 14 etapas y sus descripciones.
- Se crearon los campos «Lugar del servicio» (`UF_CRM_1796218817191`) y «En espera del cliente» (`UF_CRM_1796218842991`).
- Se cargaron 12 negociaciones inventadas, una por etapa («Ejemplo 1 … 12»), para la presentación. Sus campos de área y lugar quedaron vacíos; el área va en el título.
- Las dos reglas de Ventas que copiaban a «Ejecución de ST» (en «Ejecución servicios integrales» y «Aceptado - En programación») ahora copian a **«Servicios › Por programar»**.
- Se borraron los cuatro embudos viejos y sus 5 negociaciones de prueba, que quedaron en la papelera.

## Integración con DataMET+ (propuesta; no está programada)

1. **DataMET+ lee los servicios aceptados.** Con su webhook lee las negociaciones de Servicios desde «Aceptado» en adelante, con su cotización aceptada y los equipos elegidos, y las muestra como servicios por ejecutar.
2. **Enlace con lo que registra ServiceMET.** Cada registro de calibración y cada informe de Soporte guardan el número de negociación. Hoy el enlace es el código de servicio (SECA, «cliente-C número»), así que hay que definir cómo se toma el número de Bitrix24.
3. **DataMET+ adjunta los PDF.** Al emitirse un certificado (PDF firmado, `calibration.emision.js`) o un informe de Soporte, DataMET+ lo adjunta a la negociación, en un campo de archivos o como comentario con el archivo. Con todos los documentos emitidos, propone pasar a «Documentos enviados al cliente».
4. **El original sigue en DataMET+**, con su huella (NB/ISO/IEC 17025, 7.8 y 8.4): Bitrix24 recibe una copia para entregar. Si hay reemisión, se adjunta la nueva y el comentario dice a cuál reemplaza.

## Equipos de DataMET en la precotización

> **07/12/2026:** Comercial no quiere la pestaña Precotización y se quitó de la cuenta de prueba. Ahora se cotiza por clase en la ficha nativa y los equipos van como anexo: ver [cotizacion-servicios-bitrix.md](cotizacion-servicios-bitrix.md). Lo que sigue queda como registro.

**Programado y probado en la cuenta de prueba el 02/12/2026** (pestaña versión 4; desde el 07/12, versión 5 con cada equipo en dos líneas). En «Ejemplo 4» se eligieron los 9 equipos de DataMET y se agregó 1 no registrado; la cotización 14 recibió las 10 filas sin precio y los 10 equipos en «Datos del instrumento». Detalle en [comercial-precotizacion-bitrix.md](comercial-precotizacion-bitrix.md).

- En los embudos marcados como de servicios, la precotización muestra «Equipos del cliente», «Repuestos (almacén interno)» y «Externos y especiales». Ventas sigue igual.
- «+ Equipo de DataMET» abre la lista de la compañía, con buscador, y no deja elegir dos veces el mismo equipo. «+ Equipo no registrado» pide instrumento y datos.
- Cada equipo lleva servicio (con sugerencias) y costo. El resumen dice cuántos son de DataMET y cuántos están por registrar.
- Al pasar a cotización, cada equipo es una fila sin precio («Calibración · Balanza analítica · … · Cód. 9999-01-001» o «… · Equipo nuevo») y la lista va a «Datos del instrumento», si estaba vacío. Ahí DataMET+ podrá leer qué equipos se aceptaron.
- La pestaña solo lee la lista de la compañía: no escribe nada en DataMET.
- **Con equipos reales desde el 07/12/2026.** DataMET+ quedó conectado a la cuenta de prueba (ver abajo) y «Empresa Inventada Uno», con «Codigo cliente» 0032, recibió los 102 equipos activos de ese cliente (5 plantas), en lugar de los 9 inventados. El buscador filtra por planta («0032-61»: 11) y por marca («mettler»: 45). DataMET los llama «BALANZA» y «SISTEMA DE PESAJE», así que «báscula» no encuentra nada.

### DataMET+ conectado a la cuenta de prueba

- La persona creó en la cuenta de prueba un webhook entrante con permiso CRM y lo puso en `backend/.env` con `BITRIX_EQUIPOS_ESCRITURA=real`, `BITRIX_EQUIPOS_WEBHOOK_URL` y `BITRIX_EQUIPOS_CAMPO=UF_CRM_1795618071`.
- Los equipos salen de `DataMET_prueba`, la base del `.env` local (una copia: un equipo registrado después puede faltar).
- Para enviarlos se arranca «rimmet-api-equipos-cuenta-prueba» (`.claude/launch.json`): sin avisos por correo, sin la conexión general con Bitrix24 y con una revisión por minuto. Solo envía a compañías con cotizaciones abiertas y «Codigo cliente».
- El primer ciclo escribió la lista, pero falló al releerla (`UND_ERR_INFO`, conexión cortada). El siguiente la reenvió y la verificó sin error.
- **Mientras esas líneas estén en `.env`, cualquier arranque del backend local envía listas a la cuenta de prueba.** Para apagarlo: dejar vacío `BITRIX_EQUIPOS_ESCRITURA`. Para cortar el acceso: borrar el webhook en Bitrix24.

Diseño:

- **La lista de equipos de la planta** ya la arma DataMET+ y la escribe en la compañía: es la fase 4, programada y sin activar ([comercial-equipos-cotizacion.md](comercial-equipos-cotizacion.md)).
- **En la pestaña Precotización del embudo Servicios,** cada ítem puede ser:
  - **Equipo de DataMET:** se elige de la lista (código, instrumento, marca, modelo, serie y capacidad) y su capacidad sugiere el rango de precio.
  - **Equipo no registrado:** se escriben instrumento, marca, modelo, capacidad y la serie si se conoce. Queda «por registrar».
- **Regla de oro:** Comercial nunca crea ni corrige equipos en DataMET. El técnico registra el equipo nuevo en sitio y DataMET+ lo vincula con su línea «por registrar».
- **Ejemplo:** de 10 balanzas, 9 se eligen de DataMET y 1 se escribe como no registrada (negociación «Ejemplo 4»).

## Para la cuenta real

### Creado en la cuenta real (`b24-nxcf6f`, 08/12/2026, con aprobación de la persona)

1. **Primer intento, sin lugar.** Bitrix24 respondió «Esta acción no está disponible en su plan actual». La cuenta tenía 10 embudos de negociaciones, el máximo del plan:
   - Ventas, Ventas Exwork, Calibración, Ejecución de CAL, Soporte Tecnico, Ejecución de ST, GOA y LICITACIONES;
   - «01 NEGOCIACION» (ID 51) y «02 EJECUCION» (ID 53).
2. **Se borraron los dos embudos de prueba.** Eran «01 NEGOCIACION» y «02 EJECUCION»; la persona confirmó que eran de prueba. No tenían negociaciones: se comprobó antes de borrarlos.
3. **Se creó el embudo «Servicios»:** ID 57, orden 200, justo después de Ventas.

Las etapas tienen los mismos nombres, orden y colores que en la cuenta de prueba. Las nuevas llevan un código legible (`C57:POR_PROGRAMAR`…), no el aleatorio de la interfaz (`UC_…`):

| Código | Etapa |
|---|---|
| `C57:NEW` | Solicitud |
| `C57:PREPARATION` | Evaluación técnica |
| `C57:PREPAYMENT_INVOIC` | En cotización |
| `C57:EXECUTING` | Cotización enviada |
| `C57:FINAL_INVOICE` | Aceptado (orden de servicio) |
| `C57:POR_PROGRAMAR` | Por programar |
| `C57:PROGRAMADO` | Programado |
| `C57:EN_EJECUCION` | En ejecución |
| `C57:DOC_ELABORACION` | Documentos en elaboración |
| `C57:DOC_ENVIADOS` | Documentos enviados al cliente |
| `C57:POR_FACTURAR` | Por facturar |
| `C57:FACTURADO` | Facturado, pendiente de pago |
| `C57:WON` | Cerrado ganado (pagado) |
| `C57:LOSE` | Cerrado perdido |
| `C57:APOLOGY` | Analizar la falla |

- **Descripciones de las etapas:** son las de la cuenta de prueba, con estos cambios:
  - ya no mencionan la pestaña Precotización, que Comercial rechazó; «En cotización» dice que la cotización se arma en la pestaña Cotizaciones;
  - ya no dicen que DataMET+ ve los servicios ni que adjunta los PDF, porque eso no está programado.
- **Campos nuevos de la negociación:**
  - «Lugar del servicio» (`UF_CRM_LUGAR_SERVICIO`, ID 1155): «En planta del cliente» (`PLANTA`) o «Taller Métrica» (`TALLER`);
  - «En espera del cliente» (`UF_CRM_EN_ESPERA_CLIENTE`, ID 1157): sí/no.
  - El área usa el campo que ya existía, «TIPO DE OPORTUNIDAD» (`UF_CRM_6ABACDD68616F`).
- **Sin tocar:** los embudos viejos, las reglas de Ventas que copian a «Ejecución de ST», las negociaciones. No se crearon ejemplos.

**Falta en la cuenta real:**

- Revisar que las personas de Comercial y de las áreas vean el embudo nuevo (permisos por rol).
- Decidir cuándo las reglas de Ventas pasan a copiar a «Servicios › Por programar» y cuándo se cierran los embudos viejos a negociaciones nuevas.
- Adaptar DataMET+ (`comercial.bitrix.domain.js`) al embudo nuevo antes de que se use.

- **No borrar los embudos viejos.** Tienen el historial y las negociaciones enlazadas con facturas, y DataMET+ los lee (`comercial.bitrix.domain.js`).
- **Lo recomendado:** crear Servicios, cerrar los viejos a negociaciones nuevas, dejar que las abiertas terminen y adaptar antes DataMET+ al embudo nuevo.
- **Cada cambio, paso por paso y con aprobación.** Nunca con «Importar», que borra prospectos y negociaciones.
- **Antes de conectar los equipos a la cuenta real,** vaciar en la base las filas que dejó la cuenta de prueba en `COM_BITRIX_EQUIPOS_EMPRESAS` y `COM_BITRIX_EQUIPOS_ENVIOS`: esas tablas no guardan de qué cuenta es cada compañía, y los números de compañía se repiten entre cuentas.

## Seguimiento del servicio dentro de Ventas (creado el 16/12/2026)

### Lo que quedó en la cuenta real (`b24-nxcf6f`, plan Professional, con aprobación de la persona)

Proceso inteligente **«Seguimiento del servicio»**: tipo `7`, `entityTypeId` **1050**, un solo embudo (categoría 15, sin embudos extra). Se creó por la API con la sesión del navegador.

- **Pestaña en las negociaciones:** vinculado a Negociación como padre, con la lista de hijos visible. Aparece en la ficha de todos los embudos de negociaciones, dentro de «Más» (se puede arrastrar a la fila de pestañas desde «Configuración de menú»). Desde ahí, «Nuevo elemento» crea el seguimiento ya enlazado a la negociación.
- **Pasos** (`DYNAMIC_1050_STAGE_15`):

| Orden | Código | Nombre |
|---|---|---|
| 10 | `DT1050_15:NEW` | Por asignar técnico |
| 20 | `DT1050_15:PREPARATION` | Técnico asignado |
| 30 | `DT1050_15:CLIENT` | Orden de trabajo emitida |
| 40 | `DT1050_15:PROGRAMADO` | Programado |
| 50 | `DT1050_15:EN_EJECUCION` | En ejecución |
| 60 | `DT1050_15:DOCUMENTOS` | Documentos en elaboración |
| 100 | `DT1050_15:SUCCESS` | Completado (éxito) |
| 110 | `DT1050_15:FAIL` | Cancelado (fallo) |

- **Datos nativos:** persona responsable (el técnico a cargo; por defecto queda quien lo crea), observadores (técnicos de apoyo), negociación, cliente (contacto y compañía; no se copian solos de la negociación).
- **Campos nuevos:**

| Campo | Código | Tipo |
|---|---|---|
| Servicio (obligatorio) | `UF_CRM_7_SERVICIO` | lista: 1219 Calibración (`CAL`), 1221 Soporte técnico (`ST`) |
| Número de OT | `UF_CRM_7_NUMERO_OT` | texto |
| Lugar del servicio | `UF_CRM_7_LUGAR` | lista: 1223 En planta del cliente (`PLANTA`), 1225 Taller Métrica (`TALLER`) |
| Fecha programada | `UF_CRM_7_FECHA_PROGRAMADA` | fecha |
| Fecha de ejecución | `UF_CRM_7_FECHA_EJECUCION` | fecha |
| Fecha de entrega de documentos | `UF_CRM_7_FECHA_ENTREGA` | fecha |
| Pendientes | `UF_CRM_7_PENDIENTES` | texto de 3 líneas |
| Certificados e informes | `UF_CRM_7_DOCUMENTOS` | archivos, múltiple |

- **Ficha común** (`crm.item.details.configuration.set`, alcance común, categoría 15): sección «Acerca del seguimiento» (nombre, etapa, servicio, responsable, observadores, negociación, cliente) y sección «Datos del servicio» (los demás campos).
- **Opciones:** automatización y flujos de trabajo activos, papelera activa, vinculable a tareas y eventos del calendario; sin productos, sin documentos, sin fechas de inicio y fin, sin «Mi compañía».
- **Permisos:** creado sin permisos abiertos (`isSetOpenPermissions = N`). Ver «Permisos de los dos procesos».
- **Se comprobó:** la pestaña en la negociación 19005 (de la persona, embudo Servicios) y en la 18889 (Ventas); el formulario de creación con los pasos y los campos, cerrado sin guardar. Hay 0 seguimientos.
- **Sin tocar:** los campos de servicio de la ficha de Ventas, las reglas que copian a «Ejecución de ST» y las negociaciones.

### Ficha ordenada por pasos (17/12/2026, con aprobación de la persona)

El 16/12 la persona pidió que «General» siguiera la lógica del proceso: primero de dónde viene, qué servicio es y después la asignación y lo demás. Se aplicó:

- **«Servicio»** admite ahora un tercer valor: 1227 «Calibración + Soporte técnico» (`CAL_ST`).
- **Enlace a cotizaciones:** el proceso tiene a Cotización (`entityTypeId` 7) como padre, sin pestaña en la ficha de la cotización. Campo `parentId7`, que en la ficha se llama «Cotización aprobada».
- **Ficha común, 5 secciones**, todos los campos con «Mostrar siempre»:

| Sección | Campos |
|---|---|
| Origen | Cotización aprobada, Negociación, Cliente, Servicio, Nombre del seguimiento |
| Asignación | Técnico responsable (responsable nativo), Técnicos de apoyo (observadores), Lugar del servicio |
| Orden de trabajo y programación | Número de OT, Fecha programada |
| Ejecución | Fecha de ejecución, Pendientes |
| Documentos | Certificados e informes, Fecha de entrega de documentos |

- **Requeridos por paso** («Requerido en la etapa», configurado desde la ficha):

| Campo | Requerido en |
|---|---|
| Cotización aprobada, Servicio | todas las etapas (al crear) |
| Número de OT | desde «Orden de trabajo emitida» hasta «Completado» |
| Fecha programada, Lugar del servicio | desde «Programado» hasta «Completado» |
| Fecha de ejecución | «Documentos en elaboración» y «Completado» |
| Certificados e informes, Fecha de entrega | solo «Completado» |

  «Cancelado» no pide nada. El técnico responsable empieza como quien crea el seguimiento; Bitrix24 no puede exigir que se cambie antes de «Técnico asignado».
- **Cuidado al tocar la ficha por la API:** `crm.item.details.configuration.set` guarda secciones, orden y «Mostrar siempre» (`optionFlags: 1`), pero **borra los nombres cambiados** de los campos. Si se vuelve a usar, hay que renombrar de nuevo desde la ficha (engranaje › Configurar) «Cotización aprobada», «Nombre del seguimiento», «Técnico responsable» y «Técnicos de apoyo». Los requeridos por etapa no se pierden: se guardan aparte.
- Se comprobó en el formulario de creación desde la negociación 19005, cerrado sin guardar. Siguen 0 seguimientos.

### Prueba completa (17/12/2026, con aprobación de la persona)

Seguimiento **1**, «PRUEBA - Seguimiento de calibración (no usar)», en la negociación 19005 y la cotización 121 de la persona (EMBOL - LA PAZ, Calibración). Quedó en «Completado», con un archivo de texto de prueba (`PRUEBA-certificado.txt`) y fechas del 18/12/2026. No se borró: lo puede borrar la persona.

**Funcionó:**

- Guardar vacío → pide «Cotización aprobada» y «Servicio».
- Cada paso, desde la barra de pasos de la ficha, abre la ventana «Complete los campos obligatorios para cambiar la etapa» con justo lo que falta: número de OT, fecha programada y lugar, fecha de ejecución, y certificados y fecha de entrega para «Completado». Con los datos llenos, avanza.
- «Técnico asignado» y «En ejecución» no piden nada.
- El historial del seguimiento registra cada cambio de paso con la hora; el de la negociación muestra «SPA completado».
- La pestaña de la negociación lista el seguimiento con su barra verde.

**Para corregir o avisar:**

- **Buscar la cotización:** el buscador muestra las cotizaciones como «Cotización #121» y no las encuentra por su nombre; hay que escribir «#121». Se resolverá cuando el seguimiento se cree solo desde la cotización.
- **Compañía del cliente:** al escribir con la herramienta automática, la lista no se filtró; la compañía se puso por la API. Falta que una persona lo pruebe a mano.
- **La pestaña filtra «En progreso»:** los seguimientos completados o cancelados no aparecen hasta quitar el filtro.
- El aviso de «Servicio» vacío sale en inglés («The required field Servicio is missing.»): es un texto de Bitrix24.
- El campo `UF_CRM_7_NUMERO_OT` ahora se llama **«Número de OTST o SECA»** en todos los idiomas: no lo cambió Claude.
- Los archivos por la API se mandan como `[[nombre, base64]]` en `crm.item.update`; `{fileData: [...]}` no los guardó.

### Falta

1. Permisos por rol: Comercial crea y edita; técnicos actualizan sus seguimientos; Gerencia ve todo.
2. ~~Probar con un seguimiento de prueba~~ (hecho el 17/12, ver «Prueba completa»). Falta que una persona pruebe a mano la búsqueda de la compañía.
3. Más adelante: crearlo solo cuando una cotización pasa a «Aceptado», con la negociación, el cliente y el servicio llenos según «Tipo de cotización» (CAL → Calibración, ST → Soporte técnico, CAL_ST y VENTA_CAL_ST → Calibración + Soporte técnico, VENTA_CAL → Calibración, VENTA_ST → Soporte técnico, VENTA → sin seguimiento), y avisar al técnico al asignarlo (reglas de automatización).

### Propuesta original (10/12/2026, con el plan Standard)

**Pedido:** una venta con servicio (por ejemplo, venta + calibración) no pasa al embudo Servicios: se queda en Ventas, con un control interno más simple dentro de la ficha (técnico asignado, orden de trabajo, ejecución…), al estilo de la pestaña Facturas, que tiene sus propios pasos.

**Lo que se comprobó en la cuenta real (solo lectura):**

- La pestaña Facturas es un «proceso inteligente» (SPA). Uno propio, «Seguimiento del servicio», daría exactamente eso: pestaña en la negociación y barra de pasos dentro de cada seguimiento.
- La cuenta real tiene el plan **Standard** (vigente hasta el 11/05/2027) y ningún proceso inteligente creado. En la tabla pública de precios de Bitrix24, los procesos inteligentes, «Flujos» y «Plantillas de tareas» figuran desde **Professional**. La misma tabla da 10 embudos para Standard, el límite que ya se encontró. El formulario «Crear» de procesos inteligentes abre en la cuenta real, pero no se guardó nada: no se sabe si deja crearlo.
- Una pestaña propia con una aplicación local tampoco es segura en Standard: la tabla da «API REST» solo en los planes Vibe+.
- La ficha de Ventas ya tiene campos de servicio, mezclados en «Sobre la negociación»: cotización interna de instalación y de calibración, número y fecha de envío del informe de instalación, del certificado de calibración y del certificado IBMETRO. Fuera de la ficha existen también «TECNICO RESPONSABLE» (`UF_CRM_1769526208280`, lista de 8 técnicos), «TÉCNICOS DE APOYO» (`UF_CRM_1727813124836`), «NUMERO DE OT» (`UF_CRM_1751489947098`), «Fecha ejecución (Cronog)» (`UF_CRM_1727888670299`), «PENDIENTES DE EJECUCION» (`UF_CRM_1751471548156`) y «Lugar del servicio» (`UF_CRM_LUGAR_SERVICIO`).

**Propuesta para Standard:** una sección «Seguimiento del servicio» en la ficha de Ventas, que solo cambia la ficha de ese embudo:

1. Un campo nuevo de negociación, «Estado del servicio» (lista): Por asignar técnico → Técnico asignado → Orden de trabajo emitida → Programado → En ejecución → Documentos entregados → Completado. Vacío = la venta no tiene servicio.
2. En la misma sección, los campos que ya existen: técnico responsable, técnicos de apoyo, número de OT, fecha de ejecución, lugar del servicio, pendientes de ejecución y los de informes y certificados.
3. «Estado del servicio» como columna y filtro de la lista de Ventas, para ver, por ejemplo, las ventas con servicio por asignar técnico.

No tiene barra de pasos como Facturas, pero es nativo y DataMET+ puede leerlo después. La configuración de la ficha es común para todos en Ventas; quien tenga una ficha personal no la ve hasta que se aplique a todos.

**La otra opción:** pasar a Professional y crear el proceso inteligente. Es una decisión de compra de la empresa.

## Pasos comerciales (18/12/2026, aplicado con aprobación de la persona)

**Pedido del jefe de Comercial (18/12/2026):** el seguimiento es una herramienta de Comercial, no el control interno de las áreas, así que bastan unos 4 pasos claros. Y como la ejecución ya se sigue dentro de la negociación, el embudo Servicios no necesita sus etapas de ejecución. La persona agregó: Servicios tampoco lleva la facturación; lo administrativo va en otro proceso inteligente (ver «Control administrativo»).

**Servicios y Ventas no se cruzan:** son dos equipos. Servicios atiende clientes constantes; Ventas, casi siempre clientes nuevos.

### Seguimiento del servicio: de 6 pasos a 4

| # | Paso | Qué le dice a Comercial | Pide para entrar | De dónde sale |
|---|---|---|---|---|
| 1 | Servicio creado | La cotización se aceptó y el servicio pasó al área | Cotización aprobada, Servicio | «Por asignar técnico» (939), renombrado |
| 2 | Orden de trabajo emitida | Hay técnicos y fecha: se le puede confirmar al cliente | Número de OTST o SECA, Fecha programada, Lugar | Se queda (943); absorbe «Técnico asignado» y «Programado» |
| 3 | Servicio completado | El trabajo se hizo; faltan los documentos | Fecha de ejecución (y los pendientes, si hay) | «Documentos en elaboración» (953), renombrado; absorbe «En ejecución» |
| ✓ | Documentos emitidos | Certificados e informes listos: se puede facturar | Certificados e informes, Fecha de entrega | «Completado» (945), renombrado |
| ✗ | Cancelado | No se hace | Nada | Se queda (947) |

**Hecho el 18/12/2026:**

- Renombrados los pasos 939, 953 y 945 (`crm.status.update`).
- «Fecha programada» y «Lugar» se piden desde «Orden de trabajo emitida» (desde la ficha). Se comprobó la fecha programada después de recargar.
- Ficha en 4 secciones, una por paso: **Origen** (cotización aprobada, negociación, cliente, servicio, nombre); **Orden de trabajo** (técnico responsable, técnicos de apoyo, número de OTST o SECA, fecha programada, lugar); **Ejecución** (fecha, pendientes); **Documentos** (certificados e informes, fecha de entrega). Se hizo por la API y después se repusieron desde la ficha los nombres «Cotización aprobada», «Nombre del seguimiento», «Técnico responsable» y «Técnicos de apoyo». La configuración los guarda como `title` de cada elemento, pero `crm.item.details.configuration.set` los descarta aunque se envíen.

**Borrados el 18/12/2026, a pedido de la persona:** los pasos 941 «Técnico asignado», 949 «Programado» y 951 «En ejecución». Antes, el seguimiento de prueba (1), el único, se pasó de «Técnico asignado» a «Orden de trabajo emitida», porque ya tenía OT, fecha programada y lugar. Quedan 939 Servicio creado, 943 Orden de trabajo emitida, 953 Servicio completado, 945 Documentos emitidos y 947 Cancelado.

### Embudo Servicios: de 15 etapas a 7

| # | Etapa | Para Comercial | Antes |
|---|---|---|---|
| 1 | Solicitud | El cliente pidió el servicio | Igual |
| 2 | Evaluación técnica | Hace falta relevamiento o diagnóstico antes de cotizar; si no, se salta | Igual |
| 3 | En cotización | Se arma la cotización | Igual |
| 4 | Cotización enviada | Seguimiento hasta que el cliente acepte | Igual |
| 5 | Aceptado, servicio en curso | Orden de compra recibida; la ejecución va en la pestaña Seguimiento del servicio | «Aceptado (orden de servicio)» más Por programar, Programado, En ejecución, Documentos en elaboración y Documentos enviados |
| ✓ | Cerrado ganado | Servicio concluido: todos los seguimientos llegaron a «Documentos emitidos» | «Cerrado ganado (pagado)» |
| ✗ | Cerrado perdido | | Igual («Analizar la falla» se puede borrar) |

**Hecho el 18/12/2026:** renombradas `C57:FINAL_INVOICE` (917) y `C57:WON` (919), con descripciones nuevas.

**Borradas el 18/12/2026, a pedido de la persona:** las 7 etapas Por programar (925), Programado (927), En ejecución (929), Documentos en elaboración (931), Documentos enviados al cliente (933), Por facturar (935) y Facturado, pendiente de pago (937). Se comprobó antes que estaban vacías: el embudo tiene solo 2 negociaciones de prueba (19005 y 19019), las dos en «En cotización». «Analizar la falla» (923) sigue.

**Consecuencias:**

- **Facturación al cliente:** va en la pestaña **Facturas** de la negociación, que ya se usa (1.413 facturas el 18/12/2026, creadas a diario y enlazadas a negociaciones).
- **Cierre de la negociación:** pasa a «Cerrado ganado» cuando todos sus seguimientos llegan a «Documentos emitidos». Lo hace el comercial a mano, avisado por una regla desde el 18/12/2026. Una regla no puede hacerlo sola (ver «Punto 4 aplicado en parte»).
- **Reglas de Ventas que copian a «Ejecución de ST»:** dejan de hacer falta, porque el servicio de una venta se sigue en la pestaña de la misma negociación. Se apagan cuando se decida cerrar los embudos viejos.
- **Campo de negociación «Lugar del servicio»:** queda de más, porque el lugar va en el seguimiento.
- **Idea para después:** como Servicios es constante, una regla podría abrir la solicitud del año siguiente cuando vence la calibración.

### Control administrativo (creado el 18/12/2026, con aprobación de la persona)

**Pedido:** un proceso inteligente aparte, como el seguimiento, para lo administrativo de cualquier negociación, de Ventas o de Servicios. Debe llevar sobre todo las solicitudes de pagos externos, por ejemplo la grúa.

- **Cada elemento es una solicitud de pago externo,** en una pestaña de la negociación, en todos los embudos.
- **Pasos:**

| # | Paso | Qué significa | Pide para entrar |
|---|---|---|---|
| 1 | Solicitado | Alguien pide el pago | Tipo de pago, proveedor, monto, fecha en que se necesita |
| 2 | Aprobado | El jefe lo autorizó (el historial guarda quién lo movió) | Nada más |
| 3 | Pagado | Administración pagó | Fecha de pago, comprobante de pago |
| ✓ | Factura recibida | El proveedor entregó factura o recibo | Factura o recibo del proveedor |
| ✗ | Rechazado | No se paga | Nada |

- **Campos:**
  - concepto (el nombre del elemento);
  - tipo de pago: grúa, transporte, alquiler de equipo, servicio de terceros, viáticos u otro;
  - proveedor;
  - monto y moneda;
  - fecha en que se necesita;
  - proforma del proveedor;
  - fecha de pago;
  - comprobante de pago;
  - factura o recibo del proveedor.
- **Quién solicita:** es el responsable del elemento.
- **Pendiente:** decidir quién aprueba y quién paga, para los permisos por rol.

**Hecho en la cuenta real el 18/12/2026:**

- **Proceso:** «Control administrativo», tipo 9, entityTypeId **1054**, embudo único 17 («Pipeline general»). Su padre es la negociación (2) y aparece como pestaña bajo «Más» en todas las negociaciones; revisado en la 19005. Sin cliente, observadores ni productos. Permisos: ver «Permisos de los dos procesos».
- **Pasos (DT1054_17):** 955 Solicitado, 957 Aprobado, 959 Pagado, 961 Factura recibida (éxito), 963 Rechazado (fallo). Cada uno con su descripción.
- **Campos (UF_CRM_9_\*):**

| Código | Nombre | Tipo | Pedido |
|---|---|---|---|
| TIPO_PAGO | Tipo de pago | Lista: Grúa, Transporte, Alquiler de equipo, Servicio de terceros, Viáticos, Otro | Siempre |
| PROVEEDOR | Proveedor | Texto | Siempre |
| MONTO | Monto | Dinero (bolivianos por defecto) | Siempre |
| FECHA_REQUERIDA | Fecha en que se necesita | Fecha | Siempre |
| PROFORMA | Proforma o cotización del proveedor | Archivos | No |
| FECHA_PAGO | Fecha de pago | Fecha | Desde «Pagado» |
| COMPROBANTE | Comprobante de pago | Archivos | Desde «Pagado» |
| FACTURA | Factura o recibo del proveedor | Archivos | En «Factura recibida» |

- **Ficha:**
  - **Solicitud:** Negociación (obligatoria), Concepto (el título, obligatorio), tipo, proveedor, monto, fecha en que se necesita, proforma y «Solicitado por» (el responsable).
  - **Pago:** fecha y comprobante.
  - **Factura del proveedor:** factura o recibo.
- **Cómo se hizo:** los nombres «Concepto» y «Solicitado por» y los campos pedidos por etapa se pusieron desde la ficha (engranaje › Configurar), porque la configuración por REST borra los nombres cambiados. Revisado después de recargar.
- **Elementos:** ninguno; no se guardó nada de prueba.

### Permisos de los dos procesos (18/12/2026)

- **Decisión de la persona:** por ahora no hay permisos por rol; todos deben ver todo. Los permisos se definen cuando Comercial apruebe todo el flujo.
- **Estado real:** en CRM › Permisos de acceso, los 10 roles (incluso «Acceso total») tienen «Denegar el acceso» en «Seguimiento del servicio» y en «Control administrativo». Hoy solo los administradores ven los dos procesos.
- **Lo que no funcionó:** `crm.type.update` con `isSetOpenPermissions: Y` cambia la marca del tipo, pero no da permisos a los roles: esa marca solo actúa al crear el tipo.
- **Para abrirlos:** en esa pantalla, en cada rol y en las dos secciones, el menú «···» › «Seleccionar todos los permisos» y luego «Guardar». Eso da «Todo» en leer, agregar, editar, eliminar, exportar e importar, mover a cualquier etapa y editar las reglas de automatización. Se empezó el 18/12 y se canceló sin guardar, para confirmarlo antes con la persona.

## Automatizaciones para Servicios (propuesta del 18/12/2026; puntos 1 a 4 aplicados el mismo día)

**Para validar con Comercial:** la persona pidió una página interactiva en vez de un documento. Es «Automatizaciones de Servicios»: https://claude.ai/artifact/2HYjj5LcVDRgM7xybE6aA5. Su copia local está en `docs/respaldo-bitrix-2026-11-30.local/automatizaciones-servicios/index.html`.

- Muestra la línea del servicio, con pestañas para Servicios, Ventas hoy y Ventas con la misma lógica.
- Tiene una validación de 11 puntos. Las respuestas se guardan en la base de la página (colección `validacion`, documentos v1 a v11) y se leen con `db_list`.
- Para guardar respuestas hay que tener acceso de Colaborador.

Antes se había hecho el documento «Automatizaciones de Servicios en Bitrix24 para validar con Comercial», de Claude Docs: https://claude.ai/artifact/JkxnPUep2XjtQL77Xj2HL8. Tiene el recorrido de un servicio, las reglas, cómo funciona Ventas hoy, las propuestas para Ventas y la lista de puntos que debe validar el jefe de Comercial. El cierre de la negociación queda a mano, con aviso al comercial.

**Pedido de la persona:** analizar el proceso de Servicios y proponer automatizaciones, alertas y ayudas para las cotizaciones. Ventas no se toca: es un proceso ya establecido.

### Lo que hay hoy (leído el 18/12/2026, solo lectura)

| Dónde | Reglas | Qué hacen |
|---|---|---|
| Servicios (57), Seguimiento del servicio, Control administrativo | 0 | — |
| Cotizaciones y Facturas | 0 | — |
| Calibración (21) | 1 | «Aprobados» mueve la negociación a Ejecución de CAL |
| Ejecución de CAL (9) | 3 | «Derivado a MANT» copia a Ejecución de ST; «CERTs firmados» crea la tarea «Enviar CERTS»; «CERTs enviados» la devuelve a Calibración › «Para facturar» |
| Soporte Tecnico (1) | 1 | «Para Programar» la mueve a Ejecución de ST |
| Ejecución de ST (13) | 18 | 16 crean la tarea del técnico, una regla por técnico, en «Ejecución taller Métrica» y «Ejecución»; «Para cotizar» y «Concluido» la devuelven a Soporte |
| Ventas (0) | 15 | Avisos al responsable, controles de 3 días, llamadas sobre la factura, copias a Ejecución de ST. **No se toca.** |

De las 23 reglas de los embudos viejos de servicio, 6 mueven o copian la negociación de un embudo a otro y 17 crean tareas (16 de ellas, una por técnico). Con un solo embudo y el seguimiento dentro de la negociación, las 6 sobran y las 16 se pueden reemplazar por una.

### Dónde se traba el proceso (datos del 18/12/2026)

- **Volumen:** en los últimos 12 meses se crearon 463 negociaciones en Calibración y 330 en Soporte, unas 65 por mes.
- **Calibración, 206 abiertas:** 124 en «Pendiente de pago» (47 con más de 90 días en la etapa) y 65 en «Para facturar» (mediana de 46 días).
- **Soporte, 97 abiertas:** 52 en «Servicio concluido» (mediana de 100 días) y 19 en «Cotizado» (mediana de 29 días sin moverse).
- **Facturas:** 61 en «Facturado - Enviado al cliente», 55 de ellas con la fecha de vencimiento pasada. La etapa «Facturas en Vencidas» está vacía: nadie mueve las facturas ahí.
- **Cotizaciones en Bitrix24:** 10 en total. Hoy se cotiza fuera de Bitrix24.

**Conclusión:** la ejecución no es lo que más se traba. Se traban el seguimiento de la cotización enviada y el cierre después del servicio. Las negociaciones se quedan olvidadas en una etapa.

### Propuesta, por prioridad

Todas son reglas nativas de Bitrix24 (sin programar) y se aplican solo a Servicios y a los dos procesos nuevos. Los plazos se cambian en la pantalla de automatización, sin programar.

1. **Crear el seguimiento solo.** Al pasar la negociación a «Aceptado, servicio en curso»:
   - el robot «Crear un elemento CRM» crea el seguimiento, enlazado a la negociación, con el cliente y el servicio según «Tipo de oportunidad» (Calibración, Soporte técnico o los dos);
   - avisa al jefe del área: «Nuevo servicio para asignar».
   - **Por probar:** si el robot puede llenar «Cotización aprobada», que hoy es obligatoria. Si no puede, esa obligación pasa a «Orden de trabajo emitida».
   - Reemplaza las reglas que copian o mueven negociaciones a los embudos de ejecución.
2. **Seguimiento de la cotización enviada.** En «Cotización enviada»:
   - a los 3 días hábiles, una actividad para el responsable: «Llamar al cliente por la cotización»;
   - a los 7, otro recordatorio;
   - a los 15, aviso al jefe de Comercial.
   - ~~Si el cliente responde por correo a Bitrix24, el disparador «correo entrante» puede avisar al responsable.~~ No: un disparador mueve la negociación de etapa, no avisa (ver «Punto 2 aplicado»).
3. **Avisos del seguimiento:**
   - «Servicio creado»: actividad para el jefe del área, «Asignar técnicos y emitir OT», con 2 días hábiles de plazo; si pasan 3, aviso a su supervisor.
   - «Orden de trabajo emitida»: tarea para el técnico responsable con la OT, la fecha y el lugar. Es **una sola regla**, en lugar de las 16 de hoy, una por técnico. Además, aviso al comercial: «ya puedes confirmarle la fecha al cliente».
   - Si pasa la fecha programada y el servicio no está completado: aviso al técnico y al jefe.
   - «Servicio completado»: si en 5 días hábiles no hay documentos emitidos, aviso al jefe del área.
4. **Cierre sin olvidos.** Cuando el seguimiento llega a «Documentos emitidos»:
   - la negociación pasa a «Cerrado ganado»;
   - se crea una actividad para Administración: «Facturar el servicio».
   - Ataca las 52 de Soporte en «Servicio concluido» y las 65 de Calibración en «Para facturar».
   - ~~**Por probar:** si un robot del seguimiento puede cambiar la etapa de la negociación padre.~~ No puede (ver «Punto 4 aplicado en parte»).
5. **Control administrativo:**
   - «Solicitado»: tarea para quien aprueba, con monto, proveedor y fecha; un día antes de la fecha en que se necesita, aviso si sigue sin aprobar.
   - «Aprobado»: aviso a quien paga.
   - «Pagado»: aviso a quien lo pidió; a los 5 días hábiles sin factura del proveedor, recordatorio.
   - «Rechazado»: aviso a quien lo pidió.
6. **Recalibración anual.** Servicios atiende clientes constantes: al cerrar ganada una negociación de Calibración, a los 11 meses se crea sola la solicitud del año siguiente en «Solicitud», con el mismo cliente y el mismo responsable.
7. **Cotizaciones:**
   - «Precotización en revisión»: aviso a los jefes de área y alerta a las 6 horas hábiles (lo acordado con Comercial; faltan los destinatarios).
   - «Enviado al cliente»: el robot «Crear documento» genera el PDF con la plantilla que corresponde al «Tipo de cotización».
   - «Aceptado»: se crea el seguimiento con la cotización ya llenada, y la negociación pasa a «Aceptado, servicio en curso».
   - **Cuidado:** las reglas de cotizaciones valen para todas, también las de Ventas. Hay que ponerles la condición de que el «Tipo de cotización» incluya un servicio.
   - Sirve solo si Comercial cotiza en Bitrix24; hoy no lo hace.

### Punto 1 aplicado (18/12/2026, con aprobación de la persona)

**Dónde:** embudo Servicios (57), etapa «Aceptado, servicio en curso» (`C57:FINAL_INVOICE`). Desde el 18/12/2026 por la tarde son 6 reglas, en paralelo y sin espera:

| Regla | Condición («Tipo de oportunidad») | Qué hace |
|---|---|---|
| Crear seguimiento: Calibración | contiene Calibración y no Soporte técnico | Crea el seguimiento con servicio Calibración; responsable: jefe de Calibración |
| Crear seguimiento: Soporte técnico | contiene Soporte técnico y no Calibración | Crea el seguimiento con servicio Soporte técnico; responsable: jefe de Soporte técnico |
| Crear seguimiento: Calibración + Soporte técnico | contiene los dos | Crea un solo seguimiento con servicio Calibración + Soporte técnico; responsable: jefe de Calibración |
| Aviso a Calibración: nuevo servicio para asignar | contiene Calibración | Notificación al jefe de Calibración con el enlace a la negociación y las áreas |
| Aviso a Soporte técnico: nuevo servicio para asignar | contiene Soporte técnico | Lo mismo, al jefe de Soporte técnico |
| Aviso al responsable de la negociación: falta el área | no contiene ninguno de los dos | Notificación al responsable de la negociación: no se creó el seguimiento, completar el campo y volver a pasar la etapa |

Con Calibración + Soporte técnico, los dos jefes reciben el aviso, pero el seguimiento tiene un solo responsable (Bitrix24 no admite dos). Se eligió al jefe de Calibración; se puede cambiar.

**Personas (las dio la persona el 18/12/2026; ID de usuario en Bitrix24):**

| Cargo | Nombre | ID |
|---|---|---|
| Jefe de Soporte técnico | Jose Pablo Velasquez | 5 |
| Jefe de Calibración | Gerson Vallejos | 14 |
| Jefe de Sistemas | Richard Dorado | 22 |
| Jefe de Comercial | Edgar Delgado | 1 |
| Gerente | Gerardo Olmos | 12 |
| Jefe de Administración | Ramiro Telleria | 6 |

- **El seguimiento sale con:**
  - nombre «negociación - servicio»;
  - paso «Servicio creado»;
  - la compañía y el contacto de la negociación;
  - la negociación como padre (campo Negociación = `{=Document:ID}`).
- **Durante la prueba:** el responsable y el destinatario eran la persona (usuario 69). Esa misma tarde se pasaron a los jefes de área. Después de ese cambio no se volvió a probar, para no mandar avisos reales por una negociación de prueba.
- **Cómo se hizo:** se agregó la regla desde la pantalla de automatización («+» de la etapa) y se copió y ajustó en esa misma pantalla antes de «Guardar». Las reglas se leen con el JSON `TEMPLATES` de `/crm/deal/automation/57/?IFRAME=Y`.

**Hallazgos:**

- La casilla «Enlace al elemento actual» de la regla no enlaza el seguimiento a la negociación. Por eso se llena el campo Negociación.
- La regla crea el seguimiento aunque falte «Cotización aprobada»: la obligación solo actúa en la ficha. El que edite el seguimiento tendrá que elegir la cotización.
- La notificación ya trae un enlace «Negociación:», además del texto.

**Pruebas en la negociación 19005 (de la persona):**

1. **Sin área:** no se creó nada y llegó el aviso de que falta el área.
2. **Con Calibración:** se creó el seguimiento 3 y llegó el aviso, pero el seguimiento no quedó enlazado a la negociación. Se corrigió la regla y el 3 se enlazó a mano por la API.
3. **Con Calibración + Soporte técnico:** se creó un solo seguimiento, el 5, ya enlazado, con el servicio correcto. Llegó el aviso.

Al terminar, la 19005 quedó en «Aceptado, servicio en curso». Su «Tipo de oportunidad» ahora es Calibración + Soporte técnico; antes estaba vacío y la negociación estaba en «En cotización». Los seguimientos 3 y 5 son de prueba y la persona puede borrarlos.

**Falta:**

- ~~Poner como responsable y destinatario al jefe de cada área~~ (hecho el 18/12/2026).
- Abrir los permisos de los procesos: hoy los jefes de área recibirían un seguimiento que, si no son administradores, no pueden abrir.
- Revisar que los roles de las áreas vean el embudo Servicios.

### Punto 2 aplicado: seguimiento de la cotización enviada (18/12/2026, a pedido de la persona)

**Dónde:** embudo Servicios (57), etapa «Cotización enviada» (`C57:EXECUTING`). Son 3 reglas con espera en horario laboral, que se cuentan desde que la negociación entra en la etapa:

| Regla | Cuándo | Qué hace |
|---|---|---|
| Recordatorio 1: llamar al cliente (3 días hábiles) | a los 3 días hábiles | Actividad para el responsable de la negociación: «Llamar al cliente por la cotización enviada», con plazo de 24 horas |
| Recordatorio 2: llamar al cliente (7 días hábiles) | a los 7 días hábiles | Actividad «Segundo recordatorio: llamar al cliente por la cotización enviada» |
| Aviso al jefe de Comercial (15 días hábiles) | a los 15 días hábiles | Notificación a Edgar Delgado (usuario 1) con el enlace a la negociación y el nombre del responsable |

- **Si la negociación sale de la etapa,** Bitrix24 cancela las reglas que todavía no se ejecutaron. Las actividades ya creadas se completan solas («Completar la actividad automáticamente cuando la entidad se mueva a una etapa diferente»).
- **Los «días hábiles»** usan el calendario de la cuenta (ver «Qué hace falta antes»).
- **No se usó el disparador de correo entrante:** en Bitrix24 un disparador mueve la negociación de etapa, no avisa.
- **Cómo se hizo:** se agregó «Planificar actividad» desde la pantalla y se copió y ajustó en la misma pantalla. El aviso se copió del aviso de «Aceptado, servicio en curso».

**Prueba en la negociación 19005 (de la persona), 18/12/2026:**

- Se probó con 10 minutos de espera en las tres reglas y con el aviso dirigido a la persona. La negociación entró en la etapa a las 15:34 (hora de La Paz) y a las 15:44 llegaron las dos actividades y el aviso.
- Al pasar la negociación a «En cotización», las dos actividades se completaron solas.
- Después se pusieron los plazos reales (3, 7 y 15 días en horario laboral) y el destinatario real (usuario 1). Así quedó guardado; con esos valores no se volvió a probar.

**Hallazgo del calendario (leído el 18/12/2026 con `calendar.settings.get`):**

- **Fines de semana:** la cuenta no tiene ninguno (`week_holidays` vacío), así que sábado y domingo cuentan como días de trabajo.
- **Horario y feriados:** 8:30 a 19:00, con los feriados 01.01, 04.07, 01.11 y 25.12.
- **Hora del servidor:** la función `workdateadd` calcula con la hora del servidor (UTC+3, 7 horas más que La Paz). En la prueba dio como fecha límite el domingo 20/12 a la 01:30 de La Paz.
- **Corrección:** por eso la fecha límite de las actividades es ahora `dateadd({=System:Now}, "1d")`, 24 horas después del recordatorio, que no depende del calendario. Este cambio no se probó.
- **Calendario corregido:** el mismo 18/12/2026 se corrigió (ver «Qué hace falta antes»). Desde entonces «3 días hábiles» ya no cuenta sábado ni domingo.

### Punto 3 aplicado: avisos del seguimiento del servicio (18/12/2026, a pedido de la persona)

**Dónde:** proceso «Seguimiento del servicio» (1050, embudo 15). Son 11 reglas en tres pasos; los plazos corren en horario laboral.

| Paso | Regla | Cuándo | Qué hace |
|---|---|---|---|
| Servicio creado | Actividad: asignar técnicos y emitir la OT | al entrar | Actividad para el responsable del seguimiento (el jefe del área, por el punto 1), con plazo al segundo día hábil; se completa sola al cambiar de paso |
| Servicio creado | Aviso a Gerencia: 3 días hábiles sin OT | a los 3 días hábiles | Notificación a Gerardo Olmos (usuario 12) |
| Orden de trabajo emitida | Tarea para el técnico responsable | al entrar | Tarea «OT número: seguimiento» para el responsable, con los técnicos de apoyo como participantes, servicio, lugar, fecha y enlace; fecha límite el día programado; enlazada al seguimiento |
| Orden de trabajo emitida | Datos de la negociación | al entrar | Regla auxiliar: lee la negociación padre |
| Orden de trabajo emitida | Aviso al comercial: ya hay OT y fecha | después de la anterior | Notificación al responsable de la negociación con la OT, la fecha, el lugar y el técnico |
| Orden de trabajo emitida | Aviso de atraso (3 reglas, una por servicio) | 1 día hábil después de la fecha programada | Notificación al técnico responsable y al jefe del área (a los dos jefes si es Calibración + Soporte técnico) |
| Servicio completado | Aviso de 5 días sin documentos (3 reglas, una por servicio) | a los 5 días hábiles | Notificación al jefe del área (o a los dos) |

- **Si el seguimiento cambia de paso,** Bitrix24 cancela los avisos pendientes del paso anterior. Por ejemplo, si el servicio se completa antes de la fecha, no hay aviso de atraso.
- **Fechas límite:**
  - La de la actividad es `settime(workdateadd(ahora, "2d"), 23, 0)`: las 23:00 del servidor son las 16:00 de La Paz del segundo día hábil, contado desde el día hábil siguiente si se crea por la tarde.
  - La de la tarea es `settime(fecha programada, 23, 59)`: las 16:59 de La Paz del día programado.
- **Cómo se hizo:** como en los puntos anteriores, se agregaron las reglas desde la pantalla y las demás se copiaron y ajustaron en ella.

**Prueba (18/12/2026, seguimientos de prueba 1, 3 y 5, todo dirigido a la persona y con 10 minutos de espera):**

- **Seguimiento 3, de nuevo en «Servicio creado»:** se creó la actividad. Su fecha límite quedó el miércoles 23/12 a las 16:00 de La Paz, porque se creó un viernes por la tarde. A los 10 minutos llegó el aviso «3 días sin OT».
- **Seguimiento 5 (Calibración + Soporte técnico), a «Orden de trabajo emitida»:**
  - se creó la tarea «OT PRUEBA-OT-005: …», enlazada al seguimiento, con fecha límite el 18/12 a las 16:59 de La Paz;
  - llegó el aviso al comercial, con el responsable tomado de la negociación 19005;
  - a los 10 minutos llegó un solo aviso de atraso, el de Calibración + Soporte técnico.
- **Seguimiento 1 (Calibración), a «Servicio completado»:** a los 10 minutos llegó el aviso de documentos para Calibración.
- **Al terminar:** los tres seguimientos de prueba pasaron a «Cancelado», para que nadie reciba avisos reales por ellos. La actividad se completó sola y la tarea 7119 se cerró.
- **Valores reales:** después se pusieron los plazos (3 días hábiles; 1 día hábil desde la fecha programada; 5 días hábiles) y los destinatarios (Gerencia, usuario 12; jefes de área 14 y 5; técnico responsable). Así quedó guardado; con esos valores no se volvió a probar.
- **Sin probar:** el aviso de atraso contado desde la fecha programada. En la prueba se contó desde el momento de entrar en el paso.

### Punto 4 aplicado en parte: cierre sin olvidos (18/12/2026, a pedido de la persona)

**Lo que no se pudo:** que la negociación pase sola a «Cerrado ganado». Desde el seguimiento ninguna regla cambia la etapa de la negociación:

- «Editar elemento SPA» solo ofrece procesos inteligentes;
- «Editar el elemento vinculado» solo cambia el enlace;
- «Ejecutar el flujo de trabajo» necesita una plantilla de flujo de trabajo de negociaciones, y la cuenta no tiene ninguna (solo las generales: Expense Report, Purchase Request…).

Para hacerlo solo habría que crear esa plantilla con el diseñador de flujos de trabajo de negociaciones y arrancarla desde el seguimiento. No se hizo.

**Lo que se hizo:** en el paso «Documentos emitidos» (`DT1050_15:SUCCESS`), 3 reglas:

| Regla | Condición | Qué hace |
|---|---|---|
| Datos de la negociación | — | Regla auxiliar (`A58077_69167_83152_32339`): lee la negociación padre |
| Tarea para Administración: facturar el servicio | la negociación está en el embudo Servicios (57) | Tarea para Ramiro Telleria (usuario 6), creada a nombre del comercial: «Facturar el servicio: negociación», con enlace a la negociación y al seguimiento. Vence el segundo día hábil a las 16:00 de La Paz y queda enlazada a los dos |
| Aviso al comercial: documentos emitidos, cerrar la negociación | la misma | Notificación al responsable de la negociación: pasar la negociación a «Cerrado ganado» |

- **Por qué la condición:** la pestaña del seguimiento existe también en Ventas, que no se toca. Con la condición, un seguimiento de una negociación de Ventas no genera nada.
- **Varios seguimientos en una negociación:** si una negociación tiene más de uno, cada uno que llegue a «Documentos emitidos» crea su propia tarea y su propio aviso.

**Pruebas (18/12/2026, con la tarea dirigida a la persona):**

- **Positiva:** el seguimiento 5 (negociación 19005, embudo Servicios) pasó a «Documentos emitidos».
  - Se creó la tarea 7121, enlazada a la negociación (`D_19005`) y al seguimiento, con fecha límite el 23/12 a las 16:00.
  - Llegó el aviso al comercial.
- **Negativa:** con la condición cambiada por un embudo que no existe (999), el seguimiento 3 pasó a «Documentos emitidos» y no se creó tarea ni aviso.
- **Al terminar:**
  - los seguimientos 3 y 5 volvieron a «Cancelado» y la tarea 7121 se cerró;
  - se pusieron el embudo 57 y Ramiro Telleria;
  - con esos valores no se volvió a probar.

### Qué hace falta antes

- **Permisos:** hoy solo los administradores ven los dos procesos. Un aviso que lleva a un registro que la persona no puede abrir no sirve.
- **Nombres:** los jefes ya están (ver la tabla de «Punto 1 aplicado»). Falta saber quién aprueba los pagos y quién paga en Control administrativo.
- ~~**Calendario**~~ **(corregido el 18/12/2026, con aprobación de la persona):**
  - En Configuraciones de la cuenta › Horario laboral, sábado y domingo quedaron como fin de semana.
  - Los feriados son ahora los fijos de Bolivia: 01.01, 22.01, 01.05, 21.06, 06.08, 02.11 y 25.12. Antes eran 01.01, 04.07, 01.11 y 25.12.
  - El horario sigue de 8:30 a 19:00.
  - Se comprobó con `calendar.settings.get`: `week_holidays` = SA, SU.
  - Afecta a toda la cuenta: tareas, calendario y reglas con horario laboral.
  - **Falta:**
    - El campo solo admite fechas que se repiten cada año, así que los feriados móviles no están. En 2027 son Carnaval (8 y 9/2), Viernes Santo (26/3) y Corpus Christi (27/5). Hay que agregarlos y quitarlos cada año, o dejarlos fuera.
    - Los feriados departamentales tampoco están.
- **Pruebas:** primero con las negociaciones de prueba del embudo 57 y con los avisos dirigidos solo a la persona; después se cambian los destinatarios.

### Para después

- **Con DataMET+** (las integraciones están en pausa): que adjunte los certificados e informes al seguimiento y lo pase a «Documentos emitidos», y que la recalibración salga de la fecha de vencimiento real del certificado.
- **Fuera de Servicios, a decidir con Administración:** mover a «Facturas en Vencidas» las facturas que pasan su fecha de vencimiento y avisar. Afecta también a las facturas de Ventas.

## Integración de los cronogramas de las áreas con Bitrix24 (propuesta corregida el 21/12/2026, no programada)

**Pedido de la persona (21/12/2026):**

1. Soporte técnico y Calibración llenan sus salidas de servicio en su propio cronograma interno, y la salida se refleja en el cronograma general.
2. Cuando Comercial llena una fecha de servicio en Bitrix24, se le avisa si Calibración, Soporte técnico o ambos ya tienen servicios ese día.

Reemplaza la propuesta del 18/12/2026, que partía del cronograma general como si fuera el de las áreas.

**Lo que hay hoy:**

- **Cronograma general (`DATA_CRONOGRAMA`):**
  - Una fila por persona o vehículo y por día. Las filas de una misma ficha comparten `grupo_id`. Ya se puede filtrar por área y también guarda permisos y vacaciones.
  - Desde el 22/04/2026: Soporte técnico 540 tareas y Calibración 477, cerca de 3 por día hábil en cada área.
  - Solo el 8 % tiene referencia (SECA, OTST o cotización) y casi ninguna se marca como «Completado».
- **Calibración › Cronograma:** plan de los equipos y patrones propios, verificaciones y actividades. No tiene clientes ni salidas.
- **Soporte técnico › Próximos servicios:** pronóstico por equipo, a partir de la fecha que sugiere el técnico. No es una agenda de salidas.
- **Bitrix24:** «Fecha programada» del seguimiento (`UF_CRM_7_FECHA_PROGRAMADA`) y «Fecha ejecución (Cronog)» de la negociación (`UF_CRM_1727888670299`), que se llena a mano y casi siempre después del servicio.

**Propuesta:**

1. **Un solo registro, no dos cronogramas que se copian.**
   - La salida se guarda una vez. El cronograma del área y el general son dos vistas del mismo dato: `DATA_CRONOGRAMA`, más una tabla de cabecera de la salida.
   - La cabecera guarda área, cliente, planta, servicio, OT, técnicos, vehículo, desde y hasta, estado y el id de Bitrix24.
   - Copiar entre dos tablas haría que se contradigan cuando alguien edite una de las dos.
2. **Pestaña «Salidas» en cada módulo.**
   - Calibración: junto a su plan interno, que no cambia ni pasa al general.
   - Soporte técnico: junto a «Próximos servicios». Un próximo servicio es un pronóstico: pasa al general solo cuando se convierte en salida.
3. **El aviso mide disponibilidad, no si «hay algo».**
   - Con cerca de 3 tareas por día hábil en cada área, avisar que «ya hay un servicio» saltaría casi siempre y se dejaría de leer.
   - Resultado por área: Libre, Con cupo («2 de 4 técnicos ocupados») o Lleno. Los permisos y las vacaciones cuentan como ocupado.
   - Qué personas cuentan y desde cuándo es «Lleno» se configura por área en una pantalla.
4. **La fecha de Comercial es una propuesta; la confirma el área.**
   - Comercial llena «Fecha solicitada». DataMET+ responde en la ficha con la disponibilidad y avisa al responsable.
   - La solicitud aparece en la bandeja «Por programar» del área. Al confirmar se crea la salida y se escribe «Fecha programada» en el seguimiento.
   - El aviso no bloquea.
5. **Ver antes de elegir.** DataMET+ publica las salidas en un calendario de Bitrix24 por área, solo como reflejo.

**Condiciones técnicas:**

- **Plan de Bitrix24 (por comprobar, decide el punto 2):** según la ayuda oficial, los webhooks y las aplicaciones locales necesitan un plan «Vibe+». El acceso que ya existía «may continue during the transition period», hasta una fecha que depende de la suscripción ([acceso a REST](https://apidocs.bitrix24.com/first-steps/access-to-rest-api.html), leído el 21/12/2026). El plan vigente es Professional, sin Vibe+.
  - Señal rápida: la última sincronización correcta en DataMET+ › Comercial › Negociaciones Bitrix24.
- **El aviso no es instantáneo.** DataMET+ está en la red interna y Bitrix24 no puede llamarlo: DataMET+ consulta cada pocos minutos.
- **Permisos del webhook:** `crm` para la ficha, `calendar` para los calendarios y el de notificaciones para avisar. Su usuario tiene que poder leer y editar «Seguimiento del servicio».
- **Campo «Reservar recurso» de Bitrix24:** descartado por ahora. La documentación de la API permite listar reservas, no crearlas, así que DataMET+ no podría cargar ahí lo ocupado.

**Orden sugerido:** (1) «Salidas» en los dos módulos con el general como reflejo, que no depende de Bitrix24; (2) comprobar la conexión; (3) calendario por área en Bitrix24; (4) fecha solicitada, disponibilidad y confirmación.

**Nota:** el 18/12/2026 `backend/.env` apuntaba a la base de producción DataMET. Los datos del cronograma de esta sección salieron de ahí, solo con lecturas. El 21/12/2026 el usuario de `.env` no pudo entrar a DataMET_prueba: hay que resolverlo antes de programar.

## Falta decidir

- Si adjuntar los PDF y mover la etapa se hace solo o con confirmación.
- Dónde quedan los PDF en Bitrix24: campo de archivos de la negociación o Drive.
- Cómo se enlaza el registro de ServiceMET con la negociación.
- Rangos de precio: los 6 de la tabla actual (A–F) o 3.
- Quién mueve cada etapa (Comercial o el área).

## Falta en la cuenta de prueba

- Probar que las reglas redirigidas copien a «Por programar».

# Cotización de servicios en Bitrix24 (ficha nativa)

Armada el 07/12/2026 en la cuenta de prueba (`b24-9nm4xi`). El 08/12/2026 se pasaron a la cuenta real las etapas de la cotización y el campo «Tipo de cotización» (ver «En la cuenta real»).

## Por qué

- Comercial no quiere una precotización con diseño propio ([comercial-precotizacion-bitrix.md](comercial-precotizacion-bitrix.md)). Usa la ficha nativa de la cotización.
- Comercial cotiza por clase y cantidad (por ejemplo, 10 balanzas: 5 de clase I y 5 de clase II), no equipo por equipo.
- Sistemas necesita la lista de equipos con su código Métrica para preparar las órdenes de trabajo de Calibración y Soporte Técnico en ServiceMET y DataMET+. Esa lista va como **anexo** del documento: es informativa y no cambia el precio.
- La cotización debe decir qué se cotiza: Calibración, Soporte técnico o los dos.
- La ficha nativa es la misma para todos los casos, pero las condiciones cambian según lo que se cotiza. Por eso, el 08/12/2026 se decidió **una plantilla de documento por caso** (siete, ver «Plantillas por tipo de cotización»), en vez de un formulario propio para crear la cotización.

## Cómo se arma una cotización

1. En la negociación, botón «Cotización» (o Cotizaciones › Crear). Empieza en «Precotización».
2. Elegir **«Tipo de cotización»**. Es obligatorio: sin él, Bitrix24 no guarda.
3. En «Productos», una fila por clase o por servicio, con su cantidad. El precio sale del catálogo y se puede cambiar.
4. Opcional: en la pestaña «Equipos DataMET», agregar al anexo los equipos del cliente (falta subirla, ver abajo).
5. Pasar a «Precotización en revisión»: los jefes reciben un aviso al momento y otro a las 6 horas laborales.
6. «Documento» › la plantilla del caso (por ejemplo «Cotización - Venta + Calibración»): genera el documento con sus condiciones y, si hay servicio, con el anexo. Pasar a «Enviado al cliente».
7. Cerrar como «Aceptado», «Declinado» o «Analizar declinación».

## Qué quedó en la cuenta de prueba

### Etapas de la cotización

| Código | Nombre | Orden |
|---|---|---|
| `DRAFT` | Precotización (antes «Nuevo») | 10 |
| `PRECOT_REVISION` | Precotización en revisión | 14 |
| `SENT` | Enviado al cliente | 20 |
| `APPROVED` | Aceptado (éxito) | 30 |
| `DECLAINED` | Declinado (fracaso) | 40 |
| `APOLOGY` | Analizar declinación (fracaso) | 50 |

- Se borró la etapa `PRECOT_ARMADO` («Precotización» de la pestaña anterior). Sus 4 cotizaciones de prueba pasaron antes a `DRAFT`.
- Las reglas de automatización solo están en «Precotización en revisión»: una notificación inmediata y otra a las 6 horas laborales (`/crm/type/7/automation/0/`).

### Campo «Tipo de cotización» (antes «Servicio cotizado»)

`UF_CRM_1796657583`, lista, obligatorio, una sola opción, visible en la lista de cotizaciones. El 08/12/2026 se le agregaron los casos con venta y se renombró: cada valor corresponde a una plantilla de «Documento».

| ID | Valor | Código (`XML_ID`) |
|---|---|---|
| 772 | Venta | `VENTA` |
| 766 | Calibración | `CAL` |
| 768 | Soporte técnico | `ST` |
| 774 | Venta + Calibración | `VENTA_CAL` |
| 776 | Venta + Soporte técnico | `VENTA_ST` |
| 778 | Venta + Calibración + Soporte técnico | `VENTA_CAL_ST` |
| 770 | Calibración + Soporte técnico (antes «Calibración y soporte técnico») | `CAL_ST` |

Los valores que ya existían conservan su ID: la cotización 24 sigue con `CAL_ST`. DataMET+ debería leer el código, no el texto.

### Catálogo

Servicios en USD, con **precios inventados**. Las clases son las de OIML R 76 (I a IIII) hasta que Comercial pase su lista: la tabla de precios de DataMET usa 6 rangos (A–F).

| Sección | Servicio | Precio |
|---|---|---|
| Calibración (`calibracion`) | Calibración de balanza clase I | 150 |
| | Calibración de balanza clase II | 110 |
| | Calibración de balanza clase III | 80 |
| | Calibración de balanza clase IIII | 60 |
| Soporte técnico (`soporte_tecnico`) | Diagnóstico | 50 |
| | Mantenimiento preventivo regular | 70 |
| | Mantenimiento preventivo avanzado | 110 |
| | Mantenimiento correctivo | 90 |
| | Ajuste metrológico en linealidad | 60 |
| | Instalación | 150 |

### Plantillas por tipo de cotización (versión 5, 08/12/2026)

Siete plantillas, en el orden que pidió Comercial. Bitrix24 toma el nombre del archivo como nombre de la plantilla:

| # | Archivo / nombre en «Documento» | Referencia | Anexo |
|---|---|---|---|
| 1 | Cotización - Venta | VENTA DE BALANZAS | No |
| 2 | Cotización - Calibración | SERVICIOS DE CALIBRACIÓN | Sí |
| 3 | Cotización - Soporte técnico | SERVICIOS DE SOPORTE TÉCNICO | Sí |
| 4 | Cotización - Venta + Calibración | VENTA DE BALANZAS Y SERVICIOS DE CALIBRACIÓN | Sí |
| 5 | Cotización - Venta + Soporte técnico | VENTA DE BALANZAS Y SERVICIOS DE SOPORTE TÉCNICO | Sí |
| 6 | Cotización - Venta + Calibración + Soporte técnico | VENTA DE BALANZAS Y SERVICIOS DE CALIBRACIÓN Y SOPORTE TÉCNICO | Sí |
| 7 | Cotización - Calibración + Soporte técnico | SERVICIOS DE CALIBRACIÓN Y SOPORTE TÉCNICO | Sí |

- Todas tienen el formato de la versión 4 (encabezado, tabla, total, nota, condiciones, datos de pago, firma, pie). La referencia es fija en cada plantilla: ya no sale del campo «Tipo de cotización».
- **Condiciones**, por bloques, en este orden:
  - «VENTA DE BALANZAS» si hay venta;
  - «GENERALES» (o «GENERALES DEL SERVICIO» si también hay venta) si hay algún servicio;
  - las dos secciones de calibración del original si hay calibración;
  - las dos de soporte técnico si hay soporte.
- **Administrativos:** confirmación del pedido, del servicio o de los dos; «Plazo de entrega» si hay venta; «Programación y ejecución del servicio» si hay servicio; forma de pago de la venta, del servicio o de los dos; validez de 20 días.
- **Lo que está por definir sale en rojo entre corchetes** («[a definir]»). Comercial tiene que pasar el texto:
  - venta: lugar de entrega, garantía, instalación y capacitación, plazo de entrega y forma de pago;
  - soporte técnico: sus dos secciones de condiciones, vacías en el original.
- **Firma:** «Encargado(a) de Ventas» (solo venta), «Encargado(a) de Servicios» (solo servicios) o «Encargado(a) Comercial» (venta y servicios). Falta que Comercial lo confirme.
- **Pie:** «GESTIÓN COMERCIAL» si hay venta, si no «GESTIÓN DE SERVICIOS»; «Cotización de venta», «de servicios» o «de venta y servicios».
- **Anexo de equipos** solo si hay calibración o soporte: la venta es de equipos nuevos, que todavía no tienen código Métrica.
- Se generan las siete con `python integraciones/bitrix24/plantilla-cotizacion/generar.py CARPETA`. Están en `docs/respaldo-bitrix-2026-11-30.local/plantillas-cotizacion/`.
- **Falta subirlas** a la cuenta de prueba y revisar el PDF de cada una. Después, borrar la plantilla 10, que queda reemplazada por la 2.

### Plantilla del documento (versiones 1 a 4)

- Las versiones 1 a 4 eran una sola plantilla de servicios. Copias en `docs/respaldo-bitrix-2026-11-30.local/`: `cotizacion-servicios-v1.docx` a `-v4`.
- En la cuenta de prueba es la plantilla 10, «Cotización de Servicios» (versión 4, subida el 08/12/2026): vinculada a Cotización, para todos los usuarios, con la numeración de «Cotización (España)». Las plantillas 6 (versión 1) y 8 (versión 3) ya no están.
- Se carga desde una cotización: «Documento» › «Agregar nueva plantilla» › «Cargar». No está en el menú de CRM. También en `/crm/documents/templates/`.
- **Versión 2:** el anexo usa `{UfCrm692e148f5f5aa~mfirst=n,mseparator=2}`, un equipo por línea. Sin ese modificador, Bitrix24 junta los valores del campo múltiple con comas en un solo párrafo, y como los equipos llevan comas decimales («d = 0,01 g») no se lee bien.

**Versión 3 (08/12/2026): formato de las cotizaciones de DataMET.** Copia el diseño del PDF de una cotización de DataMET que pasó la persona (hoja A4 y sus colores):

- Encabezado solo en la primera página, como en el original: logo a la izquierda con www.metrica.com.bo, y las oficinas de La Paz y Santa Cruz a la derecha. Va en el cuerpo, no en la cabecera de Word.
  - El logo (`logo-metrica.png`, 2373 × 739 px, fondo transparente) se sacó de ese PDF.
  - Las direcciones son texto: se ven nítidas y se corrigen en `generar.py`.
- «La Paz, 08 de diciembre de 2026», «CITE: {número del documento}», «Señores:», compañía, «Atn.:» contacto.
- «REF.- COTIZACIÓN DE SERVICIOS DE CALIBRACIÓN Y SOPORTE TÉCNICO»: el servicio cotizado en mayúsculas.
- Tabla con título azul: ítem, descripción (servicio y detalle del catálogo), cantidad, precio unitario e importe, sobre fondo gris. Debajo, «TOTAL FINAL» en banda celeste e «Incluye impuestos de ley.».
- Recuadro amarillo «NOTA ADICIONAL:» con el campo «Condiciones» de la cotización.
- «CONDICIONES DEL SERVICIO» con los mismos títulos y textos del original. Lo administrativo va en dos columnas.
- «DATOS DE PAGO» con banco, número y titular de la cuenta de «Mi compañía». Ningún número de cuenta queda escrito en la plantilla.
- Despedida, firma con el nombre del responsable y «Encargado(a) de Servicios», «CC. Arch.».
- Anexo en página aparte, con barra azul.
- Pie en todas las páginas: «GESTIÓN DE SERVICIOS - Bitrix24» y «METRICA LTDA. - Cotización de servicios - Página X de Y». No lleva marcadores de Bitrix24: no se sabe si los reemplaza en el pie.

Diferencias con el original:

- No hay columna «CÓDIGO», porque se cotiza por clase y no por equipo. Los códigos van en el anexo.
- No hay filas «TOTAL DEL SERVICIO» ni «Logística». Si se cobra logística, va como una fila más.
- No va el QR de pago: no se sabe si es fijo.
- Erratas corregidas en las condiciones (revisar con Calidad):
  - «dentro el» → «dentro del»;
  - comilla suelta en «N° "IBMETRO DTA-CET-041»;
  - «Guía SIMMWG7/cg-01/v.00» → «Guía SIM MWG7/cg-01/v.00»;
  - «METRICALtda.s i al algún equipo … presente» → «METRICA Ltda. si algún equipo … presenta»;
  - punto final en «ley boliviana vigente».
- Las secciones «SERVICIO DE SOPORTE TÉCNICO» y «DE LA PRESTACIÓN DEL SERVICIO (Balanzas)» están vacías, como en el original.

**Comprobado con la versión 3** (plantilla 8 de la cuenta de prueba, documento 4 de la cotización 24, 08/12/2026):

- El encabezado calza bien: logo nítido a la izquierda y las dos oficinas a la derecha, solo en la primera página.
- Salen la fecha con el mes en castellano («La Paz, 08 de diciembre de 2026»), el servicio en mayúsculas en la referencia y el total «$1,120.00».
- El nombre del responsable sale con `{AssignedFormattedName}`.
- El anexo sale un equipo por línea, con `~mfirst=n,mseparator=2`.
- El pie de página se conserva, con «Página X de 4».
- El PDF tiene 4 páginas: 1 cotización y condiciones; 2 condiciones, lo administrativo y la despedida; 3 la firma; 4 el anexo.
- «Datos de pago» sale con huecos («Cuenta corriente del , Nº a nombre de .»): la cuenta de prueba no tiene datos bancarios en «Mi compañía».

**Versión 4 (08/12/2026), lo que se corrigió:**

- **Letra:** el conversor a PDF de Bitrix24 no tiene Century Gothic y la cambió por una letra con serifas. Ahora es Arial, que el conversor tiene.
- **«Son: …»:** `{TotalSum~W=Y,NS=N}` no escribe el total en palabras, solo repite «$1,120.00». Se quitó la línea.
- **Firma:** quedaba sola en una página. Ahora la despedida va pegada a la firma.

**Comprobado con la versión 4** (plantilla 10, documento 10 de la cotización 24, 08/12/2026): el PDF sale con letra sin serifas y en 3 páginas.

1. Encabezado, cotización, total y el comienzo de las condiciones.
2. El resto de las condiciones, lo administrativo, los datos de pago y la despedida junto con la firma.
3. El anexo, un equipo por línea.

Ya no sale «Son: …». La vista previa de Bitrix24 tarda unos segundos en mostrar el texto: al principio se ven solo las barras de color.

En esta computadora no se pudo ver la plantilla con Word: al abrirlo por automatización se queda colgado, incluso con un archivo que Bitrix24 ya aceptó. La estructura del XML se revisa con un script, y el resultado real se ve en el PDF que genera Bitrix24.

### Anexo de equipos

- Va en el campo de la cotización «Datos del instrumento» (`UF_CRM_692E148F5F5AA`, texto múltiple): una línea por equipo, que empieza con el código Métrica (`0032-61-… · BALANZA · …`).
- Lo llena la pestaña «Equipos DataMET» de la cotización (`integraciones/bitrix24/equipos-cotizacion`, fase 4). Lee la lista que DataMET+ escribe en la compañía (`UF_CRM_1795618071`) y no escribe nada en DataMET.
- La versión 2 solo cambia los textos («Agregar al anexo», «En el anexo»…) y explica que es opcional y que el precio va por clase. Copia: `docs/respaldo-bitrix-2026-11-30.local/equipos-cotizacion-v2.zip`.

### Lo que se quitó

- La pestaña «Precotización» de las negociaciones (app 62). La app sigue instalada, con su enlace en el menú, y el campo `UF_CRM_PRECOT_COSTOS` sigue en las cotizaciones.

## Cotización de muestra

Cotización 24, «Ejemplo 4 · Calibración y soporte por clase (inventado)», de la negociación 42 y la compañía 2 («Empresa Inventada Uno», código 0032, con los 102 equipos reales de ese cliente).

| Servicio | Cantidad | Precio | Importe |
|---|---|---|---|
| Calibración de balanza clase II | 6 | 110 | 660 |
| Calibración de balanza clase III | 4 | 80 | 320 |
| Mantenimiento preventivo regular | 2 | 70 | 140 |
| **Total** | | | **1.120 USD** |

Tipo de cotización: «Calibración + Soporte técnico». Etapa: Precotización. Anexo: los 3 primeros equipos de la compañía, escritos por la API el 08/12 para probar el documento, mientras falta la pestaña.

## Comprobado (07/12/2026)

- Guardar sin «Servicio cotizado» no se puede: «The required field Servicio cotizado is missing.»
- Al escribir «clase II» en Productos aparecen las clases con su precio. Bitrix24 calcula el importe.
- La cotización quedó con 1.120 USD y las 3 filas (leído por la API). En pantalla, el resumen decía 1.050 justo después de cambiar una cantidad: se actualiza al recargar.
- Las filas nuevas se agregan arriba. Se pueden arrastrar para ordenarlas.
- El tablero de cotizaciones sin filtro muestra las tres columnas. **El filtro «En progreso» solo incluye «Precotización» y «Enviado al cliente»:** oculta «Precotización en revisión».

## Comprobado con el documento (08/12/2026)

- Los marcadores se vinculan solos: «Servicio cotizado» sale como texto («Calibración y soporte técnico»), y también la compañía, las fechas y el total.
- El documento de prueba de la cotización 24 (documento 2) trae el servicio, el cliente, las fechas, la tabla con número, servicio, detalle del catálogo, cantidad, precio e importe, y el total «$1,120.00». Las filas salen en el orden de la cotización.
- Los precios de las filas salen sin formato (70, 140) y el total con formato ($1,120.00), igual que en la plantilla de Bitrix24 «Cotización (España)».
- Arriba no sale el nombre de la empresa, ni teléfono, correo y web, porque la cuenta de prueba no tiene datos en «Mi compañía». «Atención» sale vacío porque la cotización no tiene contacto.
- El número es el del documento («N.º 1»), no el de la cotización (12).
- El anexo salió en un solo párrafo separado por comas: se corrige en la versión 2. Un salto de línea dentro de un valor sí sale como línea nueva.
- Guardar el anexo por la API en una cotización vieja sin «Servicio cotizado» funciona: el campo obligatorio solo frena el formulario.

## Falta

- **Subir las siete plantillas** de `docs/respaldo-bitrix-2026-11-30.local/plantillas-cotizacion/` (desde una cotización: «Documento» › «Agregar nueva plantilla» › «Cargar», una por una), revisar el PDF de cada una y borrar la plantilla 10.
- Que Comercial pase lo que sale en rojo en las plantillas: condiciones de venta y de soporte técnico, plazo de entrega y forma de pago de la venta. También que confirme el cargo de la firma.
- Agregar al catálogo una sección de venta de balanzas.
- Cargar en «Mi compañía» los datos bancarios (banco, número y titular), en la cuenta de prueba para verlos y en la real antes de usarla: la plantilla los pone en «Datos de pago».
- **Subir la pestaña** `equipos-cotizacion-v2.zip` como aplicación local estática «Equipos DataMET», permisos `crm` y `placement`. Al abrirla: campo de la compañía `UF_CRM_1795618071`, «Todos los usuarios» (solo para mí da error) y «Guardar e instalar la pestaña».
- Recorrer las etapas con la cotización 24 y ver la alerta de 6 horas.
- Agregar «Precotización en revisión» al filtro «En progreso» y guardarlo para todos.
- Que Comercial pase su lista real de clases y servicios, sus precios y su plantilla de cotización.

## DataMET+ y las órdenes de trabajo (idea, no programada)

1. DataMET+ lee las cotizaciones que pasan a «Aceptado».
2. Con «Tipo de cotización» decide si prepara una orden de Calibración (`CAL` en el código), una de Soporte Técnico (`ST`) o las dos. La venta sola (`VENTA`) no genera orden.
3. Toma los equipos del anexo por su código Métrica. Si la cantidad de las filas no coincide con los equipos del anexo, avisa.
4. Deja la orden como borrador para que el área la revise. Un equipo que no está en DataMET lo registra el técnico en sitio (regla de oro: Comercial nunca crea ni corrige equipos).

## En la cuenta real (`b24-nxcf6f`, 08/12/2026, con aprobación de la persona)

Antes del cambio había 5 cotizaciones, todas en «Nuevo», y ninguna plantilla de Métrica. «Mi compañía» (METRICA LTDA.) tiene una cuenta bancaria completa, así que «Datos de pago» sale lleno.

**Hecho:**

- Etapa `DRAFT` (ID 131): «Nuevo» → **«Precotización»**. Las 5 cotizaciones solo cambian de nombre de etapa.
- Etapa nueva **«Precotización en revisión»**: `PRECOT_REVISION`, ID 907, orden 14, entre «Precotización» y «Enviado al cliente».
- Campo nuevo **«Tipo de cotización»**: `UF_CRM_TIPO_COTIZACION` (ID 1153), lista, obligatorio, una opción, visible en la lista y el filtro. Quien edite una de las 5 cotizaciones viejas tendrá que elegirlo.

| ID | Valor | Código (`XML_ID`) |
|---|---|---|
| 1193 | Venta | `VENTA` |
| 1195 | Calibración | `CAL` |
| 1197 | Soporte técnico | `ST` |
| 1199 | Venta + Calibración | `VENTA_CAL` |
| 1201 | Venta + Soporte técnico | `VENTA_ST` |
| 1203 | Venta + Calibración + Soporte técnico | `VENTA_CAL_ST` |
| 1205 | Calibración + Soporte técnico | `CAL_ST` |

El código del campo no es el de la cuenta de prueba (`UF_CRM_1796657583`). Las plantillas no lo usan; el anexo usa «Datos del instrumento», que tiene el mismo código en las dos cuentas (`UF_CRM_692E148F5F5AA`).

**Plantillas en la cuenta real (subidas por la persona el 08/12/2026):** n.º 37 a 49, una por caso, vinculadas a Cotización y para todos los usuarios. Bitrix24 les asignó la numeración 4, «Cotización de servicios», con formato `CS-{NUMBER}-19`: el CITE sale como «CS-5-19». Hay que elegir otra numeración. El nombre de la 37 quedó con un espacio al final («Cotización - Venta »).

**Comprobado el 09/12/2026** en la cotización 121 «PRUEBAS DE COTIZACIONES» de la persona (EMBOL - LA PAZ, 12.000 Bs., sin productos ni anexo), documentos 169 a 181:

- Páginas: «Venta» tiene 2 (cotización y condiciones; despedida y firma). Las demás tienen 3 (la tercera es el anexo).
- Salen bien:
  - referencia, condiciones y administrativos de cada caso;
  - texto en rojo solo donde falta;
  - cargo de la firma y pie;
  - contacto, compañía, total en bolivianos («12.000,00 Bs.-») y el banco de «Mi compañía».
- **Errores (versión 5):**
  - La fecha sale «09 de diciembre de 1». En la cuenta real, `{DocumentCreateTime~format=Y}` devuelve «1»: Bitrix24 toma el valor «Y» como un «sí». En la cuenta de prueba salía bien.
  - «a nombre de METRICA LTDA..»: el titular de la cuenta ya termina en punto y la plantilla agregaba otro.
- **Versión 6** (`docs/respaldo-bitrix-2026-11-30.local/plantillas-cotizacion-v6/`):
  - la fecha va en un solo marcador, `{DocumentCreateTime~format=d \d\e F \d\e Y,letterCase=lower}`;
  - sin el punto final después del titular.
  - Falta probarla: primero reemplazar solo «Cotización - Calibración» y revisar el PDF; si sale bien, reemplazar las otras 6.

**Falta en la cuenta real:**

1. Las dos notificaciones de «Precotización en revisión» (al momento y a las 6 horas laborales): falta saber quiénes las reciben.
2. Revisar el catálogo real antes de crear las secciones y servicios con los precios de Comercial.
3. Reemplazar las siete plantillas por la versión 6 y elegir su numeración. Solo «Cotización - Calibración» está completa: las demás tienen texto en rojo hasta que Comercial pase sus condiciones.
4. Activar la fase 4 de DataMET+ e instalar la pestaña «Equipos DataMET» ([comercial-equipos-cotizacion.md](comercial-equipos-cotizacion.md)).
5. Corregir el filtro «En progreso».

# Pestaña «Precotización» en Bitrix24

Probada el 01/12/2026 en la cuenta de prueba (`b24-9nm4xi`). **No está en la cuenta real.**

> **07/12/2026: Comercial no quiere esta pestaña.** Prefiere armar la precotización en la ficha nativa de la cotización, con precios por clase y cantidad. La lista de equipos con código Métrica pasa a ser un anexo del documento final. No instalar esta pestaña en la cuenta real. Ese mismo día se quitó de la cuenta de prueba y se borró la etapa `PRECOT_ARMADO`: lo nuevo está en [cotizacion-servicios-bitrix.md](cotizacion-servicios-bitrix.md).

## Cómo funciona

1. En una negociación de Ventas, la pestaña «Precotización» permite cargar los costos en tres grupos: catálogo Mettler Toledo, almacén interno, y externos y especiales. También el número de técnicos, los días de viaje y notas.
2. Al enviarla, cada área responde «Sin observaciones» u «Observar» con el motivo. Solo responde quien se eligió en la configuración.
3. Si un área observa, se corrige y se reenvía: el plazo empieza de nuevo y se revisa completa.
4. Cuando las dos áreas responden sin observaciones, una persona la pasa a cotización. Si se cumple el plazo sin respuesta, también puede pasarla y queda anotado. Nada se aprueba ni se mueve solo.
5. Al pasar, los ítems van a la cotización con descripción y cantidad, **sin costos ni precios**: el precio se completa allí.

Cada cambio queda en el historial de la precotización. Los envíos, las respuestas, las reaperturas y el paso a cotización dejan además un comentario en la negociación.

## Dónde se guarda

- Cada precotización es una **cotización de Bitrix24** vinculada a la negociación, con su número de versión.
- Los costos y la revisión van en el campo `UF_CRM_PRECOT_COSTOS`. No van en la tabla de productos, así el documento para el cliente no los imprime.
- Ese campo es de un tipo propio de la app (`campo.html`): en la ficha muestra versión y estado, sin costos. No es un secreto: quien tenga permiso de lectura sobre la cotización puede verlos en la pestaña, o agregando esa columna a una lista o exportación.
- La primera versión usaba un campo de texto (`UF_CRM_PRECOT_DATOS`) que se veía en la ficha. Las precotizaciones de prueba hechas con ella no aparecen en la versión nueva.
- La app no tiene servidor, claves ni conexión con DataMET. Bitrix24 aloja sus páginas y todo se hace con los permisos de quien la usa.

| Estado en la pestaña | Estado de la cotización |
|---|---|
| En armado, observada o revisada | Precotización (`PRECOT_ARMADO`) |
| En revisión | Precotización en revisión (`PRECOT_REVISION`) |
| Pasó a cotización | Nuevo (`DRAFT`) |

Los dos estados van después de «Nuevo» para que las cotizaciones comunes sigan empezando allí.

## Instalar en la cuenta de prueba

1. Verificar que la dirección sea `b24-9nm4xi.bitrix24.es`.
2. Recursos para desarrolladores › Otro › Aplicación local: tipo estático, nombre «Precotización», subir `precotizacion-v5.zip`, permisos `crm` y `placement`. Lo hace la persona.
3. Abrir la app: «Crear lo que falta» crea el tipo de campo, el campo y los dos estados. Elegir quién revisa y «Guardar e instalar la pestaña».
4. En las reglas de automatización de las cotizaciones, estado «Precotización en revisión», agregar dos notificaciones a los jefes, **en paralelo**: una inmediata y otra a las 6 horas laborales. La pestaña no envía esos avisos.

**Para actualizarla:** subir el .zip nuevo en la misma aplicación, abrirla, «Crear lo que falta» si aparece y «Guardar e instalar la pestaña».

Cada persona puede arrastrar la pestaña desde «Más» hasta el lado de «Cotizaciones».

Para volver a generar el .zip:

```powershell
Compress-Archive -Path integraciones\bitrix24\precotizacion\* -DestinationPath docs\respaldo-bitrix-2026-11-30.local\precotizacion-v5.zip -Force
```

## Apagado

En la app, «Quitar la pestaña». Las precotizaciones guardadas no se borran.

## Comprobado en la cuenta de prueba (01/12/2026, primera versión)

- La pestaña se instala en negociaciones con el .zip y los permisos `crm` y `placement`. En otros embudos muestra un mensaje.
- Arma, envía, observa, corrige, reenvía, responde y pasa a cotización. Los ítems llegan con precio 0.
- El aviso inmediato llegó al enviar (10:19:49 y 10:22:42).
- La alerta se cancela al observar y empieza de nuevo al reenviar: llegó una sola vez.
- Con el filtro habitual «En progreso», las precotizaciones no aparecen en «Cotizaciones» ni en su tablero.
- Cada paso deja un comentario en la negociación.

## Comprobado con la versión 3 (01/12/2026, 13:22 a 13:27)

- Se instala y reemplaza la pestaña anterior: queda una sola. La configuración se conserva.
- **La ficha de la cotización ya no muestra costos.**
- El recorrido completo funciona con el campo nuevo, con decimales (3 × 150,50 = 451,50) y precio 0 en la cotización.
- Al reinstalar, la pestaña vuelve a «Más»: cada persona debe arrastrarla otra vez. La dirección de las páginas cambia con cada subida del .zip.
- Bitrix24 exige `TITLE` al actualizar el tipo de campo, aunque la documentación lo da por opcional.

## Comprobado con la versión 4 (02/12/2026)

- La configuración marca «Servicios» como embudo de servicios y encuentra los campos «Equipos DataMET» (compañía) y «Datos del instrumento» (cotización).
- En la negociación «Ejemplo 4» (Servicios) la lista leyó los 9 equipos de la compañía. Se agregaron los 9 y uno no registrado: el resumen dijo «10 equipos: 9 de DataMET y 1 por registrar» y el total fue 5.330 USD.
- Envío, respuesta de las dos áreas y paso a cotización funcionan. La cotización 14 quedó en «Borrador» con 10 filas a precio 0 y los 10 equipos en «Datos del instrumento», incluido «NUEVO · … · por registrar».
- **La ficha de la cotización ya muestra el texto correcto:** «Versión 1 · Pasó a cotización…» en lugar de «Sin precotización.».
- La alerta de 6 horas laborales sobre una cotización llegó el 02/12 a las 9:23:58 (la cotización 8 se envió el 01/12 a las 13:23:52).
- En el panel angosto de Bitrix24, la descripción del equipo quedaba apretada y los campos del equipo nuevo, estrechos. Se corrigió en la versión 5.

## Versión 5 (07/12/2026, subida y comprobada)

- Cada equipo ocupa dos líneas: arriba el código, el instrumento y sus datos a todo el ancho; abajo servicio, costo y subtotal. Los títulos de las columnas se ven también en pantalla angosta.
- En el equipo no registrado, instrumento y datos van uno al lado del otro y bajan a dos líneas si no hay espacio.
- Solo cambia cómo se ve: los datos que se guardan y lo que llega a la cotización son los mismos. Pasó las pruebas de reglas y el recorrido simulado a 1180, 700 y 375 píxeles de ancho.
- En la cuenta de prueba se instaló con la configuración intacta y reemplazó la pestaña anterior. En «Ejemplo 4» se ven bien en el panel de Bitrix24 la versión 2 (borrador con 10 equipos, incluido el no registrado) y la versión 1 (solo lectura).

## Falta comprobar en Bitrix24

- Que guardar la ficha de la cotización en modo edición no pise los datos de la pestaña.
- La puntualidad de la alerta: con 10 minutos, la primera llegó a las 10:46:28 (debía ser 10:32:42) y la segunda a las 12:30:36 (debía ser 12:28:58), en el mismo segundo de una consulta al portal. Parece que Bitrix24 la envía cuando hay actividad; no está confirmado. Las de negociaciones llegaron a los 2 o 3 segundos.
- Que Calibración y Soporte tengan permiso para modificar cotizaciones: lo necesitan para responder.
- Que la mención en el comentario avise a la persona responsable.

## Falta decidir

- Quiénes revisan por cada área, y el horario y feriados reales.
- Moneda de los costos (hoy usa la de la negociación).
- Si se agrega precio de venta y margen.
- Si los ítems se eligen del catálogo y del almacén (hoy se escriben).

# Equipos de DataMET en las cotizaciones de Bitrix24 (Comercial, fase 4)

Al armar una cotización en Bitrix24, Comercial ve en la pestaña «Equipos DataMET» los equipos activos de la planta del cliente y elige cuáles cotizar. Es la opción recomendada en la propuesta para Comercial y Gerencia: una lista mínima y temporal en Bitrix24, sin abrir la red de la oficina.

## Cómo funciona

1. Cada `BITRIX_EQUIPOS_MINUTOS` (2), DataMET+ lee en Bitrix24 las cotizaciones abiertas con movimiento en los últimos `BITRIX_EQUIPOS_DIAS` (90).
2. Para cada compañía de esas cotizaciones toma su «Codigo cliente», arma desde `DATA_EQUIPOS` la lista de los equipos activos de esa planta y la escribe en un campo de la compañía, solo si cambió.
3. En la cotización, la pestaña muestra esa lista. Lo que el comercial marca se copia a «Datos del instrumento» de la cotización, con los permisos de ese comercial.
4. Cuando la compañía pasa 90 días sin cotizaciones abiertas, DataMET+ borra su lista. Las cotizaciones conservan lo que se eligió.

Bitrix24 nunca llama a DataMET+. Solo DataMET+ llama a Bitrix24, por un webhook exclusivo.

Cada línea lleva solo esto:

```
0458-11-023 · Balanza analítica · OHAUS PX224 · Serie B123 · Cap. 220 g · d = 0,0001 g
```

Nunca se envían certificados, resultados, patrones, precios ni otra información de DataMET.

## Piezas

| Archivo | Qué hace |
|---|---|
| `backend/src/services/comercial.bitrix.equipos.domain.js` | Reglas: qué equipos entran, formato de la línea, cuándo enviar, verificar o borrar |
| `backend/src/services/comercial.bitrix.equipos.js` | El ciclo: lee Bitrix24 y DataMET, escribe y registra |
| `backend/src/services/comercial.bitrix.equipos.scheduler.js` | Lo ejecuta cada pocos minutos si está activado |
| `backend/src/services/comercial.bitrix.equipos.config.js` | Variables de `backend/.env` |
| `backend/src/config/migrations/038_comercial_bitrix_equipos.sql` | Estado por compañía y registro de envíos |
| `backend/scripts/bitrix-equipos-simular.js` | Simulación de tamaños, sin Bitrix24 |
| `backend/scripts/bitrix-equipos-retirar.js` | Apagado total: retira todas las listas de Bitrix24 |
| `integraciones/bitrix24/equipos-cotizacion/` | La app de Bitrix24 con la pestaña (se sube como .zip) |
| `backend/tests/comercial.bitrix.equipos.test.js` | Pruebas, con Bitrix24 y la base simulados |

## Configuración (`backend/.env`)

Por omisión está apagada: sin `BITRIX_EQUIPOS_ESCRITURA` no hace nada.

| Variable | Valor |
|---|---|
| `BITRIX_EQUIPOS_ESCRITURA` | `prueba` lee Bitrix24 y DataMET y registra lo que enviaría, sin escribir. `real` escribe. Vacío: apagada |
| `BITRIX_EQUIPOS_WEBHOOK_URL` | Webhook entrante exclusivo, con permiso `crm`, creado por un usuario técnico con permisos limitados. No puede ser el de `BITRIX_WEBHOOK_URL` |
| `BITRIX_EQUIPOS_CAMPO` | Código del campo de la compañía que guarda la lista, por ejemplo `UF_CRM_1764000000` |
| `BITRIX_EQUIPOS_CAMPO_CODIGO` | «Codigo cliente» de la compañía. Por omisión `UF_CRM_1551906532214` |
| `BITRIX_EQUIPOS_MINUTOS` | 1 a 60. Por omisión 2 |
| `BITRIX_EQUIPOS_DIAS` | 7 a 365. Por omisión 90 |
| `BITRIX_EQUIPOS_MAX_BYTES` | 5000 a 200000. Por omisión 60000. Una planta que lo supera no se envía |

## Puesta en marcha

Cada paso se aprueba antes del siguiente. Los marcados con **Bitrix24** cambian el CRM y los hace un administrador.

1. **Migración.** En la base de prueba primero: `pnpm migrate` en `backend`. Crea las tablas `COM_BITRIX_EQUIPOS_*`. No cambia ninguna tabla existente.
2. **Simulación.** `pnpm bitrix:equipos:simular` (o `:prueba` con `.env.test`). Solo lee DataMET. Muestra cuánto ocuparía cada planta, cuáles superan el máximo y qué estados de equipo hay. Entran solo los equipos con estado ACTIVO o sin estado, como en Calibración; BAJA DEFINITIVA, DESACTIVADO o cualquier otro quedan fuera.

   Resultado en `DataMET_prueba` (25/11/2026): 3.324 equipos en 442 plantas; 3.293 entran y 31 quedan fuera (29 BAJA DEFINITIVA, 2 DESACTIVADO). La lista más grande tiene 116 equipos y ocupa 11,9 KB; el 95 % de las plantas no pasa de 29 equipos ni de 2,7 KB. Ninguna supera el máximo de 58,6 KB.
3. **Bitrix24: el campo.** En CRM › Configuración › Campos personalizados › Compañía, crear «Equipos DataMET» de tipo Cadena, **múltiple**. Quitarlo de la vista de la ficha para que no ocupe espacio. Anotar su código (`UF_CRM_…`).
4. **Bitrix24: el acceso.** Con un usuario técnico que solo pueda leer cotizaciones y compañías, y modificar compañías, crear un webhook entrante «DataMET+ equipos» con permiso `crm`. Guardar su URL en `BITRIX_EQUIPOS_WEBHOOK_URL`. Nunca usar el de un administrador.
5. **Modo prueba.** `BITRIX_EQUIPOS_ESCRITURA=prueba` y reiniciar el servidor. Revisar `COM_BITRIX_EQUIPOS_EMPRESAS` y `COM_BITRIX_EQUIPOS_ENVIOS` (modo `prueba`): qué compañías se habrían tocado y con cuántos equipos.
6. **Bitrix24: la pestaña.** Comprimir el contenido de la carpeta (no la carpeta):

   ```powershell
   Compress-Archive -Path integraciones\bitrix24\equipos-cotizacion\* -DestinationPath equipos-cotizacion.zip -Force
   ```

   En Recursos para desarrolladores › Otro › Aplicación local, crear «Equipos DataMET», subir el .zip, con permisos `crm` y `placement`. Al instalarla, indicar el campo del paso 3 y elegir «Solo yo, para probarla».
7. **Prueba con una cotización.** `BITRIX_EQUIPOS_ESCRITURA=real`, reiniciar, crear una cotización de prueba para una compañía con código, esperar dos minutos, abrir la pestaña, agregar instrumentos y generar el documento para ver cómo salen.
8. **Piloto y uso general.** Un comercial con clientes reales; luego abrir la app y elegir «Todos los usuarios».

## Apagado

- **Inmediato:** dejar vacío `BITRIX_EQUIPOS_ESCRITURA` y reiniciar el servidor. Deja de enviar; lo ya enviado queda en Bitrix24 hasta retirarlo.
- **Retirar las listas:** `pnpm bitrix:equipos:retirar` muestra qué compañías tienen lista; con `-- --confirmar` las borra.
- **Quitar la pestaña:** abrir la app «Equipos DataMET» en Bitrix24 y pulsar «Quitar la pestaña», o desinstalarla.
- **Cortar el acceso:** eliminar el webhook «DataMET+ equipos» en Bitrix24.

## Protecciones

- Envía solo en un sentido y solo datos mínimos de equipos activos.
- Webhook exclusivo: si es el mismo de `BITRIX_WEBHOOK_URL`, no arranca.
- Después de cada escritura relee la compañía. Si Bitrix24 no guardó la lista completa, queda con estado ERROR y lo reintenta.
- Una vez al día relee la lista y la corrige si alguien la editó a mano. Si coincide, no escribe, para no llenar el historial de la compañía.
- Una planta que supera el máximo no se envía: una lista incompleta confundiría a Comercial.
- El modo prueba nunca toca listas enviadas de verdad.
- `COM_BITRIX_EQUIPOS_ENVIOS` solo crece: un disparador impide modificarlo o borrarlo.
- La pestaña relee la cotización antes de guardar y confirma después que quedó igual. Conserva lo que el comercial escribió a mano.

## Lo que falta comprobar en Bitrix24

Esto no se pudo probar sin instalar nada y se confirma en los pasos 6 y 7:

- Que el plan permita la pestaña en cotizaciones (`CRM_QUOTE_DETAIL_TAB`) con una app local subida como .zip.
- ~~Que la pestaña se pueda mostrar a un solo usuario~~. Comprobado el 25/11/2026: no se puede. Bitrix24 responde «User mode is not available» a `placement.bind` con `USER_ID` en una app local, así que la pestaña se instala para todos. Para probarla, hacerlo en un horario acordado y quitarla después si hace falta.
- Confirmado el 25/11/2026: la app local estática se crea con el .zip y Bitrix24 sirve sus páginas desde `apps-….bitrix24-cdn.com`. La pestaña aparece en la cotización, en «Más», y agregar instrumentos a «Datos del instrumento» funciona (prueba con «Empresa prueba», código ficticio 9999-99).
- **La plantilla de cotización (ID 35) no imprime «Datos del instrumento»:** solo usa la tabla de productos (descripción, cantidad, precio) y datos de la compañía. Hay que elegir entre agregar ese campo a la plantilla o que la pestaña agregue cada instrumento como una fila de producto con su precio. Depende del procedimiento de Comercial.
- Que la dirección que calcula la app para la pestaña sea la correcta. Si no, se puede cambiar en su configuración.
- Que el portal acepte vaciar un campo múltiple con `[]`; si no, se usa `['']`.
- Si Comercial tiene automatizaciones que se disparan al modificar una compañía, porque cada envío la modifica.

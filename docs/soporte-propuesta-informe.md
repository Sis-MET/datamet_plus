# Propuesta al área de Soporte Técnico — Informe técnico de servicio completo

**Documento para revisión del área** · Preparado por Sistemas · 2026-11-26

Este documento propone un formato más completo y detallado para los 8 informes
de Soporte Técnico (IMPR, IMPA, IMCR, IDIG, INST, AJML, IVFI, IREL). Parte del
informe que hoy emite DataMET+ (`src/features/soporte/domain/plantillas.js`) y
de lo que ServiceMET ya registra.

**Diferencia con Calibración.** Soporte Técnico no es auditado por la DTA ni por
IBMETRO, así que esta propuesta no busca cumplir una norma. Busca que el informe
sea más útil para el cliente y para el área. Los informes de otras empresas y
algunas normas del rubro se usaron solo como fuente de ideas (sección 3).

## 1. Resumen

- **El informe actual describe el estado del equipo, pero no dice si está
  bien.** Las pruebas muestran diferencias en d o e sin un límite con qué
  compararlas, y el cliente tiene que interpretarlas solo.
- **Se propone una primera hoja de resultado**: cómo se recibió el equipo, cómo
  se entregó, si sus pruebas están dentro de tolerancia, las acciones urgentes y
  el próximo servicio. Quien no lea nada más sabe cómo quedó su balanza.
- **Antes y después del servicio**, lado a lado, para que se vea el valor del
  trabajo realizado.
- **Respaldo de lo facturado y de la entrega**: horas, repuestos, fotos antes y
  después, y la conformidad de quien recibe.
- **Recomendaciones con prioridad**, que el cliente entienda y que Comercial
  pueda cotizar.
- **Fallas clasificadas e historial del equipo**, para ver fallas repetidas y
  planificar repuestos.
- **Una parte se puede hacer ya, sin tocar ServiceMET**: ServiceMET registra
  datos que el informe no imprime. Por ejemplo, las **pruebas iniciales del
  preventivo avanzado**, la hora de inicio y fin y una foto por cada ítem
  revisado (sección 9).

## 2. Para qué sirve

| Objetivo | Para quién | Qué lo logra |
|---|---|---|
| Entender el resultado sin leer todo el informe | Cliente | Hoja de resultado con ✓/✗ |
| Ver qué mejoró el servicio | Cliente, Comercial | Pruebas y fotos antes y después |
| Respaldar lo facturado y evitar reclamos | Área, Comercial | Horas, repuestos, conformidad de quien recibe |
| Generar trabajo nuevo | Comercial | Recomendaciones con prioridad, repuestos recomendados, próximo servicio |
| Aprender de las fallas | Área | Fallas clasificadas, historial del equipo |
| Dar una imagen profesional | Todos | Un formato a la altura del de los fabricantes |

## 3. De dónde salen las ideas

| Fuente | Idea que se toma |
|---|---|
| **METTLER TOLEDO**: descripciones de servicio, *Health Check* de básculas camioneras, *GWP Verification* | Resultados **antes y después** (*as found / as left*); **aprobado o no según tolerancias** en cada prueba; un informe del **estado del equipo con recomendaciones** de mantenimiento, reparación y mejora; un **plan de pruebas rutinarias para el usuario** (frecuencia, pesas, tolerancias) |
| **Sartorius**, mantenimiento preventivo de balanzas | Lista de tareas que incluye qué ajustes se hicieron (valor, linealidad, excentricidad); equipo aclimatado antes de probar; repuestos y traslados por separado |
| Formularios de servicio de campo (ServiceTitan, SafetyCulture, Housecall Pro) | Hora de llegada y salida, horas trabajadas, **repuestos usados y pedidos**, hallazgos, acciones, **firma del técnico y del cliente** |
| Formularios de prueba de básculas de EE. UU. | Resultado de entrega en pocas palabras: *Aprobado / Rechazado / Fuera de servicio* |
| **OIML R 76-2**, formato del informe de ensayo de balanzas | Una **hoja de resumen de todas las pruebas** y, en cada prueba, la tolerancia y un **cumple / no cumple** |
| **OIML R 76-1** (= NB 23001) | Las tolerancias que aplica IBMETRO al verificar. Sirven de referencia para decirle al cliente si su balanza pasaría la verificación (sección 8) |
| **ISO 14224**, datos de fallas | Clasificar la falla con listas (componente, modo, causa) en lugar de texto libre |
| **ISO/IEC 17020**, informes de inspección | Una lista de lo que conviene incluir: tareas no realizadas, equipos usados, lugar y a qué se refieren los resultados |

## 4. Diagnóstico del informe actual

**Lo que ya está bien y se mantiene:** número de informe y revisión en cada
hoja, revisión y aprobación antes de emitir, reemisión con motivo, listas de
verificación con símbolos, pruebas iniciales y finales en el preventivo regular,
croquis de posiciones, registro fotográfico, fecha y tipo del próximo servicio.

| # | Brecha | Por qué importa | Prioridad |
|---|---|---|---|
| 1 | Las pruebas no se comparan con ninguna tolerancia: hay diferencias y errores, pero no «dentro / fuera de tolerancia» | El cliente no sabe si su balanza está bien y la conclusión depende de cada técnico | Alta |
| 2 | No hay una hoja de resultado; la conclusión está al final y en tres símbolos | Es lo primero que busca el cliente | Alta |
| 3 | **IMPA no imprime las pruebas iniciales**, aunque ServiceMET las registra (101 columnas); IMCR y IDIG no tienen pruebas al recibir | Sin el «antes» no se ve qué mejoró el servicio | Alta |
| 4 | No se imprimen la hora de inicio y fin (`hora_inicio`, `hora_fin`, ya en ServiceMET) | Respaldo del tiempo facturado | Alta |
| 5 | Los repuestos y materiales solo aparecen en el texto libre del correctivo | No hay control de lo cambiado, de lo cobrado ni de las garantías | Alta |
| 6 | Las recomendaciones son texto libre, sin prioridad, plazo ni responsable | El cliente no sabe qué es urgente y Comercial no tiene qué cotizar | Alta |
| 7 | Las fotos no se relacionan con los hallazgos ni muestran antes y después; ServiceMET guarda una foto por ítem (`*_foto`) y la foto general (`foto_balanza`) que no se usan | Una foto sin contexto no explica nada | Alta |
| 8 | No se registra la clase de exactitud ni Min | Sin la clase no se puede calcular la tolerancia de la brecha 1 | Media |
| 9 | La falla no se clasifica | No se pueden ver fallas repetidas por modelo, cliente o componente | Media |
| 10 | Solo aparece el nombre del técnico; no se imprime quién revisó (DataMET+ ya lo registra) ni quién recibió | Respaldo de la entrega | Media |
| 11 | No se registran el indicador (marca, modelo, serie), su firmware ni si se respaldaron los parámetros | Facilita el siguiente servicio y la compra de repuestos | Media |
| 12 | No se dice si se retiraron precintos ni si el cliente necesita una nueva verificación de IBMETRO | El cliente se entera recién cuando lo controlan | Media |
| 13 | La instalación no registra la capacitación ni la entrega al usuario | Es parte del servicio contratado | Media |
| 14 | No se identifican las pesas usadas | Da más respaldo a las pruebas ante el cliente | Baja |
| 15 | No hay temperatura ni humedad medidas durante las pruebas | Explica resultados fuera de lo normal | Baja |
| 16 | No aclara que no es un certificado de calibración | Un cliente podría presentarlo como tal, con un logo de un laboratorio acreditado | Baja |

## 5. Principios del nuevo formato

1. **Pensado para el cliente y el área**, no para un auditor.
2. **Una sola estructura para los 8 informes.** Cada tipo usa los módulos que le
   corresponden (sección 7), en el mismo orden y con los mismos títulos.
3. **La primera hoja da el resultado**; las siguientes, el detalle.
4. **Antes y después** en todo servicio que ajuste o repare.
5. **Tolerancia de referencia explicada en simple** y configurable: el jefe de
   área la define en *Configuración*; no queda fija en el código.
6. **Más completo no es más largo**: un bloque sin datos no se imprime, y si no
   hay clase ni tolerancia la prueba sale «Sin evaluar» con sus lecturas.
7. **Listas en lugar de texto libre** donde se vaya a analizar: fallas,
   componentes, repuestos y recomendaciones. Hay un campo de detalle en cada
   caso.

## 6. Propuesta de informe completo

Se mantiene el membrete, la tipografía y el pie actuales. Marcas: **=** se
mantiene, **+** nuevo, **~** cambia.

### Hoja 1 — Resultado del servicio

| Bloque | Contenido | |
|---|---|---|
| Encabezado | Título según el tipo, N° de informe y revisión en cada hoja | = |
| Datos del servicio | Razón social, planta, dirección, ciudad, OTST, fecha | = |
| | **Hora de inicio y fin, duración**; técnico y personal de apoyo; **persona que solicitó o recibió** (nombre y cargo) | + |
| Instrumento | Tipo, marca, modelo, serie, código interno, código Métrica, ubicación, N° de celdas, rangos (Max, d, e) | = |
| | **Clase de exactitud**, **Min**; **indicador**: marca, modelo, serie y firmware; **foto general** del equipo | + |
| **Resultado** | Recuadro con: **estado al recibir** y **estado al entregar** (*Operativo* / *Operativo con observaciones* / *Fuera de servicio*); **pruebas** (*Dentro de tolerancia* / *Fuera de tolerancia* / *Sin evaluar*); **precintos**, si el equipo los tiene; hasta 3 **acciones urgentes**; próximo servicio sugerido y fecha | + |
| **Resumen de pruebas** | Tabla: prueba · tolerancia · antes · después (✓ ✗ —) | + |

Ejemplo con una báscula camionera de clase III, Max 60 t y e = 10 kg, en un
preventivo regular:

```text
RESULTADO DEL SERVICIO
  Al recibir:   Operativo con observaciones     Al entregar:  Operativo
  Pruebas al entregar:  DENTRO DE TOLERANCIA   (al recibir: FUERA)
  Tolerancia de referencia:  OIML R 76-1 / NB 23001, clase III, en uso
  Precintos: retirados para ajustar y repuestos (N° 01234 → N° 01290)
  Urgente:   1. Reparar el drenaje de la fosa (humedad en las celdas)
  Próximo servicio:  Mnt. preventivo regular · 15/05/2027

  Prueba                     Tolerancia   Antes       Después
  Excentricidad (20 t)       ≤ 2 e        3 e   ✗     1 e   ✓
  Repetibilidad (48 t)       ≤ 3 e        2 e   ✓     1 e   ✓
  Error de indicación (máx)  ≤ 3 e        4 e   ✗     1 e   ✓
  Retorno a cero             ≤ 0,5 e      1 e   ✗     0 e   ✓
```

### Hoja 2 — Alcance y condiciones

| Bloque | Contenido | |
|---|---|---|
| Alcance del servicio | Texto fijo actual del tipo de servicio | = |
| | Cada tarea marcada como **realizada / no realizada / no aplica**, con el motivo cuando no se hizo | ~ |
| Entorno de trabajo / instalación | Lista actual | = |
| **Condiciones y pesas** (opcional) | Temperatura y humedad; tiempo de encendido; pesas usadas (juego, clase y masa total) | + |

### Hoja 3 — Inspección

| Bloque | Contenido | |
|---|---|---|
| Listas de verificación | Las de cada plantilla (terminal, plataforma, puente, celdas, cableado, descargas…) | = |
| | Columnas: parámetro · **estado inicial** · acción · **estado final** · **foto N°** | ~ |

### Hoja 4 — Pruebas (antes y después)

| Bloque | Contenido | |
|---|---|---|
| Excentricidad | Carga, posición, indicación, croquis | = |
| | Diferencia de cada posición, **tolerancia** y **✓/✗** | + |
| Repetibilidad | Carga, lecturas, diferencia máxima, en d o e | = |
| | **Tolerancia** y ✓/✗ | + |
| Error de indicación (linealidad) | Carga, indicación, error, error máximo | = |
| | **Tolerancia de cada carga** y ✓/✗ por punto | + |
| Retorno a cero y estabilidad | Valoración actual | = |
| **Comparación** | Error máximo antes / después de cada prueba | + |
| **Avisos para quien revisa** (no se imprimen) | Excentricidad con una carga baja; linealidad que no llega a Max; menos de 3 lecturas de repetibilidad | + |

### Hoja 5 — Trabajo realizado y hallazgos

| Bloque | Contenido | |
|---|---|---|
| Reporte de falla, evaluación, trabajo realizado | Textos actuales del correctivo y del diagnóstico | = |
| **Hallazgos** | N°, descripción, gravedad (*Crítico / Importante / Menor*), foto | + |
| **Clasificación de la falla** | Síntoma informado; **componente** (celda, cable, caja sumadora, indicador, fuente, estructura…); **falla** (sin indicación, inestable, deriva, error de cero, excentricidad, sin comunicación…); **causa probable** (humedad o corrosión, sobrecarga o golpe, descarga eléctrica, alimentación, desgaste, mal uso, instalación, fin de vida útil, sin determinar) | + |
| **Ajustes realizados** | Tipo (cero, span, linealidad, esquinas o conteos de celdas, parámetros); valores antes y después si el indicador los muestra; **respaldo de configuración** sí/no | + |
| **Repuestos y materiales** | Código, descripción, cantidad, serie del nuevo y del retirado, garantía; **repuestos recomendados o pedidos** | + |
| **Precintos** (si el equipo los tiene) | Precinto encontrado y colocado. Si hubo ajuste, un aviso (texto por definir con el área): «Se retiró el precinto para ajustar. Si la balanza se usa para vender o cobrar por peso, conviene pedir su verificación a IBMETRO.» | + |
| **Capacitación y entrega** (instalación) | Temas, asistentes, entrega de manuales | + |

### Hoja 6 — Recomendaciones y cierre

| Bloque | Contenido | |
|---|---|---|
| **Recomendaciones** | N°, recomendación, **prioridad** (*Inmediata / Próximo servicio / Mejora*), **responsable** (*Cliente / METRICA*); las de METRICA pueden pasar a Comercial para cotizar | ~ |
| Observaciones y conclusiones | Textos actuales | = |
| Servicio sugerido y fecha | Datos adicionales actuales | = |
| Conclusión Físico / Operacional / Metrológico | Se mantiene; la metrológica se propone a partir de las pruebas y el técnico la puede cambiar | ~ |
| **Plan de cuidado** (opcional) | Prueba sencilla que puede hacer el usuario: cada cuánto, con qué carga y cuándo llamar (idea de *GWP Verification*) | + |
| **Nota** (opcional) | «Este informe no es un certificado de calibración.» | + |
| **Firmas** | **Elaborado por** (técnico); **Revisado por** (aprobador, ya registrado al aprobar); **Recibido por**: nombre, cargo y fecha | ~ |
| Revisiones y fin del informe | Motivo de cada reemisión; «Fin del informe» | = |

### Anexos

| Anexo | Contenido | |
|---|---|---|
| Registro fotográfico | Hojas de 6 fotos | = |
| | Fotos numeradas y citadas en los hallazgos y listas, **antes y después**, incluidas las fotos por ítem de ServiceMET | ~ |
| **Historial del equipo** (opcional) | Últimos 3 servicios, fallas repetidas, repuestos cambiados | + |

## 7. Módulos por tipo de informe

● siempre · ○ si aplica · — no aplica

| Módulo | IMPR | IMPA | IMCR | IDIG | INST | AJML | IVFI | IREL |
|---|---|---|---|---|---|---|---|---|
| Resultado y resumen de pruebas | ● | ● | ● | ● | ● | ● | ● | ● |
| Alcance | ● | ● | ● | ● | ● | ● | ● | ● |
| Listas de inspección | ● | ● | ○ | ○ | ● | — | ● | ● |
| Pruebas antes | ● | ● (ya en ServiceMET) | ○ si funciona | ○ si funciona | — | ● | ● | ● |
| Pruebas después | ● | ● | ● | — | ● (puesta en marcha) | ● | — | — |
| Clasificación de la falla | ○ | ○ | ● | ● | — | — | — | — |
| Ajustes realizados | ● | ● | ○ | — | ● | ● | — | — |
| Repuestos y materiales | ○ | ○ | ● | ○ (recomendados) | ● | — | — | — |
| Precintos | ○ | ○ | ○ | ○ | ○ | ○ | ○ | ○ |
| Capacitación y entrega | — | — | — | — | ● | — | — | — |
| Recomendaciones y firmas | ● | ● | ● | ● | ● | ● | ● | ● |

## 8. Tolerancia de referencia (configurable)

Se toma la de OIML R 76-1 / NB 23001 porque es la que aplica IBMETRO al
verificar: así el cliente sabe si su balanza pasaría la verificación. Es una
referencia, no una certificación. Los valores van en **Soporte Técnico →
Configuración**, con estos valores por defecto que el jefe de área puede
cambiar.

| Prueba | Tolerancia por defecto |
|---|---|
| Error de indicación | La de uso según la clase: 1 e, 2 e o 3 e por tramos (el doble de la de verificación inicial) |
| Excentricidad | La tolerancia de la carga usada; carga sugerida ≈ 1/3 Max |
| Repetibilidad | Máx − mín ≤ la tolerancia de la carga |
| Retorno a cero | ± 0,5 e |
| IMPA y AJML después del servicio | La de verificación inicial (la mitad), que OIML R 76-1 usa en la verificación posterior (8.4). Confirmar con el área si es la que aplica IBMETRO |
| Sin clase conocida | La tolerancia que indique el cliente o el fabricante; si no hay, «Sin evaluar» |

Para calcularla hace falta la **clase**. Los rangos y e ya se registran; la clase
hay que agregarla (sección 9).

## 9. Datos y cambios necesarios

**Ya en ServiceMET, sin imprimir (fase A):**

- pruebas iniciales del preventivo avanzado (`*_inicial_*`);
- `hora_inicio` y `hora_fin`;
- `foto_balanza` y la foto de cada ítem de las listas (`*_foto`);
- en AJML, la lectura de retorno y el error de cada punto (`*_retorno`,
  `*_error`) y los comentarios `comentario_1` a `comentario_10`;
- `razon_social` y `categoria_balanza`. Hay que confirmar si `categoria_balanza`
  es la clase de exactitud.

**Para completar en DataMET+ al revisar el informe (fase B):** clase y Min,
repuestos, clasificación de la falla, ajustes, recomendaciones con prioridad,
precintos y persona que recibió.

**Para pedir a ServiceMET (fase C), así se registra en campo:** repuestos,
estado final de cada ítem, recomendaciones con prioridad, indicador y firmware,
precintos, pesas y condiciones, y la firma de quien recibe en la tableta.

## 10. Implementación propuesta

| Fase | Qué incluye | Depende de |
|---|---|---|
| A | Hoja de resultado, resumen de pruebas, pruebas iniciales en IMPA, horas, foto general y fotos por ítem, firma de quien revisó | Solo DataMET+ |
| B | Tolerancias configurables con ✓/✗, campos nuevos en el editor (sección 9), módulos de la sección 7 | Clase de exactitud y listas de repuestos y fallas |
| C | Captura en campo de los mismos datos y firma de quien recibe | Cambios en ServiceMET |
| Prueba | Regenerar algunos informes reales de 2026 con el formato nuevo y revisarlos con el área antes de usarlo | — |

**Estado (16/12/2026).** Las fases A y B están en DataMET+ como formato **en
prueba**: se elige en la vista previa del informe («Formato nuevo») y se
imprime con la marca PRUEBA. El informe se sigue emitiendo con el formato
actual.

- Fase A: `src/features/soporte/domain/formato.js`.
- Fase B:
  - las tolerancias están en `domain/tolerancias.js`;
  - los campos que completa el área se guardan en `ST_INFORMES.datos` con el prefijo `dm_` (`domain/propios.js`, `backend/src/services/soporte.propios.js`);
  - la configuración (tolerancias, listas y módulos) está en Soporte técnico › Configuración (`soporte.formato.js`, migración 043).
- Sin la migración 043 rigen los valores por defecto.
- Diseño (16/12/2026): el formato nuevo ya no copia las plantillas Excel. Tiene el estilo del modelo sugerido del certificado de Calibración (`components/documento/nuevo/`):
  - encabezado con el número en cada hoja y acento amarillo;
  - secciones numeradas;
  - tablas con cabecera oscura;
  - tarjetas de resultado;
  - hoja de fotos solo con las fotos que hay.

**Fase C (16/12/2026), en desarrollo, sin aplicar en ninguna base:**

- ServiceMET:
  - en «Finalización», la tarjeta «Cierre y entrega» abre el cierre del servicio con los mismos datos que los campos `dm_*`, más el modelo y el firmware del indicador;
  - quien recibe firma en la pantalla;
  - las secciones dependen del módulo, como en DataMET+;
  - al subir el servicio se mandan el cierre, la firma y las fotos de campo (`foto_balanza` y `*_foto`, reducidas a 1600 px). Lo que falte queda en «ENVIAR CIERRE Y FOTOS» de «Subir soporte»;
  - el servidor guarda todo en `form_soporte_cierre` y `form_soporte_fotos` (script `ServiceMET/backend/sql/020_soporte_cierre_y_fotos.sql`). Solo se agregan filas, cada una con su UUID, así que reenviar no repite nada.
- DataMET+:
  - el último cierre entra a la fuente del informe como `dm_*` (`backend/src/services/soporte.campo.js`). Lo que el área corrige lo reemplaza y queda en el historial como cualquier corrección;
  - la firma sale en «Recibido por» mientras el nombre sea el de quien firmó;
  - las fotos de campo no entran solas. El área las elige en Fotos › «Elegir fotos de campo». Cada una entra una vez (nombre `servicemet-<campo>-<uuid>`) y se cita junto a su parámetro de la inspección («Foto 3»);
  - sin las tablas del script 020, el informe sigue como antes.
- Para usarlo: aplicar el script 020 en la base de los servicios de soporte. En el script falta completar el login de DataMET+ (`@loginDataMetPlus`).
- No se tomó en esta fase: «estado final de cada ítem» (la inspección guarda un solo estado por ítem) y «pesas y condiciones» (pesas usadas, temperatura y humedad). Las dos necesitan cambiar los módulos de ServiceMET y sus tablas.

**Pendiente:**
- estado final de cada ítem y pesas y condiciones (ver fase C);
- capacitación y entrega (INST);
- el retorno a cero numérico (AJML);
- guardar con cada informe emitido la configuración con que se emitió, antes de emitir con el formato nuevo.

## 11. Decisiones para el área

| # | Decisión | Respuesta |
|---|---|---|
| 1 | Estructura en 6 hojas y anexos (sección 6) | |
| 2 | Estados de entrega: *Operativo / Con observaciones / Fuera de servicio* | |
| 3 | Módulos por tipo de informe (sección 7) | |
| 4 | Tolerancia de referencia por defecto (sección 8) | |
| 5 | De dónde sale la clase de exactitud: placa, técnico o ficha del equipo | |
| 6 | Listas de componentes, fallas y causas | |
| 7 | Firma de quien recibe: en ServiceMET o al entregar el informe | |
| 8 | Si las recomendaciones de METRICA pasan a Comercial para cotizar | |
| 9 | Incluir o no: precintos, plan de cuidado, historial, nota de «no es calibración» | |
| 10 | Orden de las fases A, B y C (sección 10) | |

Revisado con: ______________________  Fecha: ____________

## Fuentes consultadas

- METTLER TOLEDO, descripciones de servicio — https://www.mt.com/dam/MTNA/sst_descriptions_v2.pdf
- METTLER TOLEDO, *as found / as left* — https://www.mt.com/au/en/home/service/calibration/lab-weighing-calibration-and-routine-testing/calibration-of-balances-and-scales/as-found-and-as-left-calibration.html
- METTLER TOLEDO, comprobación del estado de básculas camioneras — https://www.mt.com/mx/es/home/library/product-brochures/transport-logistics/vehicle_scale_health_check.html
- METTLER TOLEDO, informe de muestra de *GWP Verification* — https://www.mt.com/mx/es/home/library/technical-reports/laboratory-weighing/gwp-verification-sample-report.html
- Sartorius, mantenimiento preventivo de balanzas — https://www.sartorius.com.cn/download/1576794/service-lps-preventive-maintenance-lab-balance-datasheet-en-1--data.pdf
- Formularios de servicio de campo — https://www.servicetitan.com/templates/construction/field-service-report, https://safetyculture.com/checklists/field-service-report/, https://www.housecallpro.com/field-service/templates-calculators/field-service-service-report-template/
- Formulario de prueba de básculas de la PSC de Dakota del Norte — https://www.psc.nd.gov/webdocs/case/15-0081/002-010.pdf
- OIML R 76-2:2007, formato del informe de ensayo — https://www.oiml.org/en/files/pdf_r/r076-2-e07.pdf
- OIML R 76-1:2006 — https://www.oiml.org/en/files/pdf_r/r076-1-e06.pdf (skill `oiml-r76`)
- ISO 14224:2016 — https://www.iso.org/standard/64076.html; resumen de la taxonomía de fallas — https://www.fabrico.io/blog/iso-14224-failure-taxonomy-codes/
- ISO/IEC 17020:2012, 7.4 y Anexo B — https://law.resource.org/pub/us/cfr/ibr/inc/iec/iec.17020.2012.pdf

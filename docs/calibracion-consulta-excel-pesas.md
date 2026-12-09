# Consulta desde Excel de los valores de las pesas patrón y los termohigrómetros

Calibración lee desde su libro de Excel (F-VMET-02-7.2) los valores que la
ficha de cada patrón transcribe de su certificado en DataMET+ (Calibración ›
Equipos › ficha del patrón › «Valores del certificado vigente»): los de los
juegos de pesas y, en otra hoja, los de los termohigrómetros y barómetros.
Reemplaza las hojas EQUI_VIGENTE y EQTE que el libro copia de Access.

El libro ya consulta SQL Server `DataMET` con Power Query (hoja CSV) con el
usuario `ServiciosMET`. Las consultas nuevas usan esa misma conexión y leen
**vistas de solo lectura** (migraciones 039 y 040). No dan acceso a las tablas
ni permiten modificar nada.

## Pesas

| Vista | Qué trae | Para qué |
| --- | --- | --- |
| `dbo.VW_CAL_PESAS_VIGENTES` | Una fila por pieza activa de cada juego activo, con los valores de su **certificado vigente**, solo si otra persona ya los **verificó** contra el original. | El cálculo de todos los días. |
| `dbo.VW_CAL_PESAS_HISTORIAL` | Una fila por pieza y certificado no anulado con valores transcritos, verificados o no. Columnas `vigente` y `verificado`. | Revisar o recalcular con un certificado anterior. |

Un juego cuyo certificado vigente todavía no se verificó **no aparece** en
`VW_CAL_PESAS_VIGENTES` (NB/ISO/IEC 17025, 7.11.6): hay que verificarlo en la
ficha. Mientras tanto se ve en el historial con `verificado` = FALSO.

### Columnas

Todas las masas van en **mg**. Las fechas y horas, en hora de Bolivia.

| Columna | Contenido |
| --- | --- |
| `codigo`, `instrumento`, `clase` | Código del juego (E2-005), nombre y clase OIML R111 elegida en la ficha. |
| `certificado`, `emitido`, `vence`, `ente_calibrador` | Certificado del juego. |
| `vencido` | VERDADERO si `vence` ya pasó. |
| `verificado_por`, `verificado_en` | Quién comparó la transcripción con el original y cuándo. |
| `transcrito_por`, `transcrito_en` | Quién transcribió los valores y cuándo. |
| `pieza` | Como en la ficha: «500 mg», «200 mg *», «1 g», «20 kg». |
| `nominal_mg`, `nominal_g`, `identificacion` | Valor nominal y marca de los duplicados («*», «**»). |
| `documento` | Número del documento si el certificado del juego tiene varios. |
| `correccion_mg`, `u_mg`, `k` | Lo transcrito: corrección (masa convencional − nominal), U y su k. |
| `u_estandar_mg` | U/k, con el k del certificado (no supone k = 2). |
| `u_k2_mg` | U expresada con k = 2, como la usa la R111. |
| `masa_convencional_mg` | Nominal + corrección. |
| `emp_mg` | Error máximo permitido de la clase del juego (R111, Tabla 1). Vacío si la clase no tiene ese valor nominal. |
| `cumple_5_2`, `cumple_5_3` | R111 5.2 (U ≤ emp/3) y 5.3 (\|corrección\| ≤ emp − U), con U a k = 2. |
| `criterio_aptitud`, `apta` | Criterio del método vigente (`R111`: 5.2 y 5.3; `SUMA_EMP`: solo la 5.3) y si la pieza es apta con él, igual que «Resultado» en la ficha. |
| `material`, `densidad_kg_m3`, `densidad_u_kg_m3`, `densidad_k`, `densidad_origen` | Densidad de la pieza y si es medida o supuesta por material. |
| `cal_temperatura_c`, `cal_humedad_pct`, `cal_presion_hpa` y sus `_u` y `cal_condiciones_k` | Condiciones de la calibración del juego, con su incertidumbre. |
| `observaciones` | Observaciones de la transcripción. |

En `VW_CAL_PESAS_HISTORIAL` el `emp_mg` y `apta` usan la clase actual del
juego, también para certificados anteriores.

## Termohigrómetros y barómetros

Son todos los patrones que no son pesas: los instrumentos de condiciones
ambientales (en diciembre de 2026, TH-04, TH-05 y THB-01 a THB-04). Van en
otra hoja del libro, con una fila por punto calibrado.

| Vista | Qué trae | Para qué |
| --- | --- | --- |
| `dbo.VW_CAL_AMBIENTE_VIGENTES` | Cada punto de temperatura, humedad y presión del **certificado vigente** de cada instrumento activo, solo si ya se **verificó**. | El cálculo de todos los días. |
| `dbo.VW_CAL_AMBIENTE_HISTORIAL` | Los puntos de todos los certificados no anulados, verificados o no. Columnas `vigente` y `verificado`. | Revisar o recalcular con un certificado anterior. |

### Columnas

Las del certificado (`codigo`, `instrumento`, `certificado`, `emitido`,
`vence`, `vencido`, `verificado_por`, `transcrito_por`…) son las mismas que en
las pesas. Además:

| Columna | Contenido |
| --- | --- |
| `magnitud`, `magnitud_nombre`, `unidad` | `T` Temperatura (°C), `HR` Humedad relativa (%HR) o `P` Presión (hPa). |
| `temperatura_c` | En los puntos de humedad, la temperatura a la que se calibraron. Vacía en los demás. |
| `punto` | Valor del punto calibrado, en su unidad. |
| `correccion` | La que usa el cálculo: se **suma** a la lectura del instrumento. |
| `expresado_como`, `valor_certificado` | Si el certificado da la corrección (`CORRECCION`) o el error de indicación (`ERROR`, los de presión), y el valor tal como está escrito en él. El error es la corrección con el signo cambiado. |
| `u`, `k`, `u_estandar` | U del certificado, su k y U/k. |
| `documento` | Número del certificado de esa magnitud, si el instrumento tiene uno por magnitud. |

Por ejemplo, THB-01 a 550 hPa: el certificado da un error de 0,967 hPa
(`valor_certificado`), así que `correccion` es −0,967 hPa.

## Conectar el libro (Calibración)

1. En Excel: **Datos › Obtener datos › De una base de datos › Desde una base
   de datos de SQL Server**.
2. Servidor `192.168.1.5`, base de datos `DataMET`. Aceptar.
3. Si pide credenciales: pestaña **Base de datos**, usuario `ServiciosMET`, el
   mismo con el que el libro lee los servicios (no la cuenta de Sistemas).
4. En el navegador, elegir `VW_CAL_PESAS_VIGENTES` y **Cargar** (o
   **Transformar datos** para quedarse con algunas columnas).
5. Para actualizar: **Datos › Actualizar todo**.

Para los termohigrómetros, repetir los pasos 1 a 4 eligiendo
`VW_CAL_AMBIENTE_VIGENTES`: Excel la carga en una hoja nueva. Con
**Seleccionar varios elementos** en el paso 4 se cargan las dos vistas de una
vez, cada una en su hoja.

La misma consulta en el editor avanzado de Power Query:

```powerquery
let
    Origen = Sql.Database("192.168.1.5", "DataMET"),
    Vigentes = Origen{[Schema = "dbo", Item = "VW_CAL_PESAS_VIGENTES"]}[Data],
    Columnas = Table.SelectColumns(Vigentes, {
        "codigo", "clase", "certificado", "vence", "vencido", "pieza", "nominal_mg",
        "correccion_mg", "u_mg", "k", "u_estandar_mg", "masa_convencional_mg",
        "emp_mg", "apta", "densidad_kg_m3", "densidad_u_kg_m3"
    })
in
    Columnas
```

Y para la hoja de los termohigrómetros:

```powerquery
let
    Origen = Sql.Database("192.168.1.5", "DataMET"),
    Vigentes = Origen{[Schema = "dbo", Item = "VW_CAL_AMBIENTE_VIGENTES"]}[Data],
    Columnas = Table.SelectColumns(Vigentes, {
        "codigo", "certificado", "vence", "vencido", "magnitud", "unidad",
        "temperatura_c", "punto", "correccion", "u", "k", "u_estandar"
    }),
    Ordenadas = Table.Sort(Columnas, {{"codigo", Order.Ascending}, {"magnitud", Order.Ascending},
        {"temperatura_c", Order.Ascending}, {"punto", Order.Ascending}})
in
    Ordenadas
```

Para traer un solo juego, en **Opciones avanzadas** del paso 2 se puede escribir
la consulta:

```sql
SELECT pieza, correccion_mg, u_mg, k, emp_mg, apta
FROM dbo.VW_CAL_PESAS_VIGENTES
WHERE codigo = 'E2-005'
ORDER BY nominal_mg DESC, identificacion;
```

Excel guarda **una sola credencial por servidor y base de datos**: todas las
consultas del libro a `192.168.1.5` / `DataMET` usan el mismo usuario. Por eso
el acceso a las vistas se dio a `ServiciosMET`, que ya lee la hoja CSV
(`DATA_SERVICIOS_DATOS_CALIBRACION`); otro usuario dejaría sin actualizar una
de las dos consultas.

Los valores llegan como números (no como texto), así que la coma o el punto
decimal los pone Excel según la configuración regional. Las columnas de
sí/no llegan como VERDADERO/FALSO.

Las correcciones se hacen en la ficha de DataMET+, nunca en el libro: al
actualizar, el libro vuelve a traer lo que dice la ficha.

## Dar o quitar el acceso (Sistemas)

La migración 039 crea el rol `CalibracionPatronesLectura`, con `SELECT` sobre
las vistas de las pesas, y la 040 le agrega las de los termohigrómetros; nada
más. Para dar el acceso, se agrega al rol el usuario con
el que se conecta el libro, en la base `DataMET`:

```sql
ALTER ROLE CalibracionPatronesLectura ADD MEMBER [ServiciosMET];
SELECT IS_ROLEMEMBER('CalibracionPatronesLectura', 'ServiciosMET') AS miembro;  -- 1
```

Para quitarlo: `ALTER ROLE CalibracionPatronesLectura DROP MEMBER [ServiciosMET];`.

No conectar el libro con una cuenta de Sistemas (`db_owner` o `sysadmin`): vería
y podría modificar todas las tablas.

## Aplicado en producción

El 2026-12-09 se aplicó solo la 039 en `DataMET` (control de cambios
CC-2026-066), después del respaldo diario de las 08:00. El rol quedó con
`ServiciosMET`, el usuario del libro de Calibración (primero se dio a
`ServiciosCAL` y se le quitó el mismo día). La 038 (Comercial) sigue pendiente
allí a propósito.

Comprobado en `DataMET_prueba` y en `DataMET`: las 179 piezas de los 23 juegos
coinciden con lo que muestra la ficha (corrección, U, k, emp, apta, masa
convencional, documento y certificado vigente). `ServiciosMET` lee las dos
vistas (171 y 179 filas en `DataMET`) y sigue leyendo la hoja CSV, pero no las
tablas de los patrones, y no puede modificar a través de las vistas;
`ServiciosCAL` ya no lee las vistas. Las 8 piezas que faltan en `VW_CAL_PESAS_VIGENTES` son de
M1-1-05XX, transcrito el 2026-12-07 y sin verificar. En `DataMET_prueba` se
comprobó, con una transacción revertida, que un certificado sin verificar sale
de `VW_CAL_PESAS_VIGENTES`. La prueba
`backend/tests/calibracion.pesas.excel.test.js` comprueba que la tabla de emp
de la vista sea la misma que usa la aplicación.

El mismo día se aplicó solo la 040 en `DataMET` (control de cambios
CC-2026-067). Los 75 puntos vigentes de los 6 instrumentos coinciden con la
ficha (corrección, forma en que lo da el certificado, U, k, documento y
certificado vigente); el historial tiene 94, con los certificados anteriores
de TH-04 y TH-05. `ServiciosMET` lee las vistas nuevas pero no
`CAL_CERT_PUNTOS`, y no puede modificar a través de ellas.

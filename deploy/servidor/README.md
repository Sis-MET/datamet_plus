# Instalar DataMET+ y ServiceMET en un equipo con Windows 11

El servidor no necesita Git, GitHub, pnpm, npm ni Internet: se le copia **una sola carpeta** con
Node.js, las dos aplicaciones, sus dependencias ya instaladas y PM2.

| Paso | Dónde | Qué se ejecuta |
| --- | --- | --- |
| 1 | PC de desarrollo | `Preparar-Paquete.ps1` y, si no hay copia de los `.env`, `Crear-Configuracion.ps1` |
| 2 | Servidor | Windows, IP, SQL Server y OneDrive |
| 3 | Servidor | `INSTALAR.cmd` |
| 4 | Servidor | Reiniciar y comprobar |

## 1. En la PC de desarrollo

### 1.1 Armar el paquete

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\servidor\Preparar-Paquete.ps1
```

Descarga de nodejs.org la última versión LTS de Node.js 26 y verifica su suma y su firma. Con esa
misma versión instala las dependencias, compila la web, ejecuta las pruebas y arranca ambas
aplicaciones desde el paquete. El resultado queda en `paquete-servidor.local`, que Git ignora.

Van también los cambios sin confirmar en Git. Revise qué migraciones de DataMET+
(`backend/src/config/migrations`) y qué scripts de ServiceMET (`backend/sql`) necesita.

### 1.2 Configuración

En `paquete-servidor.local\configuracion` deben quedar `datamet.env`, `servicemet.env` y
`tls\servicemet-api.pfx`. Si no hay copia de los `.env` del servidor:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\servidor\Crear-Configuracion.ps1
```

Toma de esta PC las claves de los servicios externos, genera claves nuevas para las sesiones y
deja como `PENDIENTE` lo que no puede saber. No copia `BITRIX_EQUIPOS_*`: en esta PC apuntan a la
cuenta de **prueba** de Bitrix24. Revise a mano:

- `DB_SERVER` y `DB_HOST`: `192.168.1.5`, o la dirección del equipo donde esté SQL Server.
- `DB_USER` y `DB_PASSWORD` de cada aplicación.
- `SMTP_*`: sin ellos no salen los correos de alertas.
- `BITRIX_ESCRITURA=real`, solo si producción escribía en Bitrix24.

El **certificado** (`tls\servicemet-api.pfx`) tiene que ser el que espera la app de los teléfonos:
su huella está fija en `certificateSha256`, en
`ServiceMET/lib/core/network/service_met_http_client.dart`. El vigente se creó el 2026-12-16, vence
el 2036-12-13 y lo acepta la app **6.5.3 o posterior**. Guarde una copia del `.pfx` y de su
contraseña (`TLS_PFX_PASSWORD`) fuera del servidor: si se pierden, hay que crear otro, publicar otra
versión de la app y actualizar todos los teléfonos **sin desinstalar**, para no perder los
servicios y RIM que aún no se hayan subido.

## 2. Preparar el servidor

1. **Windows 11 Pro de 64 bits**, con la zona horaria de La Paz y una cuenta administradora fija:
   con ella correrán los servicios.
2. **IP fija `192.168.1.5`.** La app de los teléfonos solo acepta esa dirección y `10.50.8.1`
   (OpenVPN).
3. **SQL Server** con las bases restauradas, modo mixto y TCP/IP habilitado en el puerto 1433. Los
   inicios de sesión no viajan en los `.bak`: si se crean de nuevo, hay que volver a enlazarlos en
   cada base con `ALTER USER [nombre] WITH LOGIN = [nombre];`.
4. **OneDrive** con las carpetas de documentos en la **misma ruta** de antes (por ejemplo
   `D:\OneDrive\SOPORTE TECNICO`) y marcadas *Mantener siempre en este dispositivo*. DataMET+ guarda
   la ruta de cada PDF: si cambia, deja de abrir los anteriores.

## 3. Instalar

Copie `paquete-servidor.local` al disco del servidor, abra **`INSTALAR.cmd`** y acepte el permiso
de administrador. El instalador:

1. Revisa el paquete, Windows, la zona horaria, la IP y los puertos.
2. Instala Node.js.
3. Copia las aplicaciones a `C:\Proyectos\DataMET_plus\backend` y `C:\Proyectos\ServiceMET\backend`.
4. Comprueba los `.env`, el certificado, la conexión a SQL Server y las migraciones. Si una
   aplicación tiene errores o valores pendientes, lo explica e instala solo la otra.
5. Configura PM2 para que arranque con Windows sin que nadie inicie sesión, abre los puertos
   3000 y 3100 para las redes privadas y desactiva la suspensión y la hibernación.
6. Confirma que responden y que el certificado es el que espera la app.

Los mensajes `AVISO` no detienen la instalación, pero hay que leerlos. Después de corregir un
problema, vuelva a abrir `INSTALAR.cmd`. El instalador **nunca aplica migraciones**.

Una vez instalada una aplicación, su configuración es la de `C:\Proyectos\…\backend\.env`; la del
paquete ya no se usa.

## 4. Comprobar

1. **Reinicie Windows y no inicie sesión.** Desde otro equipo, abra `http://192.168.1.5:3000`.
2. Inicie sesión en DataMET+, abra un certificado y un PDF de Soporte guardado.
3. Desde un teléfono, inicie sesión en ServiceMET por la red de la oficina y después por la VPN.
4. Guarde un PDF de prueba y confirme que OneDrive lo sube.
5. Borre la carpeta `configuracion` del paquete en el servidor: contiene contraseñas.

## Antes de volver a instalar Windows en un servidor

Copie la carpeta `servidor-anterior` a ese servidor y abra `RECOLECTAR.cmd`, con la cuenta que
administra PM2. Solo lee; reúne en `respaldo-servidor` los `.env`, el certificado, el código en uso
y un informe de los servicios, puertos, carpetas compartidas y red. Con esa carpeta se arma un
paquete idéntico a lo que corría ahí:

```powershell
powershell -ExecutionPolicy Bypass -File .\deploy\servidor\Preparar-Paquete.ps1 -Recolectado D:\respaldo-servidor
```

Conviene hacerlo también después de cada cambio de configuración y guardar la copia en un lugar
protegido: contiene contraseñas.

## Uso diario

En una terminal nueva, con la misma cuenta que instaló:

| Para | Comando |
| --- | --- |
| Ver el estado | `pm2 list` |
| Ver los mensajes | `pm2 logs cronomet-api` o `pm2 logs servicemet-api` |
| Reiniciar después de cambiar un `.env` | `pm2 restart cronomet-api` o `pm2 restart servicemet-api` |
| Agregar otro proceso (p. ej. el worker de VeriMET) | `pm2 start …` y después `pm2 save` |

Los registros están en `C:\Proyectos\servidor\logs`.

**Actualizar:** prepare un paquete nuevo, cópielo y abra `INSTALAR.cmd`. Conserva los `.env` y
deja la versión previa en `backend.anterior`.

**Volver a la versión previa** (ejemplo con DataMET+):

```powershell
pm2 stop cronomet-api
Rename-Item C:\Proyectos\DataMET_plus\backend backend.fallida
Rename-Item C:\Proyectos\DataMET_plus\backend.anterior backend
pm2 restart cronomet-api
```

Volver atrás no deshace las migraciones de la base.

## Versión de Node.js

Node.js 26 es la versión LTS vigente y tendrá soporte hasta abril de 2029. Desde Node.js 25 el
instalador ya no incluye Corepack: en el servidor no hace falta, y en una PC de desarrollo nueva
se instala con `npm install -g corepack`.

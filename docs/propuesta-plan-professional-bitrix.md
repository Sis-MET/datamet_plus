**Asunto:** Propuesta: subir Bitrix24 al plan Professional

Estimados:

Les propongo pasar la cuenta de Bitrix24 del plan Standard al plan Professional. En las últimas semanas, al ordenar el proceso comercial y de servicios, chocamos varias veces con límites del plan actual. Resumo por qué, qué ganaríamos, qué pasa con las integraciones y cuánto costaría.

**1. Dónde estamos hoy**

Tenemos el plan Standard, vigente hasta el 11 de mayo de 2027. Estos límites ya nos afectaron:

- **Embudos:** Standard permite 10. Para crear el embudo Servicios tuvimos que borrar dos embudos de prueba, y hoy usamos 9 de 10.
- **Seguimiento del servicio dentro de Ventas:** cuando se vende un equipo con calibración o soporte, la negociación se queda en Ventas. Igual necesitamos controlar el técnico asignado, la orden de trabajo, la ejecución y la entrega de documentos. Lo ideal es una pestaña con sus propios pasos, como la de Facturas. Eso es un «proceso inteligente», y Standard no lo incluye. En Standard solo podemos agregar un grupo de campos en la ficha, sin pasos ni historial propio.
- **Precotización:** la revisión de las áreas en 6 horas solo puede hacerse con avisos. No hay una aprobación formal que registre quién revisó y cuándo.
- **Reservas:** la ficha de la negociación ya muestra «Reserva» con candado.

**2. Qué resuelve Professional**

- **Procesos inteligentes:** una pestaña «Seguimiento del servicio» en cada negociación de Ventas, con sus pasos (por asignar técnico → técnico asignado → orden de trabajo emitida → programado → en ejecución → documentos entregados), su responsable y sus fechas. El mismo recurso sirve para las solicitudes y los préstamos de almacén que pidió Comercial.
- **Aprobaciones:** el jefe de área aprueba o rechaza la precotización, y queda registrado quién lo hizo y cuándo. En Calibración, esa constancia de revisión puede pedirla Calidad.
- **20 embudos** en lugar de 10.
- **Campos ocultos por rol:** por ejemplo, que los costos solo los vean Comercial y Gerencia.
- **Plantillas de tareas y tareas recurrentes:** los pasos de cada servicio se crean solos, y los servicios periódicos se recuerdan sin depender de nadie.
- **Reservas y carga de trabajo:** una agenda de técnicos y una vista de cuánto trabajo tiene cada uno.
- **Firma electrónica:** el cliente puede firmar la cotización o la orden de servicio desde Bitrix24.
- **Además:** 1 TB de almacenamiento (hoy 100 GB), 100 usuarios incluidos (hoy 50) y 10 administradores (hoy 5).

**3. Integraciones con DataMET+ y ServiceMET**

DataMET+ lee las negociaciones de Bitrix24, y ServiceMET crea prospectos en Bitrix24. Los dos se conectan mediante la API REST, que es la vía para que otros sistemas lean y escriban en Bitrix24. Hoy funciona con nuestra cuenta, pero hay un punto a confirmar: en la tabla actual de Bitrix24, la API REST no viene en los planes normales, ni en Standard ni en Professional. Solo viene en los planes «Vibe+». No sabemos si nuestra conexión se mantendrá al renovar o al cambiar de plan.

Por eso recomiendo **Professional Vibe+**, que tiene todo lo de Professional más la API REST sin límite y aplicaciones ilimitadas. Con eso:

- DataMET+ podría crear el seguimiento del servicio cuando se acepta una venta con servicio, y actualizar sus pasos (orden de trabajo, ejecución) desde ServiceMET o DataMET+.
- Los certificados emitidos podrían adjuntarse a la negociación o al seguimiento sin trabajo manual.
- La lista de equipos de la cotización podría pasar directo a la orden de trabajo.

Si eligiéramos Professional sin Vibe+, habría que pedirle a Bitrix24 que confirme por escrito que nuestra conexión actual se mantiene.

**4. Costo**

Son precios públicos para América Latina, por compañía, consultados el 10/12/2026:

- **Standard (el actual):** US$ 144 al mes, o US$ 99 al mes con pago anual (US$ 1.188 al año). Incluye 50 usuarios.
- **Professional:** US$ 289 al mes, o US$ 199 al mes con pago anual (US$ 2.388 al año). Incluye 100 usuarios.
- **Professional Vibe+:** US$ 399 al mes. Para el pago anual había una oferta de US$ 240 al mes (US$ 2.873 al año), que vencía el 10/12/2026.

Con pago anual, Professional cuesta unos US$ 1.200 más al año que Standard. Bitrix24 o su socio tendrían que confirmar el precio final para nuestra cuenta y cómo se descuenta lo ya pagado hasta mayo.

**5. Siguientes pasos**

1. Consultar a Bitrix24 o a su socio:
   - el precio de Professional y de Professional Vibe+ para nuestra cuenta;
   - el crédito por lo ya pagado;
   - si la API REST se mantiene con cada plan.
2. Con su aprobación, cambiar de plan y crear el seguimiento del servicio en la cuenta real. Subir de plan no mueve ni borra datos.
3. Si se decide seguir en Standard, armamos el seguimiento como un grupo de campos en la ficha de Ventas, con las limitaciones que mencioné.

Quedo atento a sus comentarios.

Saludos,

[Nombre]
Área de Sistemas — Métrica Ltda.

const { z } = require('zod');
const { ESTADOS, FRECUENCIAS_ALERTA } = require('./calibration.schedule');

const id = z.number().int().positive();
const date = z.iso.date();
const optionalText = (max) => z.string().trim().max(max).nullish().transform(value => value || null);
// null = hereda los valores generales de CAL_AJUSTES.
const alerta = {
  alertaDias: z.number().int().min(0).max(365).nullable().default(null),
  alertaFrecuencia: z.enum(FRECUENCIAS_ALERTA).nullable().default(null),
  alertaCorreo: z.boolean().nullable().default(null),
};
const verificacion = z.object({
  activo: z.boolean(),
  frecuenciaMeses: z.number().int().min(1).max(60),
  fechaInicio: date.nullable().default(null),
});

// Texto obligatorio sin espacios de no separación en los extremos.
const requiredText = (max, message) => z.string({ error: message })
  .transform(value => value.replace(/\u00a0/g, ' ').trim())
  .pipe(z.string().min(1, message).max(max, `Máximo ${max} caracteres.`));

const equipoDatos = z.object({
  // Los códigos existentes están en mayúsculas (F1-202, M1-1-05XX).
  codigo: requiredText(30, 'Escribe el código del equipo.').transform(value => value.toUpperCase()),
  instrumento: requiredText(30, 'Indica el instrumento.'),
  planta: requiredText(50, 'Indica la planta.'),
  observaciones: optionalText(200),
});

const certificado = z.object({
  numero: requiredText(100, 'Escribe el número del certificado.'),
  fecha: date,
  periodoDias: z.number().int().min(1, 'La vigencia debe ser de al menos un día.').max(3650, 'La vigencia no puede superar 10 años.'),
  ente: requiredText(50, 'Indica el ente calibrador.'),
  observaciones: optionalText(300),
});

// ─── Patrones (migración 016) ──────────────────────────────────────────────
// Los números se redondean a la escala de su columna: así un valor que no
// cambió no aparece como cambiado al compararlo con lo guardado.
const CLASES_PESAS = ['E1', 'E2', 'F1', 'F2', 'M1', 'M1-2', 'M2', 'M2-3', 'M3'];
const roundTo = (digits) => (value) => (value == null ? value : Number(value.toFixed(digits)));
// Tolerancias del cliente por rango (calibration.registros.planTolerancias valida el resto).
const toleranciasRango = z.array(z.object({
  hasta: z.number({ error: 'El límite «hasta» debe ser un número.' }).positive('El límite «hasta» debe ser mayor que cero.').nullable(),
  tolerancia: z.number({ error: 'La tolerancia debe ser un número.' }).positive('La tolerancia debe ser mayor que cero.'),
  // En la unidad de la balanza o en divisiones (n·d del rango de la carga).
  en: z.enum(['MASA', 'D'], { error: 'La tolerancia va en la unidad de la balanza o en d.' }).optional(),
}).strict()).max(5, 'Admite hasta 5 rangos de tolerancia.').nullable().optional();

const numero = (message) => z.number({ error: message }).finite(message);
const identificacion = z.string().default('')
  .transform(value => value.replace(/\u00a0/g, ' ').trim())
  .pipe(z.string().max(20, 'La identificación de una pieza admite hasta 20 caracteres.'));
const nominalMg = z.number({ error: 'Indica el valor nominal de cada pieza.' })
  .positive('El valor nominal debe ser mayor que cero.')
  .max(5e9, 'El valor nominal no puede superar 5 000 kg.')
  .transform(roundTo(6));
const clavePieza = ({ nominalMg: nominal, identificacion: ident }) => `${nominal}|${ident}`;
const sinRepetidos = (items, key) => new Set(items.map(key)).size === items.length;

const pieza = z.object({
  id: id.nullable().default(null),
  nominalMg,
  identificacion,
  material: optionalText(40),
  densidad: z.number().positive('La densidad debe ser mayor que cero.').max(30000, 'Revisa la densidad: está en kg/m³.').nullable().default(null).transform(roundTo(2)),
  densidadU: z.number().min(0).max(10000).nullable().default(null).transform(roundTo(2)),
  densidadK: z.number().positive().max(10).nullable().default(null).transform(roundTo(2)),
  densidadOrigen: z.enum(['MEDIDA', 'SUPUESTA']).nullable().default(null),
  activa: z.boolean().default(true),
})
  .refine(item => item.densidadU == null || item.densidadK != null, 'Indica el k de la incertidumbre de la densidad (la densidad supuesta de la OIML R111, Tabla B.7, va con k = 2).')
  .refine(item => item.densidad != null || (item.densidadU == null && item.densidadOrigen == null), 'Indica la densidad o deja vacíos su incertidumbre y su origen.');

const valorPieza = z.object({
  nominalMg,
  identificacion,
  documento: optionalText(40),
  correccionMg: numero('Indica la corrección de cada pieza.').min(-1e9).max(1e9).transform(roundTo(6)),
  uMg: numero('Indica la U de cada pieza.').min(0, 'La U no puede ser negativa.').max(1e9).transform(roundTo(6)),
  k: numero('Indica el k de cada pieza.').positive('El k debe ser mayor que cero.').max(10, 'Revisa el k: no puede superar 10.').transform(roundTo(2)),
  // «Apta» no se envía: el servidor la calcula con la OIML R111 (aptaR111).
});

const puntoAmbiente = z.object({
  magnitud: z.enum(['T', 'HR', 'P'], { error: 'Indica si el punto es de temperatura, humedad o presión.' }),
  documento: optionalText(40),
  // Temperatura (°C) a la que se calibró un punto de humedad relativa.
  temperatura: z.number({ error: 'La temperatura de un punto de humedad debe ser un número.' })
    .min(-40).max(80, 'Revisa la temperatura del punto de humedad: está en °C.').nullable().default(null).transform(roundTo(2)),
  punto: numero('Indica el valor de cada punto.').min(-100).max(2000).transform(roundTo(4)),
  // Siempre la corrección que usa el cálculo; expresadoComo dice si el
  // certificado daba la corrección o el error (= −corrección).
  correccion: numero('Indica la corrección de cada punto.').min(-1000).max(1000).transform(roundTo(4)),
  expresadoComo: z.enum(['CORRECCION', 'ERROR']).default('CORRECCION'),
  u: numero('Indica la U de cada punto.').min(0, 'La U no puede ser negativa.').max(1000).transform(roundTo(4)),
  k: numero('Indica el k de cada punto.').positive('El k debe ser mayor que cero.').max(10, 'Revisa el k: no puede superar 10.').transform(roundTo(2)),
});

const patron = z.object({
  tipo: z.enum(['PESAS', 'AMBIENTE'], { error: 'Elige el tipo de patrón.' }),
  clase: z.enum(CLASES_PESAS, { error: 'Elige una clase de la OIML R111.' }).nullable().default(null),
  piezas: z.array(pieza).max(300, 'Un juego admite hasta 300 piezas.').optional(),
  certificado: z.object({
    // Versión de la transcripción que se editó; null si aún no había.
    version: z.number().int().min(1).nullable().default(null),
    temperatura: z.number().min(-10).max(50, 'Revisa la temperatura: está en °C.').nullable().default(null).transform(roundTo(2)),
    humedad: z.number().min(0).max(100, 'La humedad va de 0 a 100 %.').nullable().default(null).transform(roundTo(2)),
    presion: z.number().gt(300, 'Revisa la presión: está en hPa.').lt(1200, 'Revisa la presión: está en hPa.').nullable().default(null).transform(roundTo(2)),
    // Incertidumbre expandida de cada condición y su k, si el certificado lo da.
    temperaturaU: z.number().min(0, 'La incertidumbre no puede ser negativa.').max(10, 'Revisa la incertidumbre de la temperatura: está en °C.').nullable().default(null).transform(roundTo(2)),
    humedadU: z.number().min(0, 'La incertidumbre no puede ser negativa.').max(30, 'Revisa la incertidumbre de la humedad: está en %.').nullable().default(null).transform(roundTo(2)),
    presionU: z.number().min(0, 'La incertidumbre no puede ser negativa.').max(50, 'Revisa la incertidumbre de la presión: está en hPa.').nullable().default(null).transform(roundTo(2)),
    condicionesK: z.number().positive('El k debe ser mayor que cero.').max(10, 'Revisa el k: no puede superar 10.').nullable().default(null).transform(roundTo(2)),
    observaciones: optionalText(300),
    valores: z.array(valorPieza).max(300).default([]),
    puntos: z.array(puntoAmbiente).max(120).default([]),
  }).optional(),
  motivo: optionalText(300),
})
  .refine(data => data.tipo === 'PESAS' || data.clase == null, 'Solo un juego de pesas tiene clase.')
  .refine(data => !data.piezas || sinRepetidos(data.piezas, clavePieza), 'Hay piezas repetidas: distínguelas con una identificación (por ejemplo, «*»).')
  .refine(data => !data.certificado || sinRepetidos(data.certificado.valores, clavePieza), 'Una pieza tiene dos filas de valores.')
  .refine(
    data => !data.certificado || data.certificado.puntos.every(item => item.temperatura == null || item.magnitud === 'HR'),
    'Solo los puntos de humedad relativa llevan temperatura.'
  )
  .refine(
    data => !data.certificado || sinRepetidos(data.certificado.puntos, item => `${item.magnitud}|${item.temperatura ?? ''}|${item.punto}`),
    'Hay un punto repetido en la misma magnitud (y a la misma temperatura, en humedad).'
  );

const serie = z.string().regex(/^(CAL|VER|ACT)-\d{1,9}$/);
const eventoClave = z.object({ serie, fechaProgramada: date });

const cargaAcordada = z.number({ error: 'Cada carga acordada debe ser un número.' })
  .positive('Las cargas acordadas deben ser mayores que cero.').max(1e9).transform(roundTo(8));

const schemas = {
  equipoDatos,
  equipoAlta: equipoDatos.extend({ certificado: certificado.nullable().default(null) }),
  certificado,
  // Corregir el vigente deja su versión anterior en el historial con el motivo.
  certificadoCorreccion: certificado.extend({
    motivo: requiredText(300, 'Escribe el motivo de la corrección.'),
  }),
  certificadoRevision: z.object({ observaciones: optionalText(300) }),
  // Tipo, clase, piezas y valores del certificado vigente de un patrón.
  patron,
  anulacion: z.object({ motivo: requiredText(300, 'Escribe el motivo de la anulación.') }),
  estadoEquipo: z.object({
    activo: z.boolean(),
    motivo: optionalText(300),
  }).refine(data => data.activo || data.motivo, 'Escribe el motivo de la baja.'),
  equipoConfig: z.object({
    calibracion: z.object({
      activo: z.boolean().default(true),
      responsableId: id.nullable().default(null),
      ...alerta,
    }),
    verificacion: verificacion.extend({
      responsableId: id.nullable().default(null),
      ...alerta,
    }),
  }),
  equiposMasivo: z.object({
    equipoIds: z.array(id).min(1).max(500)
      .refine(ids => new Set(ids).size === ids.length, 'Hay equipos repetidos.'),
    verificacion: verificacion.optional(),
    responsableId: id.nullable().optional(),
    alerta: z.object(alerta).optional(),
  }).refine(
    data => data.verificacion || data.responsableId !== undefined || data.alerta,
    'Elige al menos un cambio para aplicar.'
  ),
  actividad: z.object({
    titulo: z.string().trim().min(1, 'El título es obligatorio.').max(150),
    categoria: optionalText(60),
    descripcion: optionalText(500),
    frecuenciaMeses: z.number().int().min(0).max(120),
    fechaInicio: date,
    responsableId: id.nullable().default(null),
    ...alerta,
  }),
  evento: eventoClave.extend({
    estado: z.enum(ESTADOS),
    fechaReprogramada: date.nullable().default(null),
    fechaRealizada: date.nullable().default(null),
    resultado: z.enum(['CONFORME', 'NO_CONFORME']).nullable().default(null),
    observaciones: optionalText(500),
    // Hoja o archivo donde quedaron los datos de la verificación (7.5.1).
    registroRef: optionalText(150),
    // Obligatorio al cambiar una fecha que ya figuraba como realizada (7.5.2).
    motivo: optionalText(300),
  })
    .refine(data => data.estado !== 'REALIZADO' || data.fechaRealizada, 'Indica la fecha en que se realizó.')
    .refine(
      data => data.estado !== 'REALIZADO' || !data.serie.startsWith('VER-') || data.resultado,
      'Indica el resultado de la verificación.'
    )
    .refine(
      data => data.estado !== 'REALIZADO' || !data.serie.startsWith('VER-') || data.registroRef,
      'Indica la hoja o el archivo donde quedaron los datos de la verificación.'
    ),
  eventoClave,
  eventoRestablecer: eventoClave.extend({ motivo: optionalText(300) }),
  ajustes: z.object({
    alertaDias: z.number().int().min(0).max(365),
    alertaFrecuencia: z.enum(FRECUENCIAS_ALERTA),
    alertaCorreo: z.boolean(),
    horaEnvio: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Usa el formato HH:mm.'),
  }),
  contacto: z.object({
    usuarioId: id.nullable().default(null),
    nombre: z.string().trim().min(1, 'El nombre es obligatorio.').max(100),
    email: z.string().trim().toLowerCase().max(150).pipe(z.email('Correo no válido.')),
    recibeTodas: z.boolean().default(false),
    activo: z.boolean().default(true),
  }),
  vistaPrevia: z.object({
    tipo: z.enum(['VERIFICACION', 'ACTIVIDAD']),
    equipoId: id.optional(),
    frecuenciaMeses: z.number().int().min(0).max(120),
    fechaInicio: date.nullable().default(null),
  }),
  prueba: z.object({
    email: z.string().trim().toLowerCase().max(150).pipe(z.email('Correo no válido.')),
  }),

  // Versiones de ServiceMET (NB/ISO/IEC 17025, 7.11.2).
  servicemetVersion: z.object({
    version: z.string({ error: 'Escribe la versión con su build, por ejemplo 6.4.1+19.' })
      .trim()
      .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}\+\d{1,6}$/, 'Escribe la versión con su build, como figura en pubspec.yaml: 6.4.1+19.'),
    fecha: date,
    commit: z.string().trim().regex(/^[0-9a-f]{7,40}$/i, 'El commit son de 7 a 40 caracteres hexadecimales.')
      .nullish().or(z.literal('')).transform(value => (value ? value.toLowerCase() : null)),
    clase: z.enum(['A', 'B', 'C'], { error: 'Elige la clase del cambio.' }),
    resumen: requiredText(1000, 'Resume qué cambia en esta versión.'),
    nuevo: z.array(requiredText(1000, 'Una línea de «Nuevo» está vacía.')).max(40).default([]),
    corregido: z.array(requiredText(1000, 'Una línea de «Corregido» está vacía.')).max(40).default([]),
    impacto: optionalText(2000),
  }).refine(data => data.nuevo.length + data.corregido.length > 0, 'Indica al menos un cambio nuevo o una corrección.'),
  servicemetValidacion: z.object({
    validacion: requiredText(2000, 'Describe cómo se validó: pruebas automáticas, casos funcionales y resultado.'),
    resultado: z.enum(['CONFORME', 'NO_CONFORME']),
    registro: optionalText(60),
  }),
  servicemetDecision: z.object({
    decision: z.enum(['APROBAR', 'RECHAZAR']),
    observaciones: optionalText(500),
  }).refine(data => data.decision === 'APROBAR' || data.observaciones, 'Escribe por qué no se aprueba.'),
  servicemetPuesta: z.object({
    fecha: date,
    dispositivos: optionalText(500),
    observaciones: optionalText(500),
  }),

  // Puntos de ensayo acordados de un instrumento de cliente (migración 017).
  puntosAcordados: z.object({
    version: z.number().int().positive().nullable().default(null),
    unidad: z.enum(['mg', 'g', 'kg', 't'], { error: 'Elige la unidad de las cargas.' }),
    excentricidad: cargaAcordada.nullable().default(null),
    repetibilidad: z.array(cargaAcordada).max(3, 'La repetibilidad admite hasta 3 cargas.').default([]),
    errores: z.array(cargaAcordada).max(60, 'El error de indicación admite hasta 60 cargas.').default([]),
    observaciones: optionalText(500),
    motivo: optionalText(500),
  }).refine(data => data.excentricidad || data.repetibilidad.length || data.errores.length, 'Indica al menos una carga acordada.'),

  // Registro de calibración de un servicio (fase 4, migración 018).
  // Aprobadores de los registros (migración 019): ids de DATA_USERS.
  aprobadores: z.object({
    version: z.number().int().positive(),
    aprobadores: z.array(z.number().int().positive()).max(500)
      .refine(ids => new Set(ids).size === ids.length, 'Hay personas repetidas.'),
  }).strict(),
  registroGuardar: z.object({
    version: z.number().int().positive().nullable().default(null),
    columnas: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.null()])).default({}),
    clase: z.object({
      valor: z.enum(['I', 'II', 'III', 'IIII']).nullable(),
      origen: z.enum(['PLACA', 'APROBACION', 'CLIENTE', 'DEDUCIDA']).nullable(),
    }).nullable().optional(),
    // Carga armada a mano por punto: claves de las piezas; null vuelve a la regla.
    composiciones: z.record(z.string().regex(/^\d{1,2}$/), z.array(z.string().min(3).max(120)).max(100).nullable()).optional(),
    anexo: z.boolean().optional(),
    usp: z.boolean().optional(),
    // Tolerancia absoluta del cliente por rango de carga; null o [] las quita.
    tolerancias: toleranciasRango,
    motivo: optionalText(500),
  }).refine(data => Object.keys(data.columnas).length <= 300, 'Demasiadas correcciones en un solo guardado.'),
  registroRevision: z.object({
    decision: z.enum(['APROBAR', 'OBSERVAR'], { error: 'Elige aprobar u observar.' }),
    observacion: optionalText(500),
  }).refine(data => data.decision === 'APROBAR' || data.observacion, 'Escribe la observación para el que elaboró el registro.'),
  // Vista previa del certificado con cambios sin guardar (mismos campos que guardar).
  registroVistaPrevia: z.object({
    columnas: z.record(z.string().max(60), z.union([z.string().max(500), z.number(), z.null()])).default({}),
    clase: z.object({
      valor: z.enum(['I', 'II', 'III', 'IIII']).nullable(),
      origen: z.enum(['PLACA', 'APROBACION', 'CLIENTE', 'DEDUCIDA']).nullable(),
    }).nullable().optional(),
    composiciones: z.record(z.string().regex(/^\d{1,2}$/), z.array(z.string().min(3).max(120)).max(100).nullable()).optional(),
    anexo: z.boolean().optional(),
    usp: z.boolean().optional(),
    // Tolerancia absoluta del cliente por rango de carga; null o [] las quita.
    tolerancias: toleranciasRango,
  }),
  // Entrega al cliente de uno o varios certificados emitidos (migración 041).
  certificadoEntrega: z.object({
    codigos: z.array(z.string().trim().regex(/^[\w\- .]{3,100}$/, 'Código de servicio inválido.'), { error: 'Elige los certificados.' })
      .min(1, 'Elige al menos un certificado.').max(100, 'Se registran hasta 100 entregas a la vez.'),
    fecha: z.iso.date({ error: 'Indica la fecha de la entrega (AAAA-MM-DD).' }),
    medio: z.enum(['CORREO', 'IMPRESO', 'OTRO'], { error: 'Elige cómo se entregó: correo, impreso u otro.' }),
    destino: optionalText(200),
    observaciones: optionalText(300),
    // Solo para corregir una entrega ya registrada.
    motivo: optionalText(300),
  }).refine(data => data.medio !== 'OTRO' || data.observaciones, { message: 'Con «Otro medio», escribe cómo se entregó.', path: ['observaciones'] }),
  // Anular la autorización de un certificado o abrir una revisión (reemisión).
  certificadoMotivo: z.object({
    motivo: requiredText(500, 'Escribe el motivo.'),
  }),
  // Evidencia de la validación del motor (migración 022).
  validacionEvidencia: z.object({
    version: z.string({ error: 'Falta la versión de la aplicación.' }).trim().regex(/^\d+\.\d+\.\d+$/, 'Versión de la aplicación no válida.'),
    observacion: z.string().trim().max(500).nullable().optional(),
  }).strict(),
  // Configuración del método (fase 6): el contenido lo valida calibration.metodo.
  metodoBorrador: z.object({
    motivo: requiredText(500, 'Escribe por qué se cambia la configuración del método.'),
  }).strict(),
  metodoGuardar: z.object({
    revision: z.number({ error: 'Falta la revisión del borrador.' }).int().positive(),
    contenido: z.record(z.string(), z.unknown(), { error: 'Falta el contenido de la configuración.' }),
    motivo: z.string().trim().max(500).nullable().optional(),
  }).strict(),
  metodoDescarte: z.object({
    motivo: requiredText(500, 'Escribe por qué se descarta el borrador.'),
  }).strict(),
  metodoAprobacion: z.object({
    revision: z.number({ error: 'Falta la revisión de la versión.' }).int().positive(),
    motivo: z.string().trim().max(500).nullable().optional(),
  }).strict(),
  registroReapertura: z.object({
    motivo: requiredText(500, 'Escribe por qué se reabre el registro aprobado.'),
  }),

  // Servicios de calibración que subió ServiceMET (fase 2).
  serviciosFiltro: z.object({
    desde: z.iso.date({ error: 'La fecha «desde» no es válida: usa AAAA-MM-DD.' }).optional(),
    hasta: z.iso.date({ error: 'La fecha «hasta» no es válida: usa AAAA-MM-DD.' }).optional(),
    q: z.string().trim().max(100).optional().transform(value => value || null),
    tecnico: z.string().trim().max(50).optional().transform(value => value || null),
  }).refine(data => !data.desde || !data.hasta || data.desde <= data.hasta, 'La fecha «desde» es posterior a «hasta».'),
};

/** Valida y normaliza; ante un error responde 400 con el primer mensaje. */
const parse = (name, data) => {
  const result = schemas[name].safeParse(data ?? {});
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const error = new Error(issue?.message || 'Datos inválidos.');
  error.statusCode = 400;
  throw error;
};

module.exports = { parse };

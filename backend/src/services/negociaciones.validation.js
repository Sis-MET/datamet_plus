/** Validación de Negociaciones: filtros del tablero, ficha, movimientos y embudos. */
const { z } = require('zod');
const { EVENTOS } = require('./alertas.domain');
const { CAMPOS_PEDIBLES, MODOS, MONEDAS, RESULTADOS, httpError } = require('./negociaciones.domain');

const MAX_MONTO = 999999999999.99;
const texto = (value) => String(value ?? '').replace(/\u00a0/g, ' ').replace(/\r\n?/g, '\n').trim();

const opcionalTexto = (max) => z.preprocess(value => texto(value), z.string().max(max, `Máximo ${max} caracteres.`))
  .transform(value => value || null);
const textoRequerido = (max, message, min = 1) => z.preprocess(value => texto(value), z.string().min(min, message).max(max, `Máximo ${max} caracteres.`));
const opcional = (schema) => z.preprocess(value => (value === '' || value === undefined ? null : value), schema.nullable());
const filtro = (schema) => z.preprocess(value => (value === '' ? undefined : value), schema.optional());
const id = (message = 'Identificador inválido.') => z.coerce.number({ error: message }).int(message).min(1, message).max(2147483647, message);
const booleano = z.preprocess(value => value === true || value === 'true' || value === '1' || value === 1, z.boolean());

/** Acepta 1234.5, «1.234,50» y «2.400» (punto de miles). */
const monto = z.preprocess((value) => {
  if (value === null || value === undefined || typeof value === 'number') return value ?? null;
  const limpio = texto(value).replace(/\s/g, '');
  if (!limpio) return null;
  const miles = /^\d{1,3}(\.\d{3})+$/.test(limpio);
  return Number(limpio.includes(',') || miles ? limpio.replace(/\./g, '').replace(',', '.') : limpio);
}, z.number({ error: 'Monto inválido.' }).min(0, 'El monto no puede ser negativo.').max(MAX_MONTO, 'Monto demasiado grande.')
  .refine(value => Math.abs(Math.round(value * 100) - value * 100) < 1e-4, 'Monto: máximo dos decimales.').nullable());

const ficha = {
  titulo: textoRequerido(255, 'Escribe un título de al menos 3 caracteres.', 3),
  clienteCodigo: opcionalTexto(20),
  plantaCodigo: opcionalTexto(20),
  empresa: opcionalTexto(255),
  contacto: opcionalTexto(150),
  telefono: opcionalTexto(60),
  correo: opcional(z.string().trim().max(150, 'Máximo 150 caracteres.').pipe(z.email({ error: 'Correo inválido.' }))),
  incluyeVenta: booleano,
  incluyeCal: booleano,
  incluyeSt: booleano,
  monto,
  moneda: z.enum(MONEDAS, { error: 'Moneda inválida.' }),
  cotizacion: opcionalTexto(400),
  ordenCompra: opcionalTexto(200),
  fechaPrevista: opcional(z.iso.date({ error: 'Fecha prevista inválida.' })),
  descripcion: opcionalTexto(2000),
  responsableId: opcional(id('Responsable inválido.')),
  motivoPerdida: opcionalTexto(300),
};

const etapa = z.object({
  id: opcional(id()).optional().default(null),
  nombre: textoRequerido(80, 'Cada etapa necesita un nombre.'),
  ayuda: opcionalTexto(300),
  color: z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/, 'Color inválido.'),
  resultado: z.enum(RESULTADOS, { error: 'Resultado de etapa inválido.' }),
  diasAviso: opcional(z.coerce.number({ error: 'Días de aviso: número inválido.' }).int('Días de aviso: número entero.')
    .min(1, 'Días de aviso: entre 1 y 365.').max(365, 'Días de aviso: entre 1 y 365.')).optional().default(null),
  pide: z.array(z.object({
    campo: z.enum(CAMPOS_PEDIBLES.map(campo => campo.clave), { error: 'Dato pedido inválido.' }),
    modo: z.enum(MODOS, { error: 'Modo inválido.' }),
  })).max(CAMPOS_PEDIBLES.length).optional().default([])
    .refine(lista => new Set(lista.map(item => item.campo)).size === lista.length, 'Una etapa pide dos veces el mismo dato.'),
  activo: booleano,
  moverA: opcional(id()).optional().default(null),
});

const embudo = {
  nombre: textoRequerido(80, 'El embudo necesita un nombre.'),
  descripcion: opcionalTexto(300),
  activo: booleano,
  etapas: z.array(etapa).min(1, 'El embudo necesita al menos una etapa.').max(40, 'Un embudo admite hasta 40 etapas.'),
};

const version = z.coerce.number({ error: 'Falta la versión de la ficha.' }).int().min(1);

const destinatario = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('RESPONSABLE') }),
  z.object({ tipo: z.literal('PERSONA'), usuarioId: id('Elige la persona.') }),
  z.object({ tipo: z.literal('GRUPO'), area: opcionalTexto(60), cargo: opcionalTexto(60) })
    .refine(grupo => grupo.area || grupo.cargo, 'Elige el área o el cargo del grupo.'),
], { error: 'Destinatario inválido.' });

const reglaAlerta = z.object({
  nombre: textoRequerido(120, 'La regla necesita un nombre.', 3),
  evento: z.enum(Object.keys(EVENTOS), { error: 'Elige cuándo avisa.' }),
  embudoId: opcional(id()).optional().default(null),
  etapaId: opcional(id()).optional().default(null),
  dias: opcional(z.coerce.number({ error: 'Días: número inválido.' }).int('Días: número entero.').min(0, 'Días: entre 0 y 90.').max(90, 'Días: entre 0 y 90.')).optional().default(null),
  destinatarios: z.array(destinatario).min(1, 'Elige a quién avisa.').max(20, 'Una regla admite hasta 20 destinatarios.'),
  clase: z.enum(['HACER', 'SABER'], { error: 'Elige si es para hacer o para saber.' }),
  activo: booleano,
});

const filtros = {
  q: filtro(z.string().trim().max(80)),
  responsable: filtro(id('Responsable inválido.')),
  detenidas: booleano.optional().default(false),
};

const schemas = {
  buscarClientes: z.object({ q: textoRequerido(80, 'Escribe al menos 2 caracteres para buscar.', 2) }),
  tablero: z.object({ embudo: filtro(id('Embudo inválido.')), ...filtros }),
  masFichas: z.object({ desde: z.coerce.number().int().min(0).max(100000).default(0), ...filtros }),
  crear: z.object({ ...ficha, embudoId: id('Elige un embudo.'), etapaId: opcional(id('Etapa inválida.')).optional().default(null) }),
  editar: z.object({ ...ficha, version }),
  mover: z.object({ version, etapaId: id('Elige una etapa.'), motivoPerdida: opcionalTexto(300).optional(), nota: opcionalTexto(1000).optional() }),
  nota: z.object({ texto: textoRequerido(2000, 'Escribe la nota.') }),
  anular: z.object({ version, motivo: textoRequerido(300, 'Escribe el motivo (al menos 10 caracteres).', 10) }),
  crearEmbudo: z.object(embudo),
  editarEmbudo: z.object({ ...embudo, version }),
  copia: z.object({ completa: booleano.optional().default(false) }),
  reglaAlerta,
  editarReglaAlerta: reglaAlerta.extend({ version }),
  ordenEmbudos: z.object({ ids: z.array(id()).min(1).max(200) }),
};

const parse = (nombre, data) => {
  const result = schemas[nombre].safeParse(data ?? {});
  if (!result.success) throw httpError(400, result.error.issues[0]?.message || 'Datos inválidos.');
  return result.data;
};

module.exports = { parse };

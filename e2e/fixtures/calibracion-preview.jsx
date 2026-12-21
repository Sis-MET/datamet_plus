// Fixture de desarrollo: no se importa desde la app ni se incluye en el build.
// Muestra el seguimiento de los certificados de Calibración y de los informes
// de Soporte técnico con datos ficticios en memoria; ninguna solicitud sale
// del navegador.
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import '../../src/index.css';
import '../../src/features/calibration/calibration.css';
import { safeStorage } from '../../src/shared/utils/storage';
import { ServiciosPanel } from '../../src/features/calibration/components/ServiciosPanel';
import { EmitidosPanel } from '../../src/features/calibration/components/emitidos/EmitidosPanel';
import { CertificadoDatosModal } from '../../src/features/calibration/components/CertificadoDatosModal';
import { CalculoCongelado, LineaSeguimiento } from '../../src/features/calibration/components/seguimiento/SeguimientoRegistro';
import { ToneBadge } from '../../src/features/calibration/components/primitives';
import { InformesLista } from '../../src/features/soporte/components/InformesLista';
import { SeguimientoInforme } from '../../src/features/soporte/components/SeguimientoInforme';
import { filtrosVacios } from '../../src/features/soporte/domain/informe';
import { PLANTILLAS } from '../../src/features/soporte/domain/plantillas';
import { SelectorFormato, VistaPrevia } from '../../src/features/soporte/components/VistaPrevia';
import { useFormatoVista } from '../../src/features/soporte/hooks/useFormatoVista';
import { SeccionEditor } from '../../src/features/soporte/components/secciones';
import { FormatoInformePanel } from '../../src/features/soporte/components/FormatoInformePanel';
import { FotosPanel } from '../../src/features/soporte/components/FotosPanel';
import { seccionesPropias } from '../../src/features/soporte/domain/propios';
import { soporteApi } from '../../src/features/soporte/api/soporte';
import '../../src/features/soporte/soporte.css';

safeStorage.getItem = (key) => (key === 'datamet_token' ? 'fixture-session' : null);

const clientes = {
  '0051-C01-26': 'Andina Alimentos S.A.',
  '0052-C02-26': 'Laboratorios Vita',
  '0053-C01-26': 'Minera del Sur',
};
const plan = [
  ['0051-C01-26', ['ENTREGADO', 'ENTREGADO', 'ENTREGADO', 'EMITIDO', 'EMITIDO', 'EMITIDO', 'APROBADO', 'EN_REVISION', 'DEVUELTO', 'PENDIENTE']],
  ['0052-C02-26', ['EMITIDO', 'APROBADO', 'APROBADO', 'EN_REVISION', 'EN_REVISION', 'PENDIENTE']],
  ['0053-C01-26', ['ENTREGADO', 'ENTREGADO', 'ENTREGADO', 'ENTREGADO']],
];
const ESTADO_DE = { PENDIENTE: 'BORRADOR', EN_REVISION: 'EN_REVISION', DEVUELTO: 'OBSERVADO', APROBADO: 'AUTORIZADO', EMITIDO: 'EMITIDO', ENTREGADO: 'EMITIDO' };

let n = 0;
const servicios = plan.flatMap(([seca, etapas], g) => etapas.map((etapa, i) => {
  n += 1;
  const emitido = ['EMITIDO', 'ENTREGADO'].includes(etapa);
  const numero = `${seca.slice(0, 8)}-${String(i + 1).padStart(2, '0')}-26`;
  return {
    codigo: `S-${n}`,
    fecha: `2026-12-${String(2 + g * 3 + (i % 3)).padStart(2, '0')}`,
    seca,
    secaLibro: seca,
    reca: String(i + 1),
    sticker: `ST-${400 + n}`,
    cliente: clientes[seca],
    planta: g === 0 ? 'Planta El Alto' : 'Planta central',
    instrumento: { codigoMetrica: `00${12 + g}-01-0${(i % 9) + 1}`, tipo: i % 3 ? 'Balanza' : 'Báscula', marca: 'Mettler Toledo', modelo: i % 2 ? 'ICS425' : 'PBA655', max: i % 3 ? '60' : '300', unidad: 'kg' },
    tecnico: { usuario: 'jperez', iniciales: 'JP', nombre: 'Juan Pérez' },
    avisos: { errores: etapa === 'PENDIENTE' && g === 1 ? 1 : 0, avisos: i % 4 === 1 ? 1 : 0 },
    estado: (etapa === 'APROBADO' && i % 2) ? 'APROBADO' : ESTADO_DE[etapa],
    etapa,
    reemision: false,
    certificado: emitido || etapa === 'APROBADO'
      ? {
        numero,
        emision: emitido ? 1 : null,
        firmaFecha: emitido ? '2026-12-09' : null,
        entrega: etapa === 'ENTREGADO' ? { fecha: '2026-12-11', medio: 'CORREO', medioTexto: 'Correo electrónico' } : null,
        porFirmar: null,
      }
      : null,
    entregas: true,
  };
}));

const emitidos = () => servicios.filter(s => s.certificado?.emision).map(s => ({
  numero: s.certificado.numero,
  codigo: s.codigo,
  estado: 'VIGENTE',
  anio: 2026,
  cliente: s.cliente,
  instrumento: { ...s.instrumento, id: s.instrumento.codigoMetrica, serie: `B${3400 + Number(s.codigo.slice(2))}` },
  fechaCalibracion: s.fecha,
  emisiones: [{ emision: 1, estado: 'EMITIDO', autorizadoPor: 'mquispe', autorizadoEn: '2026-12-08T14:00:00Z', firmaFecha: s.certificado.firmaFecha }],
  entrega: s.certificado.entrega,
}));

const datosCertificado = {
  equipo: { id: 5, codigo: 'MET-P-005', instrumento: 'Juego de pesas E2 · 1 mg – 2 kg' },
  tipo: 'PESAS',
  clase: 'E2',
  certificado: {
    id: 81, numero: 'LP-CC-M-0088-2025', fecha: '2025-03-10', vence: '2026-03-10', ente: 'IBMETRO', anulado: false,
    revisadoPor: 'mquispe', revisadoEn: '2025-03-12T14:00:00Z', actual: false,
    reemplazadoPor: { numero: 'LP-CC-M-0101-2026', fecha: '2026-03-02' },
  },
  transcripcion: {
    temperatura: 20.1, temperaturaU: 0.3, humedad: 45, humedadU: 2, presion: 1013.2, presionU: 0.8, condicionesK: 2,
    transcritoPor: 'agarcia', transcritoEn: '2025-03-11T10:00:00Z', observaciones: null,
  },
  valores: [2000000, 1000000, 500000, 200000, 200000, 100000, 50000, 20000].map((mg, i) => ({
    piezaId: i + 1, nominalMg: mg, identificacion: i === 4 ? '•' : '', correccionMg: [0.6, 0.3, -0.12, 0.05, 0.08, -0.02, 0.012, 0.004][i],
    uMg: [1.0, 0.5, 0.25, 0.1, 0.1, 0.05, 0.03, 0.025][i], k: 2, apta: i !== 2,
  })),
  puntos: [],
  usos: [
    { codigo: 'S-30', fecha: '2026-02-20', seca: '0011-C01-26', reca: '4', cliente: 'Cervecería Boliviana', instrumento: '0031-01-04 · Balanza · Ohaus', estado: 'EMITIDO', etapa: 'ENTREGADO', numero: '0011-C01-04-26', congelado: { certificado: 'LP-CC-M-0088-2025', coincide: true } },
    { codigo: 'S-31', fecha: '2026-02-20', seca: '0011-C01-26', reca: '5', cliente: 'Cervecería Boliviana', instrumento: '0031-01-05 · Báscula · Toledo', estado: 'EMITIDO', etapa: 'EMITIDO', numero: '0011-C01-05-26', congelado: { certificado: 'LP-CC-M-0088-2025', coincide: true } },
    { codigo: 'S-32', fecha: '2026-01-14', seca: '0004-C02-26', reca: '1', cliente: 'Farmacorp', instrumento: '0040-02-01 · Balanza · Sartorius', estado: 'APROBADO', etapa: 'APROBADO', numero: null, congelado: { certificado: 'LP-CC-M-0071-2024', coincide: false } },
    { codigo: 'S-33', fecha: '2026-02-27', seca: '0013-C01-26', reca: '2', cliente: 'Embol', instrumento: '0050-01-02 · Balanza · Mettler', estado: 'EN_REVISION', etapa: 'EN_REVISION', numero: null, congelado: null },
  ],
};

// ─── Soporte técnico ───────────────────────────────────────────────────────

const ETAPAS_ST = ['PENDIENTE', 'EN_REVISION', 'DEVUELTO', 'APROBADO', 'EMITIDO', 'ENTREGADO'];
const planSoporte = [
  ['26-0285-51-S01', 'Minera San Cristóbal', 'Jason Cali', ['ENTREGADO', 'ENTREGADO', 'EMITIDO', 'EMITIDO', 'EMITIDO', 'APROBADO', 'EN_REVISION', 'DEVUELTO']],
  ['26-0131-51-S02', 'Sinchi Wayra', 'Jorge De La Rocha', ['EMITIDO', 'EN_REVISION', 'EN_REVISION', 'PENDIENTE', 'PENDIENTE']],
  ['26-0112-41-S04', 'CBN', 'Elvis Villca', ['ENTREGADO', 'ENTREGADO', 'ENTREGADO']],
];
const TIPOS_ST = ['MPR', 'MPA', 'MCR'];
const VALIDACION_DE = { PENDIENTE: 'BORRADOR', EN_REVISION: 'PENDIENTE', DEVUELTO: 'OBSERVADO', APROBADO: 'APROBADO', EMITIDO: 'APROBADO', ENTREGADO: 'APROBADO' };
const informesSt = planSoporte.flatMap(([otst, cliente, tecnico, etapas], g) => etapas.map((etapa, i) => {
  const emitido = ['EMITIDO', 'ENTREGADO'].includes(etapa);
  const tipo = TIPOS_ST[i % 3];
  const cod = `${otst.slice(3, 10)}-00${i + 1}`;
  return {
    tipo, tipoLabel: tipo, codigo: `${otst}-${tipo}-${cod}`, numero: `${otst}-00${i + 1}`, otst, fechaServicio: `2026-12-0${2 + g}`,
    tecnico, cliente, planta: g ? 'Planta central' : 'Huari', codMetrica: cod,
    instrumento: { tipo: i % 2 ? 'Balanza' : 'Báscula', marca: 'Mettler Toledo', modelo: 'ICS425', serie: `B-${100 + i}` },
    // Uno emitido con la Rev. 2 en validación (reemisión).
    estado: emitido ? (g === 0 && i === 2 ? 'EN_REVISION' : 'EMITIDO') : (etapa === 'PENDIENTE' && i % 2 ? 'PENDIENTE' : 'BORRADOR'),
    etapa, validacionEstado: g === 0 && i === 2 ? 'PENDIENTE' : VALIDACION_DE[etapa], revision: g === 0 && i === 2 ? 1 : 0,
    emitidoEn: emitido ? '2026-12-09T14:00:00.000Z' : null, fotos: i % 3, actualizadoEn: null,
    entrega: etapa === 'ENTREGADO' ? { fecha: '2026-12-11', medio: 'CORREO', medioTexto: 'Correo electrónico', destino: 'compras@cliente.bo' } : null,
  };
}));
const contar = (lista, campo, claves) => Object.fromEntries(claves.map(c => [c, lista.filter(x => x[campo] === c).length]));
const resumenSt = () => ({ tipos: contar(informesSt, 'tipo', TIPOS_ST), estados: {}, etapas: contar(informesSt, 'etapa', ETAPAS_ST), total: informesSt.length });
const accionesSt = { editar: true, consulta: false, entregas: true, entregar: true };
const clavePor = (por, x) => (por === 'tecnico' ? x.tecnico : x.otst);

const responderSoporte = (path, url, options) => {
  const q = Object.fromEntries(url.searchParams);
  if (path === 'informes/filtros') return { tipos: [], clientes: [...new Set(informesSt.map(x => x.cliente))], tecnicos: [...new Set(informesSt.map(x => x.tecnico))] };
  if (path === 'entregas' && options.method === 'POST') {
    const body = JSON.parse(options.body);
    for (const x of informesSt.filter(i => body.informes.some(b => b.tipo === i.tipo && b.codigo === i.codigo))) {
      x.etapa = 'ENTREGADO';
      x.entrega = { fecha: body.fecha, medio: body.medio, medioTexto: { CORREO: 'Correo electrónico', IMPRESO: 'Impreso', OTRO: 'Otro medio' }[body.medio], destino: body.destino };
    }
    return { registradas: body.informes.length };
  }
  if (path === 'informes/grupos') {
    const claves = [...new Set(informesSt.map(x => clavePor(q.por, x)))];
    const grupos = claves.map((clave) => {
      const todos = informesSt.filter(x => clavePor(q.por, x) === clave);
      return {
        clave, total: todos.length, estados: {}, etapas: contar(todos, 'etapa', ETAPAS_ST),
        coinciden: q.etapa ? todos.filter(x => x.etapa === q.etapa).length : todos.length,
        desde: todos[0].fechaServicio, hasta: todos[0].fechaServicio, otsts: 1,
        clientes: [todos[0].cliente], plantas: [todos[0].planta], tecnicos: [...new Set(todos.map(x => x.tecnico))], tipos: [...new Set(todos.map(x => x.tipo))],
      };
    }).filter(g => g.coinciden > 0);
    return { por: q.por, grupos, total: grupos.length, totalInformes: grupos.reduce((a, g) => a + g.coinciden, 0), page: 1, pageSize: 20, resumen: resumenSt(), acciones: accionesSt };
  }
  if (path === 'informes') {
    const items = informesSt.filter(x => (q.grupo === undefined || clavePor(q.por, x) === q.grupo) && (!q.etapa || x.etapa === q.etapa));
    return { items, total: items.length, page: 1, pageSize: 50, resumen: resumenSt(), acciones: accionesSt };
  }
  return null;
};

const responder = (data, status = 200) => Response.json(status === 200 ? { success: true, data } : data, { status });

window.fetch = async (input, options = {}) => {
  const url = new URL(input, window.location.origin);
  if (url.pathname.includes('/soporte/')) {
    await new Promise(r => setTimeout(r, 150));
    return responder(responderSoporte(url.pathname.replace(/^.*\/soporte\//, ''), url, options));
  }
  const path = url.pathname.replace(/^.*\/calibracion\//, '');
  await new Promise(r => setTimeout(r, 150));
  if (path === 'servicios') return responder({ servicios, entregas: true, permisos: { configurarAprobadores: true, entregar: true } });
  if (path === 'emitidos') return responder({ certificados: emitidos(), resumen: {}, entregas: true, permisos: { entregar: true } });
  if (path.startsWith('equipos/')) return responder(datosCertificado);
  if (path === 'entregas' && options.method === 'POST') {
    const body = JSON.parse(options.body);
    for (const s of servicios.filter(x => body.codigos.includes(x.codigo))) {
      s.etapa = 'ENTREGADO';
      s.certificado.entrega = { fecha: body.fecha, medio: body.medio, medioTexto: { CORREO: 'Correo electrónico', IMPRESO: 'Impreso', OTRO: 'Otro medio' }[body.medio] };
    }
    return responder({ registradas: body.codigos.length });
  }
  return responder(null);
};

const registroDemo = {
  estado: 'EMITIDO',
  entregas: true,
  registro: { enviadoPor: 'jperez', enviadoEn: '2026-12-05T10:00:00Z', revisadoPor: 'mquispe', revisadoEn: '2026-12-06T16:00:00Z' },
  emisiones: [{ estado: 'EMITIDO', emision: 1, numero: '0051-C01-04-26', firmaFecha: '2026-12-09', entrega: null }],
  congelado: {
    vigente: true, aprobadoPor: 'mquispe', aprobadoEn: '2026-12-06T16:00:00Z',
    patrones: [{ codigo: 'MET-P-005', certificado: 'LP-CC-M-0101-2026' }], termohigrometro: 'MET-TH-02',
    diferencias: [
      { que: 'Pesas patrón', antes: 'MET-P-005 (cert. LP-CC-M-0101-2026)', ahora: 'MET-P-005 (cert. LP-CC-M-0120-2026)' },
      { que: 'Punto 30 kg: error', antes: '0,005 kg', ahora: '0,006 kg' },
    ],
  },
};
const informeDemo = (extra) => ({
  tipoLabel: 'Mantenimiento preventivo regular', fuente: { cliente: 'Minera San Cristóbal' }, entregas: true,
  acciones: { entregar: true }, revisiones: [], trazabilidad: {}, entrega: null, entregaAnterior: null, revision: 0,
  validacion: {
    estado: 'APROBADO', enviadaPor: { nombre: 'Jason Cali' }, enviadaEn: '2026-12-05T14:00:00Z',
    resueltaPor: { nombre: 'Milena Guerrero' }, resueltaEn: '2026-12-06T15:00:00Z',
  },
  ...extra,
});
const informesDemo = [
  informeDemo({ numero: '26-0285-51-S01-007', estado: 'BORRADOR', etapa: 'EN_REVISION', acciones: {},
    validacion: { estado: 'PENDIENTE', enviadaPor: { nombre: 'Jason Cali' }, enviadaEn: '2026-12-10T14:00:00Z' } }),
  informeDemo({ numero: '26-0285-51-S01-003', estado: 'EMITIDO', etapa: 'EMITIDO',
    revisiones: [{ revision: 0, emitidoEn: '2026-12-09T14:00:00Z', emitidoPor: { nombre: 'Milena Guerrero' } }] }),
  informeDemo({ numero: '26-0285-51-S01-001', estado: 'EN_REVISION', etapa: 'EMITIDO', revision: 1,
    revisiones: [{ revision: 0, emitidoEn: '2026-12-02T14:00:00Z' }, { revision: 1, emitidoEn: '2026-12-08T14:00:00Z', emitidoPor: { nombre: 'Milena Guerrero' } }],
    entregaAnterior: { revision: 0, fecha: '2026-12-03', medioTexto: 'Impreso' } }),
  informeDemo({ numero: '26-0112-41-S04-002', estado: 'EMITIDO', etapa: 'ENTREGADO',
    revisiones: [{ revision: 0, emitidoEn: '2026-12-09T14:00:00Z', emitidoPor: { nombre: 'Milena Guerrero' } }],
    entrega: { fecha: '2026-12-11', medio: 'CORREO', medioTexto: 'Correo electrónico', destino: 'compras@cbn.bo' } }),
];

function SoporteLista() {
  const [filtros, setFiltros] = useState(filtrosVacios);
  const [agrupar, setAgrupar] = useState('otst');
  const [abiertos, setAbiertos] = useState(() => new Set(['otst:26-0285-51-S01']));
  return (
    <InformesLista
      filtros={filtros}
      page={1}
      agrupar={agrupar}
      abiertos={abiertos}
      onFiltros={cambios => setFiltros(actual => (cambios === null ? filtrosVacios() : { ...actual, ...cambios }))}
      onPage={() => {}}
      onAgrupar={setAgrupar}
      onAbiertos={setAbiertos}
      onOpen={() => {}}
    />
  );
}

// ─── Formato nuevo del informe (fase A) ───────────────────────────────────

const fotoDemo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="#cfd8e3"/><rect x="60" y="170" width="280" height="40" rx="6" fill="#6b7f99"/><rect x="170" y="80" width="60" height="90" fill="#8fa1b8"/><text x="200" y="260" font-family="sans-serif" font-size="22" text-anchor="middle" fill="#334">Foto de ejemplo</text></svg>')}`;

/** Foto de ejemplo con un texto propio, para la hoja de fotos. */
const fotoCon = (texto, fondo) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${fondo}"/><text x="200" y="160" font-family="sans-serif" font-size="24" text-anchor="middle" fill="#334">${texto}</text></svg>`)}`;

// Fotos de campo (fase C): cada una recuerda su parámetro de la inspección.
const fotosDemo = [
  { id: 1, url: fotoDemo, descripcion: 'Vista general de la plataforma', campo: 'foto_balanza' },
  { id: 2, url: fotoCon('Caja sumadora', '#d8e1d0'), descripcion: 'Caja sumadora con humedad en los bornes', campo: 'tapa_caja_foto' },
  { id: 3, url: fotoCon('Celda 3', '#e3d9cf'), descripcion: 'Cable de la celda 3 con desgaste', campo: 'celda_carga_foto' },
  { id: 4, url: fotoCon('Indicador', '#d6dbe6'), descripcion: 'Indicador IND570 después del ajuste', campo: 'display_operativo_foto' },
  { id: 5, url: fotoCon('Fosa', '#e0e0e0'), descripcion: 'Drenaje de la fosa obstruido' },
];

// Firma de quien recibió, como la toma la tableta (fase C).
const firmaDemo = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 80"><path d="M10 55 C 30 10, 45 70, 60 40 S 85 20, 95 50 C 105 75, 120 15, 135 45 S 160 60, 175 30 C 185 15, 200 60, 230 35" fill="none" stroke="#1d2a5c" stroke-width="3" stroke-linecap="round"/></svg>',
)}`;

const baseDemo = {
  cliente: 'ILLAPA', razon_social: 'SOCIEDAD MINERA ILLAPA S.A.', dir_planta: 'Av. Industrial 120', otst: '26-0090',
  fecha_servicio: '2026-12-10', dep_planta: 'Potosí', planta: 'Planta Concentradora', personal: 'Juan Pérez Mamani',
  tipo_equipo: 'Balanza de plataforma', marca: 'METTLER TOLEDO', modelo: 'IND570', serie: 'B123456', cod_int: 'BAL-07',
  cod_metrica: '0090-07', ubicacion: 'Laboratorio', num_celdas: 4, hora_inicio: '10:50', hora_fin: '13:23',
};

const demosFormato = {
  MPR: {
    ...baseDemo, cap_max1: 60, d1: 0.01, e1: 0.01, unidades: 'kg',
    carga_exc_inicial: 20, indicacion_inicial_1: 20, indicacion_inicial_2: 20.03, indicacion_inicial_3: 19.98, indicacion_inicial_4: 20.01, indicacion_inicial_5: 20.02,
    repetibilidad1_inicial: 40, indicacion1_inicial_1: 40, indicacion1_inicial_2: 40.02, indicacion1_inicial_3: 40.01,
    lin_inicial_1: 10, ind_inicial_1: 10.01, lin_inicial_2: 30, ind_inicial_2: 30.04, lin_inicial_3: 60, ind_inicial_3: 60.06,
    retorno_cero_inicial_valoracion: 'Regular', estabilizacion_inicial: 'Bueno',
    carga_exc_final: 20, indicacion_final_1: 20, indicacion_final_2: 20.01, indicacion_final_3: 20, indicacion_final_4: 20, indicacion_final_5: 20.01,
    repetibilidad1_final: 40, indicacion1_final_1: 40, indicacion1_final_2: 40, indicacion1_final_3: 40.01,
    lin_final_1: 10, ind_final_1: 10, lin_final_2: 30, ind_final_2: 30.01, lin_final_3: 60, ind_final_3: 60.01,
    retorno_cero_final_valoracion: 'Bueno', estabilizacion_final: 'Bueno',
    vibracion_estado: 'Bueno', humedad_estado: 'Regular', carcasa_estado: 'Bueno', carcasa_solucion: 'Limpieza',
    comentario_general: 'Se recomienda reparar el drenaje de la fosa: hay humedad en las celdas.',
    estado_fisico: 'Bueno', estado_operacional: 'Bueno', estado_metrologico: 'Bueno', estado_final: 'Bueno', personal_apoyo: 'No',
    recomendacion: 'Mnt Preventivo Regular', fecha_prox_servicio: '2027-05-15',
  },
  MPA: {
    ...baseDemo, tipo_equipo: 'Báscula camionera', cap_max1: 60000, d1: 10, e1: 10, unidades: 'kg', hora_inicio: '08:10', hora_fin: '16:40',
    carga_exc_inicial: 20000, indicacion_inicial_1: 20000, indicacion_inicial_2: 20030, indicacion_inicial_3: 19990, indicacion_inicial_4: 20010,
    repetibilidad1_inicial: 40000, indicacion1_inicial_1: 40000, indicacion1_inicial_2: 40020, indicacion1_inicial_3: 40010,
    lin_inicial_1: 10000, ind_inicial_1: 10010, lin_inicial_2: 40000, ind_inicial_2: 40040,
    retorno_cero_inicial_valoracion: 'Malo', estabilizacion_inicial: 'Regular',
    carga_exc_final: 20000, indicacion_final_1: 20000, indicacion_final_2: 20010, indicacion_final_3: 20000, indicacion_final_4: 20000,
    repetibilidad1_final: 40000, indicacion1_final_1: 40000, indicacion1_final_2: 40000, indicacion1_final_3: 40010,
    lin_final_1: 10000, ind_final_1: 10000, lin_final_2: 40000, ind_final_2: 40010,
    retorno_cero_final_valoracion: 'Bueno', estabilizacion_final: 'Bueno',
    comentario_general: 'Se cambió el cable home run. Se recomienda limpiar la fosa cada mes.',
    fisico: 'Bueno', operacional: 'Bueno', metrologico: 'Bueno', recomendacion: 'Mnt Preventivo Avanzado', fecha_prox_servicio: '2027-06-10',
  },
  DIG: {
    ...baseDemo, cap_max1: 3000, d1: 0.1, unidades: 'g', hora_inicio: '14:53', hora_fin: '14:57',
    reporte: 'La balanza no enciende desde el corte de energía del lunes.',
    evaluacion: 'Fuente de poder dañada; la placa principal funciona con una fuente de prueba.',
    comentario_general: 'Cambiar la fuente de poder e instalar un estabilizador de voltaje.',
  },
};

// Configuración por defecto del formato (backend/src/services/soporte.formato.js).
const ajustesDemo = {
  tolerancias: { evaluar: true, factorServicio: 2, antes: 'SERVICIO', despues: 'SERVICIO', despuesConAjuste: 'INICIAL', tiposConAjuste: ['MPA', 'IBM'] },
  listas: {
    estados: ['Operativo', 'Operativo con observaciones', 'Fuera de servicio'],
    componentes: ['Celda de carga', 'Cable', 'Caja sumadora', 'Indicador', 'Fuente de alimentación', 'Estructura o plataforma', 'Teclado o pantalla', 'Comunicación o impresora'],
    fallas: ['Sin indicación', 'Indicación inestable', 'Deriva', 'Error de cero', 'Error de excentricidad', 'Error de indicación', 'Sin comunicación', 'Daño físico'],
    causas: ['Humedad o corrosión', 'Sobrecarga o golpe', 'Descarga eléctrica', 'Alimentación eléctrica', 'Desgaste', 'Mal uso', 'Instalación', 'Fin de vida útil', 'Sin determinar'],
    ajustes: ['Cero', 'Span', 'Linealidad', 'Esquinas (conteos de celdas)', 'Parámetros'],
  },
  modulos: {
    falla: ['MPR', 'MPA', 'MCR', 'DIG'],
    ajustes: ['MPR', 'MPA', 'MCR', 'INT', 'IBM'],
    repuestos: ['MPR', 'MPA', 'MCR', 'DIG', 'INT'],
    precintos: ['MPR', 'MPA', 'MCR', 'DIG', 'INT', 'IBM', 'VFI', 'RVD'],
    recomendaciones: ['MPR', 'MPA', 'MCR', 'DIG', 'INT', 'IBM', 'VFI', 'RVD'],
  },
};

// La pantalla de configuración sin servidor: guarda en memoria.
let formatoGuardado = { version: 1, contenido: ajustesDemo, porDefecto: ajustesDemo, personalizado: false, migracion: true, puedeEditar: true };
soporteApi.formato = async () => structuredClone(formatoGuardado);
soporteApi.guardarFormato = async ({ version, contenido }) => {
  if (version !== formatoGuardado.version) throw new Error('Otra persona cambió la configuración.');
  formatoGuardado = { ...formatoGuardado, version: version + 1, contenido, personalizado: true, actualizadoPor: 'Jefe de prueba', actualizadoEn: new Date().toISOString() };
  return structuredClone(formatoGuardado);
};

/** Lo que completa el área en la fase B, por tipo. */
const faseBDemo = {
  MPR: {
    dm_clase: 'III', dm_min: 0.2, dm_estado_recibido: 'Operativo con observaciones', dm_estado_entregado: 'Operativo',
    dm_precinto_encontrado: 'N° 01234', dm_precinto_colocado: 'N° 01290',
    dm_ajustes: JSON.stringify([{ tipo: 'Cero', antes: '+0.03 kg', despues: '0.00 kg' }, { tipo: 'Span', antes: '+0.06 kg a 60 kg', despues: '+0.01 kg' }]),
    dm_respaldo_config: 'SI',
    dm_recomendaciones: JSON.stringify([
      { texto: 'Reparar el drenaje de la fosa: la humedad llega a las celdas.', prioridad: 'INMEDIATA', responsable: 'CLIENTE' },
      { texto: 'Cambiar el cable de la celda 3 en el próximo servicio.', prioridad: 'PROXIMO', responsable: 'METRICA' },
    ]),
    dm_recibido_nombre: 'Carla Mamani', dm_recibido_cargo: 'Jefa de planta',
    dm_indicador_modelo: 'METTLER TOLEDO IND570', dm_indicador_firmware: '3.12.4',
    dm_firma_recibido: firmaDemo, dm_firma_nombre: 'Carla Mamani', dm_firmado_en: '2026-12-10T17:23:00Z',
  },
  MPA: {
    dm_clase: 'III', dm_estado_recibido: 'Operativo con observaciones', dm_estado_entregado: 'Operativo',
    dm_falla_componente: 'Cable', dm_falla_tipo: 'Indicación inestable', dm_falla_causa: 'Humedad o corrosión',
    dm_repuestos: JSON.stringify([{ descripcion: 'Cable home run 6 m', cantidad: '1', uso: 'USADO' }, { descripcion: 'Caja sumadora IP68', cantidad: '1', uso: 'RECOMENDADO' }]),
    dm_recomendaciones: JSON.stringify([{ texto: 'Limpiar la fosa cada mes.', prioridad: 'MEJORA', responsable: 'CLIENTE' }]),
    dm_recibido_nombre: 'Luis Quispe', dm_recibido_cargo: 'Supervisor de balanza',
  },
  DIG: {
    dm_estado_recibido: 'Fuera de servicio', dm_estado_entregado: 'Fuera de servicio',
    dm_falla_componente: 'Fuente de alimentación', dm_falla_tipo: 'Sin indicación', dm_falla_causa: 'Descarga eléctrica',
    dm_repuestos: JSON.stringify([{ descripcion: 'Fuente de poder 12 V', cantidad: '1', uso: 'RECOMENDADO' }]),
    dm_recomendaciones: JSON.stringify([{ texto: 'Instalar un estabilizador de voltaje.', prioridad: 'INMEDIATA', responsable: 'CLIENTE' }]),
  },
};

/** Fotos de campo que envió ServiceMET (fase C) y todavía no están en el informe. */
const fotosCampoDemo = [
  { uuid: '1b4e28ba-2fa1-11d2-883f-0016d3cca427', campo: 'foto_balanza', orden: 1, descripcion: null, url: fotoDemo },
  { uuid: '6fa459ea-ee8a-3ca4-894e-db77e160355e', campo: 'humedad_interna_foto', orden: 1, descripcion: null, url: fotoCon('Humedad', '#d8e1d0') },
  { uuid: '9c5b94b1-35ad-49bb-b118-8e8fc24abf80', campo: 'celda_carga_foto', orden: 1, descripcion: null, url: fotoCon('Celda 2', '#e3d9cf') },
  { uuid: '2c1d2f3e-1111-4a2b-9c3d-4e5f60718293', campo: 'celda_carga_foto', orden: 2, descripcion: null, url: fotoCon('Celda 4', '#e0e0e0') },
];

/** Las fotos del informe sin servidor: agregar fotos de campo las suma a la lista. */
function FotosDemo({ tipo }) {
  const [informe, setInforme] = useState({
    fotos: fotosDemo.slice(0, 2).map((foto, index) => ({ ...foto, orden: index + 1, subidoPor: { nombre: 'Juan Pérez' }, subidoEn: '2026-12-11T14:00:00Z' })),
    fotosCampo: fotosCampoDemo.map(({ url: _url, ...foto }) => ({ ...foto, agregada: false })),
  });
  const pendientes = () => fotosCampoDemo.filter(foto => !informe.fotosCampo.find(f => f.uuid === foto.uuid)?.agregada);
  const acciones = {
    conMotivo: (_opciones, accion) => Promise.resolve(accion(null)).then(() => true),
    fotosCampo: async () => ({ fotos: pendientes() }),
    agregarFotosCampo: async ({ fotos }) => {
      await new Promise(resolve => setTimeout(resolve, 400));
      setInforme(actual => ({
        fotos: [...actual.fotos, ...fotos.map((foto, index) => {
          const origen = fotosCampoDemo.find(f => f.uuid === foto.uuid);
          return { id: 100 + actual.fotos.length + index, url: origen.url, descripcion: foto.descripcion, campo: origen.campo, subidoPor: { nombre: 'Jefe de prueba' }, subidoEn: new Date().toISOString() };
        })],
        fotosCampo: actual.fotosCampo.map(f => (fotos.some(e => e.uuid === f.uuid) ? { ...f, agregada: true } : f)),
      }));
    },
  };
  return (
    <section className="card p-4 shadow-card sm:p-5" aria-label="Fotos del informe">
      <h3 className="mb-4 text-sm font-semibold text-fg">Fotos del informe</h3>
      <FotosPanel informe={informe} plantilla={PLANTILLAS[tipo]} editable acciones={acciones} />
    </section>
  );
}

/** El formulario del formato nuevo sin servidor: cambia los datos del ejemplo. */
const editorDemo = (valores, cambiar) => ({
  valores,
  estadoCampo: (campo) => ({ valor: valores[campo] ?? null, original: null, pendiente: false, distinto: false, bloqueado: false, max: undefined, invalido: false }),
  cambiar,
  columnasEditables: new Set(),
  tecnicos: [],
  redaccion: { disponible: false },
});

function FormatoInforme() {
  const [tipo, setTipo] = useState('MPR');
  const [formato, setFormato] = useFormatoVista();
  const [conFoto, setConFoto] = useState(true);
  const [aprobado, setAprobado] = useState(true);
  const [faseB, setFaseB] = useState(true);
  const [cambios, setCambios] = useState({});
  const valores = { ...demosFormato[tipo], ...(faseB ? faseBDemo[tipo] : {}), ...(cambios[tipo] || {}) };
  const editor = editorDemo(valores, (campo, valor) => setCambios(actual => ({ ...actual, [tipo]: { ...(actual[tipo] || {}), [campo]: valor } })));
  return (
    <div className="flex max-w-4xl flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-[13px]">
        {Object.keys(demosFormato).map(t => (
          <button key={t} type="button" onClick={() => setTipo(t)} className={`rounded-lg px-3 py-1.5 ${tipo === t ? 'bg-surface font-semibold text-fg shadow-xs' : 'text-fg-muted'}`}>{t}</button>
        ))}
        <label className="flex items-center gap-1.5 text-fg-muted"><input type="checkbox" checked={conFoto} onChange={e => setConFoto(e.target.checked)} /> Con fotos</label>
        <label className="flex items-center gap-1.5 text-fg-muted"><input type="checkbox" checked={aprobado} onChange={e => setAprobado(e.target.checked)} /> Aprobado (emitido)</label>
        <label className="flex items-center gap-1.5 text-fg-muted"><input type="checkbox" checked={faseB} onChange={e => { setFaseB(e.target.checked); setCambios({}); }} /> Datos de la fase B</label>
      </div>
      <SelectorFormato formato={formato} onChange={setFormato} />
      <VistaPrevia
        plantilla={PLANTILLAS[tipo]}
        numero={`${PLANTILLAS[tipo].prefijo}-26-0090-07`}
        valores={valores}
        tipo={tipo}
        ajustes={ajustesDemo}
        fotos={conFoto ? fotosDemo : []}
        borrador={!aprobado}
        pie={{ numero: `${PLANTILLAS[tipo].prefijo}-26-0090-07`, estado: aprobado ? 'EMITIDO' : 'BORRADOR', revision: 0, emitidoEn: '2026-12-12T15:00:00Z', emitidoPor: 'María López' }}
        formato={formato}
        revisado={aprobado ? { nombre: 'María López', fecha: '2026-12-12T15:00:00Z' } : null}
      />
      {formato === 'nuevo' && (
        <div className="flex flex-col gap-3" aria-label="Formulario del formato nuevo">
          {seccionesPropias(tipo, ajustesDemo).map(seccion => (
            <section key={seccion.id} className="card p-4 shadow-card sm:p-5">
              <h3 className="mb-4 text-sm font-semibold text-fg">{seccion.titulo}</h3>
              <SeccionEditor seccion={seccion} editor={editor} />
            </section>
          ))}
          <FotosDemo key={tipo} tipo={tipo} />
        </div>
      )}
    </div>
  );
}

const devueltoDemo = {
  ...registroDemo,
  estado: 'OBSERVADO',
  emisiones: [],
  congelado: null,
};

function Vista() {
  const [oscuro, setOscuro] = useState(false);
  const [vista, setVista] = useState('servicios');
  const [datos, setDatos] = useState(false);
  const cambiarTema = () => {
    document.documentElement.classList.toggle('dark', !oscuro);
    setOscuro(!oscuro);
  };
  const vistas = [['servicios', 'Registro y emisión'], ['emitidos', 'Certificados emitidos'], ['registro', 'Registro de un servicio'],
    ['soporte', 'Soporte: informes'], ['informe', 'Soporte: un informe'], ['formato', 'Soporte: formato nuevo'], ['formatoConfig', 'Soporte: configuración del formato']];
  return (
    <div className="flex min-h-screen bg-canvas">
      <nav className="theme-navy app-sidebar hidden w-[220px] flex-none flex-col gap-1 border-r border-line bg-canvas p-4 text-[13px] lg:flex" aria-label="Barra lateral de muestra">
        <p className="mb-3 text-[15px] font-semibold">DataMET+</p>
        {['Inicio', 'Calibración', 'Soporte técnico', 'Comercial'].map((x, i) => (
          <span key={x} className={i === 1 ? 'rounded-lg bg-surface px-3 py-2 font-semibold text-fg' : 'px-3 py-2 text-fg-muted'}>{x}</span>
        ))}
      </nav>
      <main className="blueprint min-w-0 flex-1 p-6">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          {vistas.map(([v, label]) => (
            <button key={v} type="button" onClick={() => setVista(v)} className={`rounded-lg px-3 py-1.5 text-[13px] ${vista === v ? 'bg-surface font-semibold text-fg shadow-xs' : 'text-fg-muted'}`}>{label}</button>
          ))}
          <button type="button" onClick={() => setDatos(true)} className="rounded-lg px-3 py-1.5 text-[13px] text-fg-muted">Datos de un certificado anterior</button>
          <button type="button" onClick={cambiarTema} className="ml-auto rounded-lg border border-line bg-surface px-3 py-1.5 text-[13px] text-fg">{oscuro ? 'Tema claro' : 'Tema oscuro'}</button>
        </div>
        {vista === 'servicios' && <ServiciosPanel onAbrir={() => {}} onVerEmitidos={() => setVista('emitidos')} />}
        {vista === 'emitidos' && <EmitidosPanel onAbrir={() => {}} onVerSeguimiento={() => setVista('servicios')} />}
        {vista === 'registro' && (
          <div className="flex max-w-5xl flex-col gap-4">
            {[registroDemo, devueltoDemo].map((d, i) => (
              <React.Fragment key={i}>
                <section className="rounded-2xl border border-line bg-surface-2 px-4 py-3">
                  <ToneBadge tone={i ? 'danger' : 'success'}>{i ? 'Devuelto' : 'Emitido'}</ToneBadge>
                  <div className="mt-3 border-t border-line pt-3"><LineaSeguimiento data={d} /></div>
                </section>
                <CalculoCongelado congelado={d.congelado} estado={d.estado} />
              </React.Fragment>
            ))}
          </div>
        )}
        {vista === 'soporte' && <SoporteLista />}
        {vista === 'informe' && (
          <div className="flex max-w-5xl flex-col gap-4">
            {informesDemo.map(d => <SeguimientoInforme key={d.numero} informe={d} tipo="MPR" codigo={d.numero} onCambio={() => {}} />)}
          </div>
        )}
        {vista === 'formato' && <FormatoInforme />}
        {vista === 'formatoConfig' && <FormatoInformePanel />}
        {datos && <CertificadoDatosModal equipoId={5} certificadoId={81} onClose={() => setDatos(false)} onAbrirRegistro={() => setDatos(false)} />}
      </main>
      <Toaster position="bottom-right" />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Vista />);

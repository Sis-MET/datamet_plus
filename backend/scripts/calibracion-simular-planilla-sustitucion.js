/**
 * Evidencia de validación (NB/ISO/IEC 17025 7.11.2): la incertidumbre de las
 * cargas de sustitución de la planilla Excel (F-VMET-02-7.2 v.24) frente al
 * motor de DataMET+.
 *
 * 1. Replica la hoja CÁLCULOS (filas 53 a 59) y la macro de sustitución
 *    (Método 1) celda por celda, con sus errores, y la compara con las celdas
 *    de la planilla de MONOPOL 0103-15-C12-26-0103-11-056 (capturas del
 *    2026-11-13).
 * 2. Calcula el mismo servicio con el motor de DataMET+ y lo compara con lo que
 *    muestra producción en «Cómo se calcula».
 * 3. Corrige los errores de la planilla uno por uno hasta llegar a EURAMET.
 * 4. Aplica las dos fórmulas a los ejemplos resueltos con sustitución: Guía SIM
 *    G3 y EURAMET H3.
 *
 * Solo lee; no toca ninguna base. Las columnas S (empuje) y V (convección) se
 * toman de las celdas: sus fórmulas no estaban en las capturas y aportan menos
 * de 0,01 % de u²(E). Reporte publicado: «Simulación de cargas sustitutivas».
 *
 *   node scripts/calibracion-simular-planilla-sustitucion.js
 *   node scripts/calibracion-simular-planilla-sustitucion.js --json   → todos los números
 */
const path = require('node:path');

const comoJson = process.argv.includes('--json');
const log = comoJson ? () => {} : console.log;
const RAIZ = path.join(__dirname, '..', 'src', 'services', 'calibracion', 'motor');
const motor = require(RAIZ);
const { combinar, tStudent } = require(path.join(RAIZ, 'estadistica.js'));

const R12 = Math.sqrt(12);
const R3 = Math.sqrt(3);
const rel = (a, b) => (b === 0 ? Math.abs(a) : Math.abs(a - b) / Math.abs(b));

// ─── Datos de MONOPOL 0103-11-056 (los de ServiceMET, iguales en las dos) ────
const rangos = [{ max: 1500, d: 0.2 }, { max: 3000, d: 0.5 }];
const rangoDe = x => (x <= rangos[0].max + 1e-9 ? rangos[0] : rangos[1]);
const puntos = [
  { carga: 100, I: 100 }, { carga: 200, I: 200 }, { carga: 300, I: 300 }, { carga: 400, I: 400 },
  { carga: 500, I: 500 }, { carga: 1007.6, I: 1007.6 }, { carga: 1567, I: 1566.5 },
];
const lecc = 741;
const deltaEccMax = 0.2; // posiciones 3 y 4: 741,2 − 741
const pieza = { nominal: 20, correccion: 0, U: 0.0003, k: 2, emp: 0.001, clase: 'M1', densidad: 7100, uDensidad: 300 };
const piezas = n => Array.from({ length: n }, () => ({ ...pieza }));
const cargaPatron = 500;

// ─── Valores de la planilla, leídos de sus celdas (CÁLCULOS, filas 53 a 59) ──
const celdas = {
  F: [0.082020572, 0.083123382, 0.084929583, 0.087395576, 0.090467420, 0.113269777, 0.237851479],
  L: [0.00075, 0.0015, 0.00225, 0.003, 0.00375, 0.16822819, 0.23791798],
  P: [0.000866025, 0.001732051, 0.002598076, 0.003464102, 0.004330127, 0.194253187, 0.274724023],
  S: [6.18298e-5, 0.00012366, 0.000185489, 0.000247319, 0.000309149, 0.000622997, 0.000968873],
  V: [3.2399e-6, -1.6528e-5, -5.9301e-5, -0.00012508, -0.00021386, -0.00101924, -0.00259334],
  W: [1.1473157468e-3, 0.002294682, 0.003442444, 0.004590949, 0.005740541, 0.256975588, 0.363436266],
  X: [0.0820286, 0.08315505, 0.08499332, 0.08751608, 0.09064937, 0.28083179, 0.43434922],
  Y: [203.70495, 214.593158, 231.780984, 253.222315, 275.314953, 272.204609, null],
  Z: [1.97171885, 1.97111126, 1.97028666, 1.9693848, 1.96862787, 1.96872385, null],
  AA: [0.16173733, 0.16390785, 0.16747303, 0.17235283, 0.17845487, 0.55288025, null],
};
// Empuje: la planilla usa una u relativa fija (S53/A53) para toda carga.
const wEmpujePlanilla = celdas.S[0] / 100;

// ─── 1. La planilla, fórmula por fórmula ─────────────────────────────────────
// Correcciones opcionales para ver el efecto de cada error por separado.
function planilla(opciones = {}) {
  const {
    sinDeriva = false, uIPorPaso = false, pesasCompletas = false, sinEmpujeConvSust = false,
    d0EnCero = false, sCercana = false, kEuramet = false,
  } = opciones;
  const filas = puntos.map((p) => {
    const r = rangoDe(p.carga);
    const d0 = d0EnCero ? rangos[0].d : r.d; // ✖ la planilla toma d₀ del rango de la carga
    const C = d0 / R12;
    const D = r.d / R12;
    const E = (p.carga * deltaEccMax) / (lecc * R12);
    const s = r === rangos[0] || sCercana ? 0 : null; // B59 = «ERROR» (no hay repetibilidad en el rango 2)
    const F = Math.sqrt((s ?? 0) ** 2 + C * C + D * D + E * E);
    return { ...p, C, D, E, s, F };
  });
  // u(I) con la fórmula de la planilla en cualquier indicación (para los pasos).
  const uIPlanilla = (x) => {
    const r = rangoDe(x);
    return Math.sqrt(((d0EnCero ? rangos[0].d : r.d) / R12) ** 2 + (r.d / R12) ** 2 + ((x * deltaEccMax) / (lecc * R12)) ** 2);
  };
  const iPatron = filas.findIndex(f => f.carga === cargaPatron);
  const uMax = filas[filas.length - 1].F; // u(I) de la carga mayor del ensayo
  filas.forEach((f, i) => {
    const sustitucion = f.carga > cargaPatron + 1e-9;
    f.sustitucion = sustitucion;
    const V = sinEmpujeConvSust && sustitucion ? 0 : celdas.V[i];
    let L; let P; let S;
    if (!sustitucion) {
      const H = (f.carga / 20) * pieza.U; // U (k = 2) de la carga, suma lineal
      L = H / 2; // u(δmc) = U/2 (opción 1)
      P = (1 * H) / R3; // deriva D = 1·U (opción 1), u = D/√3
      S = wEmpujePlanilla * f.carga;
    } else {
      // Macro DATAMET: u²(LTn) = n²·(u(mc)/2)² + 2(n − 1)·(u(I_máx)/2)²
      const n = Math.round(f.carga / cargaPatron);
      f.n = n;
      const pesas = pesasCompletas ? n * filas[iPatron].W : n * (filas[iPatron].L / 2);
      const indicaciones = uIPorPaso
        ? Math.sqrt(2 * Array.from({ length: n - 1 }, (_, j) => uIPlanilla((j + 1) * cargaPatron) ** 2).reduce((a, b) => a + b, 0))
        : Math.sqrt(2 * (n - 1)) * (uMax / 2);
      const uSust = Math.sqrt(pesas ** 2 + indicaciones ** 2);
      f.terminos = { pesas, indicaciones, uSust };
      const H = 2 * uSust; // CÁLCULOS la trata como una pesa con U = 2·u(LTn)
      L = H / 2;
      P = sinDeriva ? 0 : (1 * H) / R3; // ✖ deriva D = 1·U sobre la carga de sustitución
      S = sinEmpujeConvSust ? 0 : wEmpujePlanilla * f.carga;
    }
    f.L = L; f.P = P; f.S = S; f.V = V;
    f.W = Math.sqrt(L * L + P * P + S * S + V * V);
    f.X = Math.sqrt(f.F * f.F + f.W * f.W);
    if (f.s == null) {
      f.Y = null; f.Z = null; f.AA = null; // #¡VALOR!
    } else if (kEuramet) {
      f.Y = Infinity; f.Z = 2; f.AA = 2 * f.X; // ν = ∞ para las tipo B y 95,45 %
    } else {
      // Welch-Satterthwaite con 100 grados para cada componente tipo B.
      const suma = [f.C, f.D, f.E, f.L, f.P, f.S, f.V].reduce((a, u) => a + u ** 4 / 100, 0);
      f.Y = f.X ** 4 / suma;
      f.Z = tStudent(Math.floor(f.Y), 0.95); // T.INV.2T(0,05; ν), ν truncado
      f.AA = f.Z * f.X;
    }
  });
  return filas;
}

// ─── 2. DataMET+: el motor real con los mismos datos ────────────────────────
const aire = { rho: 0.7667, u: 0.0023 };
const opcionesReferencia = { unidad: 'kg', aire, rhoA1: 0.7893, empuje: '5b', kD: 1 };
const uRelEcc = deltaEccMax / (2 * lecc * R3); // 7.1.1-11
const componentesEn = I => motor.componentesIndicacion(I, { d0: rangos[0].d, dI: rangoDe(I).d, s: 0, nuS: 2, uRelEcc });

function datamet() {
  return puntos.map((p) => {
    const componentesI = componentesEn(p.I);
    let referencia;
    let sust = null;
    if (p.carga <= cargaPatron + 1e-9) {
      referencia = motor.masaReferencia(piezas(Math.round(p.carga / 20)), opcionesReferencia);
    } else {
      const patron = motor.masaReferencia(piezas(25), opcionesReferencia);
      const n = Math.round(p.carga / cargaPatron);
      const pasos = Array.from({ length: n - 1 }, (_, j) => combinar(componentesEn((j + 1) * cargaPatron)));
      const sumaDI = p.carga - n * cargaPatron; // ΣΔI = carga declarada − n·carga patrón
      const r = motor.cargaSustitucion({
        mref: patron.mref, uMref: patron.u, diferencias: pasos.map((_, j) => (j === 0 ? sumaDI : 0)), uIndicaciones: pasos,
      });
      const uPatron = n * patron.u;
      const uPasos = Math.sqrt(2 * pasos.reduce((a, u) => a + u * u, 0));
      sust = { n, uMrefPatron: patron.u, uPatron, uPasos, ecuacion: r.ecuacion, uPasosIndividuales: pasos };
      referencia = {
        mref: r.valor, u: r.u,
        componentes: [{ fuente: 'sustitucionPatron', u: uPatron, nu: Infinity }, { fuente: 'sustitucionIndicaciones', u: uPasos, nu: Infinity }],
      };
    }
    const e = motor.errorEnPunto({ indicacion: p.I, componentesI, referencia });
    return { ...p, mref: e.mref, error: e.error, uI: e.uIndicacion, uMref: e.uReferencia, uE: e.u, nuEff: e.nuEff, k: e.k, U: e.U, sust, componentesRef: referencia.componentes };
  });
}
// Lo que muestra producción en «Cómo se calcula» (DataMET+ 2.18.x).
const produccion = { uE: [0.082, 0.0832, 0.085, 0.0875, 0.0906, 0.171, 0.285], mref: [100.001, 200.001, 300.002, 400.003, 500.003, 1007.607, 1567.010], k: 2 };

// ─── 3. Los ejemplos resueltos de las guías ─────────────────────────────────
// Planilla aplicada a un ejemplo: u(mc) = u(δmc) de la carga patrón (sin deriva
// ni empuje), u(I_máx) = la de la carga mayor, luego U = 2·u, deriva D = U y
// empuje con la u relativa de las pesas sobre toda la carga.
function planillaEnEjemplo({ uDeltaMc, uIEnCarga, cargas, wEmpuje, n0 = 2 }) {
  const uMax = uIEnCarga[uIEnCarga.length - 1];
  return cargas.map((carga, i) => {
    const n = n0 + i;
    const uSust = Math.sqrt(n * n * (uDeltaMc / 2) ** 2 + 2 * (n - 1) * (uMax / 2) ** 2);
    const H = 2 * uSust;
    const W = Math.sqrt((H / 2) ** 2 + (H / R3) ** 2 + (wEmpuje * carga) ** 2);
    return { carga, n, uLT: uSust, uMref: W, uE: Math.sqrt(uIEnCarga[i] ** 2 + W * W) };
  });
}
function dataMetEnEjemplo({ mref, uMref, uIPasos, uIEnCarga, cargas, n0 = 2 }) {
  return cargas.map((carga, i) => {
    const n = n0 + i;
    const lt = motor.cargaSustitucion({ mref, uMref, diferencias: Array(n - 1).fill(0), uIndicaciones: uIPasos.slice(0, n - 1) });
    return { carga, n, uLT: lt.u, uE: Math.sqrt(uIEnCarga[i] ** 2 + lt.u ** 2) };
  });
}

// G3 de la Guía SIM: 30 t, d = 10 kg, mc1 = 12 pesas M1 de 500 kg (6 000 kg)
// por su valor nominal: u(δmc) = u(δmD) = 12·25 g/√3; empuje 7,2·10⁻⁶·mc1.
const g3Pesas = Array.from({ length: 12 }, () => ({ nominal: 500, correccion: null, U: null, k: 2, emp: 0.025, clase: 'M1' }));
const g3Ref = motor.masaReferencia(g3Pesas, { unidad: 'kg', empuje: '5d' });
const g3UDeltaMc = g3Ref.componentes.find(c => c.fuente === 'certificado').u;
const g3UDeriva = g3Ref.componentes.find(c => c.fuente === 'deriva').u;
const g3UMc1 = Math.sqrt(g3UDeltaMc ** 2 + g3UDeriva ** 2 + (7.2e-6 * 6000) ** 2); // como la guía (fundición)
const g3 = {
  cargas: [12000, 18000, 24000, 30000],
  uIPasos: [3.34, 3.54, 3.80, 4.14],
  uIEnCarga: [3.54, 3.80, 4.14, 4.54],
  guia: { uLT: [4.76, 6.93, 8.80, 10.62], uE: [5.93, 7.90, 9.74, 11.56] },
};
g3.planilla = planillaEnEjemplo({ uDeltaMc: g3UDeltaMc, uIPasos: g3.uIPasos, uIEnCarga: g3.uIEnCarga, cargas: g3.cargas, wEmpuje: 7.2e-6 });
g3.datamet = dataMetEnEjemplo({ mref: 6000, uMref: g3UMc1, uIPasos: g3.uIPasos, uIEnCarga: g3.uIEnCarga, cargas: g3.cargas });

// H3 de EURAMET: 30 t, d = 10 kg, mref = 10 pesas M1 de 1 000 kg (10 000 kg).
const h3Pesas = Array.from({ length: 10 }, () => ({ nominal: 1000, correccion: null, U: null, k: 2, emp: 0.05, clase: 'M1' }));
const h3Ref = motor.masaReferencia(h3Pesas, { unidad: 'kg', empuje: '5d', kD: 1 });
const h3UDeltaMc = h3Ref.componentes.find(c => c.fuente === 'certificado').u;
const h3WEmpuje = h3Ref.componentes.find(c => c.fuente === 'empuje').u / 10000;
const h3 = {
  cargas: [20000, 30000],
  uIPasos: [7.97, 10.82],
  uIEnCarga: [10.82, 14.38],
  guia: { uLT: [11.28, null], uE: [15.64, 23.85] },
};
h3.planilla = planillaEnEjemplo({ uDeltaMc: h3UDeltaMc, uIPasos: h3.uIPasos, uIEnCarga: h3.uIEnCarga, cargas: h3.cargas, wEmpuje: h3WEmpuje });
h3.datamet = dataMetEnEjemplo({ mref: 10000, uMref: h3Ref.u, uIPasos: h3.uIPasos, uIEnCarga: h3.uIEnCarga, cargas: h3.cargas });

// ─── Resultados ──────────────────────────────────────────────────────────────
const tal = planilla();
const dm = datamet();

log('\n1. Réplica de la planilla frente a sus propias celdas (diferencia relativa máxima por columna)');
for (const col of ['F', 'L', 'P', 'S', 'W', 'X', 'Y', 'Z', 'AA']) {
  const difs = tal.map((f, i) => (celdas[col][i] == null || f[col] == null ? (celdas[col][i] == null && f[col] == null ? 0 : NaN) : rel(f[col], celdas[col][i])));
  log(`  ${col.padEnd(3)} ${Math.max(...difs).toExponential(2)}`);
}

log('\n2. Planilla frente a DataMET+ (motor) y producción');
log('  carga   | u(E) planilla | u(E) DataMET+ | producción | U planilla | U DataMET+ | k pl. | k DM');
tal.forEach((f, i) => {
  const d = dm[i];
  log(`  ${String(f.carga).padEnd(7)} | ${f.X.toFixed(5).padStart(13)} | ${d.uE.toFixed(5).padStart(13)} | ${String(produccion.uE[i]).padStart(10)} | ${(f.AA == null ? '#¡VALOR!' : f.AA.toFixed(4)).padStart(10)} | ${d.U.toFixed(4).padStart(10)} | ${f.Z == null ? '  —  ' : f.Z.toFixed(3)} | ${d.k.toFixed(2)}`);
});

// Cascada: se corrige un error por vez, en orden, hasta llegar a EURAMET.
const pasosCascada = [
  ['Planilla tal cual', {}],
  ['1. Sin la «deriva» D = U sobre la carga de sustitución', { sinDeriva: true }],
  ['2. u(I) de cada paso (7.1.2-15a), no u(I_máx)/2', { sinDeriva: true, uIPorPaso: true }],
  ['3. Pesas con su u completa (7.1.2.5), no u(δmc)/2', { sinDeriva: true, uIPorPaso: true, pesasCompletas: true }],
  ['4. Sin empuje ni convección de pesas sobre el material (no cambia nada)', { sinDeriva: true, uIPorPaso: true, pesasCompletas: true, sinEmpujeConvSust: true }],
  ['5. d₀ = resolución en cero (7.1.1-2a)', { sinDeriva: true, uIPorPaso: true, pesasCompletas: true, sinEmpujeConvSust: true, d0EnCero: true }],
  ['6. s del ensayo más cercano, no «ERROR» (7.1.1)', { sinDeriva: true, uIPorPaso: true, pesasCompletas: true, sinEmpujeConvSust: true, d0EnCero: true, sCercana: true }],
  ['7. k para 95,45 % (EURAMET 7.3)', { sinDeriva: true, uIPorPaso: true, pesasCompletas: true, sinEmpujeConvSust: true, d0EnCero: true, sCercana: true, kEuramet: true }],
];
const cascada = pasosCascada.map(([nombre, op]) => {
  const filas = planilla(op);
  return { nombre, p1007: { uE: filas[5].X, U: filas[5].AA }, p1567: { uE: filas[6].X, U: filas[6].AA } };
});
log('\n3. Cascada de correcciones sobre la planilla');
for (const c of cascada) {
  log(`  ${c.nombre.padEnd(62)} 1007,6: u(E) ${c.p1007.uE.toFixed(4)} U ${c.p1007.U == null ? '#¡VALOR!' : c.p1007.U.toFixed(4)} | 1567: u(E) ${c.p1567.uE.toFixed(4)} U ${c.p1567.U == null ? '#¡VALOR!' : c.p1567.U.toFixed(4)}`);
}
log(`  DataMET+                                                       1007,6: u(E) ${dm[5].uE.toFixed(4)} U ${dm[5].U.toFixed(4)} | 1567: u(E) ${dm[6].uE.toFixed(4)} U ${dm[6].U.toFixed(4)}`);

log('\n4. Ejemplos resueltos de las guías: u(E) (kg)');
for (const [nombre, ej] of [['SIM G3', g3], ['EURAMET H3', h3]]) {
  ej.cargas.forEach((c, i) => {
    const g = ej.guia.uE[i];
    log(`  ${nombre.padEnd(11)} ${String(c).padEnd(6)} guía ${g.toFixed(2).padStart(6)} | DataMET+ ${ej.datamet[i].uE.toFixed(2).padStart(6)} (${((ej.datamet[i].uE / g - 1) * 100).toFixed(1)} %) | planilla ${ej.planilla[i].uE.toFixed(2).padStart(6)} (${((ej.planilla[i].uE / g - 1) * 100).toFixed(1)} %)`);
  });
}

// Término de deriva e histéresis de G3.5.3 (7.4.4-7) en MONOPOL: E₀ = retorno a cero.
const E0 = 0;
const wTiempo = Math.abs(E0) / (rangos[1].max * R3);

// Aporte de cada término de la planilla a su u²(E) en 1007,6.
const f6 = tal[5];
const aportes1007 = { uI: f6.F ** 2 / f6.X ** 2, pesasEIndicaciones: f6.L ** 2 / f6.X ** 2, deriva: f6.P ** 2 / f6.X ** 2, empujeConv: (f6.S ** 2 + f6.V ** 2) / f6.X ** 2 };
log('\n5. Aportes a u²(E) en 1007,6 en la planilla:', Object.fromEntries(Object.entries(aportes1007).map(([k, v]) => [k, `${(v * 100).toFixed(1)} %`])));
log(`   Deriva e histéresis G3.5.3 en MONOPOL: E₀ = ${E0} → w = ${wTiempo}`);

if (comoJson) {
  console.log(JSON.stringify({
    replica: tal, celdas, datamet: dm, produccion, cascada, g3: { ...g3, uMc1: g3UMc1, uDeltaMc: g3UDeltaMc }, h3: { ...h3, uMref: h3Ref.u, uDeltaMc: h3UDeltaMc, wEmpuje: h3WEmpuje }, aportes1007,
  }, (k, v) => (v === Infinity ? '∞' : v), 2));
}

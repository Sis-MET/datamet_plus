/**
 * Bloques del formato nuevo del informe (en prueba). Siguen el modelo
 * sugerido del certificado de Calibración: secciones numeradas, fichas de
 * datos, tablas con cabecera oscura, un solo color de acento (el amarillo de
 * Métrica, en el encabezado) y los colores de estado solo donde dicen algo:
 * dentro o fuera de tolerancia, el estado del equipo y lo urgente.
 */
import { cn } from '../../../../../shared/utils/cn';
import { conUnidad, formatoNumero } from '../../../domain/calculos';
import {
  accionesUrgentes, duracion, horaCorta, lecturasPruebas, resultadosPruebas, resumenPruebas,
} from '../../../domain/formato';
import { campoFotoDe, citaFotos } from '../../../domain/fotosCampo';
import { fechaCorta, formatoFecha } from '../../../domain/informe';
import { leerPlataforma } from '../../../domain/plataforma';
import { LISTAS, SI_NO, etiquetaOpcion, filasLista, moduloActivo } from '../../../domain/propios';
import { NIVELES } from '../../../domain/tolerancias';
import { CLASES_VALORACION, claseValoracion } from '../../../domain/valoraciones';
import { DiagramaCamion, DiagramaPlataforma } from '../diagramas';
import { Simbolo } from '../Simbolo';
import { etiqueta, tituloLimpio, rangosConDatos, valorRango } from './estructura';

const RAYA = '—';

const vacio = (valor) => valor === null || valor === undefined || String(valor).trim() === '';
const texto = (valor) => (vacio(valor) ? RAYA : String(valor));

/** Valoración con su símbolo y su nombre («✓ Bueno»); otro texto, tal cual. */
function Estado({ valor }) {
  const clase = claseValoracion(valor);
  if (!clase) return vacio(valor) ? <span className="sn-suave">{RAYA}</span> : String(valor);
  return (
    <span className="sn-estado">
      <Simbolo clase={clase} size="9pt" paleta="sobria" />
      {CLASES_VALORACION[clase].label}
    </span>
  );
}

/** Valor de un campo de datos: fecha, hora con duración, número con unidad o texto. */
function valorCampo(definicion, valores, contexto) {
  // `respaldo`: el campo que se imprime si este no tiene dato.
  const valor = vacio(valores[definicion.campo]) && definicion.respaldo ? valores[definicion.respaldo] : valores[definicion.campo];
  if (vacio(valor)) return RAYA;
  if (definicion.tipo === 'fecha') return formatoFecha(valor);
  if (definicion.tipo === 'hora') {
    // `desde`: la hora de inicio, para agregar la duración («11:23 · 33 min»).
    const tiempo = definicion.desde ? duracion(valores[definicion.desde], valor) : null;
    const hora = horaCorta(valor) || String(valor);
    return tiempo ? `${hora} · ${tiempo}` : hora;
  }
  if (definicion.tipo === 'numero' && definicion.unidad) return conUnidad(valor, contexto.decimales, contexto.unidad);
  if (definicion.tipo === 'estado') return <Estado valor={valor} />;
  // Cero celdas no es un dato.
  if (definicion.tipo === 'entero' && Number(valor) === 0) return RAYA;
  return String(valor);
}

// ─── Encabezados ───────────────────────────────────────────────────────────

/** Título del informe en la primera hoja: el servicio, el cliente, la planta y la fecha. */
export function TituloInforme({ titulo, valores }) {
  const detalle = [
    valores.razon_social || valores.cliente,
    valores.planta,
    vacio(valores.fecha_servicio) ? null : formatoFecha(valores.fecha_servicio),
  ].filter(valor => !vacio(valor));
  return (
    <div className="sn-titulo">
      <h1>{titulo}</h1>
      {detalle.length > 0 && <p>{detalle.join(' · ')}</p>}
    </div>
  );
}

/** Encabezado de una sección (con su número) y de una subsección. */
function Encabezado({ seccion }) {
  if (!seccion) return null;
  return (
    <>
      {seccion.numero && (
        <h2 className="sn-h2">
          <span>{seccion.numero}</span>
          {seccion.titulo}
        </h2>
      )}
      {seccion.subtitulo && <h3 className="sn-h3">{seccion.subtitulo}</h3>}
    </>
  );
}

// ─── Datos ─────────────────────────────────────────────────────────────────

/** Una fila con todos sus campos opcionales y vacíos no se imprime. */
const filaVisible = (fila, valores) => fila.some(definicion => !definicion.opcional || !vacio(valores[definicion.campo]));

function Ficha({ campos, valores, contexto }) {
  return (
    <dl className="sn-ficha">
      {campos.map(definicion => (
        <div key={definicion.campo}>
          <dt>{etiqueta(definicion.label)}</dt>
          <dd>{valorCampo(definicion, valores, contexto)}</dd>
        </div>
      ))}
    </dl>
  );
}

function BloqueDatos({ bloque, valores, contexto }) {
  const campos = bloque.filas.filter(fila => filaVisible(fila, valores)).flat().filter(Boolean);
  return <Ficha campos={campos} valores={valores} contexto={contexto} />;
}

function BloqueAdicionales({ bloque, valores, contexto }) {
  return <Ficha campos={bloque.campos} valores={valores} contexto={contexto} />;
}

function BloqueRangos({ bloque, valores }) {
  const filas = rangosConDatos(bloque, valores);
  const unidad = vacio(valores.unidades) ? '' : ` ${String(valores.unidades).trim()}`;
  const conUnidadRango = (valor) => (valorRango(valor) ? `${valorRango(valor)}${unidad}` : RAYA);
  const varios = filas.length > 1;
  if (!varios) {
    const [i] = filas;
    return (
      <dl className="sn-ficha sn-ficha-3">
        <div><dt>Capacidad máxima</dt><dd>{conUnidadRango(valores[`cap_max${i}`])}</dd></div>
        <div><dt>División (d)</dt><dd>{conUnidadRango(valores[`d${i}`])}</dd></div>
        <div><dt>División de verificación (e)</dt><dd>{conUnidadRango(valores[`e${i}`])}</dd></div>
      </dl>
    );
  }
  return (
    <table className="sn-tabla sn-rangos">
      <thead>
        <tr>
          <th>Rango</th>
          <th>Capacidad máxima<small>Max</small></th>
          <th>División<small>d</small></th>
          <th>División de verificación<small>e</small></th>
        </tr>
      </thead>
      <tbody>
        {filas.map(i => (
          <tr key={i}>
            <td>{i}</td>
            <td>{conUnidadRango(valores[`cap_max${i}`])}</td>
            <td>{conUnidadRango(valores[`d${i}`])}</td>
            <td>{conUnidadRango(valores[`e${i}`])}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * Tareas del alcance: «Inspección Visual: Revisión de…» es el término y su
 * descripción; una línea sin término sigue la tarea anterior.
 */
const tareasDe = (lineas) => lineas.reduce((tareas, linea) => {
  const corte = linea.indexOf(':');
  if (corte > 0) tareas.push({ termino: tituloLimpio(linea.slice(0, corte)), partes: [linea.slice(corte + 1).trim()] });
  else if (tareas.length) tareas[tareas.length - 1].partes.push(linea);
  else tareas.push({ termino: '', partes: [linea] });
  return tareas;
}, []);

function BloqueAlcance({ bloque }) {
  return (
    <>
      <dl className="sn-alcance">
        {tareasDe(bloque.lineas).map(tarea => (
          <div key={tarea.partes[0]}>
            <dt>{tarea.termino}</dt>
            <dd>{tarea.partes.map(parte => <span key={parte}>{parte}</span>)}</dd>
          </div>
        ))}
      </dl>
      {bloque.nota && <p className="sn-nota">{bloque.nota}</p>}
    </>
  );
}

function BloqueTexto({ bloque, valores }) {
  return <p className="sn-parrafo">{texto(valores[bloque.campo])}</p>;
}

// ─── Pruebas metrológicas ──────────────────────────────────────────────────

/** Lecturas, resultados y plataforma de un bloque de pruebas. */
function datosPruebas(esquema, valores, contexto, preferida = 'd') {
  const datos = lecturasPruebas(esquema, valores);
  const lecturas = datos.exc.filter(e => !vacio(e.indicacion)).length;
  const plataforma = esquema.plataforma
    ? leerPlataforma(valores[esquema.plataforma.tipo], valores[esquema.plataforma.puntos], lecturas)
    : null;
  return {
    ...datos,
    resultados: resultadosPruebas(datos, contexto, preferida),
    plataforma: lecturas > 0 ? plataforma : null,
  };
}

const enUnidad = (valor, contexto) => {
  const resultado = conUnidad(valor, contexto.decimales, contexto.unidad);
  return resultado === '-' ? RAYA : resultado;
};

/** «3 d» (enteros) o «1.0 e» (con los decimales del instrumento). */
const enDivisiones = (valor, contexto, simbolo, preferida) => (
  valor === null || valor === undefined ? null : `${formatoNumero(valor, preferida === 'e' ? contexto.decimales : 0)} ${simbolo}`
);

/** «0.03 kg · 3 d» */
function Resultado({ valor, divisiones, simbolo, preferida, contexto }) {
  const enDiv = enDivisiones(divisiones, contexto, simbolo, preferida);
  return (
    <>
      <strong>{enUnidad(valor, contexto)}</strong>
      {enDiv && <span className="sn-suave"> · {enDiv}</span>}
    </>
  );
}

/** «Ida 1» si el técnico lo registró; si no, el número de fila. */
const etiquetaPosicion = (posicion, index) => (vacio(posicion) || Number(posicion) === index + 1 ? index + 1 : posicion);

const cargaDe = (carga, contexto) => (vacio(carga) ? null : `Carga ${enUnidad(carga, contexto)}`);

/** Una prueba: su título, la tabla de lecturas y el resultado al pie. */
function TablaPrueba({ titulo, detalle, columnas, filas, pie, ancha = false }) {
  return (
    <div className={cn('sn-prueba', ancha && 'sn-prueba-ancha')}>
      {titulo && (
        <div className="sn-prueba-titulo">
          <strong>{titulo}</strong>
          {detalle && <span>{detalle}</span>}
        </div>
      )}
      <table className="sn-tabla">
        <thead>
          <tr>{columnas.map(columna => <th key={columna}>{columna}</th>)}</tr>
        </thead>
        <tbody>
          {filas.map((fila, index) => (
            // Las lecturas no tienen otra identidad que su orden.
            <tr key={index}>{fila.map((celda, columna) => <td key={columnas[columna]}>{celda}</td>)}</tr>
          ))}
        </tbody>
        {pie && (
          <tfoot>
            <tr>
              <td colSpan={columnas.length - 1} className="sn-izq">{pie.label}</td>
              <td>{pie.valor}</td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

const tablaExcentricidad = (d, contexto, preferida) => {
  const r = d.resultados.excentricidad;
  return (
    <TablaPrueba
      key="exc"
      titulo="Excentricidad"
      detalle={cargaDe(d.cargaExc, contexto)}
      columnas={['Posición', 'Indicación']}
      filas={d.exc.map((lectura, index) => [etiquetaPosicion(lectura.posicion, index), enUnidad(lectura.indicacion, contexto)])}
      pie={{ label: 'Diferencia máxima', valor: <Resultado valor={r.diferencia} divisiones={r.divisiones} simbolo={r.simbolo} preferida={preferida} contexto={contexto} /> }}
    />
  );
};

const tablaRepetibilidad = (d, contexto, preferida) => {
  const r = d.resultados.repetibilidad;
  return (
    <TablaPrueba
      key="rep"
      titulo="Repetibilidad"
      detalle={cargaDe(d.cargaRep, contexto)}
      columnas={['N.º', 'Indicación']}
      filas={d.rep.map((valor, index) => [index + 1, enUnidad(valor, contexto)])}
      pie={{ label: 'Diferencia máxima', valor: <Resultado valor={r.diferencia} divisiones={r.divisiones} simbolo={r.simbolo} preferida={preferida} contexto={contexto} /> }}
    />
  );
};

const tablaLinealidad = (d, contexto, preferida) => {
  const r = d.resultados.linealidad;
  return (
    <TablaPrueba
      key="lin"
      ancha
      titulo="Error de indicación"
      detalle="linealidad"
      columnas={['Carga', 'Indicación', 'Error']}
      filas={d.lin.map((punto, index) => [enUnidad(punto.carga, contexto), enUnidad(punto.indicacion, contexto), enUnidad(r.errores[index], contexto)])}
      pie={{ label: 'Error máximo', valor: <Resultado valor={r.maximo} divisiones={r.divisiones} simbolo={r.simbolo} preferida={preferida} contexto={contexto} /> }}
    />
  );
};

const conDatosExc = (d) => d.exc.some(lectura => !vacio(lectura.indicacion));
const conDatosRep = (d) => d.rep.some(valor => !vacio(valor));
const conDatosLin = (d) => d.lin.some(punto => !vacio(punto.indicacion));

/** Diagrama de la plataforma de un bloque de pruebas (null si no se registró). */
function diagramaDe(d, contexto) {
  if (!d.plataforma) return null;
  if (d.plataforma.forma === 'camion') {
    return <DiagramaCamion plataforma={d.plataforma} lecturas={d.exc} formato={valor => enUnidad(valor, contexto)} />;
  }
  return <DiagramaPlataforma plataforma={d.plataforma} paleta="sobria" />;
}

/** Retorno a cero y estabilidad, con su valoración. */
function Valoraciones({ retorno, estabilidad }) {
  const items = [['Retorno a cero', retorno], ['Estabilidad', estabilidad]].filter(([, valor]) => !vacio(valor));
  if (items.length === 0) return null;
  return (
    <dl className="sn-valoraciones">
      {items.map(([label, valor]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd><Estado valor={valor} /></dd>
        </div>
      ))}
    </dl>
  );
}

/** Pruebas de un mantenimiento: excentricidad, repetibilidad y error de indicación lado a lado. */
function BloquePruebas({ bloque, valores, contexto }) {
  const preferida = bloque.division || 'd';
  const d = datosPruebas(bloque.esquema, valores, contexto, preferida);
  const tablas = [
    conDatosExc(d) && tablaExcentricidad(d, contexto, preferida),
    conDatosRep(d) && tablaRepetibilidad(d, contexto, preferida),
    conDatosLin(d) && tablaLinealidad(d, contexto, preferida),
  ].filter(Boolean);
  const diagrama = diagramaDe(d, contexto);
  const valoraciones = <Valoraciones retorno={d.retorno} estabilidad={d.estabilidad} />;
  return (
    <>
      {tablas.length > 0 && <div className="sn-pruebas">{tablas}</div>}
      <div className={cn('sn-pruebas-pie', diagrama && d.plataforma.forma === 'camion' && 'sn-camion')}>
        {valoraciones}
        {diagrama && <div className="sn-diagrama">{diagrama}</div>}
      </div>
    </>
  );
}

// ─── Inspección ────────────────────────────────────────────────────────────

/** Ajuste de una fila; en Instalación, sin comentario vale «No aplica». */
const ajusteDe = (item, valores) => {
  const valor = valores[item.ajuste];
  return vacio(valor) ? (item.ajustePorDefecto ?? null) : valor;
};

/** Parámetro de la inspección, con la cita de sus fotos de campo («Foto 3»). */
function Parametro({ label, campo, contexto }) {
  const cita = citaFotos(contexto?.fotosPorCampo?.get(campoFotoDe(campo)));
  return (
    <>
      {etiqueta(label)}
      {cita && <span className="sn-cita">{cita}</span>}
    </>
  );
}

function TablaChecklist({ items, columnas, valores, contexto }) {
  const [parametro, estado, ajuste] = columnas.map(tituloLimpio);
  return (
    <table className="sn-tabla sn-inspeccion">
      <thead>
        <tr>
          <th className="sn-izq">{parametro}</th>
          <th>{estado}</th>
          <th>{ajuste}</th>
        </tr>
      </thead>
      <tbody>
        {items.map(item => (
          <tr key={item.estado}>
            <td className="sn-izq"><Parametro label={item.label} campo={item.estado} contexto={contexto} /></td>
            <td><Estado valor={valores[item.estado]} /></td>
            <td><Estado valor={ajusteDe(item, valores)} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Parámetros con su estado y su ajuste; con más de 4, en dos columnas. */
function BloqueChecklist({ bloque, valores, contexto }) {
  const mitad = Math.ceil(bloque.items.length / 2);
  const partes = bloque.items.length > 4 ? [bloque.items.slice(0, mitad), bloque.items.slice(mitad)] : [bloque.items];
  return (
    <div className={cn('sn-columnas', partes.length > 1 && 'sn-columnas-2')}>
      {partes.map(items => (
        <TablaChecklist key={items[0].estado} items={items} columnas={bloque.columnas} valores={valores} contexto={contexto} />
      ))}
    </div>
  );
}

function BloqueChecklist3({ bloque, valores, contexto }) {
  return (
    <div className="sn-columnas sn-columnas-3">
      {bloque.columnas.map(columna => (
        <table key={columna[0].campo} className="sn-tabla sn-inspeccion">
          <thead>
            <tr>
              <th className="sn-izq">Parámetro</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {columna.map(definicion => (
              <tr key={definicion.campo}>
                <td className="sn-izq"><Parametro label={definicion.label} campo={definicion.campo} contexto={contexto} /></td>
                <td><Estado valor={valores[definicion.campo]} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ))}
    </div>
  );
}

// ─── Resultado del servicio ────────────────────────────────────────────────

const normalizar = (valor) => String(valor ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Tono del estado del equipo según sus palabras (las opciones las define el área). */
function tonoEstado(valor) {
  const t = normalizar(valor);
  if (/fuera|inoperativ|no operativ|malo|baja/.test(t)) return 'mal';
  if (/observ|regular|limitad|parcial/.test(t)) return 'aviso';
  if (/operativ|bueno|correct/.test(t)) return 'ok';
  return null;
}

const SIMBOLO_TONO = { ok: 'bueno', aviso: 'regular', mal: 'malo' };
const TONO_VALORACION = { bueno: 'ok', regular: 'aviso', malo: 'mal' };

/** Tarjeta de la primera hoja: un dato clave con su tono. */
function Indicador({ titulo, valor, detalle, tono }) {
  return (
    <div className={cn('sn-kpi', tono && `sn-${tono}`)}>
      <span>{titulo}</span>
      <strong>
        {SIMBOLO_TONO[tono] && <Simbolo clase={SIMBOLO_TONO[tono]} size="10pt" paleta="sobria" />}
        {valor}
      </strong>
      {detalle && <small>{detalle}</small>}
    </div>
  );
}

const veredictoTexto = (veredicto) => (veredicto === 'DENTRO' ? 'Dentro de tolerancia' : 'Fuera de tolerancia');

/** Tarjetas de la primera hoja: estado del equipo, pruebas y próximo servicio. */
function indicadoresDe(bloque, valores, contexto, resumen) {
  const indicadores = [];
  const recibido = valores.dm_estado_recibido;
  const entregado = valores.dm_estado_entregado;
  const final = bloque.conclusion.find(definicion => definicion.campo === 'estado_final' && !vacio(valores[definicion.campo]));
  if (!vacio(entregado)) {
    indicadores.push({
      id: 'estado',
      titulo: 'Estado al entregar',
      valor: String(entregado),
      detalle: vacio(recibido) ? null : `Al recibir: ${recibido}`,
      tono: tonoEstado(entregado),
    });
  } else if (!vacio(recibido)) {
    indicadores.push({ id: 'estado', titulo: 'Estado al recibir', valor: String(recibido), tono: tonoEstado(recibido) });
  } else if (final) {
    const clase = claseValoracion(valores[final.campo]);
    indicadores.push({
      id: 'estado',
      titulo: 'Estado final del instrumento',
      valor: clase ? CLASES_VALORACION[clase].label : String(valores[final.campo]),
      tono: TONO_VALORACION[clase] || null,
    });
  }

  const evaluadas = (resumen?.columnas || []).filter(columna => columna.veredicto);
  if (evaluadas.length) {
    const principal = evaluadas[evaluadas.length - 1];
    const otra = evaluadas.length > 1 ? evaluadas[0] : null;
    indicadores.push({
      id: 'pruebas',
      titulo: principal.momento === 'unico' ? 'Pruebas metrológicas' : `Pruebas ${principal.titulo.toLowerCase()}`,
      valor: veredictoTexto(principal.veredicto),
      detalle: otra
        ? `${otra.titulo}: ${veredictoTexto(otra.veredicto).toLowerCase()}`
        : `Clase ${contexto.criterio?.clase ?? ''} · OIML R 76-1`,
      tono: principal.veredicto === 'DENTRO' ? 'ok' : 'mal',
    });
  }

  const fecha = bloque.proximo.find(definicion => definicion.tipo === 'fecha' && !vacio(valores[definicion.campo]));
  const tipo = bloque.proximo.find(definicion => definicion.tipo !== 'fecha' && !vacio(valores[definicion.campo]));
  if (fecha || tipo) {
    indicadores.push({
      id: 'proximo',
      titulo: 'Próximo servicio sugerido',
      valor: fecha ? formatoFecha(valores[fecha.campo]) : String(valores[tipo.campo]),
      detalle: fecha && tipo ? String(valores[tipo.campo]) : null,
    });
  }
  return indicadores;
}

/** «Encontrado: N° 01234 · colocado: N° 01290» o el que haya. */
const textoPrecintos = (valores) => {
  const encontrado = valores.dm_precinto_encontrado;
  const colocado = valores.dm_precinto_colocado;
  if (vacio(encontrado)) return vacio(colocado) ? null : `Colocado: ${colocado}`;
  if (vacio(colocado)) return `Encontrado: ${encontrado}`;
  return `Encontrado: ${encontrado} · colocado: ${colocado}`;
};

/**
 * Primera hoja: tarjetas con el estado del equipo, el veredicto de las
 * pruebas y el próximo servicio; la condición del instrumento (físico,
 * operacional, metrológico), la conclusión, los precintos, las acciones
 * urgentes y la foto general. Cada parte sale solo si tiene datos.
 */
function BloqueResultado({ bloque, valores, contexto }) {
  const resumen = resumenPruebas(bloque.pruebas, valores, contexto);
  const indicadores = indicadoresDe(bloque, valores, contexto, resumen);
  const foto = contexto.fotoGeneral;
  const conDato = bloque.conclusion.filter(definicion => !vacio(valores[definicion.campo]));
  // El estado final ya está en las tarjetas si no hay estados del área.
  const enTarjeta = indicadores.some(indicador => indicador.titulo === 'Estado final del instrumento');
  const estados = conDato.filter(definicion => definicion.tipo === 'estado' && !(enTarjeta && definicion.campo === 'estado_final'));
  const otros = conDato.filter(definicion => definicion.tipo !== 'estado');
  const textoConclusion = bloque.texto && !vacio(valores[bloque.texto.campo]) ? bloque.texto : null;
  const precintos = moduloActivo(contexto.ajustes, 'precintos', contexto.tipo) ? textoPrecintos(valores) : null;
  const urgentes = accionesUrgentes(valores, contexto);
  const filas = [
    ...otros.map(definicion => ({ id: definicion.campo, label: etiqueta(definicion.label), valor: valorCampo(definicion, valores, contexto) })),
    ...(precintos ? [{ id: 'precintos', label: 'Precintos', valor: precintos }] : []),
  ];
  return (
    <>
      {indicadores.length > 0 && (
        <div className="sn-kpis">
          {indicadores.map(({ id, ...indicador }) => <Indicador key={id} {...indicador} />)}
        </div>
      )}
      <div className={cn('sn-resultado', foto && 'sn-con-foto')}>
        <div className="sn-resultado-datos">
          {estados.length > 0 && (
            <dl className="sn-condicion" style={{ '--sn-n': estados.length }}>
              {estados.map(definicion => (
                <div key={definicion.campo}>
                  <dt>{etiqueta(definicion.label)}</dt>
                  <dd><Estado valor={valores[definicion.campo]} /></dd>
                </div>
              ))}
            </dl>
          )}
          {textoConclusion && (
            <div className="sn-conclusion">
              <span>{etiqueta(textoConclusion.label)}</span>
              <p>{String(valores[textoConclusion.campo])}</p>
            </div>
          )}
          {filas.length > 0 && (
            <dl className="sn-lista">
              {filas.map(fila => (
                <div key={fila.id}>
                  <dt>{fila.label}</dt>
                  <dd>{fila.valor}</dd>
                </div>
              ))}
            </dl>
          )}
          {urgentes.length > 0 && (
            <div className="sn-urgentes">
              <strong>Acciones urgentes</strong>
              <ul>{urgentes.map((fila, index) => <li key={index}>{fila.texto}</li>)}</ul>
            </div>
          )}
        </div>
        {foto && (
          <figure className="sn-foto-general">
            <div className="sn-foto-marco">
              <img src={foto.url} alt={foto.descripcion || 'Foto general del equipo'} />
            </div>
            <figcaption>
              <strong>Foto 1</strong>
              {foto.descripcion && <span>{foto.descripcion}</span>}
            </figcaption>
          </figure>
        )}
      </div>
    </>
  );
}

/** «✓ dentro de ± 0.10 kg» o «✗ fuera de ± 0.10 kg». */
function Evaluacion({ evaluacion }) {
  return (
    <span className={cn('sn-evaluacion', evaluacion.dentro ? 'sn-dentro' : 'sn-fuera')}>
      <Simbolo clase={evaluacion.dentro ? 'bueno' : 'malo'} size="7.5pt" paleta="sobria" />
      {`${evaluacion.dentro ? 'dentro de' : 'fuera de'} ${evaluacion.tolerancia}`}
    </span>
  );
}

function CeldaResumen({ celda }) {
  if (!celda) return <span className="sn-suave">{RAYA}</span>;
  if (celda.valoracion !== undefined) return <Estado valor={celda.valoracion} />;
  return (
    <span className="sn-celda">
      <span>
        <strong>{celda.valor}</strong>
        {celda.divisiones && <span className="sn-suave">{` · ${celda.divisiones}`}</span>}
      </span>
      {celda.nota && <small>{celda.nota}</small>}
      {celda.evaluacion && <Evaluacion evaluacion={celda.evaluacion} />}
    </span>
  );
}

/** Resumen de pruebas antes y después, con la tolerancia de cada momento. */
function BloqueResumenPruebas({ bloque, valores, contexto }) {
  const resumen = resumenPruebas(bloque.pruebas, valores, contexto);
  if (!resumen) return null;
  return (
    <>
      <table className="sn-tabla sn-resumen">
        <thead>
          <tr>
            <th className="sn-izq">Prueba</th>
            {resumen.columnas.map(columna => (
              <th key={columna.momento}>
                {columna.titulo}
                {columna.nivel && <small>emp {NIVELES[columna.nivel]}</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {resumen.filas.map(fila => (
            <tr key={fila.id}>
              <td className="sn-izq">
                <strong>{fila.prueba}</strong>
                {fila.detalle && <small>{fila.detalle}</small>}
              </td>
              {fila.celdas.map((celda, index) => (
                <td key={resumen.columnas[index].momento}><CeldaResumen celda={celda} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sn-nota">{resumen.nota}</p>
    </>
  );
}

/** Evaluación de las pruebas (verificación interna) y otras conclusiones por estado. */
function BloqueConclusion({ bloque, valores, contexto }) {
  const extras = (bloque.extras || []).filter(definicion => !vacio(valores[definicion.campo]));
  const campos = [...bloque.campos, ...extras];
  return (
    <dl className="sn-condicion" style={{ '--sn-n': Math.min(campos.length, 4) }}>
      {campos.map(definicion => (
        <div key={definicion.campo}>
          <dt>{etiqueta(definicion.label)}</dt>
          <dd>{definicion.tipo === 'estado' ? <Estado valor={valores[definicion.campo]} /> : valorCampo(definicion, valores, contexto)}</dd>
        </div>
      ))}
    </dl>
  );
}

// ─── Módulos que completa el área ──────────────────────────────────────────

/** Clasificación de la falla: componente, falla y causa probable. */
function BloqueFalla({ bloque, valores }) {
  return (
    <dl className="sn-celdas">
      {bloque.campos.map(definicion => (
        <div key={definicion.campo}>
          <dt>{definicion.label}</dt>
          <dd>{texto(valores[definicion.campo])}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Valor de una columna de una lista: el nombre de la opción o el texto. */
const valorColumna = (columna, fila) => {
  const valor = fila[columna.clave];
  if (vacio(valor)) return <span className="sn-suave">{RAYA}</span>;
  const textoValor = columna.opciones ? etiquetaOpcion(columna.opciones, valor) : String(valor);
  return columna.clave === 'prioridad' && valor === 'INMEDIATA' ? <span className="sn-urgente">{textoValor}</span> : textoValor;
};

/** Ajustes, repuestos o recomendaciones: una tabla con una fila por dato. */
function BloqueListaPropia({ bloque, valores }) {
  const definicion = LISTAS[bloque.campo];
  const filas = filasLista(bloque.campo, valores[bloque.campo]);
  const izquierda = (columna) => columna.ancho || columna.clave === definicion.principal;
  return (
    <>
      <table className="sn-tabla">
        <thead>
          <tr>
            {definicion.numerada && <th className="sn-n">N.º</th>}
            {definicion.columnas.map(columna => (
              <th key={columna.clave} className={izquierda(columna) ? 'sn-izq' : undefined}>{columna.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((fila, index) => (
            // Las filas de la lista no tienen otra identidad que su orden.
            <tr key={index}>
              {definicion.numerada && <td className="sn-n">{index + 1}</td>}
              {definicion.columnas.map(columna => (
                <td key={columna.clave} className={izquierda(columna) ? 'sn-izq' : undefined}>{valorColumna(columna, fila)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {bloque.pie && !vacio(valores[bloque.pie]) && (
        <p className="sn-nota">Respaldo de la configuración del indicador: {etiquetaOpcion(SI_NO, valores[bloque.pie])}</p>
      )}
    </>
  );
}

/**
 * Firma de quien recibió, tomada en la tableta (ServiceMET). Solo si el
 * nombre del informe sigue siendo el de quien firmó: si el área lo
 * corrigió, la firma es de otra persona.
 */
const firmaRecibido = (valores) => {
  const imagen = valores.dm_firma_recibido;
  if (vacio(imagen) || !String(imagen).startsWith('data:image/')) return null;
  const firmo = String(valores.dm_firma_nombre ?? '').trim().toLowerCase();
  return firmo && firmo === String(valores.dm_recibido_nombre ?? '').trim().toLowerCase() ? String(imagen) : null;
};

/**
 * Firmas: quién elaboró el informe (el técnico), quién lo revisó y aprobó y
 * la persona del cliente que recibió el servicio, con espacio para firmar
 * (o su firma, si firmó en la tableta). En un borrador sin aprobar,
 * «Pendiente de aprobación»; en un informe antiguo sin aprobación
 * registrada, sin esa firma.
 */
function BloqueFirmas({ bloque, valores, contexto }) {
  const { revisado, borrador } = contexto;
  const firmas = [
    { id: 'elaborado', nombre: texto(valores[bloque.campo]), rol: `Elaborado por · ${etiqueta(bloque.etiqueta)}` },
    ...(revisado ? [{
      id: 'revisado',
      nombre: revisado.nombre,
      rol: `Revisado y aprobado por${revisado.fecha ? ` · ${fechaCorta(revisado.fecha)}` : ''}`,
    }] : []),
    ...(!revisado && borrador ? [{ id: 'revisado', nombre: 'Pendiente de aprobación', rol: 'Revisado y aprobado por', pendiente: true }] : []),
    ...(!vacio(valores.dm_recibido_nombre) ? [{
      id: 'recibido',
      nombre: String(valores.dm_recibido_nombre),
      rol: `Recibido por · ${vacio(valores.dm_recibido_cargo) ? 'Cliente' : String(valores.dm_recibido_cargo)}`
        + (firmaRecibido(valores) && !vacio(valores.dm_firmado_en) ? ` · ${fechaCorta(valores.dm_firmado_en)}` : ''),
      imagen: firmaRecibido(valores),
    }] : []),
  ];
  return (
    <div className="sn-firmas" style={{ '--sn-n': firmas.length }}>
      {firmas.map(firma => (
        <div key={firma.id} className={cn('sn-firma', firma.pendiente && 'sn-pendiente', firma.imagen && 'sn-firmada')}>
          {firma.imagen && <img src={firma.imagen} alt={`Firma de ${firma.nombre}`} />}
          <div>
            <strong>{firma.nombre}</strong>
            <span>{firma.rol}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

const BLOQUES = {
  datos: BloqueDatos,
  rangos: BloqueRangos,
  alcance: BloqueAlcance,
  texto: BloqueTexto,
  pruebas: BloquePruebas,
  checklist: BloqueChecklist,
  checklist3: BloqueChecklist3,
  adicionales: BloqueAdicionales,
  conclusion: BloqueConclusion,
  resultado: BloqueResultado,
  resumenPruebas: BloqueResumenPruebas,
  falla: BloqueFalla,
  listaPropia: BloqueListaPropia,
  firmas: BloqueFirmas,
};

/** Un bloque del formato nuevo con el encabezado de su sección. */
export function BloqueNuevo({ bloque, valores, contexto, seccion }) {
  const Componente = BLOQUES[bloque.tipo];
  if (!Componente) return null;
  return (
    <>
      <Encabezado seccion={seccion} />
      <Componente bloque={bloque} valores={valores} contexto={contexto} />
    </>
  );
}

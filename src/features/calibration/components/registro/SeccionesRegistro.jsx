import { useId } from 'react';
import { AlertOctagon, AlertTriangle, Info, Pencil, Plus, Trash2, Wand2 } from 'lucide-react';
import { cn } from '../../../../shared/utils/cn';
import { formatDate } from '../../domain/format';
import {
  ESTADO_PATRON, NIVELES, ORIGENES_ACORDADOS, SECCIONES, VALORES_PATRON, conUnidad, numero, ordenarAvisos,
} from '../../domain/servicios';
import { CLASES_INSTRUMENTO, camposDeSeccion, columnasDeSeccion, etiquetaColumna, opcionesDeColumna } from '../../domain/registro';
import { diferenciasExcentricidad, esquemaExcentricidad } from '../../domain/excentricidad';
import { DiagramaExcentricidad } from '../DiagramaExcentricidad';
import { ToneBadge } from '../primitives';

const ICONOS = { error: AlertOctagon, aviso: AlertTriangle, info: Info };

/** Valor para decidir qué filas mostrar: número si se puede leer, si no el texto. */
const comoValor = (texto) => {
  const limpio = String(texto ?? '').trim();
  if (!limpio) return null;
  const n = Number(limpio.replace(',', '.'));
  return Number.isFinite(n) ? n : limpio;
};

function Avisos({ avisos }) {
  if (!avisos.length) return null;
  return (
    <ul className="mb-4 flex flex-col gap-1.5">
      {ordenarAvisos(avisos).map((aviso, index) => {
        const Icono = ICONOS[aviso.nivel];
        return (
          <li
            key={`${aviso.codigo}-${index}`}
            className={cn('flex gap-2.5 rounded-xl border px-3 py-2 text-[12.5px] leading-snug', `cal-tone-${NIVELES[aviso.nivel].tone}`)}
            style={{ borderColor: 'color-mix(in srgb, var(--tone) 35%, transparent)', background: 'color-mix(in srgb, var(--tone) 6%, transparent)' }}
          >
            <Icono className="mt-px h-4 w-4 flex-none" style={{ color: 'var(--tone)' }} aria-hidden="true" />
            <span className="text-fg"><span className="sr-only">{NIVELES[aviso.nivel].label}: </span>{aviso.mensaje}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** ¿Hay un dato? ServiceMET manda 0 o vacío cuando no lo hay. */
const conDato = (texto) => {
  const valor = comoValor(texto);
  return valor !== null && valor !== 0;
};

/** Texto de un dato: la etiqueta de la lista cuando ServiceMET lo elige de una. */
const textoDe = (columna, texto) => {
  if (!texto) return '';
  const opcion = opcionesDeColumna(columna, texto)?.find(o => o.value === texto);
  return opcion && !opcion.label.endsWith('(como está)') ? opcion.label : texto;
};

// Datos largos que ocupan toda la fila de la ficha.
const ANCHOS = new Set(['observaciones', 'cargas_pesas']);
// Datos sueltos en la unidad de la balanza.
const CARGAS = new Set(['carga']);
// Secciones cuyas tablas van en la unidad de la balanza.
const EN_UNIDAD = new Set(['instrumento', 'ajuste', 'excentricidad', 'errores']);

/**
 * Un dato tal como lo registró el técnico. Si el registro tiene una corrección
 * guardada en DataMET+ (de antes de que los datos de ServiceMET dejaran de
 * editarse), se marca y se dice lo que envió ServiceMET.
 */
function Valor({ columna, editor, enTabla = false }) {
  const e = editor.estado(columna);
  const texto = textoDe(columna, e.valor);
  if (!e.distinto) return texto || <span className="font-normal text-fg-subtle">—</span>;
  const original = textoDe(columna, e.original) || 'vacío';
  return (
    <span className="inline-flex items-center gap-1.5" title={`Corregido en DataMET+. En ServiceMET: ${original}`}>
      {texto || '—'}
      {enTabla
        ? <span className="cc-corregido-punto"><span className="sr-only">(corregido; en ServiceMET: {original})</span></span>
        : <span className="cc-corregido">corregido</span>}
    </span>
  );
}

/** Ficha de los datos sueltos de una sección: etiqueta y valor, sin campos. */
function Ficha({ columnas, editor, unidad }) {
  return (
    <dl className="cc-ficha">
      {columnas.map((columna) => {
        const e = editor.estado(columna);
        return (
          <div key={columna} className={cn('cc-ficha-dato', ANCHOS.has(columna) && 'cc-ficha-ancho')}>
            <dt>{etiquetaColumna(columna)}</dt>
            <dd>
              <Valor columna={columna} editor={editor} />
              {CARGAS.has(columna) && unidad && conDato(e.valor) && <span className="ml-1 font-normal text-fg-muted">{unidad}</span>}
            </dd>
            {e.distinto && <dd className="cc-ficha-original">En ServiceMET: {textoDe(columna, e.original) || 'vacío'}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

/** Tabla de datos repetidos (rangos, lecturas, puntos…): solo las filas con datos. */
function TablaDatos({ tabla, editor, unidad }) {
  const filas = tabla.filas.filter(f => f.celdas.some(c => conDato(editor.valor(c))));
  return (
    <div className="cc-tabla-bloque">
      <p className="cc-tabla-titulo">
        <span>{tabla.titulo}</span>
        {unidad && filas.length > 0 && <span className="cc-tabla-unidad">en {unidad}</span>}
      </p>
      {filas.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="cc-tabla">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Fila</span></th>
                {tabla.columnas.map(c => <th key={c} scope="col">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {filas.map(fila => (
                <tr key={fila.etiqueta}>
                  <th scope="row">{fila.etiqueta}</th>
                  {fila.celdas.map(c => <td key={c}><Valor columna={c} editor={editor} enTabla /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="cc-vacio">ServiceMET no envió datos.</p>
      )}
    </div>
  );
}

/** Las pruebas de repetibilidad lado a lado: carga y lecturas de cada una. */
function Repetibilidad({ tablas, editor, unidad }) {
  const pruebas = tablas
    .map((tabla, i) => ({ tabla, n: i + 1, filas: tabla.filas.filter(f => f.celdas.some(c => conDato(editor.valor(c)))) }))
    .filter(p => p.filas.length > 0 || conDato(editor.valor(p.tabla.cabecera)));
  if (!pruebas.length) return <p className="cc-vacio">ServiceMET no envió datos.</p>;
  return (
    <div className="cc-pruebas">
      {pruebas.map(({ tabla, n, filas }) => (
        <div key={tabla.titulo} className="min-w-0">
          <p className="cc-tabla-titulo">
            <span>Prueba {n}</span>
            <span className="cc-tabla-unidad">
              carga <span className="font-semibold text-fg"><Valor columna={tabla.cabecera} editor={editor} /></span> {unidad}
            </span>
          </p>
          <table className="cc-tabla">
            <thead>
              <tr>
                <th scope="col">Lectura</th>
                {tabla.columnas.map(c => <th key={c} scope="col">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {filas.map(fila => (
                <tr key={fila.etiqueta}>
                  <th scope="row">{fila.etiqueta.replace('Lectura ', '')}</th>
                  {fila.celdas.map(c => <td key={c}><Valor columna={c} editor={editor} enTabla /></td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

/**
 * Los patrones que anotó el técnico, cada uno con lo que DataMET+ sabe de él:
 * su estado, el certificado vigente y si sus valores están verificados.
 */
function Patrones({ editor, m }) {
  const clave = texto => String(texto ?? '').trim().toUpperCase();
  const conocidos = [
    ...m.patrones.juegos.map(p => ({ ...p, tipo: 'Pesas' })),
    ...m.patrones.ambiente.map(p => ({ ...p, tipo: 'Termohigrómetro' })),
  ];
  const filas = [1, 2, 3, 4, 5, 6, 7]
    .map(i => ({ i, codigo: editor.valor(`equipo${i}`) }))
    .filter(f => conDato(f.codigo))
    .map(f => ({ ...f, patron: conocidos.find(p => clave(p.original) === clave(f.codigo)) }));
  if (!filas.length) return <p className="cc-vacio">ServiceMET no envió patrones.</p>;
  return (
    <ul className="cc-patrones">
      {filas.map(({ i, patron }) => {
        const cantidad = editor.valor(`cantidad${i}`);
        return (
          <li key={i}>
            <span className="font-mono text-[13px] font-semibold text-fg"><Valor columna={`equipo${i}`} editor={editor} /></span>
            <span className="text-[12px] text-fg-muted">{patron?.tipo || (i <= 5 ? 'Pesas' : 'Termohigrómetro')}{conDato(cantidad) && <> · {cantidad} {Number(cantidad.replace(',', '.')) === 1 ? 'pieza' : 'piezas'}</>}</span>
            {patron && <ToneBadge tone={ESTADO_PATRON[patron.estado]?.tone || 'neutral'}>{ESTADO_PATRON[patron.estado]?.label || patron.estado}</ToneBadge>}
            <span className="text-[12px] text-fg-muted">
              {!patron ? 'No está registrado en DataMET+' : patron.certificado ? `Certificado ${patron.certificado.numero || 'sin número'} · ${formatDate(patron.certificado.fecha)}` : 'Sin certificado vigente'}
            </span>
            {patron?.valores && <ToneBadge tone={VALORES_PATRON[patron.valores].tone}>{VALORES_PATRON[patron.valores].label}</ToneBadge>}
          </li>
        );
      })}
    </ul>
  );
}

/** Pares etiqueta–valor de solo lectura (lo que DataMET+ interpreta de los datos). */
function Datos({ filas }) {
  const visibles = filas.filter(Boolean);
  if (!visibles.length) return null;
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] gap-x-6 gap-y-2.5 rounded-xl bg-surface-2/50 px-3.5 py-3">
      {visibles.map(([etiqueta, valor]) => (
        <div key={etiqueta} className="min-w-0">
          <dt className="text-[11.5px] text-fg-muted">{etiqueta}</dt>
          <dd className="break-words text-[13px] font-medium text-fg">{valor ?? '—'}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Sin clase en el registro y con emp NB 23001 pedido: la que sugiere la regla
 * del método (R76 Tabla 3, o solo n = Max/e como el libro). El cálculo ya la
 * usa, pero hay que confirmarla.
 */
function ClaseSugerida({ calculo, editor, editable, unidad }) {
  const s = calculo?.clase?.sugerida;
  if (!s || !calculo.clase.requerida || editor.clase?.valor) return null;
  const porN = s.regla === 'POR_N';
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-warning/35 bg-warning/[0.06] px-3.5 py-2.5">
      <AlertTriangle className="h-4 w-4 flex-none text-warning" aria-hidden="true" />
      <p className="min-w-0 flex-1 text-[12.5px] text-fg">
        Se sugiere la <strong>clase {s.valor}</strong> {porN ? 'por n = Max/e, como el libro' : 'por la OIML R76 (Tabla 3)'}: e = {numero(s.e)} {unidad} y n = Max/e = {numero(s.n)}
        {porN || s.enTabla ? '' : ' (fuera de la tabla: elegida por n, como el libro)'}. El cálculo ya la usa para el emp NB 23001, pero hay que confirmarla para enviar a revisión.
      </p>
      {editable && (
        <button
          type="button"
          onClick={() => editor.cambiarClase({ valor: s.valor, origen: 'DEDUCIDA' })}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-fg px-3 text-[12.5px] font-semibold text-surface hover:opacity-90"
        >
          <Wand2 className="h-3.5 w-3.5" aria-hidden="true" /> Usar la clase {s.valor}
        </button>
      )}
    </div>
  );
}

/**
 * Clase del instrumento con su origen: la define el laboratorio (ServiceMET no
 * la registra) y hace falta para el emp NB 23001.
 */
function Clase({ editor, editable, origenes, calculo, unidad }) {
  const id = useId();
  const clase = editor.clase;
  if (!editable) {
    return (
      <div className="cc-decision">
        <h4 className="cc-decision-titulo">Clase del instrumento</h4>
        <p className="mt-1 text-[13.5px] font-semibold text-fg">
          {clase?.valor ? `Clase ${clase.valor}` : 'No declarada'}
          <span className="ml-2 text-[12px] font-normal text-fg-muted">
            {clase?.valor ? origenes?.[clase.origen] || clase.origen : 'se usa la que pida el cliente'}
          </span>
        </p>
        <ClaseSugerida calculo={calculo} editor={editor} editable={false} unidad={unidad} />
      </div>
    );
  }
  return (
    <div className={cn('cc-decision', editor.clasePendiente && 'cc-campo-pendiente')}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="cc-decision-titulo" id={`${id}-t`}>Clase del instrumento</h4>
        <p className="text-[11.5px] text-fg-muted">La define el laboratorio: ServiceMET no la registra.</p>
      </div>
      <div role="radiogroup" aria-labelledby={`${id}-t`} className="mt-2.5 flex flex-wrap gap-1.5">
        {['', ...CLASES_INSTRUMENTO].map(valor => (
          <label key={valor || 'ninguna'} className={cn('cc-opcion', valor && 'min-w-[46px] justify-center')}>
            <input
              type="radio"
              name={`${id}-clase`}
              className="sr-only"
              checked={(clase?.valor || '') === valor}
              onChange={() => editor.cambiarClase(valor ? { valor, origen: clase?.origen || null } : null)}
            />
            {valor || 'Sin declarar'}
          </label>
        ))}
      </div>
      <p className="mb-1.5 mt-3 text-[12px] text-fg-muted" id={`${id}-o`}>De dónde sale</p>
      <div role="radiogroup" aria-labelledby={`${id}-o`} className="flex flex-wrap gap-1.5">
        {Object.entries(origenes || {}).map(([valor, etiqueta]) => (
          <label key={valor} className="cc-opcion cc-opcion-chica">
            <input
              type="radio"
              name={`${id}-origen`}
              className="sr-only"
              checked={clase?.origen === valor}
              disabled={!clase?.valor}
              onChange={() => editor.cambiarClase({ valor: clase?.valor, origen: valor })}
            />
            {etiqueta}
          </label>
        ))}
      </div>
      <ClaseSugerida calculo={calculo} editor={editor} editable unidad={unidad} />
    </div>
  );
}

/**
 * Tolerancia que el cliente fija por rango de carga (dato del cliente), en la
 * unidad de la balanza o en divisiones (1 d en todo el rango, como Lab Delta).
 * Se usa cuando no pidió el emp NB 23001 ni un %.
 */
function ToleranciasCliente({ editor, editable, criterio, unidad }) {
  const filas = editor.tolerancias;
  const cambiarFila = (i, campo, valor) => editor.cambiarTolerancias(filas.map((f, j) => (j === i ? { ...f, [campo]: valor } : f)));
  const quitar = i => editor.cambiarTolerancias(filas.filter((_, j) => j !== i));
  const agregar = () => editor.cambiarTolerancias([...filas, { hasta: '', tolerancia: '', en: 'MASA' }]);
  const leer = texto => Number(String(texto ?? '').trim().replace(',', '.'));
  const toleranciaMal = f => String(f.tolerancia).trim() !== '' && !(leer(f.tolerancia) > 0);
  const hastaMal = f => String(f.hasta).trim() !== '' && !(leer(f.hasta) > 0);
  let manda = null;
  if (criterio.empNB23001) manda = 'Hoy se usa el emp NB 23001: estos rangos no cuentan.';
  else if (criterio.toleranciaCliente > 0) manda = `Hoy se usa el ${numero(criterio.toleranciaCliente)} % de la carga: estos rangos no cuentan.`;
  if (!editable) {
    if (!filas.length) return null;
    return (
      <div className="cc-decision">
        <h4 className="cc-decision-titulo">Tolerancia del cliente por rango</h4>
        <ul className="mt-1.5 flex flex-col gap-0.5 text-[13px] tabular-nums text-fg">
          {filas.map((f, i) => (
            <li key={i}>
              {f.hasta ? `Hasta ${f.hasta} ${unidad}` : 'En adelante'}: <span className="font-semibold">± {f.tolerancia} {f.en === 'D' ? 'd' : unidad}</span>
            </li>
          ))}
        </ul>
        {manda && <p className="mt-1.5 text-[12px] text-fg-muted">{manda}</p>}
      </div>
    );
  }
  return (
    <div className={cn('cc-decision', editor.toleranciasPendientes && 'cc-campo-pendiente')}>
      <h4 className="cc-decision-titulo">Tolerancia del cliente por rango</h4>
      <p className="mt-0.5 text-[12px] text-fg-muted">
        Valor (±) que pide el cliente hasta cada carga, en {unidad || 'la unidad de la balanza'} o en divisiones d del rango de la carga (por ejemplo, 1 d en todo el rango:
        una sola fila «en adelante» con ± 1 d). El último rango puede quedar «en adelante». Es un dato del cliente y se marca así en el certificado.
        La regla de decisión (simple o conservadora) es la que registró el técnico, arriba.
        {manda ? ` ${manda}` : ''}
      </p>
      {filas.length > 0 && (
        <div className="mt-2 flex flex-col gap-1.5">
          {filas.map((f, i) => (
            <div key={i} className="flex flex-wrap items-center gap-2 text-[12.5px]">
              <span className="text-fg-muted">Hasta</span>
              <input
                value={f.hasta}
                onChange={e => cambiarFila(i, 'hasta', e.target.value)}
                inputMode="decimal"
                placeholder="en adelante"
                aria-label={`Rango ${i + 1}: hasta`}
                className={cn('field h-9 w-28 rounded-lg px-2.5 text-[13px] tabular-nums', hastaMal(f) && 'field-invalid')}
              />
              <span className="text-fg-muted">{unidad}: ±</span>
              <input
                value={f.tolerancia}
                onChange={e => cambiarFila(i, 'tolerancia', e.target.value)}
                inputMode="decimal"
                aria-label={`Rango ${i + 1}: tolerancia`}
                className={cn('field h-9 w-24 rounded-lg px-2.5 text-[13px] tabular-nums', toleranciaMal(f) && 'field-invalid')}
              />
              <select
                value={f.en === 'D' ? 'D' : 'MASA'}
                onChange={e => cambiarFila(i, 'en', e.target.value)}
                aria-label={`Rango ${i + 1}: unidad de la tolerancia`}
                className="field h-9 w-20 rounded-lg px-2 text-[13px]"
              >
                <option value="MASA">{unidad || 'masa'}</option>
                <option value="D">d</option>
              </select>
              <button type="button" onClick={() => quitar(i)} aria-label={`Quitar el rango ${i + 1}`} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-2 hover:text-fg">
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
      {filas.length < 5 && (
        <button type="button" onClick={agregar} className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-info hover:underline">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar rango
        </button>
      )}
    </div>
  );
}

/** Lo que interpreta DataMET+ en cada sección, debajo de los datos. */
function contexto(id, { data, m, unidad, onPuntosAcordados, puedeAcordar, editable, onAnexo, onUsp, editor }) {
  switch (id) {
    case 'servicio':
      return (
        <Datos filas={[
          ['Técnico reconocido', m.servicio.tecnico.usuario ? `${m.servicio.tecnico.nombre} (${m.servicio.tecnico.iniciales || m.servicio.tecnico.usuario})` : 'Sin identificar'],
          ['SECA del libro', m.servicio.seca ? `${m.servicio.seca.libro || '—'} (en ServiceMET: ${m.servicio.seca.original})` : '—'],
          ['Tipo de servicio', m.servicio.tipo || 'No indicado'],
          ['Código en ServiceMET', <span key="c" className="font-mono text-[12px]">{m.servicio.codigo}</span>],
          data.versiones > 1 && ['Versiones', `ServiceMET lo envió ${data.versiones} veces; se usa la última.`],
        ]}
        />
      );
    case 'instrumento':
      return (
        <Datos filas={[
          ['Cliente', m.cliente.razonSocial || m.cliente.nombre],
          ['Planta', [m.cliente.planta, m.cliente.departamento].filter(Boolean).join(' · ')],
          ['Dirección', m.cliente.direccion],
          ['Código Métrica', m.instrumento.codigoMetrica],
        ]}
        />
      );
    case 'ambiente':
      return (
        <Datos filas={m.lugar.inspeccion.map(item => [item.etiqueta, item.comentario ? `${item.valor || '—'} · ${item.comentario}` : item.valor])} />
      );
    case 'excentricidad': {
      const esquema = esquemaExcentricidad(m.excentricidad.plataforma, m.excentricidad.indicador, m.excentricidad.posiciones.length);
      const dMax = Math.max(0, ...m.instrumento.rangos.map(r => r.d || 0));
      const diferencias = diferenciasExcentricidad(m.excentricidad.posiciones, 2 * dMax);
      if (!esquema || !m.excentricidad.posiciones.length) return null;
      return (
        <div className="flex flex-wrap items-center gap-4 rounded-xl bg-surface-2/50 px-3.5 py-3">
          <div className="w-[200px]"><DiagramaExcentricidad esquema={esquema} diferencias={diferencias} unidad={unidad} /></div>
          <p className="min-w-[180px] flex-1 text-[12.5px] text-fg-muted">
            Diferencia de cada posición con la del centro. En rojo, las que superan 2·d ({numero(2 * dMax)} {unidad}).
          </p>
        </div>
      );
    }
    case 'errores': {
      const acordado = m.acordado;
      return (
        <div className="flex flex-col gap-2 rounded-xl bg-surface-2/50 px-3.5 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12.5px] font-semibold text-fg">Puntos acordados del instrumento</p>
            {puedeAcordar && m.instrumento.codigoMetrica && (
              <button type="button" onClick={onPuntosAcordados} className="inline-flex items-center gap-1 text-[12.5px] font-medium text-info underline-offset-4 hover:underline">
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Editar
              </button>
            )}
          </div>
          {acordado ? (
            <>
              <p className="text-[12px] text-fg-muted">Origen: {ORIGENES_ACORDADOS[acordado.origen] || acordado.origen}. Son una referencia: el certificado usa lo medido.</p>
              <p className="text-[12.5px] text-fg">Error: {acordado.errores.map(c => conUnidad(c, acordado.unidad)).join(' · ') || '—'}</p>
              {acordado.repetibilidad.length > 0 && <p className="text-[12.5px] text-fg">Repetibilidad: {acordado.repetibilidad.map(c => conUnidad(c, acordado.unidad)).join(' · ')}</p>}
              {acordado.excentricidad && <p className="text-[12.5px] text-fg">Excentricidad: {conUnidad(acordado.excentricidad, acordado.unidad)}</p>}
            </>
          ) : (
            <p className="text-[12.5px] text-fg-muted">Este instrumento no tiene puntos acordados en DataMET+.</p>
          )}
        </div>
      );
    }
    case 'criterio':
      return (
        <div className="flex flex-col gap-3">
        <h4 className="text-[12.5px] font-semibold text-fg">Lo que define el laboratorio</h4>
        <ToleranciasCliente editor={editor} editable={editable} criterio={m.criterio} unidad={unidad} />
        <label className={cn('cc-decision flex items-start gap-3', editable && 'cursor-pointer')}>
          <input
            type="checkbox"
            checked={data.datos.anexo === true}
            disabled={!editable}
            onChange={event => onAnexo(event.target.checked)}
            className="mt-0.5 h-4 w-4 flex-none accent-fg"
          />
          <span className="text-[12.5px]">
            <span className="block font-semibold text-fg">Agregar el anexo de información adicional (a pedido del cliente)</span>
            <span className="block text-fg-muted">Incertidumbre de una pesada en uso, incertidumbre global y pesada mínima (EURAMET 7.4, 7.5 y G), y las condiciones del instrumento y la instalación que revisó el técnico. Va en una hoja aparte que no forma parte del certificado.</span>
          </span>
        </label>
        {(data.datos.anexo === true || data.datos.usp === true) && (
          <label className={cn('cc-decision ml-7 flex items-start gap-3', editable && data.datos.anexo === true && 'cursor-pointer')}>
            <input
              type="checkbox"
              checked={data.datos.usp === true}
              disabled={!editable || data.datos.anexo !== true}
              onChange={event => onUsp(event.target.checked)}
              className="mt-0.5 h-4 w-4 flex-none accent-fg"
            />
            <span className="text-[12.5px]">
              <span className="block font-semibold text-fg">Incluir la evaluación USP ⟨41⟩ (balanzas de uso farmacéutico)</span>
              <span className="block text-fg-muted">
                Repetibilidad, exactitud, adecuación de las pesas y peso mínimo de muestra, con los límites de «Método de cálculo».
                {data.datos.anexo !== true && ' Va dentro del anexo: agrégalo para que salga.'}
              </span>
            </span>
          </label>
        )}
        </div>
      );
    default:
      return null;
  }
}

/**
 * Una sección del registro: sus avisos, los datos que registró el técnico (de
 * solo lectura), lo que define el laboratorio y lo que DataMET+ interpreta.
 */
function Seccion({ meta, data, editor, editable, avisos, onPuntosAcordados, puedeAcordar, onAnexo, onUsp }) {
  const m = data.modelo;
  const unidad = m.instrumento.unidad;
  const valores = Object.fromEntries(Object.keys(data.fuente).map(c => [c, comoValor(editor.valor(c))]));
  const campos = camposDeSeccion(meta.id, valores);
  const corregidos = columnasDeSeccion(campos).filter(c => editor.estado(c).distinto).length;
  const extra = contexto(meta.id, { data, m, unidad, onPuntosAcordados, puedeAcordar, editable, onAnexo, onUsp, editor });
  const tablas = meta.id === 'repetibilidad'
    ? <Repetibilidad tablas={campos.tablas} editor={editor} unidad={unidad} />
    : campos.tablas.map(tabla => <TablaDatos key={tabla.titulo} tabla={tabla} editor={editor} unidad={EN_UNIDAD.has(meta.id) ? unidad : null} />);
  return (
    <section id={`registro-${meta.id}`} aria-labelledby={`titulo-${meta.id}`} className="card scroll-mt-24 p-4 shadow-card sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 id={`titulo-${meta.id}`} className="text-sm font-semibold text-fg">{meta.label}</h3>
        {corregidos > 0 && (
          <span className="cal-badge cal-tone-info" title="Valores que se corrigieron en DataMET+ cuando todavía se podía; junto a cada uno se ve lo que envió ServiceMET.">
            {corregidos} {corregidos === 1 ? 'corregido' : 'corregidos'} en DataMET+
          </span>
        )}
      </div>
      <Avisos avisos={avisos} />
      <div className="flex flex-col gap-4">
        {meta.id === 'patrones' && <Patrones editor={editor} m={m} />}
        {campos.lista.length > 0 && <Ficha columnas={campos.lista} editor={editor} unidad={unidad} />}
        {meta.id === 'excentricidad' && extra ? (
          <div className="cc-par">{tablas}{extra}</div>
        ) : (
          <>
            {meta.id !== 'patrones' && tablas}
            {extra}
          </>
        )}
        {campos.clase && <Clase editor={editor} editable={editable} origenes={data.origenesClase} calculo={data.calculo} unidad={unidad} />}
      </div>
    </section>
  );
}

/** Índice de secciones con sus avisos, para saltar a cada una. */
export function IndiceSecciones({ porSeccion }) {
  return (
    <nav aria-label="Secciones del registro" className="flex flex-wrap gap-1.5">
      {SECCIONES.map((s) => {
        const avisos = porSeccion.get(s.id) || [];
        const errores = avisos.filter(a => a.nivel === 'error').length;
        const conAviso = avisos.filter(a => a.nivel === 'aviso').length;
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => document.getElementById(`registro-${s.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="cal-filter-chip"
          >
            {s.label}
            {errores > 0 && <span className="ml-1 rounded-full bg-danger/15 px-1.5 text-[11px] font-semibold text-danger">{errores}</span>}
            {!errores && conAviso > 0 && <span className="ml-1 rounded-full bg-warning/15 px-1.5 text-[11px] font-semibold text-warning">{conAviso}</span>}
          </button>
        );
      })}
    </nav>
  );
}

/** Las secciones del registro en el orden de RECA. */
export function SeccionesRegistro({ data, editor, editable, porSeccion, onPuntosAcordados, puedeAcordar, onAnexo, onUsp }) {
  return SECCIONES.map(meta => (
    <Seccion
      key={meta.id}
      meta={meta}
      data={data}
      editor={editor}
      editable={editable}
      avisos={porSeccion.get(meta.id) || []}
      onPuntosAcordados={onPuntosAcordados}
      puedeAcordar={puedeAcordar}
      onAnexo={onAnexo}
      onUsp={onUsp}
    />
  ));
}

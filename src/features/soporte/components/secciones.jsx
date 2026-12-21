import { useMemo, useState } from 'react';
import { Plus, RotateCcw, Trash2 } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { SuggestInput } from '../../calibration/components/Dropdown';
import { calcularPruebas, conUnidad, decimalesInstrumento, formatoNumero, rangosInstrumento } from '../domain/calculos';
import { leerPlataforma } from '../domain/plataforma';
import { OPCIONES_AJUSTE, filasVisibles } from '../domain/plantillas';
import { fechaHora, textoOriginal } from '../domain/informe';
import { guardarLista, leerLista } from '../domain/propios';
import { CampoInforme, CampoValoracion, Control } from './campos';
import { DiagramaCamion, DiagramaPlataforma } from './documento/diagramas';

/** Celda numérica de una tabla de pruebas o rangos. */
function CeldaNumero({ campo, editor, label }) {
  const estado = editor.estadoCampo(campo, 'numero');
  return (
    <input
      value={estado.valor === null || estado.valor === undefined ? '' : String(estado.valor)}
      onChange={(event) => editor.cambiar(campo, event.target.value)}
      disabled={estado.bloqueado}
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      title={estado.distinto ? `ServiceMET: ${textoOriginal(estado.original)}` : undefined}
      className={cn('st-input-celda', (estado.distinto || estado.pendiente) && 'st-editado', estado.invalido && 'st-invalido')}
    />
  );
}

/** Vuelve a los datos de ServiceMET todos los campos de una sección. */
function RestaurarSeccion({ campos, editor }) {
  const distintos = campos.filter(campo => editor.estadoCampo(campo).distinto && !editor.estadoCampo(campo).bloqueado);
  if (distintos.length === 0) return null;
  return (
    <button
      type="button"
      onClick={() => distintos.forEach(campo => editor.cambiar(campo, editor.estadoCampo(campo).original))}
      className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-info underline-offset-4 hover:underline"
    >
      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
      Restaurar {distintos.length} {distintos.length === 1 ? 'dato' : 'datos'} de ServiceMET
    </button>
  );
}

// ─── Campos sueltos ────────────────────────────────────────────────────────

/**
 * Firma de quien recibió, tomada en la tableta (ServiceMET). Sale en el
 * informe mientras el nombre de quien recibió sea el de quien firmó.
 */
function FirmaRecibido({ editor }) {
  const imagen = editor.valores?.dm_firma_recibido;
  if (!imagen) return null;
  const firmo = String(editor.valores.dm_firma_nombre ?? '').trim();
  const nombre = String(editor.estadoCampo('dm_recibido_nombre').valor ?? '').trim();
  const vigente = Boolean(firmo) && firmo.toLowerCase() === nombre.toLowerCase();
  const fecha = fechaHora(editor.valores.dm_firmado_en);
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-line bg-surface-2/60 p-3 sm:col-span-2">
      <img src={imagen} alt={`Firma de ${firmo || 'quien recibió'}`} className="h-14 w-40 rounded-lg border border-line bg-white object-contain" />
      <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-fg-muted">
        <span className="font-semibold text-fg">{firmo || 'Quien recibió'}</span> firmó en la tableta de ServiceMET{fecha ? ` (${fecha})` : ''}.{' '}
        {vigente
          ? 'La firma sale en el informe, en «Recibido por».'
          : 'El nombre de quien recibió ya no es el de quien firmó: la firma no sale en el informe.'}
      </p>
    </div>
  );
}

export function SeccionCampos({ seccion, editor }) {
  const anchos = seccion.campos.length === 1 && seccion.campos[0].tipo === 'parrafo';
  return (
    <div className={cn('grid gap-x-4 gap-y-4', anchos ? 'grid-cols-1' : seccion.compacto ? 'sm:grid-cols-2 xl:grid-cols-3' : 'sm:grid-cols-2')}>
      {seccion.campos.map(definicion => (
        <CampoInforme
          key={definicion.campo}
          definicion={definicion}
          editor={editor}
          className={definicion.tipo === 'parrafo' ? 'sm:col-span-2 xl:col-span-3' : undefined}
        />
      ))}
      {seccion.id === 'dm-resultado' && <FirmaRecibido editor={editor} />}
    </div>
  );
}

// ─── Rangos ────────────────────────────────────────────────────────────────

export function SeccionRangos({ seccion, editor }) {
  const unidades = { campo: 'unidades', label: 'Unidades', tipo: 'texto' };
  return (
    <div className="flex flex-col gap-4">
      <div className="overflow-x-auto">
        <table className="st-tabla-edicion min-w-[420px]">
          <thead>
            <tr>
              <th scope="col" className="w-16">Rango</th>
              <th scope="col">Capacidad máxima</th>
              <th scope="col">Resolución (d)</th>
              <th scope="col">Escala de verificación (e)</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 3 }, (_, index) => {
              const i = index + 1;
              return (
                <tr key={i}>
                  <td className="text-center text-[13px] text-fg-muted">{i}</td>
                  <td><CeldaNumero campo={`cap_max${i}`} editor={editor} label={`Capacidad máxima del rango ${i}`} /></td>
                  <td><CeldaNumero campo={`d${i}`} editor={editor} label={`Resolución d del rango ${i}`} /></td>
                  <td><CeldaNumero campo={`e${i}`} editor={editor} label={`Escala de verificación e del rango ${i}`} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="max-w-[220px]"><CampoInforme definicion={unidades} editor={editor} /></div>
      <RestaurarSeccion campos={seccion.campos.map(c => c.campo)} editor={editor} />
    </div>
  );
}

// ─── Tablas de estado ──────────────────────────────────────────────────────

function AjusteItem({ item, editor }) {
  const estado = editor.estadoCampo(item.ajuste);
  const valor = estado.valor === null || estado.valor === undefined ? '' : String(estado.valor);
  return (
    <SuggestInput
      value={valor}
      onChange={(texto) => editor.cambiar(item.ajuste, texto)}
      suggestions={item.tipoAjuste === 'texto' ? [] : OPCIONES_AJUSTE}
      placeholder={item.ajustePorDefecto || 'Ajuste'}
      disabled={estado.bloqueado}
      maxLength={estado.max}
    />
  );
}

function EstadoItem({ item, editor }) {
  const estado = editor.estadoCampo(item.estado);
  if (item.tipoEstado === 'opciones') {
    return (
      <SuggestInput
        value={estado.valor === null || estado.valor === undefined ? '' : String(estado.valor)}
        onChange={(texto) => editor.cambiar(item.estado, texto)}
        suggestions={item.opcionesEstado || []}
        disabled={estado.bloqueado}
        maxLength={estado.max}
      />
    );
  }
  return (
    <CampoValoracion
      label={`Estado de ${item.label.replace(/:$/, '').toLowerCase()}`}
      value={estado.valor}
      onChange={(valor) => editor.cambiar(item.estado, valor)}
      disabled={estado.bloqueado}
    />
  );
}

export function SeccionChecklist({ seccion, editor }) {
  return (
    <div className="st-checklist flex flex-col gap-3">
      {/* 13 px: el relleno de las filas más el borde de la lista, para que las columnas coincidan. */}
      <div className="st-checklist-encabezado px-[13px] text-xs font-medium text-fg-muted">
        <span>Parámetro</span>
        <span>Estado inicial</span>
        <span>Ajuste</span>
      </div>
      <ul className="divide-y divide-line rounded-2xl border border-line">
        {seccion.items.map(item => {
          const cambiado = [item.estado, item.ajuste].some(campo => editor.estadoCampo(campo).distinto || editor.estadoCampo(campo).pendiente);
          return (
            <li key={item.estado} className={cn('st-checklist-fila px-3 py-2.5', cambiado && 'st-campo-editado')}>
              <span className="text-[13px] font-medium text-fg">{item.label.replace(/:$/, '')}</span>
              <div><EstadoItem item={item} editor={editor} /></div>
              <AjusteItem item={item} editor={editor} />
            </li>
          );
        })}
      </ul>
      <RestaurarSeccion campos={seccion.campos.map(c => c.campo)} editor={editor} />
    </div>
  );
}

// ─── Pruebas metrológicas ──────────────────────────────────────────────────

/**
 * Tabla de puntos de una prueba. Cada columna es `{ texto, ancho, alinear }`:
 * con ancho fijo (el n.º de posición, el error) y las de los campos
 * repartiéndose el resto, la tabla nunca es más ancha que su tarjeta. La
 * unidad va junto al título para que los encabezados no se partan.
 */
function TablaPuntos({ titulo, unidad, columnas, filas, puedeAgregar, onAgregar, children }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-surface p-3">
      <p className="mb-1.5 flex items-baseline justify-between gap-2 px-1">
        <span className="text-[13px] font-semibold text-fg">{titulo}</span>
        {unidad && <span className="text-[12px] text-fg-subtle">en {unidad}</span>}
      </p>
      <table className="st-tabla-edicion st-tabla-puntos">
        <colgroup>
          {columnas.map(columna => <col key={columna.texto} style={columna.ancho ? { width: columna.ancho } : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {columnas.map(columna => (
              <th key={columna.texto} scope="col" className={columna.alinear ? `st-th-${columna.alinear}` : undefined}>{columna.texto}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
      {puedeAgregar && (
        <button
          type="button"
          onClick={onAgregar}
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-medium text-fg-muted hover:bg-fg/[0.06] hover:text-fg"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar punto
        </button>
      )}
      {filas === 0 && <p className="px-1 text-[12.5px] text-fg-muted">Sin puntos.</p>}
    </div>
  );
}

function Resultado({ etiqueta, valor, divisiones }) {
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2">
      <p className="text-[12px] text-fg-muted">{etiqueta}</p>
      <p className="mt-0.5 text-[14px] font-semibold tabular-nums text-fg">
        {valor}
        <span className="ml-2 text-[12.5px] font-medium text-fg-muted">{divisiones}</span>
      </p>
    </div>
  );
}

/** Cuántas filas puede tener la tabla: hasta `max`, mientras exista la columna. */
const maximoFilas = (seccion, presentes) => {
  const nombre = typeof seccion.indicacion === 'function' ? seccion.indicacion : null;
  let n = 0;
  for (let i = 1; i <= seccion.max; i += 1) {
    if (nombre && !presentes.has(nombre(i))) break;
    n = i;
  }
  return n;
};

const LADOS_INDICADOR = ['Frontal', 'Atras', 'Izquierda', 'Derecha'];
const OPCIONES_FORMA = ['Cuadrada', 'Rectangular', 'Circular', 'Triangular', 'Báscula de camión'];
/** Como las guarda ServiceMET: «Circular 5 pts - Ind Frontal»; en camión, «6» o «6F». */
const OPCIONES_PUNTOS = [
  ...['Cuadrada', 'Rectangular 3 pts', 'Rectangular 5 pts', 'Circular 4 pts', 'Circular 5 pts', 'Triangular']
    .flatMap(forma => LADOS_INDICADOR.map(lado => `${forma} - Ind ${lado}`)),
  '4', '6', '8', '6F', '6A', '6I', '6D',
];

/** Forma de la plataforma, posiciones e indicador, con su diagrama. */
function Plataforma({ esquema, editor, lecturas, formato }) {
  if (!esquema.plataforma) return null;
  const { tipo, puntos } = esquema.plataforma;
  const valores = editor.valores;
  const plataforma = leerPlataforma(valores[tipo], puntos ? valores[puntos] : null, lecturas.filter(l => l.indicacion !== null && l.indicacion !== undefined && l.indicacion !== '').length);
  return (
    <div className="grid gap-4 rounded-2xl border border-line p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-4">
        <CampoInforme definicion={{ campo: tipo, label: 'Forma de la plataforma', tipo: 'opciones', opciones: OPCIONES_FORMA }} editor={editor} />
        {puntos && (
          <CampoInforme definicion={{ campo: puntos, label: 'Posiciones e indicador', tipo: 'opciones', opciones: OPCIONES_PUNTOS }} editor={editor} />
        )}
      </div>
      <div className="flex items-center justify-center rounded-xl bg-white p-2" aria-label="Diagrama de la plataforma">
        {!plataforma && <p className="px-2 text-center text-[12.5px] text-neutral-500">Sin forma de plataforma registrada: el informe no lleva diagrama.</p>}
        {plataforma?.forma === 'camion' && <DiagramaCamion plataforma={plataforma} lecturas={lecturas} formato={formato} />}
        {plataforma && plataforma.forma !== 'camion' && <div className="w-full max-w-[280px]"><DiagramaPlataforma plataforma={plataforma} /></div>}
      </div>
    </div>
  );
}

export function SeccionPruebas({ seccion, editor }) {
  const { esquema, division } = seccion;
  const valores = editor.valores;
  const presentes = editor.columnasEditables;
  const [extra, setExtra] = useState({ exc: 0, rep: 0, lin: 0 });

  const filas = (clave) => Math.min(
    maximoFilas(esquema[clave], presentes),
    filasVisibles(esquema[clave], valores, presentes) + extra[clave],
  );
  const nExc = filas('exc');
  const nRep = filas('rep');
  const nLin = filas('lin');

  const decimales = decimalesInstrumento(valores);
  const unidad = String(valores.unidades ?? '').trim();
  const lecturasExc = Array.from({ length: nExc }, (_, i) => ({
    posicion: valores[esquema.exc.posicion(i + 1)],
    indicacion: valores[esquema.exc.indicacion(i + 1)],
  }));
  const resultados = useMemo(() => calcularPruebas({
    excentricidad: Array.from({ length: nExc }, (_, i) => valores[esquema.exc.indicacion(i + 1)]),
    repetibilidad: Array.from({ length: nRep }, (_, i) => valores[esquema.rep.indicacion(i + 1)]),
    linealidad: Array.from({ length: nLin }, (_, i) => ({
      carga: valores[esquema.lin.carga(i + 1)],
      indicacion: valores[esquema.lin.indicacion(i + 1)],
    })),
    cargas: { excentricidad: valores[esquema.exc.carga], repetibilidad: valores[esquema.rep.carga] },
  }, { rangos: rangosInstrumento(valores), decimales, preferida: division }), [valores, esquema, nExc, nRep, nLin, decimales, division]);

  const u = (valor) => conUnidad(valor, decimales, unidad);
  const div = (resultado) => (resultado.divisiones === null ? ''
    : `${formatoNumero(resultado.divisiones, division === 'e' ? decimales : 0)} ${resultado.simbolo}`);
  const agregar = (clave) => setExtra(actual => ({ ...actual, [clave]: actual[clave] + 1 }));

  // Las tablas se acomodan al ancho de la sección (con o sin la vista previa
  // al lado), no al de la pantalla: ver .st-pruebas en soporte.css.
  return (
    <div className="st-pruebas flex flex-col gap-4">
      <Plataforma esquema={esquema} editor={editor} lecturas={lecturasExc} formato={u} />

      <div className="grid gap-4 sm:grid-cols-2">
        <CampoInforme definicion={{ campo: esquema.exc.carga, label: 'Carga de excentricidad', tipo: 'numero' }} editor={editor} />
        <CampoInforme definicion={{ campo: esquema.rep.carga, label: 'Carga de repetibilidad', tipo: 'numero' }} editor={editor} />
      </div>

      <div className="st-pruebas-tablas">
        <TablaPuntos
          titulo="Excentricidad"
          unidad={unidad}
          columnas={[{ texto: 'Posición', ancho: '4.5rem', alinear: 'centro' }, { texto: 'Indicación' }]}
          filas={nExc}
          puedeAgregar={nExc < maximoFilas(esquema.exc, presentes)}
          onAgregar={() => agregar('exc')}
        >
          {Array.from({ length: nExc }, (_, index) => (
            <tr key={index}>
              <td className="text-center text-[13px] tabular-nums text-fg-muted">{valores[esquema.exc.posicion(index + 1)] ?? index + 1}</td>
              <td><CeldaNumero campo={esquema.exc.indicacion(index + 1)} editor={editor} label={`Excentricidad, posición ${index + 1}`} /></td>
            </tr>
          ))}
        </TablaPuntos>
        <TablaPuntos
          titulo="Repetibilidad"
          unidad={unidad}
          columnas={[{ texto: 'Lectura', ancho: '4.5rem', alinear: 'centro' }, { texto: 'Indicación' }]}
          filas={nRep}
          puedeAgregar={nRep < maximoFilas(esquema.rep, presentes)}
          onAgregar={() => agregar('rep')}
        >
          {Array.from({ length: nRep }, (_, index) => (
            <tr key={index}>
              <td className="text-center text-[13px] tabular-nums text-fg-muted">{index + 1}</td>
              <td><CeldaNumero campo={esquema.rep.indicacion(index + 1)} editor={editor} label={`Repetibilidad, lectura ${index + 1}`} /></td>
            </tr>
          ))}
        </TablaPuntos>
        <TablaPuntos
          titulo="Linealidad"
          unidad={unidad}
          columnas={[{ texto: 'Carga' }, { texto: 'Indicación' }, { texto: 'Error', ancho: '5.5rem', alinear: 'derecha' }]}
          filas={nLin}
          puedeAgregar={nLin < maximoFilas(esquema.lin, presentes)}
          onAgregar={() => agregar('lin')}
        >
          {Array.from({ length: nLin }, (_, index) => (
            <tr key={index}>
              <td><CeldaNumero campo={esquema.lin.carga(index + 1)} editor={editor} label={`Linealidad, carga ${index + 1}`} /></td>
              <td><CeldaNumero campo={esquema.lin.indicacion(index + 1)} editor={editor} label={`Linealidad, indicación ${index + 1}`} /></td>
              <td className="whitespace-nowrap px-2 text-right text-[13px] tabular-nums text-fg-muted">{u(resultados.linealidad.errores[index])}</td>
            </tr>
          ))}
        </TablaPuntos>
      </div>

      <div className="st-pruebas-resultados" aria-live="polite">
        <Resultado etiqueta="Excentricidad · diferencia máxima" valor={u(resultados.excentricidad.diferencia)} divisiones={div(resultados.excentricidad)} />
        <Resultado etiqueta="Repetibilidad · diferencia máxima" valor={u(resultados.repetibilidad.diferencia)} divisiones={div(resultados.repetibilidad)} />
        <Resultado etiqueta="Linealidad · error máximo" valor={u(resultados.linealidad.maximo)} divisiones={div(resultados.linealidad)} />
      </div>
      <p className="text-[12px] leading-relaxed text-fg-muted">
        Se calculan solos: diferencia máxima = mayor − menor indicación; error = indicación − carga. En divisiones se usa la
        {division === 'e' ? ' e (o la d si falta la e)' : ' d'} del rango que cubre cada carga.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <CampoInforme definicion={{ campo: esquema.retorno, label: 'Retorno a cero', tipo: 'estado' }} editor={editor} />
        <CampoInforme definicion={{ campo: esquema.estabilidad, label: 'Estabilidad', tipo: 'estado' }} editor={editor} />
      </div>
      <RestaurarSeccion campos={seccion.campos.map(c => c.campo)} editor={editor} />
    </div>
  );
}

// ─── Listas del formato nuevo (ajustes, repuestos, recomendaciones) ────────

/**
 * Filas editables de una lista del formato nuevo. Se guarda como JSON con
 * todas las filas; al guardar, el servidor descarta las que no tienen su
 * dato principal (el ajuste, la descripción o la recomendación).
 */
function SeccionLista({ seccion, editor }) {
  const { campo, definicion } = seccion;
  const estado = editor.estadoCampo(campo, 'lista');
  const filas = leerLista(estado.valor);
  const bloqueado = estado.bloqueado;
  const cambiar = (nuevas) => editor.cambiar(campo, guardarLista(campo, nuevas));
  const columnas = definicion.columnas
    .map(columna => (columna.clave === definicion.principal ? 'minmax(0,2fr)' : 'minmax(0,1fr)'))
    .concat('auto')
    .join(' ');

  return (
    <div className="flex flex-col gap-3">
      {filas.length === 0 && <p className="text-[13px] text-fg-muted">Sin datos. Agregue una fila si corresponde.</p>}
      {filas.map((fila, index) => (
        <div
          // Las filas no tienen identificador: su posición es su clave.
          key={index}
          className="grid items-end gap-x-3 gap-y-2 rounded-xl border border-line p-3 sm:[grid-template-columns:var(--st-columnas)]"
          style={{ '--st-columnas': columnas }}
        >
          {definicion.columnas.map((columna) => {
            const id = `${seccion.id}-${index}-${columna.clave}`;
            return (
              <div key={columna.clave} className="min-w-0">
                <label htmlFor={id} className="field-label">{columna.label}</label>
                <Control
                  id={id}
                  definicion={{ ...columna, opciones: columna.lista ? (seccion.opciones[columna.lista] || []) : columna.opciones }}
                  value={fila[columna.clave] ?? null}
                  onChange={(valor) => cambiar(filas.map((otra, i) => (i === index ? { ...otra, [columna.clave]: valor } : otra)))}
                  disabled={bloqueado}
                />
              </div>
            );
          })}
          {!bloqueado && (
            <button
              type="button"
              onClick={() => cambiar(filas.filter((_, i) => i !== index))}
              aria-label={`Quitar la fila ${index + 1}`}
              title="Quitar la fila"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-fg-muted hover:bg-danger/10 hover:text-danger"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      ))}
      {!bloqueado && filas.length < definicion.max && (
        <button
          type="button"
          onClick={() => cambiar([...filas, {}])}
          className="inline-flex w-max items-center gap-1.5 rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-semibold text-fg-muted hover:bg-fg/[0.06] hover:text-fg"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Agregar fila
        </button>
      )}
      {seccion.extras.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {seccion.extras.map(definicion => <CampoInforme key={definicion.campo} definicion={definicion} editor={editor} />)}
        </div>
      )}
    </div>
  );
}

export function SeccionEditor({ seccion, editor }) {
  switch (seccion.tipo) {
    case 'lista': return <SeccionLista seccion={seccion} editor={editor} />;
    case 'rangos': return <SeccionRangos seccion={seccion} editor={editor} />;
    case 'checklist': return <SeccionChecklist seccion={seccion} editor={editor} />;
    case 'pruebas': return <SeccionPruebas seccion={seccion} editor={editor} />;
    default: return <SeccionCampos seccion={seccion} editor={editor} />;
  }
}

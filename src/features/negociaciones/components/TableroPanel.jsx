import { useCallback, useMemo, useState } from 'react';
import { Clock, Columns3, Loader2, Plus, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { safeStorage } from '../../../shared/utils/storage';
import { FilterMenu } from '../../calibration/components/Dropdown';
import { EmptyState, ToneBadge } from '../../calibration/components/primitives';
import { Busqueda, Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { importe, iniciales, nombreEmpresa, textoDias, totales } from '../domain/negociaciones';
import { FichaModal } from './FichaModal';
import { NuevaNegociacionModal } from './NuevaNegociacionModal';
import { Incluye } from './comunes';

const EMBUDO_GUARDADO = 'datamet_negociaciones_embudo';

function Tarjeta({ ficha, onAbrir, arrastrando, onArrastrar, onSoltar }) {
  const empresa = nombreEmpresa(ficha);
  return (
    // El que se arrastra es el <li>: Firefox no arrastra botones.
    <li
      draggable
      data-arrastrando={arrastrando || undefined}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(ficha.id));
        // Marcarla en el mismo evento cancelaría el arrastre en Chrome.
        setTimeout(() => onArrastrar(ficha), 0);
      }}
      onDragEnd={onSoltar}
      className="neg-tarjeta rounded-xl border border-line bg-surface shadow-xs hover:border-fg/25"
    >
      <button type="button" onClick={() => onAbrir(ficha.id)} className="flex w-full cursor-[inherit] flex-col gap-1.5 rounded-xl px-3 py-2.5 text-left">
        <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-fg">{ficha.titulo}</span>
        {empresa && <span className="truncate text-[12px] text-fg-muted">{empresa}</span>}
        <span className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold tabular-nums text-fg">{importe(ficha.monto, ficha.moneda) || <span className="font-normal text-fg-subtle">Sin monto</span>}</span>
          <Incluye ficha={ficha} />
        </span>
        <span className="flex items-center gap-2 text-[11.5px] text-fg-subtle">
          {ficha.detenida
            ? <ToneBadge tone="warning">Detenida {textoDias(ficha.dias)}</ToneBadge>
            : <span title={ficha.diasAproximados ? 'Desde su último cambio en Bitrix24' : 'Tiempo en esta etapa'}>{textoDias(ficha.dias)}</span>}
          {ficha.responsableNombre && (
            <span title={ficha.responsableNombre} className="ml-auto flex h-6 min-w-6 items-center justify-center rounded-full bg-surface-2 px-1.5 text-[10.5px] font-semibold text-fg-muted">
              <span aria-hidden="true">{iniciales(ficha.responsableNombre)}</span>
              <span className="sr-only">Responsable: {ficha.responsableNombre}</span>
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

function Columna({ etapa, fichas, cantidad, diasCerradas, buscando, destino, onSobre, onSoltarAqui, arrastrada, onArrastrar, onFinArrastre, onAbrir, onVerMas, cargandoMas }) {
  return (
    <section
      aria-label={`${etapa.nombre}, ${cantidad} negociaciones`}
      className="neg-columna"
      style={{ '--etapa': etapa.color }}
      data-destino={destino || undefined}
      onDragOver={(event) => { if (!arrastrada) return; event.preventDefault(); event.dataTransfer.dropEffect = 'move'; onSobre(etapa.id); }}
      onDrop={(event) => { event.preventDefault(); onSoltarAqui(etapa); }}
    >
      <header className="border-b border-line px-3 pb-2.5 pt-2" title={etapa.ayuda || undefined}>
        <div className="flex items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-fg">{etapa.nombre}</h3>
          <span className="cal-count flex-none">{cantidad}</span>
        </div>
        <p className="mt-0.5 min-h-[17px] truncate text-[12px] tabular-nums text-fg-muted">{totales(etapa.montos)}</p>
        {etapa.detenidas > 0 && <p className="text-[12px] font-medium text-warning">{etapa.detenidas} {etapa.detenidas === 1 ? 'detenida' : 'detenidas'}</p>}
        {etapa.resultado !== 'ABIERTA' && !buscando && <p className="text-[12px] text-fg-subtle">Cerradas en los últimos {diasCerradas} días</p>}
      </header>
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain p-2">
        {fichas.map(ficha => <Tarjeta key={ficha.id} ficha={ficha} onAbrir={onAbrir} arrastrando={arrastrada?.id === ficha.id} onArrastrar={onArrastrar} onSoltar={onFinArrastre} />)}
        {fichas.length === 0 && <li className="px-2 py-6 text-center text-[12.5px] text-fg-subtle">Sin negociaciones</li>}
        {fichas.length < cantidad && (
          <li>
            <button type="button" onClick={() => onVerMas(etapa.id, fichas.length)} disabled={cargandoMas} className="flex h-9 w-full items-center justify-center gap-2 rounded-xl text-[12.5px] font-semibold text-fg-muted hover:bg-fg/[0.05] hover:text-fg">
              {cargandoMas && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />} Ver más ({cantidad - fichas.length})
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

/**
 * Tablero de un embudo. Se arrastra una tarjeta a cualquier etapa; con teclado
 * o en el teléfono se mueve desde la ficha («Mover a»). El embudo y la ficha
 * abierta van en la dirección, así se pueden compartir.
 */
export function TableroPanel({ catalogo, embudoId, fichaId, soloDetenidas = false, irADetalle }) {
  const { embudos, personal } = catalogo;
  const guardado = Number(safeStorage.getItem(EMBUDO_GUARDADO)) || null;
  const embudo = embudos.find(item => item.id === embudoId) || embudos.find(item => item.id === guardado) || embudos[0] || null;
  const [filtros, setFiltros] = useState({ q: '', responsable: '', detenidas: soloDetenidas });
  const [creando, setCreando] = useState(false);
  const [arrastrada, setArrastrada] = useState(null);
  const [sobre, setSobre] = useState(null);
  // La tarjeta recién soltada se ve en su destino mientras el servidor confirma.
  const [moviendo, setMoviendo] = useState(null);
  const [extras, setExtras] = useState({ de: null, porEtapa: {} });
  const [cargandoMas, setCargandoMas] = useState(null);
  const [faltan, setFaltan] = useState({ id: null, campos: [] });

  const idEmbudo = embudo?.id ?? null;
  const params = useMemo(() => ({
    q: filtros.q || undefined, responsable: filtros.responsable || undefined, detenidas: filtros.detenidas || undefined,
  }), [filtros]);
  const load = useCallback(() => (idEmbudo ? negociacionesApi.tablero({ embudo: idEmbudo, ...params }) : Promise.resolve(null)), [idEmbudo, params]);
  const { data, error, loading, reload } = useResource(load);
  const buscar = useCallback((q) => setFiltros(actual => ({ ...actual, q })), []);

  if (!embudo) {
    return (
      <EmptyState icon={Columns3} title="Todavía no hay embudos">
        Trae los de Bitrix24 o crea uno nuevo en «Embudos y etapas». Los configura quien tiene el permiso.
      </EmptyState>
    );
  }

  const tablero = data?.embudo?.id === embudo.id ? data : null;
  // Las fichas de «Ver más» valen solo para los datos con los que se pidieron.
  const masDe = (etapaId) => (extras.de === data ? extras.porEtapa[etapaId] || [] : []);
  const columnas = (tablero?.etapas || []).map((etapa) => {
    const ids = new Set(etapa.fichas.map(ficha => ficha.id));
    let fichas = [...etapa.fichas, ...masDe(etapa.id).filter(ficha => !ids.has(ficha.id))];
    let { cantidad } = etapa;
    if (moviendo && moviendo.ficha.etapaId === etapa.id) { fichas = fichas.filter(ficha => ficha.id !== moviendo.ficha.id); cantidad -= 1; }
    if (moviendo?.etapaId === etapa.id) { fichas = [{ ...moviendo.ficha, dias: 0, detenida: false }, ...fichas]; cantidad += 1; }
    return { etapa, fichas, cantidad };
  });

  const abrir = (id) => irADetalle([embudo.id, id]);
  const cerrar = () => { setFaltan({ id: null, campos: [] }); irADetalle([embudo.id]); };

  const soltar = async (etapa) => {
    const ficha = arrastrada;
    setArrastrada(null);
    setSobre(null);
    if (!ficha || ficha.etapaId === etapa.id || moviendo) return;
    setMoviendo({ ficha, etapaId: etapa.id });
    try {
      const nueva = await negociacionesApi.mover(ficha.id, { version: ficha.version, etapaId: etapa.id });
      if (nueva.avisos.length) toast.warning(`Pasó a «${etapa.nombre}». Conviene completar: ${nueva.avisos.join(', ').toLowerCase()}.`, { action: { label: 'Abrir', onClick: () => abrir(ficha.id) } });
      reload();
      // El tablero nuevo llega enseguida; hasta entonces la tarjeta queda en su destino.
      setTimeout(() => setMoviendo(null), 400);
    } catch (err) {
      setMoviendo(null);
      toast.error(err.message);
      if (err.data?.code === 'FALTAN_DATOS') {
        setFaltan({ id: ficha.id, campos: err.data.faltan.map(item => item.campo) });
        abrir(ficha.id);
      } else reload();
    }
  };

  const verMas = async (etapaId, desde) => {
    setCargandoMas(etapaId);
    try {
      const fichas = await negociacionesApi.masFichas(etapaId, { desde, ...params });
      setExtras(actual => ({ de: data, porEtapa: { ...(actual.de === data ? actual.porEtapa : {}), [etapaId]: [...masDe(etapaId), ...fichas] } }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCargandoMas(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="sr-only">Tablero de {embudo.nombre}</h2>
      <div className="flex flex-wrap items-center gap-2">
        <FilterMenuEmbudo embudos={embudos} embudo={embudo} onElegir={(id) => { safeStorage.setItem(EMBUDO_GUARDADO, String(id)); irADetalle([id]); }} />
        {/* En el teléfono la búsqueda va en su propia fila. */}
        <div className="order-last flex w-full sm:order-none sm:w-auto sm:flex-1 sm:max-w-[360px]">
          <Busqueda value={filtros.q} onChange={buscar} label="Buscar negociaciones" placeholder="Cliente, título, cotización, #número…" />
        </div>
        <FilterMenu icon={UserRound} ariaLabel="Filtrar por responsable" allLabel="Todos" value={filtros.responsable} onChange={(responsable) => setFiltros(actual => ({ ...actual, responsable }))}
          options={[...personal].sort((a, b) => Number(b.id === catalogo.yo) - Number(a.id === catalogo.yo)).map(persona => ({ value: persona.id, label: persona.id === catalogo.yo ? `${persona.nombre} (yo)` : persona.nombre }))} />
        <button type="button" aria-pressed={filtros.detenidas} onClick={() => setFiltros(actual => ({ ...actual, detenidas: !actual.detenidas }))}
          title="Las que pasaron el plazo de aviso de su etapa"
          className={cn('flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] font-medium text-fg shadow-xs hover:bg-surface-2', filtros.detenidas && 'border-fg/40 bg-fg/[0.06]')}>
          <Clock className="h-4 w-4 text-fg-muted" aria-hidden="true" /> Detenidas
        </button>
        {loading && tablero && <Loader2 className="h-4 w-4 animate-spin text-fg-subtle" aria-label="Actualizando" />}
        <Button size="sm" className="ml-auto h-9" onClick={() => setCreando(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Nueva negociación</Button>
      </div>

      {error && <ErrorCarga titulo="No se pudo cargar el tablero." error={error} onRetry={reload} />}
      {filtros.q && tablero?.otros.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-fg-muted">
          También hay resultados en:
          {tablero.otros.map(otro => (
            <button key={otro.id} type="button" onClick={() => irADetalle([otro.id])} className="font-semibold text-fg underline decoration-fg/30 underline-offset-4 hover:decoration-fg">{otro.nombre} ({otro.cantidad})</button>
          ))}
        </p>
      )}
      {!tablero && !error && <Cargando label="Cargando el tablero" filas={6} />}
      {tablero && (
        <div className="neg-tablero" onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSobre(null); }}>
          {columnas.map(({ etapa, fichas, cantidad }) => (
            <Columna key={etapa.id} etapa={etapa} fichas={fichas} cantidad={cantidad} diasCerradas={catalogo.diasCerradas} buscando={Boolean(filtros.q)}
              destino={sobre === etapa.id && arrastrada?.etapaId !== etapa.id} arrastrada={arrastrada} onSobre={setSobre} onSoltarAqui={soltar}
              onArrastrar={setArrastrada} onFinArrastre={() => { setArrastrada(null); setSobre(null); }} onAbrir={abrir} onVerMas={verMas} cargandoMas={cargandoMas === etapa.id} />
          ))}
        </div>
      )}

      {creando && <NuevaNegociacionModal embudo={embudo} personal={personal} yo={catalogo.yo} onClose={() => setCreando(false)} onCreada={reload} />}
      {fichaId && <FichaModal key={fichaId} id={fichaId} catalogo={catalogo} faltan={faltan.id === fichaId ? faltan.campos : []} onClose={cerrar} onCambio={reload} />}
    </div>
  );
}

/** Elegir embudo: pestañas si son pocos y entran; si no, el mismo menú de los filtros. */
function FilterMenuEmbudo({ embudos, embudo, onElegir }) {
  return (
    <label className="flex h-9 items-center gap-2 rounded-xl border border-line bg-surface pl-3 text-fg shadow-xs focus-within:border-focus focus-within:ring-4 focus-within:ring-focus/15">
      <Columns3 className="h-4 w-4 text-fg-muted" aria-hidden="true" />
      <span className="sr-only">Embudo</span>
      <select value={embudo.id} onChange={(event) => onElegir(Number(event.target.value))} className="h-full max-w-[220px] cursor-pointer rounded-xl bg-transparent pr-2 text-[13.5px] font-semibold text-fg outline-none">
        {embudos.map(item => <option key={item.id} value={item.id} className="bg-surface text-fg">{item.nombre}</option>)}
      </select>
    </label>
  );
}

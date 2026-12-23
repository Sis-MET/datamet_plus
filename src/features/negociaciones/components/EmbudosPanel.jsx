import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Download, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { EmptyState, FieldLabel, Segmented, Switch, ToneBadge } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fechaHora, haceCuanto } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import {
  COLORES, RESULTADOS, borradorDeEmbudo, cambiarPide, cuerpoDeEmbudo, embudoVacio, etapaVacia, hayCambios, moverElemento, problemaEmbudo,
} from '../domain/negociaciones';
import { PuntoEtapa } from './comunes';

const MODOS = [{ value: '', label: 'No' }, { value: 'AVISA', label: 'Avisa' }, { value: 'OBLIGA', label: 'Obliga' }];
const ICONO = 'flex h-8 w-8 flex-none items-center justify-center rounded-lg text-fg-muted hover:bg-fg/[0.06] hover:text-fg disabled:opacity-30';

function Etapa({ etapa, indice, total, destinos, camposPedibles, onChange, onMover, onQuitar }) {
  const [abierta, setAbierta] = useState(false);
  const nombre = etapa.nombre.trim() || 'Etapa sin nombre';
  return (
    <li className={cn('rounded-2xl border border-line bg-surface shadow-xs', !etapa.activo && 'bg-surface-2/60')}>
      <div className="flex flex-wrap items-center gap-2 p-2.5 sm:flex-nowrap">
        <div className="flex flex-none">
          <button type="button" className={ICONO} disabled={indice === 0} onClick={() => onMover(indice, indice - 1)} aria-label={`Subir ${nombre}`}><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" className={ICONO} disabled={indice === total - 1} onClick={() => onMover(indice, indice + 1)} aria-label={`Bajar ${nombre}`}><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        <PuntoEtapa color={etapa.color} />
        <input value={etapa.nombre} onChange={(event) => onChange({ nombre: event.target.value })} maxLength={80} aria-label={`Nombre de la etapa ${indice + 1}`} placeholder="Nombre de la etapa"
          className={cn('field h-9 min-w-0 flex-1 font-medium', !etapa.activo && 'text-fg-muted line-through')} />
        {etapa.fichas > 0 && <span className="flex-none text-[12px] tabular-nums text-fg-muted">{etapa.fichas} {etapa.fichas === 1 ? 'ficha' : 'fichas'}</span>}
        {etapa.resultado !== 'ABIERTA' && <ToneBadge tone={etapa.resultado === 'GANADA' ? 'success' : 'danger'}>{RESULTADOS[etapa.resultado]}</ToneBadge>}
        {!etapa.activo && <ToneBadge>Desactivada</ToneBadge>}
        <button type="button" onClick={() => setAbierta(valor => !valor)} aria-expanded={abierta} className="flex h-9 flex-none items-center gap-1 rounded-xl px-2.5 text-[13px] font-semibold text-fg-muted hover:bg-fg/[0.06] hover:text-fg">
          Detalles<span className="sr-only"> de {nombre}</span> <ChevronDown className={cn('h-4 w-4 transition-transform', abierta && 'rotate-180')} aria-hidden="true" />
        </button>
      </div>

      {!etapa.activo && etapa.fichas > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line px-3 py-2.5 text-[13px] text-fg">
          <span>Sus {etapa.fichas} negociaciones pasan a</span>
          <Dropdown size="sm" className="w-[240px]" ariaLabel={`Etapa a la que pasan las negociaciones de ${nombre}`} value={etapa.moverA ?? ''} onChange={(moverA) => onChange({ moverA })}
            placeholder="Elige una etapa" options={destinos.map(destino => ({ value: destino.id, label: destino.nombre }))} />
        </div>
      )}

      {abierta && (
        <div className="grid gap-5 border-t border-line px-4 py-4 lg:grid-cols-2">
          <div className="flex flex-col gap-4">
            <label className="block">
              <span className="field-label">Qué significa estar aquí</span>
              <textarea value={etapa.ayuda} onChange={(event) => onChange({ ayuda: event.target.value })} maxLength={300} rows={2} placeholder="Se ve al pasar por el nombre de la etapa" className="field min-h-[60px] py-2" />
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <FieldLabel>Al llegar aquí queda</FieldLabel>
                <Dropdown ariaLabel="Resultado de la etapa" value={etapa.resultado} onChange={(resultado) => onChange({ resultado })} options={Object.entries(RESULTADOS).map(([value, label]) => ({ value, label }))} />
              </div>
              <label className="block">
                <span className="field-label">Marcar detenida a los <span className="font-normal text-fg-subtle">días</span></span>
                <input type="number" min={1} max={365} value={etapa.diasAviso} disabled={etapa.resultado !== 'ABIERTA'} onChange={(event) => onChange({ diasAviso: event.target.value })} placeholder="Nunca" className="field h-11 tabular-nums" />
              </label>
            </div>
            <div>
              <p className="field-label">Color</p>
              <div className="flex flex-wrap items-center gap-1.5">
                {COLORES.map(color => (
                  <button key={color} type="button" aria-label={`Color ${color}`} aria-pressed={etapa.color === color} onClick={() => onChange({ color })} style={{ backgroundColor: color }}
                    className={cn('h-7 w-7 rounded-full ring-offset-2 ring-offset-surface', etapa.color === color && 'ring-2 ring-fg')} />
                ))}
                <input type="color" value={etapa.color} onChange={(event) => onChange({ color: event.target.value })} aria-label="Otro color" className="h-7 w-9 cursor-pointer rounded-md border border-line bg-transparent" />
              </div>
            </div>
            {etapa.id
              ? <Switch checked={etapa.activo} onChange={(activo) => onChange({ activo, moverA: null })} label="Etapa activa" description="Desactivada no se ve en el tablero, pero conserva su historial." />
              : <button type="button" onClick={onQuitar} className="self-start text-[13px] font-semibold text-danger hover:underline">Quitar esta etapa nueva</button>}
          </div>
          <div>
            <p className="field-label">Datos que pide al entrar</p>
            <p className="mb-2 text-[12.5px] text-fg-muted">«Avisa» deja pasar y lo recuerda. «Obliga» no deja pasar hasta completarlo.</p>
            <ul className="flex flex-col divide-y divide-line">
              {camposPedibles.map(campo => (
                <li key={campo.clave} className="flex items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0 text-[13px] text-fg">{campo.nombre}</span>
                  <Segmented className="flex-none" label={campo.nombre} options={MODOS} value={etapa.pide.find(item => item.campo === campo.clave)?.modo || ''} onChange={(modo) => onChange({ pide: cambiarPide(etapa.pide, campo.clave, modo) })} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}

function Editor({ embudo, camposPedibles, onGuardado, onCancelar }) {
  const [inicial] = useState(() => (embudo ? borradorDeEmbudo(embudo) : embudoVacio()));
  const [borrador, setBorrador] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const cambiado = !embudo || hayCambios(inicial, borrador);
  const problema = problemaEmbudo(borrador);
  const cambiar = (cambios) => setBorrador(actual => ({ ...actual, ...cambios }));
  const etapas = (cambio) => setBorrador(actual => ({ ...actual, etapas: cambio(actual.etapas) }));

  const guardar = async () => {
    setGuardando(true);
    try {
      const cuerpo = cuerpoDeEmbudo(borrador);
      const guardado = await (embudo ? negociacionesApi.editarEmbudo(embudo.id, cuerpo) : negociacionesApi.crearEmbudo(cuerpo));
      toast.success(`Embudo «${guardado.nombre}» guardado.`);
      onGuardado(guardado);
    } catch (error) {
      toast.error(error.message);
      setGuardando(false);
    }
  };

  return (
    <section aria-label={embudo ? `Embudo ${embudo.nombre}` : 'Embudo nuevo'} className="flex min-w-0 flex-col gap-4">
      <div className="card grid gap-4 p-4 shadow-card sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <label className="block">
          <span className="field-label">Nombre del embudo</span>
          <input value={borrador.nombre} onChange={(event) => cambiar({ nombre: event.target.value })} maxLength={80} className="field h-11 font-medium" />
        </label>
        <label className="block">
          <span className="field-label">Para qué es <span className="font-normal text-fg-subtle">opcional</span></span>
          <input value={borrador.descripcion} onChange={(event) => cambiar({ descripcion: event.target.value })} maxLength={300} className="field h-11" />
        </label>
        {embudo && <div className="sm:col-span-2"><Switch checked={borrador.activo} onChange={(activo) => cambiar({ activo })} label="Embudo activo" description="Para desactivarlo no puede tener negociaciones abiertas." /></div>}
      </div>

      <ol className="flex flex-col gap-2" aria-label="Etapas en orden">
        {borrador.etapas.map((etapa, indice) => (
          <Etapa key={etapa.clave} etapa={etapa} indice={indice} total={borrador.etapas.length} camposPedibles={camposPedibles}
            destinos={borrador.etapas.filter(otra => otra.id && otra.activo && otra.clave !== etapa.clave)}
            onChange={(cambios) => etapas(lista => lista.map(item => (item.clave === etapa.clave ? { ...item, ...cambios } : item)))}
            onMover={(desde, hasta) => etapas(lista => moverElemento(lista, desde, hasta))}
            onQuitar={() => etapas(lista => lista.filter(item => item.clave !== etapa.clave))} />
        ))}
      </ol>
      <Button variant="secondary" size="sm" className="self-start" onClick={() => etapas(lista => [...lista, etapaVacia(COLORES[lista.length % COLORES.length])])}><Plus className="h-4 w-4" aria-hidden="true" /> Agregar etapa</Button>

      {cambiado && (
        <div className="glass sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3">
          <p className={cn('min-w-0 flex-1 text-[13px]', problema ? 'text-danger' : 'text-fg-muted')} role="status">{problema || 'Hay cambios sin guardar.'}</p>
          <Button variant="ghost" size="sm" disabled={guardando} onClick={() => (embudo ? setBorrador(inicial) : onCancelar())}>{embudo ? 'Descartar' : 'Cancelar'}</Button>
          <Button size="sm" isLoading={guardando} disabled={guardando || Boolean(problema)} onClick={guardar}>Guardar embudo</Button>
        </div>
      )}
    </section>
  );
}

/** Traer de la copia de Bitrix24 los embudos, las etapas y las fichas que falten. */
function Carga({ onCargada }) {
  const { data, error, reload } = useResource(negociacionesApi.estadoCarga);
  const [cargando, setCargando] = useState(false);
  if (error) return <ErrorCarga titulo="Bitrix24:" error={error} onRetry={reload} />;
  if (!data) return null;

  const cargar = async () => {
    setCargando(true);
    try {
      const resultado = await negociacionesApi.cargar();
      toast.success(resultado.detalle);
      reload();
      onCargada();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setCargando(false);
    }
  };

  return (
    <section aria-label="Traer al tablero" className="card flex flex-col gap-3 p-4 shadow-card">
      <div>
        <h3 className="text-[13.5px] font-semibold text-fg">Traer al tablero</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
          Pasa de la copia{data.copia.completa ? '' : ' de Comercial (desde 2025)'} al tablero: {data.copia.negociaciones.toLocaleString('es-BO')} negociaciones{data.copia.prospectos ? ` y ${data.copia.prospectos} ${data.copia.prospectos === 1 ? 'prospecto' : 'prospectos'}` : ''}{data.copia.sincronizadaEn ? `, al día ${haceCuanto(data.copia.sincronizadaEn)}` : ''}. No cambia lo que ya se modificó aquí.
        </p>
      </div>
      {data.ultima && <p className="text-[12px] text-fg-subtle">Última carga: {fechaHora(data.ultima.en)}, {data.ultima.por}.</p>}
      <Button variant="secondary" size="sm" isLoading={cargando} disabled={cargando || !data.copia.negociaciones} onClick={cargar}>
        {!cargando && <Download className="h-4 w-4" aria-hidden="true" />} {data.cargadas ? 'Poner al día' : 'Traer todo'}
      </Button>
    </section>
  );
}

/** La copia completa de Bitrix24: cuándo se hizo, qué trajo y si coincide con lo que hay allá. */
function Copia({ onCopiada }) {
  const { data, error, reload } = useResource(negociacionesApi.estadoCopia);
  const [abierta, setAbierta] = useState(false);
  const enCurso = data?.enCurso || data?.ultima?.estado === 'EN_CURSO';
  const copiando = useRef(false);

  // Mientras copia se consulta cada pocos segundos; al terminar se avisa.
  useEffect(() => {
    if (copiando.current && !enCurso) onCopiada();
    copiando.current = enCurso;
    if (!enCurso) return undefined;
    const timer = setTimeout(reload, 5000);
    return () => clearTimeout(timer);
  }, [data, enCurso, onCopiada, reload]);

  if (error) return <ErrorCarga titulo="Copia de Bitrix24:" error={error} onRetry={reload} />;
  if (!data) return null;
  const { ultima, ultimaCorrecta } = data;
  const entidades = (enCurso ? ultima : ultimaCorrecta)?.entidades || [];
  const copiar = async () => {
    try {
      await negociacionesApi.copiar();
      reload();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <section aria-label="Copia completa de Bitrix24" className="card flex flex-col gap-3 p-4 shadow-card">
      <div>
        <h3 className="text-[13.5px] font-semibold text-fg">Copia completa de Bitrix24</h3>
        <p className="mt-1 text-[12.5px] leading-relaxed text-fg-muted">
          {enCurso ? 'Copiando… puedes seguir trabajando.' : ultimaCorrecta ? `Hecha ${haceCuanto(ultimaCorrecta.fin)}. Guarda cada registro con todos sus campos. Solo lee Bitrix24.` : 'Todavía no se hizo. Guarda cada registro con todos sus campos. Solo lee Bitrix24.'}
        </p>
        {!enCurso && ultima?.estado === 'ERROR' && <p className="mt-1 text-[12.5px] text-danger">La última falló: {ultima.error}</p>}
      </div>
      {entidades.length > 0 && (
        <button type="button" aria-expanded={abierta} onClick={() => setAbierta(valor => !valor)} className="flex items-center gap-1 self-start text-[12.5px] font-semibold text-fg-muted hover:text-fg">
          Qué se copió <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', abierta && 'rotate-180')} aria-hidden="true" />
        </button>
      )}
      {abierta && (
        <dl className="flex flex-col divide-y divide-line text-[12.5px]">
          {entidades.map(item => (
            <div key={item.entidad} className="flex justify-between gap-3 py-1.5">
              <dt className="min-w-0 text-fg">{item.nombre}</dt>
              <dd className="flex-none tabular-nums text-fg-muted">{(item.enCopia ?? item.leidos).toLocaleString('es-BO')}{item.enBitrix !== undefined ? ` de ${item.enBitrix.toLocaleString('es-BO')}` : ''}</dd>
            </div>
          ))}
        </dl>
      )}
      <Button variant="secondary" size="sm" isLoading={enCurso} disabled={enCurso || !data.configurado} onClick={copiar}>{enCurso ? 'Copiando' : ultimaCorrecta ? 'Copiar lo que cambió' : 'Copiar todo'}</Button>
    </section>
  );
}

/** Configuración: los embudos en orden y el editor de sus etapas. */
export function EmbudosPanel({ camposPedibles, onCambio }) {
  const { data: embudos, error, reload } = useResource(negociacionesApi.embudos);
  const [elegido, setElegido] = useState(null);
  const [ordenando, setOrdenando] = useState(false);
  // Tras una copia nueva cambia lo que hay para cargar.
  const [copias, setCopias] = useState(0);
  const avisarCopia = useCallback(() => setCopias(valor => valor + 1), []);
  if (error) return <ErrorCarga titulo="No se pudieron cargar los embudos." error={error} onRetry={reload} />;
  if (!embudos) return <Cargando label="Cargando los embudos" />;

  const nuevo = elegido === 'nuevo';
  const embudo = nuevo ? null : embudos.find(item => item.id === elegido) || embudos[0] || null;
  const refrescar = () => { reload(); onCambio(); };
  const ordenar = async (desde, hasta) => {
    setOrdenando(true);
    try {
      await negociacionesApi.ordenarEmbudos(moverElemento(embudos, desde, hasta).map(item => item.id));
      refrescar();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setOrdenando(false);
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-[1320px] items-start gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className="flex flex-col gap-4 lg:sticky lg:top-[calc(var(--topbar-height)+16px)]">
        <section aria-label="Embudos" className="card p-2 shadow-card">
          <ul className="flex flex-col gap-0.5">
            {embudos.map((item, indice) => (
              <li key={item.id} className={cn('group flex items-center rounded-xl', embudo?.id === item.id && !nuevo && 'bg-fg/[0.07]')}>
                <button type="button" onClick={() => setElegido(item.id)} aria-current={embudo?.id === item.id && !nuevo ? 'true' : undefined} className="min-w-0 flex-1 px-3 py-2 text-left">
                  <span className={cn('block truncate text-[13.5px] font-semibold', item.activo ? 'text-fg' : 'text-fg-subtle')}>{item.nombre}</span>
                  <span className="block text-[12px] text-fg-muted">{item.etapas.filter(etapa => etapa.activo).length} etapas{item.activo ? '' : ' · desactivado'}</span>
                </button>
                <button type="button" className={ICONO} disabled={ordenando || indice === 0} onClick={() => ordenar(indice, indice - 1)} aria-label={`Subir ${item.nombre}`}><ArrowUp className="h-3.5 w-3.5" aria-hidden="true" /></button>
                <button type="button" className={ICONO} disabled={ordenando || indice === embudos.length - 1} onClick={() => ordenar(indice, indice + 1)} aria-label={`Bajar ${item.nombre}`}><ArrowDown className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
          <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => setElegido('nuevo')}><Plus className="h-4 w-4" aria-hidden="true" /> Embudo nuevo</Button>
        </section>
        <Copia onCopiada={avisarCopia} />
        <Carga key={copias} onCargada={refrescar} />
      </div>
      {nuevo || embudo
        ? <Editor key={nuevo ? 'nuevo' : `${embudo.id}-${embudo.version}`} embudo={embudo} camposPedibles={camposPedibles} onCancelar={() => setElegido(null)} onGuardado={(guardado) => { setElegido(guardado.id); refrescar(); }} />
        : <EmptyState title="Todavía no hay embudos">Trae los de Bitrix24 con sus etapas actuales o crea uno nuevo.</EmptyState>}
    </div>
  );
}

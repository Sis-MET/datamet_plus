import { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, TriangleAlert, Truck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { CancelButton, FieldLabel, Modal, PrimaryButton, ToneBadge } from '../../calibration/components/primitives';
import { Busqueda, Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { hoyLaPaz } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { AREAS, CUPO, ESTADOS_ORDEN, esFeriado, fechaCorta, fechaLarga, nombreDia, semanaDe, sumarDias, textoCupo } from '../domain/cotizaciones';
import { formularioVacio } from '../domain/negociaciones';
import { usePlantas } from '../hooks/usePlantas';
import { BuscadorCliente } from './BuscadorCliente';
import { OrdenModal } from './OrdenModal';
import '../negociaciones.css';

function NuevaSalida({ area, onClose, onCreada }) {
  const [form, setForm] = useState(() => ({ ...formularioVacio(), servicio: '', lugar: 'PLANTA' }));
  const [ocupado, setOcupado] = useState(false);
  const plantas = usePlantas(form.clienteCodigo);
  const cambiar = (cambios) => setForm(actual => ({ ...actual, ...cambios }));
  const crear = async (close) => {
    setOcupado(true);
    try {
      const orden = await negociacionesApi.crearOrden({ area, plantaCodigo: form.plantaCodigo, servicio: form.servicio, lugar: form.lugar, nota: '', equipos: [] });
      close();
      onCreada(orden);
    } catch (error) {
      toast.error(error.message);
      setOcupado(false);
    }
  };
  return (
    <Modal title="Salida nueva" subtitle={`${AREAS[area]}, sin cotización`} size="md" busy={ocupado} onClose={onClose}
      footer={(close) => (<><span className="ml-auto" /><CancelButton onClick={close} disabled={ocupado} /><PrimaryButton busy={ocupado} disabled={!form.plantaCodigo || form.servicio.trim().length < 3} onClick={() => crear(close)}>Seguir y programar</PrimaryButton></>)}>
      <div className="flex flex-col gap-4 px-5 py-6 sm:px-6">
        <div><FieldLabel htmlFor="salida-cliente">Cliente</FieldLabel><BuscadorCliente id="salida-cliente" form={form} onElegir={(cliente) => cambiar({ clienteCodigo: cliente.codigo, clienteNombre: cliente.nombre, plantaCodigo: '' })} onQuitar={() => cambiar({ clienteCodigo: '', clienteNombre: '', plantaCodigo: '' })} /></div>
        {form.clienteCodigo && <div><FieldLabel>Planta</FieldLabel><Dropdown ariaLabel="Planta" value={form.plantaCodigo} placeholder="Elige la planta" onChange={(plantaCodigo) => cambiar({ plantaCodigo })} options={plantas.map(item => ({ value: item.codigo_planta, label: `${item.codigo_planta} · ${item.dir || 'sin dirección'}`, hint: item.localidad || undefined }))} /></div>}
        <label className="block"><span className="field-label">Qué servicio es</span><input value={form.servicio} onChange={(event) => cambiar({ servicio: event.target.value })} maxLength={300} placeholder="Ej.: calibración de 6 balanzas" className="field h-11" /></label>
      </div>
    </Modal>
  );
}

function TarjetaSalida({ orden, dia, onAbrir }) {
  const { programacion } = orden;
  return (
    <button type="button" onClick={() => onAbrir(orden.id)} className={cn('flex w-full flex-col gap-1 rounded-xl border border-line bg-surface px-2.5 py-2 text-left shadow-xs hover:border-fg/25', orden.estado === 'CONCLUIDA' && 'opacity-70')}>
      <span className="truncate text-[12.5px] font-semibold text-fg">{orden.cliente}</span>
      <span className="truncate font-mono text-[11.5px] text-fg-muted">{orden.codigo || 'Por confirmar'}</span>
      <span className="line-clamp-2 text-[11.5px] text-fg-muted">{orden.servicio}</span>
      {dia && <span className="truncate text-[11.5px] text-fg">{programacion.personas.map(persona => persona.nombre.split(' ')[0]).join(', ')}</span>}
      {dia && programacion.vehiculos.length > 0 && <span className="flex items-center gap-1 text-[11.5px] text-fg-muted"><Truck className="h-3 w-3" aria-hidden="true" />{programacion.vehiculos[0].nombre}</span>}
      {orden.estado === 'CONCLUIDA' && <ToneBadge tone="success">Concluida</ToneBadge>}
    </button>
  );
}

/**
 * Salidas de un área: su cronograma de servicios a clientes, por semana. Son las
 * mismas tareas del Cronograma Métrica: lo que se programa aquí aparece allá, y
 * lo que se mueve allá se ve movido aquí.
 */
export function SalidasPanel({ area, ordenId, onAbrir, onCerrar }) {
  const [semana, setSemana] = useState(() => semanaDe(hoyLaPaz()));
  const [q, setQ] = useState('');
  const [creando, setCreando] = useState(false);
  const [desde, hasta] = [semana[0], semana[6]];
  const load = useCallback(() => Promise.all([negociacionesApi.ordenes({ area, desde, hasta, q: q || undefined }), negociacionesApi.disponibilidad({ area, desde, hasta })]).then(([ordenes, cupo]) => ({ ordenes, cupo, desde })), [area, desde, hasta, q]);
  const { data, error, loading, reload } = useResource(load);
  const hoy = hoyLaPaz();
  const ordenes = data?.ordenes || [];
  const pendientes = ordenes.filter(orden => orden.estado === 'PREORDEN');
  const sinTareas = ordenes.filter(orden => orden.estado === 'CONFIRMADA' && !orden.programacion.fechas.length);
  const mover = (dias) => setSemana(semanaDe(sumarDias(desde, dias)));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button size="sm" variant="secondary" className="h-9 px-2" aria-label="Semana anterior" onClick={() => mover(-7)}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></Button>
          <Button size="sm" variant="secondary" className="h-9" onClick={() => setSemana(semanaDe(hoy))}>Hoy</Button>
          <Button size="sm" variant="secondary" className="h-9 px-2" aria-label="Semana siguiente" onClick={() => mover(7)}><ChevronRight className="h-4 w-4" aria-hidden="true" /></Button>
        </div>
        <h2 className="text-[14px] font-semibold tabular-nums text-fg">{fechaCorta(desde)} al {fechaLarga(hasta)}</h2>
        <Busqueda value={q} onChange={setQ} label="Buscar salidas" placeholder="Cliente, código, servicio…" />
        <Button size="sm" className="ml-auto h-9" onClick={() => setCreando(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Salida nueva</Button>
      </div>
      {error && <ErrorCarga titulo="No se pudieron cargar las salidas." error={error} onRetry={reload} />}
      {!data && !error && <Cargando label="Cargando las salidas" filas={5} />}

      {pendientes.length > 0 && (
        <section aria-label="Por confirmar" className="rounded-2xl border border-warning/40 bg-warning/[0.06] p-3">
          <h3 className="mb-2 text-[13px] font-semibold text-fg">Por confirmar ({pendientes.length})</h3>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{pendientes.map(orden => <li key={orden.id}><TarjetaSalida orden={orden} onAbrir={onAbrir} />{orden.fechaSolicitada && <span className="mt-1 block px-1 text-[11.5px] text-fg-muted">Propuesta: {fechaLarga(orden.fechaSolicitada)}</span>}</li>)}</ul>
        </section>
      )}
      {sinTareas.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-[13px] text-fg"><TriangleAlert className="h-4 w-4 flex-none text-warning" aria-hidden="true" /> Confirmadas, pero sin tareas en el Cronograma:
          {sinTareas.map(orden => <button key={orden.id} type="button" onClick={() => onAbrir(orden.id)} className="font-mono font-semibold underline underline-offset-4">{orden.codigo}</button>)}</p>
      )}

      {data && (
        <div className={cn('neg-semana', loading && 'opacity-70')}>
          {semana.map((dia, i) => {
            const cupo = data.desde === desde ? data.cupo.dias.find(item => item.fecha === dia) : null;
            const suyas = ordenes.filter(orden => orden.programacion.fechas.includes(dia));
            const libre = i > 4 && !suyas.length;
            return (
              <section key={dia} aria-label={`${nombreDia(dia)} ${fechaLarga(dia)}`} className={cn('flex min-w-0 flex-col gap-2 rounded-2xl border border-line bg-surface-2/50 p-2', dia === hoy && 'border-focus', libre && 'opacity-60')}>
                <header className="px-1">
                  <h3 className="flex items-baseline gap-1.5 text-[13px] font-semibold text-fg"><span className="capitalize">{nombreDia(dia)}</span><span className="tabular-nums text-fg-muted">{fechaCorta(dia)}</span></h3>
                  {esFeriado(dia) && <p className="text-[11.5px] font-medium text-warning">Feriado</p>}
                  {cupo && i < 5 && !esFeriado(dia) && <p title={`${textoCupo(cupo)}${cupo.libres.length ? `. Libres: ${cupo.libres.map(persona => persona.nombre).join(', ')}` : ''}`} className={cn('text-[11.5px] font-medium', { LIBRE: 'text-success', CUPO: 'text-fg-muted', LLENO: 'text-danger' }[cupo.situacion])}>{CUPO[cupo.situacion].label}, {cupo.ocupados}/{cupo.total}</p>}
                </header>
                {suyas.map(orden => <TarjetaSalida key={orden.id} orden={orden} dia={dia} onAbrir={onAbrir} />)}
                {!suyas.length && <p className="px-1 py-3 text-[12px] text-fg-subtle">Sin salidas</p>}
              </section>
            );
          })}
        </div>
      )}
      <p className="text-[12.5px] text-fg-muted">El cupo cuenta a los técnicos con cualquier tarea ese día en el Cronograma Métrica, también permisos y vacaciones. {ESTADOS_ORDEN.CONFIRMADA.label}: ya tiene su código y sus tareas allá.</p>

      {creando && <NuevaSalida area={area} onClose={() => setCreando(false)} onCreada={(orden) => { reload(); onAbrir(orden.id); }} />}
      {ordenId && <OrdenModal key={ordenId} id={ordenId} onClose={onCerrar} onCambio={reload} />}
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Scale, TriangleAlert, X } from 'lucide-react';
import { toast } from 'sonner';
import { navegar, rutaDe } from '../../../shared/navigation/ruta';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { BlockTitle, CancelButton, DangerButton, FieldLabel, Modal, ModalColumns, ModalSection, PrimaryButton, ToneBadge } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fechaHora } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { AREAS, ESTADOS_ORDEN, fechaLarga } from '../domain/cotizaciones';
import { CupoDias } from './Cupo';
import { ElegirEquipos } from './ElegirEquipos';

const formularioDe = (orden) => ({
  plantaCodigo: orden.plantaCodigo || '', desde: orden.programacion.desde || orden.fechaSolicitada || '', hasta: orden.programacion.hasta || orden.fechaSolicitada || '', finDeSemana: false,
  horaInicio: orden.programacion.horaInicio || '', horaFin: orden.programacion.horaFin || '', personas: orden.programacion.personas.map(persona => persona.id), vehiculoId: orden.programacion.vehiculos[0]?.id || null,
  lugar: orden.lugar, nota: orden.nota || '', equipos: orden.equipos.map(({ codMetrica, descripcion, servicio }) => ({ codMetrica, descripcion, servicio })),
});

/** Las balanzas de la orden: las elegidas y las que faltan asignar. */
function Equipos({ orden, equipos, editable, onChange, planta }) {
  const [eligiendo, setEligiendo] = useState(false);
  const porAsignar = equipos.filter(item => !item.codMetrica).length;
  const ejecutadas = orden.equipos.filter(item => item.ejecutado).length;
  /** Las elegidas ocupan primero los lugares que faltaban; el servicio de cada lugar se conserva. */
  const usar = (elegidas) => {
    const codigos = new Set(elegidas.map(item => item.codMetrica));
    const quedan = equipos.filter(item => !item.codMetrica || codigos.has(item.codMetrica));
    const nuevas = elegidas.filter(item => !quedan.some(otra => otra.codMetrica === item.codMetrica));
    const lista = quedan.map((item) => { if (item.codMetrica || !nuevas.length) return item; return { ...item, ...nuevas.shift() }; });
    onChange([...lista, ...nuevas.map(item => ({ ...item, servicio: equipos[0]?.servicio || orden.servicio.slice(0, 200) }))]);
  };
  return (
    <div>
      <BlockTitle>Balanzas ({equipos.length}){orden.codigo && equipos.length > 0 && <span className="font-normal text-fg-muted">{ejecutadas} de {orden.equipos.length} subidas desde ServiceMET</span>}</BlockTitle>
      {porAsignar > 0 && <p className="mb-2 flex items-center gap-2 text-[12.5px] text-fg-muted"><TriangleAlert className="h-3.5 w-3.5 flex-none text-warning" aria-hidden="true" /> {porAsignar === 1 ? 'Falta decir cuál es 1 balanza.' : `Falta decir cuáles son ${porAsignar} balanzas.`} También se puede confirmar así.</p>}
      <ul className="flex max-h-[280px] flex-col divide-y divide-line overflow-y-auto">
        {equipos.map((item, i) => {
          const hecha = item.codMetrica && orden.equipos.find(otra => otra.codMetrica === item.codMetrica)?.ejecutado;
          return (
            <li key={`${item.codMetrica}-${i}`} className="flex items-start gap-2 py-1.5 text-[12.5px]">
              {hecha ? <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none text-success" aria-label="Subida" /> : <Scale className="mt-0.5 h-4 w-4 flex-none text-fg-subtle" aria-hidden="true" />}
              <span className="min-w-0 flex-1"><span className={cn('block', item.codMetrica ? 'text-fg' : 'text-fg-subtle')}>{item.codMetrica && <span className="font-mono font-semibold">{item.codMetrica} </span>}{item.descripcion}</span><span className="block text-fg-muted">{item.servicio}</span></span>
              {editable && <button type="button" aria-label="Quitar balanza" onClick={() => onChange(equipos.filter((_, j) => j !== i))} className="rounded p-1 text-fg-subtle hover:bg-fg/[0.07] hover:text-fg"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>}
            </li>
          );
        })}
      </ul>
      {orden.demas?.length > 0 && <p className="mt-2 text-[12.5px] text-fg"><span className="font-semibold">Subidas que no estaban en la orden:</span> {orden.demas.join(', ')}</p>}
      {editable && planta && <button type="button" onClick={() => setEligiendo(true)} className="mt-2 text-[13px] font-semibold text-fg-muted underline underline-offset-4 hover:text-fg">Elegir de DataMET</button>}
      {eligiendo && <ElegirEquipos planta={planta} cliente={planta.slice(0, 4)} elegidos={equipos.filter(item => item.codMetrica)} onClose={() => setEligiendo(false)} onElegir={usar} />}
    </div>
  );
}

function Contenido({ orden, onOrden, onClose }) {
  const [form, setForm] = useState(() => formularioDe(orden));
  const [ocupado, setOcupado] = useState(false);
  const [plantas, setPlantas] = useState([]);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const loadRecursos = useCallback(() => negociacionesApi.recursos(orden.area), [orden.area]);
  const { data: recursos } = useResource(loadRecursos);
  const editable = ['PREORDEN', 'CONFIRMADA'].includes(orden.estado);
  const nueva = orden.estado === 'PREORDEN';
  const cambiar = (cambios) => setForm(actual => ({ ...actual, ...cambios }));
  const { codigo, clienteCodigo } = orden;

  useEffect(() => {
    if (!editable || codigo || !clienteCodigo) return;
    negociacionesApi.plantas(clienteCodigo).then(setPlantas).catch(() => {});
  }, [clienteCodigo, codigo, editable]);

  const falta = !form.plantaCodigo ? 'Elige la planta: el código de la orden la lleva.' : !form.desde || !form.hasta ? 'Elige los días.' : form.hasta < form.desde ? '«Hasta» no puede ser anterior a «Desde».' : !form.personas.length ? 'Elige al menos un técnico.' : Boolean(form.horaInicio) !== Boolean(form.horaFin) ? 'Escribe las dos horas, o ninguna.' : null;
  const hacer = async (paso, cuerpo, mensaje) => {
    setOcupado(true);
    try {
      const nuevaOrden = await negociacionesApi.pasoOrden(orden.id, paso, { version: orden.version, ...cuerpo });
      toast.success(mensaje(nuevaOrden));
      onOrden(nuevaOrden);
    } catch (error) {
      toast.error(error.message);
      setOcupado(false);
    }
  };
  const propias = (recursos?.personas || []).filter(persona => persona.propia);
  const otras = (recursos?.personas || []).filter(persona => !persona.propia && !form.personas.includes(persona.id));
  const visibles = [...propias, ...(recursos?.personas || []).filter(persona => !persona.propia && form.personas.includes(persona.id))];
  const estado = ESTADOS_ORDEN[orden.estado];

  return (
    <Modal title={orden.codigo || `${AREAS[orden.area]}: orden por confirmar`} subtitle={orden.cliente} size="xl" busy={ocupado} onClose={onClose}
      footer={(close) => (
        <>
          {editable && !anulando && <DangerButton onClick={() => setAnulando(true)} disabled={ocupado}><Ban className="h-4 w-4" aria-hidden="true" /> Anular</DangerButton>}
          <span className="ml-auto text-right text-[12.5px] text-fg-muted">{editable && recursos ? falta : ''}</span>
          <CancelButton onClick={close} disabled={ocupado}>Cerrar</CancelButton>
          {orden.estado === 'CONFIRMADA' && <button type="button" disabled={ocupado} onClick={() => hacer('conclusion', {}, () => 'Orden concluida.')} className="h-10 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-fg hover:bg-surface-2 disabled:opacity-50">Concluir</button>}
          {editable && <PrimaryButton busy={ocupado} disabled={Boolean(falta) || !recursos} onClick={() => hacer('programacion', form, (o) => (nueva ? `Confirmada: ${o.codigo}. Ya está en el Cronograma.` : 'Reprogramada en el Cronograma.'))}>{nueva ? 'Confirmar y programar' : 'Guardar programación'}</PrimaryButton>}
        </>
      )}>
      {anulando && (
        <div className="flex flex-wrap items-end gap-2 border-b border-line bg-danger/5 px-5 py-4 sm:px-6">
          <label className="block min-w-0 flex-1"><span className="field-label">Motivo de la anulación <span className="font-normal text-fg-subtle">sus tareas salen del Cronograma</span></span><input value={motivo} onChange={(event) => setMotivo(event.target.value)} maxLength={300} className="field h-10" /></label>
          <CancelButton onClick={() => setAnulando(false)} disabled={ocupado} />
          <button type="button" disabled={ocupado || motivo.trim().length < 10} onClick={() => hacer('anulacion', { motivo }, () => 'Orden anulada.')} className="h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">Anular</button>
        </div>
      )}
      <ModalColumns>
        <ModalSection title="Programación" description={editable ? 'Al confirmar, la salida aparece en el Cronograma Métrica con cada técnico y su vehículo.' : undefined}>
          <fieldset disabled={!editable || ocupado} className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2">
              {orden.codigo || !clienteCodigo
                ? <div><FieldLabel>Planta</FieldLabel><p className="text-[13.5px] text-fg">{[orden.plantaCodigo, orden.planta].filter(Boolean).join(' · ') || 'Sin cliente de DataMET: complétalo en la negociación.'}</p></div>
                : <div><FieldLabel>Planta</FieldLabel><Dropdown ariaLabel="Planta" value={form.plantaCodigo} placeholder="Elige la planta" onChange={(plantaCodigo) => cambiar({ plantaCodigo })} disabled={ocupado} options={plantas.map(item => ({ value: item.codigo_planta, label: `${item.codigo_planta} · ${item.dir || 'sin dirección'}`, hint: item.localidad || undefined }))} /></div>}
              <div><FieldLabel>Dónde se hace</FieldLabel><Dropdown ariaLabel="Lugar del servicio" value={form.lugar} onChange={(lugar) => cambiar({ lugar })} disabled={!editable || ocupado} options={[{ value: 'PLANTA', label: 'En la planta del cliente' }, { value: 'TALLER', label: 'En Métrica' }]} /></div>
              <label className="block"><span className="field-label">Desde</span><input type="date" value={form.desde} onChange={(event) => cambiar({ desde: event.target.value, hasta: !form.hasta || form.hasta < event.target.value ? event.target.value : form.hasta })} className="field h-11 tabular-nums" /></label>
              <label className="block"><span className="field-label">Hasta</span><input type="date" value={form.hasta} min={form.desde || undefined} onChange={(event) => cambiar({ hasta: event.target.value })} className="field h-11 tabular-nums" /></label>
              <label className="block"><span className="field-label">Hora de inicio <span className="font-normal text-fg-subtle">opcional</span></span><input type="time" value={form.horaInicio} onChange={(event) => cambiar({ horaInicio: event.target.value })} className="field h-11 tabular-nums" /></label>
              <label className="block"><span className="field-label">Hora de fin</span><input type="time" value={form.horaFin} onChange={(event) => cambiar({ horaFin: event.target.value })} className="field h-11 tabular-nums" /></label>
            </div>
            {editable && <CupoDias area={orden.area} desde={form.desde} hasta={form.hasta} sinOrden={orden.id} />}
            {editable && <label className="flex items-center gap-2 text-[13px] text-fg"><input type="checkbox" checked={form.finDeSemana} onChange={(event) => cambiar({ finDeSemana: event.target.checked })} /> También sábado y domingo</label>}
            <div>
              <p className="field-label">Técnicos</p>
              {!recursos && <p className="text-[13px] text-fg-muted">Cargando el personal…</p>}
              <div className="flex flex-wrap gap-2">
                {visibles.map(persona => { const si = form.personas.includes(persona.id); return (
                  <label key={persona.id} className={cn('flex h-9 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px]', si ? 'border-fg/40 bg-fg/[0.06] font-semibold text-fg' : 'border-line-strong text-fg-muted hover:bg-surface-2')}>
                    <input type="checkbox" checked={si} onChange={() => cambiar({ personas: si ? form.personas.filter(id => id !== persona.id) : [...form.personas, persona.id] })} /> {persona.nombre}
                  </label>); })}
              </div>
              {editable && otras.length > 0 && <Dropdown size="sm" className="mt-2 max-w-[280px]" ariaLabel="Agregar a alguien de otra área" value="" placeholder="Agregar a alguien de otra área…" disabled={ocupado} onChange={(id) => cambiar({ personas: [...form.personas, id] })} options={otras.map(persona => ({ value: persona.id, label: persona.nombre, hint: persona.area }))} />}
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><FieldLabel>Vehículo</FieldLabel><Dropdown ariaLabel="Vehículo" value={form.vehiculoId ?? ''} disabled={!editable || ocupado} onChange={(vehiculoId) => cambiar({ vehiculoId: vehiculoId || null })} options={[{ value: '', label: 'Sin vehículo' }, ...(recursos?.vehiculos || []).map(item => ({ value: item.id, label: item.nombre }))]} /></div>
              <label className="block"><span className="field-label">Nota</span><input value={form.nota} onChange={(event) => cambiar({ nota: event.target.value })} maxLength={1000} className="field h-11" /></label>
            </div>
          </fieldset>
        </ModalSection>
        <ModalSection title="Servicio" aside action={<ToneBadge tone={estado.tone}>{estado.label}</ToneBadge>}>
          <div className="flex flex-col gap-6">
            <div>
              <p className="text-[13.5px] text-fg">{orden.servicio}</p>
              {orden.fechaSolicitada && <p className="mt-1 text-[12.5px] text-fg-muted">Comercial propuso el {fechaLarga(orden.fechaSolicitada)}</p>}
              <p className="mt-1 flex flex-wrap gap-x-4 text-[12.5px]">
                {orden.cotizacionId && <button type="button" onClick={() => navegar(rutaDe('negociaciones', 'cotizaciones', orden.cotizacionId), { transicion: 'pagina' })} className="font-semibold text-fg-muted underline underline-offset-4 hover:text-fg">Cotización {orden.cotizacion}</button>}
                {orden.negociacionId && <button type="button" onClick={() => navegar(rutaDe('negociaciones', 'tablero', orden.embudoId, orden.negociacionId), { transicion: 'pagina' })} className="font-semibold text-fg-muted underline underline-offset-4 hover:text-fg">Negociación</button>}
              </p>
              {orden.motivo && <p className="mt-2 text-[13px] text-danger">{orden.motivo}</p>}
            </div>
            <Equipos orden={orden} equipos={form.equipos} editable={editable && !ocupado} planta={form.plantaCodigo} onChange={(equipos) => cambiar({ equipos })} />
            <div>
              <BlockTitle>Historial</BlockTitle>
              <ol className="flex flex-col gap-3">{orden.historial.map(item => <li key={item.id} className="text-[13px] text-fg">{item.detalle}<span className="block text-[11.5px] text-fg-subtle">{item.usuario} · {fechaHora(item.fecha)}</span></li>)}</ol>
            </div>
          </div>
        </ModalSection>
      </ModalColumns>
    </Modal>
  );
}

/** Orden de trabajo: confirmarla o reprogramarla, sus balanzas y su avance. */
export function OrdenModal({ id, onClose, onCambio }) {
  const load = useCallback(() => negociacionesApi.orden(id), [id]);
  const { data, error, reload } = useResource(load);
  const [guardada, setGuardada] = useState(null);
  const orden = guardada || data;
  if (!orden) return <Modal title="Orden de trabajo" size="xl" onClose={onClose}><div className="p-6">{error ? <ErrorCarga titulo="No se pudo abrir la orden." error={error} onRetry={reload} /> : <Cargando label="Cargando la orden" filas={6} />}</div></Modal>;
  return <Contenido key={orden.version} orden={orden} onClose={onClose} onOrden={(nueva) => { setGuardada(nueva); onCambio?.(); }} />;
}

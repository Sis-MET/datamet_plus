import { useState } from 'react';
import { BellRing, Plus, X } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { CancelButton, EmptyState, FieldLabel, Modal, PrimaryButton, Segmented, Switch, ToneBadge } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { CLASES, DESTINOS, EVENTOS, cuerpoDeRegla, describirRegla, problemaRegla, reglaVacia, textoSimulacion } from '../domain/alertas';

const CARGO_JEFE = 'jefe de area';

/** A quién llega: el responsable, un grupo (área y, si se quiere, solo su jefe) o una persona. */
function Destinatarios({ lista, personal, onChange }) {
  const areas = [...new Set(personal.map(persona => persona.area).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const nombre = (destino) => {
    if (DESTINOS[destino.tipo]) return DESTINOS[destino.tipo].label;
    if (destino.tipo === 'PERSONA') return personal.find(persona => persona.id === destino.usuarioId)?.nombre || 'Persona desactivada';
    if (!destino.area) return 'Todos los jefes de área';
    return destino.cargo ? `Jefe de ${destino.area}` : `Todo ${destino.area}`;
  };
  const opciones = [
    ...Object.entries(DESTINOS).map(([value, { label }]) => ({ value, label })), { value: 'JEFES', label: 'Todos los jefes de área' },
    ...areas.flatMap(area => [{ value: `JEFE|${area}`, label: `Jefe de ${area}`, group: 'Áreas' }, { value: `AREA|${area}`, label: `Todo ${area}`, group: 'Áreas' }]),
    ...personal.map(persona => ({ value: `PERSONA|${persona.id}`, label: persona.nombre, group: 'Personas' })),
  ];
  const agregar = (valor) => {
    const [tipo, dato] = String(valor).split('|');
    const destino = tipo in DESTINOS ? { tipo } : tipo === 'PERSONA' ? { tipo, usuarioId: Number(dato) } : { tipo: 'GRUPO', area: dato || null, cargo: tipo === 'AREA' ? null : CARGO_JEFE };
    if (!lista.some(item => JSON.stringify(item) === JSON.stringify(destino))) onChange([...lista, destino]);
  };
  return (
    <div className="flex flex-col gap-2">
      {lista.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {lista.map((destino, i) => (
            <li key={JSON.stringify(destino)} className="flex items-center gap-1 rounded-lg bg-surface-2 py-1 pl-2.5 pr-1 text-[12.5px] text-fg">
              {nombre(destino)}
              <button type="button" onClick={() => onChange(lista.filter((_, j) => j !== i))} aria-label={`Quitar ${nombre(destino)}`} className="rounded p-1 text-fg-subtle hover:bg-fg/[0.07] hover:text-fg"><X className="h-3 w-3" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      <Dropdown ariaLabel="Agregar destinatario" value="" onChange={agregar} placeholder="Agregar a…" options={opciones} />
    </div>
  );
}

function ReglaModal({ regla, catalogo, onClose, onGuardada }) {
  const [form, setForm] = useState(() => (regla ? { ...regla, dias: regla.dias ?? '' } : reglaVacia()));
  const [ocupado, setOcupado] = useState(false);
  const [prueba, setPrueba] = useState(null);
  const problema = problemaRegla(form);
  const cambiar = (cambios) => { setForm(actual => ({ ...actual, ...cambios })); setPrueba(null); };
  const embudo = catalogo.embudos.find(item => item.id === form.embudoId);

  const probar = async () => {
    setOcupado(true);
    try { setPrueba(await negociacionesApi.simularRegla(cuerpoDeRegla(form))); } catch (error) { toast.error(error.message); }
    setOcupado(false);
  };
  const guardar = async (close) => {
    setOcupado(true);
    try {
      onGuardada(await negociacionesApi.guardarRegla(regla?.id, cuerpoDeRegla(form)));
      toast.success('Regla guardada.');
      close();
    } catch (error) {
      toast.error(error.message);
      setOcupado(false);
    }
  };

  return (
    <Modal title={regla ? 'Regla de alerta' : 'Regla nueva'} size="md" busy={ocupado} onClose={onClose}
      footer={(close) => (
        <>
          <Button variant="secondary" size="sm" className="h-10" disabled={ocupado || Boolean(problema)} onClick={probar}>Probar</Button>
          <span className="ml-auto" />
          <CancelButton onClick={close} disabled={ocupado} />
          <PrimaryButton onClick={() => guardar(close)} busy={ocupado} disabled={Boolean(problema)}>Guardar</PrimaryButton>
        </>
      )}>
      <div className="flex flex-col gap-5 px-5 py-6 sm:px-6">
        <div>
          <FieldLabel htmlFor="regla-nombre">Nombre</FieldLabel>
          <input id="regla-nombre" data-autofocus value={form.nombre} onChange={(event) => cambiar({ nombre: event.target.value })} maxLength={120} placeholder="Ej.: Avisar a Calibración cuando se acepta" className="field h-11 font-medium" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <FieldLabel>Cuándo avisa</FieldLabel>
            <Dropdown ariaLabel="Cuándo avisa" value={form.evento} onChange={(evento) => cambiar({ evento })} options={Object.entries(EVENTOS).map(([value, { label }]) => ({ value, label }))} />
            <p className="mt-1.5 text-[12.5px] text-fg-muted">{EVENTOS[form.evento].ayuda}</p>
          </div>
          {form.evento === 'FECHA' && (
            <div>
              <FieldLabel htmlFor="regla-dias">Días antes</FieldLabel>
              <input id="regla-dias" type="number" min={0} max={90} value={form.dias} onChange={(event) => cambiar({ dias: event.target.value })} placeholder="0" className="field h-11 tabular-nums" />
            </div>
          )}
          <div>
            <FieldLabel>Embudo</FieldLabel>
            <Dropdown ariaLabel="Embudo" value={form.embudoId ?? ''} onChange={(embudoId) => cambiar({ embudoId: embudoId || null, etapaId: null })}
              options={[{ value: '', label: 'Todos' }, ...catalogo.embudos.map(item => ({ value: item.id, label: item.nombre }))]} />
          </div>
          <div>
            <FieldLabel>Etapa</FieldLabel>
            <Dropdown ariaLabel="Etapa" value={form.etapaId ?? ''} disabled={!embudo} onChange={(etapaId) => cambiar({ etapaId: etapaId || null })}
              options={[{ value: '', label: 'Todas' }, ...(embudo?.etapas || []).map(item => ({ value: item.id, label: item.nombre }))]} />
          </div>
        </div>
        <div>
          <FieldLabel>A quién</FieldLabel>
          <Destinatarios lista={form.destinatarios} personal={catalogo.personal} onChange={(destinatarios) => cambiar({ destinatarios })} />
        </div>
        <div>
          <FieldLabel>Qué clase de alerta es</FieldLabel>
          <Segmented label="Clase de alerta" value={form.clase} onChange={(clase) => cambiar({ clase })} options={Object.entries(CLASES).map(([value, { label }]) => ({ value, label }))} />
          <p className="mt-1.5 text-[12.5px] text-fg-muted">{CLASES[form.clase].ayuda}</p>
        </div>
        <Switch checked={form.activo} onChange={(activo) => cambiar({ activo })} label="Regla activa" />
        <p role="status" className={cn('text-[13px]', problema ? 'text-danger' : 'text-fg-muted')}>{problema || (prueba ? textoSimulacion(prueba) : '«Probar» cuenta cuántas alertas habría dado, sin enviar ninguna.')}</p>
      </div>
    </Modal>
  );
}

/** Reglas de alertas: qué movimiento avisa, a quién y de qué clase. */
export function ReglasPanel({ catalogo }) {
  const { data, error, reload } = useResource(negociacionesApi.reglas);
  const [guardadas, setGuardadas] = useState(null);
  const [abierta, setAbierta] = useState(null);
  const reglas = guardadas || data;
  if (error) return <ErrorCarga titulo="No se pudieron cargar las reglas." error={error} onRetry={reload} />;
  if (!reglas) return <Cargando label="Cargando las reglas" />;

  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-[13px] text-fg-muted">Cada regla crea alertas en la campana de arriba. A nadie se le avisa lo que hizo él mismo, y lo que llega de Bitrix24 no avisa.</p>
        <Button size="sm" className="h-9" onClick={() => setAbierta('nueva')}><Plus className="h-4 w-4" aria-hidden="true" /> Regla nueva</Button>
      </div>
      {reglas.length === 0 && <EmptyState icon={BellRing} title="Todavía no hay reglas">Crea la primera para que un movimiento avise a quien corresponde.</EmptyState>}
      <ul className="flex flex-col gap-2">
        {reglas.map(regla => (
          <li key={regla.id}>
            <button type="button" onClick={() => setAbierta(regla)} className="card flex w-full items-center gap-3 px-4 py-3 text-left shadow-card transition-colors hover:border-fg/25">
              <span className="min-w-0 flex-1">
                <span className={cn('block text-[14px] font-semibold', regla.activo ? 'text-fg' : 'text-fg-subtle')}>{regla.nombre}</span>
                <span className="mt-0.5 block text-[12.5px] text-fg-muted">{describirRegla(regla, catalogo)}</span>
              </span>
              <ToneBadge tone={!regla.activo ? 'neutral' : regla.clase === 'HACER' ? 'warning' : 'success'}>{regla.activo ? CLASES[regla.clase].label : 'Apagada'}</ToneBadge>
            </button>
          </li>
        ))}
      </ul>
      {abierta && <ReglaModal regla={abierta === 'nueva' ? null : abierta} catalogo={catalogo} onClose={() => setAbierta(null)} onGuardada={setGuardadas} />}
    </div>
  );
}

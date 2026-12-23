import { useCallback, useState } from 'react';
import { ArrowRight, Ban, CalendarCheck, FilePenLine, FileText, MessageSquareText, PlusCircle, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Dropdown } from '../../calibration/components/Dropdown';
import { BlockTitle, CancelButton, DangerButton, FieldLabel, Modal, ModalColumns, ModalSection, PrimaryButton } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fechaHora } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { cuerpoDeFormulario, formularioDeFicha, hayCambios, nombreEmpresa, opcionesEtapas, textoDias } from '../domain/negociaciones';
import { DetalleBitrix } from './DetalleBitrix';
import { FormularioFicha } from './FormularioFicha';
import { ServiciosFicha } from './ServiciosFicha';
import { PuntoEtapa } from './comunes';

const ICONO_MOVIMIENTO = { CREACION: PlusCircle, ETAPA: ArrowRight, EDICION: FilePenLine, NOTA: MessageSquareText, ANULACION: Ban, COTIZACION: FileText, ORDEN: CalendarCheck };

const valorCambio = (valor) => (valor === null || valor === '' ? 'vacío' : valor === true ? 'sí' : valor === false ? 'no' : String(valor));

function Movimiento({ movimiento }) {
  const Icono = ICONO_MOVIMIENTO[movimiento.tipo] || FilePenLine;
  // El responsable se guarda por su número: el texto del cambio ya lo nombra.
  const cambios = movimiento.cambios.filter(cambio => cambio.campo !== 'responsableId');
  return (
    <li className="flex gap-3">
      <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-full bg-surface text-fg-muted shadow-xs ring-1 ring-line"><Icono className="h-3.5 w-3.5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-line break-words text-[13px] text-fg">{movimiento.detalle}</p>
        {cambios.length > 0 && (
          <ul className="mt-1 flex flex-col gap-0.5">
            {cambios.map(cambio => (
              <li key={cambio.campo} className="break-words text-[12px] text-fg-muted">{cambio.nombre}: {valorCambio(cambio.antes)} → <span className="text-fg">{valorCambio(cambio.despues)}</span></li>
            ))}
          </ul>
        )}
        <p className="mt-0.5 text-[11.5px] text-fg-subtle">{movimiento.usuario} · {fechaHora(movimiento.fecha)}</p>
      </div>
    </li>
  );
}

const aFormulario = (ficha) => ({ ...formularioDeFicha(ficha), responsableNombre: ficha.responsableNombre });

function Contenido({ ficha, catalogo, faltan, onFicha, onFaltan, onClose }) {
  const [inicial, setInicial] = useState(() => aFormulario(ficha));
  const [form, setForm] = useState(inicial);
  const [nota, setNota] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [anulando, setAnulando] = useState(false);
  const [motivo, setMotivo] = useState('');
  const anulada = Boolean(ficha.anuladaEn);
  const cambiado = hayCambios(inicial, form);

  /** La ficha guardada pasa a ser la base del formulario. */
  const recibir = (nueva) => {
    const datos = aFormulario(nueva);
    setInicial(datos);
    setForm(datos);
    onFicha(nueva);
  };

  // Una nota no cambia los datos: conserva lo que se estaba escribiendo.
  const hacer = async (accion, { mensaje, conservar = false } = {}) => {
    setOcupado(true);
    try {
      const nueva = await accion();
      onFaltan([]);
      if (conservar) onFicha(nueva);
      else recibir(nueva);
      if (mensaje) toast.success(mensaje);
      return true;
    } catch (error) {
      onFaltan((error.data?.faltan || []).map(item => item.campo));
      toast.error(error.message);
      return false;
    } finally {
      setOcupado(false);
    }
  };

  const { responsableNombre: _, ...editable } = form;
  const guardar = () => hacer(() => negociacionesApi.editar(ficha.id, { ...cuerpoDeFormulario(editable), version: ficha.version }), { mensaje: 'Cambios guardados.' });
  const mover = async (etapaId) => {
    if (etapaId === ficha.etapaId) return;
    setOcupado(true);
    try {
      // Lo escrito sin guardar va primero: así cuenta para lo que pide la etapa.
      const base = cambiado ? await negociacionesApi.editar(ficha.id, { ...cuerpoDeFormulario(editable), version: ficha.version }) : ficha;
      if (cambiado) recibir(base);
      const nueva = await negociacionesApi.mover(ficha.id, { version: base.version, etapaId });
      onFaltan([]);
      recibir(nueva);
      if (nueva.avisos.length) toast.warning(`Pasó a «${nueva.etapa.nombre}». Conviene completar: ${nueva.avisos.join(', ').toLowerCase()}.`);
      else toast.success(`Pasó a «${nueva.etapa.nombre}».`);
    } catch (error) {
      onFaltan((error.data?.faltan || []).map(item => item.campo));
      toast.error(error.message);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Modal
      title={ficha.titulo}
      subtitle={`#${ficha.id}${nombreEmpresa(ficha) ? ` · ${nombreEmpresa(ficha)}` : ''}${ficha.bitrixId ? ` · Bitrix24 ${ficha.bitrixId}` : ''}`}
      size="xl"
      busy={ocupado}
      onClose={onClose}
      footer={(close) => (
        <>
          {!anulada && !anulando && <DangerButton onClick={() => setAnulando(true)} disabled={ocupado}><Ban className="h-4 w-4" aria-hidden="true" /> Anular</DangerButton>}
          <span className="ml-auto" />
          <CancelButton onClick={close} disabled={ocupado}>Cerrar</CancelButton>
          {!anulada && <PrimaryButton onClick={guardar} busy={ocupado} disabled={!cambiado || form.titulo.trim().length < 3}>Guardar cambios</PrimaryButton>}
        </>
      )}
    >
      {anulada && (
        <p className="border-b border-line bg-danger/5 px-5 py-3 text-[13px] text-fg sm:px-6">
          <span className="font-semibold text-danger">Anulada</span> el {fechaHora(ficha.anuladaEn)}. {ficha.anuladaMotivo}
        </p>
      )}
      {anulando && (
        <div className="flex flex-col gap-2 border-b border-line bg-danger/5 px-5 py-4 sm:px-6">
          <FieldLabel htmlFor="neg-motivo-anulacion">Motivo de la anulación</FieldLabel>
          <p className="text-[12.5px] text-fg-muted">Sale del tablero y ya no se modifica. Su historial se conserva. Si el cliente no compró, muévela a una etapa perdida.</p>
          <div className="flex flex-wrap gap-2">
            <input id="neg-motivo-anulacion" value={motivo} onChange={(event) => setMotivo(event.target.value)} maxLength={300} placeholder="Ej.: se registró dos veces" className="field h-10 min-w-0 flex-1" />
            <CancelButton onClick={() => setAnulando(false)} disabled={ocupado} />
            <button type="button" disabled={ocupado || motivo.trim().length < 10}
              onClick={async () => { if (await hacer(() => negociacionesApi.anular(ficha.id, { version: ficha.version, motivo }), { mensaje: 'Negociación anulada.' })) setAnulando(false); }}
              className="h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50">Anular</button>
          </div>
        </div>
      )}
      <ModalColumns>
        <ModalSection title="Datos">
          <FormularioFicha form={form} onChange={(cambios) => setForm(actual => ({ ...actual, ...cambios }))} personal={catalogo.personal} faltan={faltan} disabled={ocupado || anulada} conMotivo={ficha.etapa.resultado === 'PERDIDA'} />
        </ModalSection>
        <ModalSection title="Etapa" aside>
          <div className="flex flex-col gap-6">
            <div>
              <p className="flex items-center gap-2 text-[14px] font-semibold text-fg"><PuntoEtapa color={ficha.etapa.color} /> {ficha.etapa.nombre}</p>
              <p className="mt-0.5 text-[12.5px] text-fg-muted">
                {ficha.embudoNombre} · {ficha.diasAproximados ? 'último cambio en Bitrix24' : 'aquí desde'} {ficha.dias ? `hace ${textoDias(ficha.dias)}` : 'hoy'}
              </p>
              {ficha.etapa.ayuda && <p className="mt-2 text-[13px] leading-relaxed text-fg-muted">{ficha.etapa.ayuda}</p>}
              {ficha.faltan.length > 0 && !anulada && (
                <p className="mt-2 flex gap-2 text-[12.5px] text-fg"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 flex-none text-warning" aria-hidden="true" /> Falta: {ficha.faltan.join(', ').toLowerCase()}.</p>
              )}
              {!anulada && (
                <div className="mt-3">
                  <FieldLabel>Mover a</FieldLabel>
                  <Dropdown ariaLabel="Mover a otra etapa" value={ficha.etapaId} onChange={mover} disabled={ocupado} options={opcionesEtapas(catalogo.embudos)} maxHeight={360} />
                </div>
              )}
            </div>
            <ServiciosFicha ficha={ficha} bloqueada={anulada} />
            {!anulada && (
              <div>
                <FieldLabel htmlFor="neg-nota">Agregar una nota</FieldLabel>
                <textarea id="neg-nota" value={nota} onChange={(event) => setNota(event.target.value)} maxLength={2000} rows={2} placeholder="Llamada, visita, acuerdo…" className="field min-h-[64px] py-2.5" />
                <button type="button" disabled={ocupado || !nota.trim()}
                  onClick={async () => { if (await hacer(() => negociacionesApi.agregarNota(ficha.id, nota), { conservar: true })) setNota(''); }}
                  className="mt-2 h-9 rounded-xl border border-line-strong bg-surface px-3 text-[13px] font-semibold text-fg shadow-xs hover:bg-surface-2 disabled:opacity-50">Guardar nota</button>
              </div>
            )}
            <div>
              <BlockTitle>Historial</BlockTitle>
              <ol className="flex flex-col gap-4">{ficha.movimientos.map(movimiento => <Movimiento key={movimiento.id} movimiento={movimiento} />)}</ol>
            </div>
          </div>
        </ModalSection>
      </ModalColumns>
      {(ficha.bitrixId || ficha.bitrixProspectoId) && <DetalleBitrix ficha={ficha} />}
    </Modal>
  );
}

/**
 * Ficha de una negociación: datos, etapa, notas e historial. `faltan` llega
 * con los campos que pidió una etapa al soltar la tarjeta en el tablero.
 */
export function FichaModal({ id, catalogo, faltan: faltanInicial = [], onClose, onCambio }) {
  const load = useCallback(() => negociacionesApi.ficha(id), [id]);
  const { data, error, reload } = useResource(load);
  const [guardada, setGuardada] = useState(null);
  const [faltan, setFaltan] = useState(faltanInicial);
  const ficha = guardada || data;

  if (!ficha) {
    return (
      <Modal title={`Negociación #${id}`} size="xl" onClose={onClose}>
        <div className="p-6">{error ? <ErrorCarga titulo="No se pudo abrir la negociación." error={error} onRetry={reload} /> : <Cargando label="Cargando la negociación" filas={6} />}</div>
      </Modal>
    );
  }
  return (
    <Contenido ficha={ficha} catalogo={catalogo} faltan={faltan} onFaltan={setFaltan} onClose={onClose}
      onFicha={(nueva) => { setGuardada(nueva); onCambio(); }} />
  );
}

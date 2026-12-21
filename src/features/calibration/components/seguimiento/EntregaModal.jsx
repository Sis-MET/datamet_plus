import { useId, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '../../../../shared/utils/cn';
import { calibrationApi } from '../../api/calibration';
import { formatDate, toISODate } from '../../domain/format';
import { MEDIOS_ENTREGA, TEXTOS_CALIBRACION, textoMedio } from '../../domain/seguimiento';
import {
  CancelButton, FieldLabel, Modal, ModalSection, PrimaryButton, Segmented,
} from '../primitives';

const DESTINO = {
  CORREO: { label: 'Correo del cliente', placeholder: () => 'nombre@cliente.com', type: 'email' },
  IMPRESO: { label: 'Recibió', placeholder: uno => `Nombre de quien recibió el ${uno}`, type: 'text' },
  OTRO: { label: 'Destino', placeholder: () => 'A quién o dónde se entregó', type: 'text' },
};

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);

/**
 * Registro de la entrega al cliente de uno o varios certificados emitidos
 * (por ejemplo, los de un SECA enviados juntos). Si alguno ya tenía la
 * entrega registrada, se corrige y pide el motivo. Queda en el historial
 * de cada registro.
 *
 * `certificados`: [{ codigo, titulo, detalle, numero, firmaFecha, entrega }].
 * Soporte técnico lo usa para sus informes con `textos` y `registrar`, que
 * recibe { codigos, fecha, medio, destino, observaciones, motivo }.
 */
export function EntregaModal({ titulo, certificados, onClose, onDone, textos = TEXTOS_CALIBRACION, registrar: enviar = calibrationApi.registrarEntrega }) {
  const baseId = useId();
  const hoy = toISODate(new Date());
  const [elegidos, setElegidos] = useState(() => new Set(certificados.map(c => c.codigo)));
  const [fecha, setFecha] = useState(hoy);
  const [medio, setMedio] = useState('CORREO');
  const [destino, setDestino] = useState('');
  const [observaciones, setObservaciones] = useState('');
  const [motivo, setMotivo] = useState('');
  const [intentado, setIntentado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const seleccion = certificados.filter(c => elegidos.has(c.codigo));
  const corrige = seleccion.filter(c => c.entrega);
  const firmaMasReciente = seleccion.map(c => c.firmaFecha).filter(Boolean).sort().at(-1) || null;
  let problemaFecha = null;
  if (!fecha) problemaFecha = 'Indica la fecha de la entrega.';
  else if (fecha > hoy) problemaFecha = 'La fecha no puede ser posterior a hoy.';
  else if (firmaMasReciente && fecha < firmaMasReciente) problemaFecha = `Es anterior a ${textos.evento} del ${textos.uno} (${formatDate(firmaMasReciente)}).`;
  const faltas = {
    seleccion: seleccion.length ? null : `Elige al menos un ${textos.uno}.`,
    fecha: problemaFecha,
    observaciones: medio === 'OTRO' && observaciones.trim().length < 3 ? 'Describe cómo se entregó.' : null,
    motivo: corrige.length && motivo.trim().length < 3 ? 'Escribe por qué se corrige la entrega.' : null,
  };
  const ver = (campo) => (intentado ? faltas[campo] : null);
  const destinoMeta = DESTINO[medio];

  const alternar = (codigo) => setElegidos((actuales) => {
    const siguiente = new Set(actuales);
    if (siguiente.has(codigo)) siguiente.delete(codigo);
    else siguiente.add(codigo);
    return siguiente;
  });
  const todos = seleccion.length === certificados.length;

  const registrar = async (close) => {
    setIntentado(true);
    if (Object.values(faltas).some(Boolean)) return;
    setBusy(true);
    setError(null);
    try {
      await enviar({
        codigos: seleccion.map(c => c.codigo),
        fecha,
        medio,
        destino: destino.trim() || null,
        observaciones: observaciones.trim() || null,
        motivo: motivo.trim() || null,
      });
      toast.success(seleccion.length === 1 ? 'Entrega registrada' : `Entrega registrada: ${plural(seleccion.length, textos.uno, textos.varios)}`);
      onDone?.();
      close();
    } catch (failure) {
      setError(failure.message || 'No se pudo registrar la entrega.');
      setBusy(false);
    }
  };

  return (
    <Modal
      size="md"
      title="Registrar entrega al cliente"
      subtitle={titulo}
      onClose={onClose}
      busy={busy}
      footer={(close) => (
        <>
          <CancelButton onClick={close} disabled={busy} />
          <div className="ml-auto">
            <PrimaryButton onClick={() => registrar(close)} busy={busy} busyLabel="Registrando">
              {seleccion.length > 1 ? `Registrar ${seleccion.length} entregas` : 'Registrar entrega'}
            </PrimaryButton>
          </div>
        </>
      )}
    >
      <ModalSection
        title={mayuscula(certificados.length === 1 ? textos.uno : textos.varios)}
        description={certificados.length > 1 ? 'Los que se entregaron juntos, el mismo día y por el mismo medio.' : undefined}
        action={certificados.length > 1 && (
          <button
            type="button"
            onClick={() => setElegidos(todos ? new Set() : new Set(certificados.map(c => c.codigo)))}
            className="text-[12.5px] font-medium text-fg-muted underline decoration-fg/30 underline-offset-4 hover:text-fg"
          >
            {todos ? 'Quitar todos' : 'Elegir todos'}
          </button>
        )}
      >
        <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line">
          {certificados.map((certificado) => {
            const marcado = elegidos.has(certificado.codigo);
            const contenido = (
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-mono text-[13px] font-semibold text-fg">{certificado.numero ? `N.º ${certificado.numero}` : 'Sin número'}</span>
                  <span className="text-[12.5px] text-fg-muted">{certificado.titulo}</span>
                </span>
                <span className="block text-[12px] text-fg-subtle">
                  {[certificado.detalle, certificado.firmaFecha && `${textos.hecho} el ${formatDate(certificado.firmaFecha)}`].filter(Boolean).join(' · ')}
                </span>
                {certificado.entrega && (
                  <span className="mt-0.5 flex items-center gap-1 text-[12px] font-medium text-warning">
                    <AlertTriangle className="h-3 w-3 flex-none" aria-hidden="true" />
                    Ya entregado el {formatDate(certificado.entrega.fecha)} ({textoMedio(certificado.entrega.medio).toLowerCase()}): se corregirá
                  </span>
                )}
              </span>
            );
            if (certificados.length === 1) {
              return <li key={certificado.codigo} className="flex gap-3 px-3.5 py-2.5">{contenido}</li>;
            }
            return (
              <li key={certificado.codigo}>
                <label className={cn('flex cursor-pointer items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-fg/[0.025]', !marcado && 'opacity-60')}>
                  <input
                    type="checkbox"
                    className="cal-checkbox mt-0.5"
                    checked={marcado}
                    onChange={() => alternar(certificado.codigo)}
                    disabled={busy}
                  />
                  {contenido}
                </label>
              </li>
            );
          })}
        </ul>
        {ver('seleccion') && <p className="field-error" role="alert">{ver('seleccion')}</p>}
      </ModalSection>

      <ModalSection title="Entrega" description={`Queda en el historial de cada ${textos.historial}, con tu nombre.`}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]">
          <div>
            <FieldLabel htmlFor={`${baseId}-fecha`}>Fecha</FieldLabel>
            <input
              id={`${baseId}-fecha`}
              type="date"
              value={fecha}
              max={hoy}
              min={firmaMasReciente || undefined}
              onChange={(event) => setFecha(event.target.value)}
              disabled={busy}
              aria-invalid={ver('fecha') ? true : undefined}
              className={cn('field h-10 tabular-nums', ver('fecha') && 'field-invalid')}
            />
            {ver('fecha') && <p className="field-error">{ver('fecha')}</p>}
          </div>
          <div>
            <span className="field-label" id={`${baseId}-medio`}>Medio</span>
            <Segmented
              label="Medio de entrega"
              value={medio}
              onChange={setMedio}
              options={MEDIOS_ENTREGA.map(m => ({ value: m.value, label: m.label }))}
              disabled={busy}
              className="cal-segmented-fill"
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor={`${baseId}-destino`} hint="(opcional)">{destinoMeta.label}</FieldLabel>
            <input
              id={`${baseId}-destino`}
              type={destinoMeta.type}
              value={destino}
              maxLength={200}
              onChange={(event) => setDestino(event.target.value)}
              placeholder={destinoMeta.placeholder(textos.uno)}
              disabled={busy}
              className="field h-10"
            />
          </div>
          <div className="sm:col-span-2">
            <FieldLabel htmlFor={`${baseId}-obs`} hint={medio === 'OTRO' ? undefined : '(opcional)'}>Observaciones</FieldLabel>
            <textarea
              id={`${baseId}-obs`}
              value={observaciones}
              maxLength={300}
              onChange={(event) => setObservaciones(event.target.value)}
              placeholder={medio === 'OTRO' ? 'Cómo se entregó (por ejemplo, por WhatsApp o en una memoria USB)' : undefined}
              disabled={busy}
              aria-invalid={ver('observaciones') ? true : undefined}
              className={cn('field min-h-[72px] resize-y py-2.5 leading-relaxed', ver('observaciones') && 'field-invalid')}
            />
            {ver('observaciones') && <p className="field-error">{ver('observaciones')}</p>}
          </div>
          {corrige.length > 0 && (
            <div className="sm:col-span-2">
              <FieldLabel htmlFor={`${baseId}-motivo`}>Motivo de la corrección</FieldLabel>
              <textarea
                id={`${baseId}-motivo`}
                value={motivo}
                maxLength={300}
                onChange={(event) => setMotivo(event.target.value)}
                placeholder={`${plural(corrige.length, `${textos.uno} ya tenía`, `${textos.varios} ya tenían`)} la entrega registrada`}
                disabled={busy}
                aria-invalid={ver('motivo') ? true : undefined}
                className={cn('field min-h-[72px] resize-y py-2.5 leading-relaxed', ver('motivo') && 'field-invalid')}
              />
              {ver('motivo') && <p className="field-error">{ver('motivo')}</p>}
            </div>
          )}
        </div>
        {error && <p className="field-error" role="alert">{error}</p>}
      </ModalSection>
    </Modal>
  );
}

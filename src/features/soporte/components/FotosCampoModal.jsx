import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { CancelButton, EmptyState, Modal, PrimaryButton } from '../../calibration/components/primitives';
import { eleccionInicial, etiquetasFotosCampo } from '../domain/fotosCampo';
import { MAX_FOTOS } from '../domain/informe';

/**
 * Elegir fotos de campo (las que tomó el técnico en ServiceMET) para el
 * informe, con su descripción. Marcadas de entrada las que caben.
 */
export function FotosCampoModal({ plantilla, libres, cargar, onAgregar, onClose }) {
  const etiquetas = useMemo(() => etiquetasFotosCampo(plantilla), [plantilla]);
  const [fotos, setFotos] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let vigente = true;
    cargar()
      .then(respuesta => { if (vigente) setFotos(eleccionInicial(respuesta.fotos || [], libres, etiquetas)); })
      .catch(failure => { if (vigente) setError(failure.message); });
    return () => { vigente = false; };
  }, [cargar, libres, etiquetas]);

  const elegidas = (fotos || []).filter(foto => foto.elegida);
  const cambiar = (uuid, cambio) => setFotos(actuales => actuales.map(foto => (foto.uuid === uuid ? { ...foto, ...cambio } : foto)));
  const alternar = (foto) => {
    if (!foto.elegida && elegidas.length >= libres) return;
    cambiar(foto.uuid, { elegida: !foto.elegida });
  };

  const agregar = async (close) => {
    setBusy(true);
    setError(null);
    try {
      await onAgregar(elegidas.map(foto => ({ uuid: foto.uuid, descripcion: foto.descripcion.trim() || null })));
      close();
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
    }
  };

  return (
    <Modal
      size="lg"
      title="Fotos de campo"
      subtitle={`Las que tomó el técnico en ServiceMET · quedan ${libres} de ${MAX_FOTOS} lugares en el informe`}
      onClose={onClose}
      busy={busy}
      footer={(close) => (
        <>
          <CancelButton onClick={close} disabled={busy} />
          <div className="ml-auto">
            <PrimaryButton onClick={() => agregar(close)} busy={busy} busyLabel="Agregando" disabled={elegidas.length === 0}>
              {elegidas.length === 1 ? 'Agregar 1 foto' : `Agregar ${elegidas.length} fotos`}
            </PrimaryButton>
          </div>
        </>
      )}
    >
      <div className="space-y-4 px-5 py-5 sm:px-6">
        {fotos === null && !error && (
          <p className="flex items-center gap-2 text-sm text-fg-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando las fotos de campo…
          </p>
        )}
        {fotos?.length === 0 && (
          <EmptyState title="Sin fotos de campo por agregar">Todas las fotos que envió ServiceMET ya están en el informe o se quitaron.</EmptyState>
        )}
        {fotos?.length > 0 && (
          <>
            <p className="text-[13px] leading-relaxed text-fg-muted">
              Cada foto entra una sola vez y queda citada junto a su parámetro de la inspección.
              Puede cambiar la descripción, que sale bajo la foto.
            </p>
            <ul className="grid gap-3 sm:grid-cols-2">
              {fotos.map(foto => {
                const bloqueada = !foto.elegida && elegidas.length >= libres;
                return (
                  <li
                    key={foto.uuid}
                    className={cn(
                      'flex flex-col gap-2 rounded-2xl border bg-surface p-3 shadow-xs transition-colors',
                      foto.elegida ? 'border-fg/40' : 'border-line',
                      bloqueada && 'opacity-60',
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => alternar(foto)}
                      disabled={bloqueada || busy}
                      aria-pressed={foto.elegida}
                      aria-label={`${foto.elegida ? 'No agregar' : 'Agregar'} la foto ${foto.descripcion}`}
                      className="relative block overflow-hidden rounded-xl border border-line bg-surface-2 disabled:cursor-not-allowed"
                    >
                      <img src={foto.url} alt="" className="aspect-[4/3] w-full object-contain" />
                      <span
                        className={cn(
                          'absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2',
                          foto.elegida ? 'border-brand bg-brand text-brand-fg' : 'border-white/90 bg-black/25',
                        )}
                        aria-hidden="true"
                      >
                        {foto.elegida && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                    <input
                      value={foto.descripcion}
                      onChange={event => cambiar(foto.uuid, { descripcion: event.target.value })}
                      maxLength={300}
                      disabled={busy}
                      aria-label="Descripción de la foto"
                      className="field h-9 text-[13px]"
                    />
                  </li>
                );
              })}
            </ul>
            {libres < fotos.length && (
              <p className="text-xs text-fg-subtle">
                El informe admite {MAX_FOTOS} fotos: elija hasta {libres}. Para agregar más, quite alguna del informe.
              </p>
            )}
          </>
        )}
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
    </Modal>
  );
}

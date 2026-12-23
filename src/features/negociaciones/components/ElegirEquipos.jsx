import { useCallback, useMemo, useState } from 'react';
import { CancelButton, Modal, PrimaryButton } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';

const limpio = (texto) => String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Elige balanzas de DataMET de una planta o de todo el cliente. Solo se leen: aquí no se crean ni se editan equipos. */
export function ElegirEquipos({ cliente, planta, elegidos, titulo = 'Elegir balanzas', onClose, onElegir }) {
  const [codigo, setCodigo] = useState(planta || cliente);
  const load = useCallback(() => negociacionesApi.equipos(codigo), [codigo]);
  const { data, error, loading, reload } = useResource(load);
  const [q, setQ] = useState('');
  const [marcados, setMarcados] = useState(() => new Map(elegidos.map(item => [item.codMetrica, item])));
  const visibles = useMemo(() => {
    const palabras = limpio(q).split(/\s+/).filter(Boolean);
    return (data || []).filter(item => palabras.every(palabra => limpio(`${item.codMetrica} ${item.descripcion} ${item.detalle}`).includes(palabra)));
  }, [data, q]);
  const marcar = (items, si) => setMarcados(actual => {
    const nuevo = new Map(actual);
    for (const item of items) if (si) nuevo.set(item.codMetrica, { codMetrica: item.codMetrica, descripcion: [item.descripcion, item.detalle].filter(Boolean).join(' · ').slice(0, 300) }); else nuevo.delete(item.codMetrica);
    return nuevo;
  });
  const todos = visibles.length > 0 && visibles.every(item => marcados.has(item.codMetrica));

  return (
    <Modal title={titulo} subtitle={`Equipos registrados en DataMET · ${codigo}`} size="md" onClose={onClose}
      footer={(close) => (<><span className="text-[13px] text-fg-muted">{marcados.size} {marcados.size === 1 ? 'elegida' : 'elegidas'}</span><span className="ml-auto" /><CancelButton onClick={close} /><PrimaryButton onClick={() => { onElegir([...marcados.values()]); close(); }}>Usar estas</PrimaryButton></>)}>
      <div className="flex flex-col gap-3 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <input value={q} onChange={(event) => setQ(event.target.value)} data-autofocus placeholder="Código, marca, serie, ubicación…" aria-label="Buscar balanzas" className="field h-10 min-w-0 flex-1" />
          {planta && cliente && <button type="button" onClick={() => setCodigo(codigo === planta ? cliente : planta)} className="h-10 rounded-xl px-3 text-[13px] font-semibold text-fg-muted hover:bg-fg/[0.06] hover:text-fg">{codigo === planta ? 'Ver todo el cliente' : 'Solo la planta'}</button>}
        </div>
        {error && <ErrorCarga titulo="No se pudieron leer los equipos." error={error} onRetry={reload} />}
        {loading && !error && <Cargando label="Cargando equipos" filas={5} />}
        {!loading && data && !visibles.length && <p className="py-6 text-center text-[13px] text-fg-muted">{data.length ? 'Ninguna balanza coincide.' : 'No hay equipos registrados. Cotiza por cantidad: el técnico los registra en planta.'}</p>}
        {!loading && visibles.length > 0 && (
          <>
            <label className="flex items-center gap-2 text-[13px] font-medium text-fg"><input type="checkbox" checked={todos} onChange={(event) => marcar(visibles, event.target.checked)} /> {q ? 'Las que se ven' : 'Todas'} ({visibles.length})</label>
            <ul className="flex flex-col divide-y divide-line">
              {visibles.map(item => (
                <li key={item.codMetrica}>
                  <label className="flex cursor-pointer items-start gap-3 py-2">
                    <input type="checkbox" className="mt-1" checked={marcados.has(item.codMetrica)} onChange={(event) => marcar([item], event.target.checked)} />
                    <span className="min-w-0"><span className="block text-[13px] font-semibold text-fg"><span className="font-mono">{item.codMetrica}</span> {item.descripcion}</span><span className="block text-[12px] text-fg-muted">{item.detalle}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  );
}

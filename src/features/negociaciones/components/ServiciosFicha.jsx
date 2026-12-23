import { useCallback, useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { toast } from 'sonner';
import { navegar, rutaDe } from '../../../shared/navigation/ruta';
import { BlockTitle, ToneBadge } from '../../calibration/components/primitives';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { AREAS, ESTADOS_COTIZACION, ESTADOS_ORDEN, textoFechas } from '../domain/cotizaciones';
import { importe } from '../domain/negociaciones';

const RUTA_AREA = { CAL: 'calibration', ST: 'soporte' };
const FILA = 'flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-surface px-3 py-2 text-left text-[13px] hover:border-fg/25';

/** En la ficha: sus cotizaciones y las órdenes de cada área, con lo que dice el Cronograma. */
export function ServiciosFicha({ ficha, bloqueada }) {
  const load = useCallback(() => Promise.all([negociacionesApi.cotizaciones({ negociacionId: ficha.id }), negociacionesApi.ordenesDe(ficha.id)]).then(([cotizaciones, ordenes]) => ({ cotizaciones: cotizaciones.items, ordenes })), [ficha.id]);
  const { data, error } = useResource(load);
  const [creando, setCreando] = useState(false);
  // Sin las migraciones del cotizador, la ficha funciona igual.
  if (error) return null;
  const cotizar = async () => {
    setCreando(true);
    try {
      const nueva = await negociacionesApi.crearCotizacion(ficha.id);
      navegar(rutaDe('negociaciones', 'cotizaciones', nueva.id), { transicion: 'panel' });
    } catch (err) {
      toast.error(err.message);
      setCreando(false);
    }
  };
  return (
    <div>
      <BlockTitle>Cotizaciones y órdenes</BlockTitle>
      <ul className="flex flex-col gap-2">
        {data?.cotizaciones.map(item => (
          <li key={`c${item.id}`}><button type="button" className={FILA} onClick={() => navegar(rutaDe('negociaciones', 'cotizaciones', item.id), { transicion: 'panel' })}>
            <span className="font-mono font-semibold text-fg">{item.codigo}</span><ToneBadge tone={ESTADOS_COTIZACION[item.estado].tone}>{ESTADOS_COTIZACION[item.estado].label}</ToneBadge><span className="ml-auto tabular-nums text-fg">{importe(item.total, item.moneda)}</span>
          </button></li>
        ))}
        {data?.ordenes.map(orden => (
          <li key={`o${orden.id}`}><button type="button" className={FILA} onClick={() => navegar(rutaDe(RUTA_AREA[orden.area], 'salidas', orden.id), { transicion: 'pagina' })}>
            <span className="font-semibold text-fg">{AREAS[orden.area]}</span>{orden.codigo && <span className="font-mono text-fg-muted">{orden.codigo}</span>}<ToneBadge tone={ESTADOS_ORDEN[orden.estado].tone}>{ESTADOS_ORDEN[orden.estado].label}</ToneBadge>
            {textoFechas(orden.programacion) && <span className="ml-auto text-fg">{textoFechas(orden.programacion)}</span>}
          </button></li>
        ))}
      </ul>
      {!bloqueada && <button type="button" disabled={creando} onClick={cotizar} className="mt-2 flex h-9 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 text-[13px] font-semibold text-fg shadow-xs hover:bg-surface-2 disabled:opacity-50"><FilePlus2 className="h-4 w-4" aria-hidden="true" /> {creando ? 'Creando…' : 'Cotizar'}</button>}
    </div>
  );
}

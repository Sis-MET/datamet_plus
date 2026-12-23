import { useCallback, useState } from 'react';
import { FileText } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { EmptyState, ToneBadge } from '../../calibration/components/primitives';
import { Busqueda, Cargando, ErrorCarga, FilaAbrible, Paginacion } from '../../comercial/components/comunes';
import { fecha } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { ESTADOS_COTIZACION } from '../domain/cotizaciones';
import { importe } from '../domain/negociaciones';
import { CotizacionEditor } from './CotizacionEditor';

const FILTROS = ['', 'BORRADOR', 'REVISION', 'OBSERVADA', 'REVISADA', 'ENVIADA', 'ACEPTADA', 'RECHAZADA'];

function Lista({ onAbrir }) {
  const [filtros, setFiltros] = useState({ q: '', estado: '', page: 1 });
  const load = useCallback(() => negociacionesApi.cotizaciones({ q: filtros.q || undefined, estado: filtros.estado || undefined, page: filtros.page }), [filtros]);
  const { data, error, loading, reload } = useResource(load);
  const buscar = useCallback((q) => setFiltros(actual => ({ ...actual, q, page: 1 })), []);
  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Busqueda value={filtros.q} onChange={buscar} label="Buscar cotizaciones" placeholder="Código, cliente, negociación…" />
        <div role="group" aria-label="Filtrar por estado" className="flex flex-wrap gap-1.5">
          {FILTROS.map(estado => (
            <button key={estado || 'todas'} type="button" aria-pressed={filtros.estado === estado} onClick={() => setFiltros(actual => ({ ...actual, estado, page: 1 }))}
              className={cn('h-8 rounded-full border px-3 text-[12.5px] font-medium', filtros.estado === estado ? 'border-fg/40 bg-fg/[0.08] text-fg' : 'border-line bg-surface text-fg-muted hover:text-fg')}>{estado ? ESTADOS_COTIZACION[estado].label : 'Todas'}</button>
          ))}
        </div>
      </div>
      {error && <ErrorCarga titulo="No se pudieron cargar las cotizaciones." error={error} onRetry={reload} />}
      {!data && !error && <Cargando label="Cargando las cotizaciones" />}
      {data && !data.items.length && <EmptyState icon={FileText} title="No hay cotizaciones">{filtros.q || filtros.estado ? 'Ninguna coincide con el filtro.' : 'Se crean desde la ficha de una negociación, con «Cotizar».'}</EmptyState>}
      {data && data.items.length > 0 && (
        <div className="card overflow-x-auto shadow-card">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead><tr className="border-b border-line text-[12px] text-fg-muted">{['Código', 'Cliente', 'Negociación', 'Estado', 'Total', 'Fecha'].map((titulo, i) => <th key={titulo} scope="col" className={cn('px-4 py-2.5 font-medium', i === 4 && 'text-right')}>{titulo}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">
              {data.items.map(item => (
                <FilaAbrible key={item.id} onOpen={() => onAbrir(item.id)}>
                  <td className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-fg">{item.codigo}</td>
                  <td className="px-4 py-3 text-fg">{item.cliente}</td>
                  <td className="px-4 py-3 text-fg-muted">{item.negociacion}</td>
                  <td className="px-4 py-3"><ToneBadge tone={ESTADOS_COTIZACION[item.estado].tone}>{ESTADOS_COTIZACION[item.estado].label}</ToneBadge></td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-fg">{importe(item.total, item.moneda)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-fg-muted">{fecha(item.enviadaEn || item.creadoEn)}</td>
                </FilaAbrible>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Paginacion total={data.total} page={filtros.page} pageSize={data.pageSize} loading={loading} unidad="cotizaciones" onPage={(page) => setFiltros(actual => ({ ...actual, page }))} />}
    </div>
  );
}

export function CotizacionesPanel({ id, irADetalle }) {
  return id ? <CotizacionEditor key={id} id={id} /> : <Lista onAbrir={(cotizacionId) => irADetalle([cotizacionId])} />;
}

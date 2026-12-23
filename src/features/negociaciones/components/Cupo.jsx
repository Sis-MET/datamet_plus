import { useCallback } from 'react';
import { ToneBadge } from '../../calibration/components/primitives';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { AREAS, CUPO, esFeriado, fechaCorta, nombreDia, textoCupo } from '../domain/cotizaciones';

/** Cupo de las áreas en una fecha: se ve al elegirla, antes de prometerla al cliente. No impide elegirla. */
export function CupoFecha({ fecha, areas }) {
  const clave = areas.join();
  const load = useCallback(() => (fecha && clave ? Promise.all(clave.split(',').map(area => negociacionesApi.disponibilidad({ area, desde: fecha, hasta: fecha }))) : Promise.resolve([])), [fecha, clave]);
  const { data, error, loading } = useResource(load);
  if (!fecha || !areas.length || error) return null;
  return (
    <ul aria-live="polite" className="mt-1.5 flex flex-col gap-1">
      {loading && !data?.length && <li className="text-[12px] text-fg-subtle">Consultando la agenda…</li>}
      {!loading && data.map(({ area, dias: [dia] }) => <li key={area} className="flex flex-wrap items-center gap-2 text-[12px] text-fg-muted"><ToneBadge tone={CUPO[dia.situacion].tone}>{AREAS[area]}: {CUPO[dia.situacion].label.toLowerCase()}</ToneBadge> {esFeriado(dia.fecha) ? 'es feriado; ' : ''}{textoCupo(dia)}</li>)}
    </ul>
  );
}

/** Cupo de un área día por día, al programar una salida. */
export function CupoDias({ area, desde, hasta, sinOrden }) {
  const load = useCallback(() => (desde && hasta && hasta >= desde ? negociacionesApi.disponibilidad({ area, desde, hasta, sinOrden }) : Promise.resolve(null)), [area, desde, hasta, sinOrden]);
  const { data } = useResource(load);
  if (!data) return null;
  return (
    <ul aria-label="Cupo por día" className="flex flex-wrap gap-1.5">
      {data.dias.map(dia => <li key={dia.fecha} title={dia.libres.length ? `Libres: ${dia.libres.map(persona => persona.nombre).join(', ')}` : 'Nadie libre'} className="rounded-lg border border-line px-2 py-1 text-[12px] text-fg-muted"><span className="font-semibold text-fg">{nombreDia(dia.fecha)} {fechaCorta(dia.fecha)}</span> {esFeriado(dia.fecha) && <span className="font-semibold text-warning">feriado </span>}{dia.ocupados}/{dia.total} <span className={{ LIBRE: 'text-success', CUPO: 'text-warning', LLENO: 'text-danger' }[dia.situacion]}>{CUPO[dia.situacion].label.toLowerCase()}</span></li>)}
    </ul>
  );
}

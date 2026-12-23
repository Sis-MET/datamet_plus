import { cn } from '../../../shared/utils/cn';
import { INCLUYE } from '../domain/negociaciones';

/** Punto con el color de la etapa; el nombre va siempre al lado. */
export function PuntoEtapa({ color }) {
  return <span className="neg-punto" style={{ '--etapa': color }} aria-hidden="true" />;
}

export function Incluye({ ficha, className }) {
  const partes = INCLUYE.filter(item => ficha[item.clave]);
  if (!partes.length) return null;
  return (
    <span className={cn('flex flex-none gap-1', className)}>
      {partes.map(item => (
        <span key={item.clave} title={item.nombre} className="rounded-md bg-surface-2 px-1.5 py-px text-[10.5px] font-semibold text-fg-muted">{item.corto}</span>
      ))}
    </span>
  );
}

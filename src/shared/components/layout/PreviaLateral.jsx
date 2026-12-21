import { memo } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { cn } from '../../utils/cn';

/** Botón para ocultar o mostrar la vista previa lateral (solo en pantallas anchas). */
export function BotonPreviaLateral({ abierta, onAlternar, controla, documento = 'el documento' }) {
  return (
    <button
      type="button"
      onClick={onAlternar}
      aria-expanded={abierta}
      aria-controls={abierta ? controla : undefined}
      title={abierta ? 'Ocultar la vista previa para ganar espacio' : `Ver ${documento} al lado de los datos`}
      className="hidden h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-[13px] font-semibold text-fg shadow-xs transition-colors hover:bg-surface-2 xl:inline-flex"
    >
      {abierta
        ? <PanelRightClose className="h-4 w-4 text-fg-muted" aria-hidden="true" />
        : <PanelRightOpen className="h-4 w-4 text-fg-muted" aria-hidden="true" />}
      {abierta ? 'Ocultar vista previa' : 'Mostrar vista previa'}
    </button>
  );
}

/**
 * La columna de la vista previa (ver usePreviaLateral): se desvanece al
 * cerrarse y, mientras se mueve, el contenido conserva su ancho. Lo de adentro
 * queda pegado arriba al bajar; `className` arma su interior.
 */
export function ColumnaPreviaLateral({ id, etiqueta, abierta, anchoFijo, className, children }) {
  return (
    <aside
      id={id}
      inert={!abierta}
      aria-label={etiqueta}
      className={cn(
        // overflow-x-clip (no hidden): recorta sin crear un contenedor con
        // scroll, así lo de adentro sigue pegado al bajar.
        'hidden min-w-0 overflow-x-clip transition-opacity duration-[420ms] ease-expo motion-reduce:transition-none xl:block',
        abierta ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div
        className={cn('sticky top-[calc(var(--topbar-height)+16px)] max-h-[calc(100dvh-var(--topbar-height)-32px)]', className)}
        style={anchoFijo ? { width: anchoFijo } : undefined}
      >
        {children}
      </div>
    </aside>
  );
}

/**
 * No vuelve a dibujar su contenido mientras `congelado`: dibujar el documento
 * entero es lo más pesado de la página. Al descongelarse se pone al día.
 */
export const Congelable = memo(
  function Congelable({ children }) {
    return children;
  },
  (_, siguiente) => siguiente.congelado,
);

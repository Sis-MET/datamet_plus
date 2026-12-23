import { useRef, useState } from 'react';
import { Bell, Check } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { FloatingDropdown } from '../../../shared/components/ui/FloatingDropdown';
import { navegar } from '../../../shared/navigation/ruta';
import { haceCuanto } from '../../comercial/domain/comercial';
import { negociacionesApi } from '../api/negociaciones';
import { useAlertas } from '../hooks/useAlertas';

function Alerta({ alerta, onAbrir, onResolver }) {
  return (
    <li className={cn('group flex items-start gap-1 rounded-xl hover:bg-fg/[0.05]', !alerta.vista && 'bg-fg/[0.04]')}>
      <button type="button" onClick={() => onAbrir(alerta)} className="min-w-0 flex-1 px-3 py-2 text-left">
        <span className="flex items-center gap-2 text-[13px] font-semibold text-fg">
          {!alerta.vista && <span className="h-2 w-2 flex-none rounded-full bg-danger" aria-hidden="true" />}
          {!alerta.vista && <span className="sr-only">Sin ver: </span>}
          {alerta.titulo}
        </span>
        {alerta.detalle && <span className="mt-0.5 line-clamp-2 text-[12.5px] text-fg-muted">{alerta.detalle}</span>}
        <span className="mt-0.5 block text-[11.5px] text-fg-subtle">{haceCuanto(alerta.creadaEn)}</span>
      </button>
      <button type="button" onClick={() => onResolver(alerta)} aria-label={`Marcar como resuelta: ${alerta.titulo}`} title="Marcar como resuelta"
        className="mr-1 mt-1.5 flex h-8 w-8 flex-none items-center justify-center rounded-lg text-fg-subtle hover:bg-fg/[0.07] hover:text-fg">
        <Check className="h-4 w-4" aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * Campana de la barra superior: lo que hay por hacer y las novedades. Al abrir
 * una alerta se va a su ficha; «por hacer» queda hasta resolverla.
 */
export function CampanaAlertas({ activa }) {
  const botonRef = useRef(null);
  const [abierta, setAbierta] = useState(false);
  const { bandeja, actualizar } = useAlertas(activa);
  if (!activa) return null;

  const { items, sinVer } = bandeja;
  const grupos = [
    { titulo: 'Por hacer', items: items.filter(item => item.clase === 'HACER') },
    { titulo: 'Novedades', items: items.filter(item => item.clase === 'SABER') },
  ].filter(grupo => grupo.items.length);

  const abrir = (alerta) => {
    setAbierta(false);
    if (!alerta.vista) actualizar(negociacionesApi.marcarVista(alerta.id));
    navegar(alerta.enlace, { transicion: 'pagina' });
  };

  return (
    <>
      <button ref={botonRef} type="button" onClick={() => setAbierta(valor => !valor)} aria-haspopup="dialog" aria-expanded={abierta}
        aria-label={sinVer ? `Alertas: ${sinVer} sin ver` : 'Alertas'} title="Alertas"
        className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-fg-muted transition-colors duration-150 hover:bg-fg/[0.06] hover:text-fg">
        <Bell className="h-[18px] w-[18px]" strokeWidth={1.9} aria-hidden="true" />
        {sinVer > 0 && (
          <span aria-hidden="true" className="absolute -right-0.5 -top-0.5 flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-danger px-1 text-[10.5px] font-bold tabular-nums text-surface">
            {sinVer > 99 ? '99+' : sinVer}
          </span>
        )}
      </button>
      <FloatingDropdown open={abierta} anchorRef={botonRef} onClose={() => setAbierta(false)} width={360} maxHeight={480} align="end" ariaLabel="Alertas" className="glass rounded-2xl border">
        <div className="flex max-h-[480px] flex-col overflow-y-auto p-2">
          <div className="flex items-center justify-between gap-3 px-2 pb-1 pt-1">
            <p className="text-[13.5px] font-semibold text-fg">Alertas</p>
            {sinVer > 0 && (
              <button type="button" onClick={() => actualizar(negociacionesApi.marcarVistas())} className="text-[12.5px] font-medium text-fg-muted hover:text-fg hover:underline">Marcar todas como vistas</button>
            )}
          </div>
          {grupos.map(grupo => (
            <section key={grupo.titulo} aria-label={grupo.titulo} className="pt-1">
              <p className="px-2 pb-1 text-[11.5px] font-medium text-fg-subtle">{grupo.titulo}</p>
              <ul className="flex flex-col gap-0.5">
                {grupo.items.map(alerta => <Alerta key={alerta.id} alerta={alerta} onAbrir={abrir} onResolver={(item) => actualizar(negociacionesApi.resolverAlerta(item.id))} />)}
              </ul>
            </section>
          ))}
          {!grupos.length && <p className="px-3 py-6 text-center text-[13px] text-fg-muted">No tienes alertas.</p>}
        </div>
      </FloatingDropdown>
    </>
  );
}

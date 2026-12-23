import { FlaskConical } from 'lucide-react';
import { enPruebas as estaEnPruebas, tienePermiso } from '../../shared/components/layout/navigation';
import { usePestanaRuta } from '../../shared/navigation/ruta';
import { ErrorCarga } from '../comercial/components/comunes';
import { useResource } from '../system/hooks/useResource';
import { negociacionesApi } from './api/negociaciones';
import { CotizacionesPanel } from './components/CotizacionesPanel';
import { EmbudosPanel } from './components/EmbudosPanel';
import { ReglasPanel } from './components/ReglasPanel';
import { TableroPanel } from './components/TableroPanel';
import { TarifasPanel } from './components/TarifasPanel';
import '../calibration/calibration.css';
import './negociaciones.css';

const PESTANAS = ['tablero', 'cotizaciones', 'tarifas', 'embudos', 'alertas'];

/**
 * Negociaciones: el CRM propio de DataMET+ (migración 044). El tablero muestra
 * los embudos con las etapas que cada área definió; «Embudos y etapas» los
 * configura quien tiene el permiso. El servidor vuelve a comprobar todo.
 */
export function NegociacionesPage({ currentUser }) {
  const { pestana: pedida, detalle, irADetalle } = usePestanaRuta('negociaciones', PESTANAS, { clave: 'datamet_negociaciones_tab', predeterminada: 'tablero' });
  const configura = tienePermiso(currentUser, 'negociaciones.configurar');
  const tarifas = tienePermiso(currentUser, 'negociaciones.tarifas');
  const permitida = { tarifas, embudos: configura, alertas: configura }[pedida] ?? true;
  const pestana = permitida ? pedida : 'tablero';
  const { data: catalogo, error, reload } = useResource(negociacionesApi.catalogo);

  return (
    <div className="vt-panel">
      <main className="mx-auto flex w-full max-w-[1760px] flex-col gap-4 px-4 py-5 sm:px-6 lg:px-8">
        {estaEnPruebas('negociaciones', currentUser) && (
          <p className="flex items-center gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-2 text-[13px] text-fg-muted">
            <FlaskConical className="h-4 w-4 flex-none" aria-hidden="true" />
            En pruebas: por ahora solo Sistemas ve Negociaciones. Nada de lo que se haga aquí cambia Bitrix24.
          </p>
        )}
        {error && <ErrorCarga titulo="No se pudieron cargar los embudos." error={error} onRetry={reload} />}
        {pestana === 'tablero' && catalogo && (
          // «detenidas» en la dirección (así llega la alerta) abre el tablero ya filtrado.
          <TableroPanel key={detalle[1] === 'detenidas' ? `detenidas-${detalle[0]}` : 'tablero'} catalogo={catalogo} embudoId={Number(detalle[0]) || null}
            fichaId={Number(detalle[1]) || null} soloDetenidas={detalle[1] === 'detenidas'} irADetalle={irADetalle} />
        )}
        {pestana === 'cotizaciones' && <CotizacionesPanel id={Number(detalle[0]) || null} irADetalle={irADetalle} />}
        {pestana === 'tarifas' && <TarifasPanel />}
        {pestana === 'embudos' && catalogo && <EmbudosPanel camposPedibles={catalogo.camposPedibles} onCambio={reload} />}
        {pestana === 'alertas' && catalogo && <ReglasPanel catalogo={catalogo} />}
      </main>
    </div>
  );
}

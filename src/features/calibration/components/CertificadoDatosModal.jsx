import { useCallback } from 'react';
import { AlertTriangle, ChevronRight, Loader2, Lock } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { useResource } from '../../system/hooks/useResource';
import { calibrationApi } from '../api/calibration';
import { formatDate } from '../domain/format';
import { EXPRESIONES, MAGNITUDES, expresionDe, cambiarExpresion, formatNumber, piezaLabel } from '../domain/patrones';
import { ETAPAS, etapaDe } from '../domain/seguimiento';
import { Modal, ModalColumns, ModalSection, ToneBadge } from './primitives';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const fechaHora = (iso) => (iso ? new Date(iso).toLocaleDateString('es-BO', { dateStyle: 'medium' }) : null);
const conU = (valor, u, unidad) => (valor == null ? null : `${formatNumber(valor)}${u != null ? ` ± ${formatNumber(u)}` : ''} ${unidad}`);

/** Situación del certificado dentro del historial del equipo. */
function Situacion({ certificado }) {
  if (certificado.anulado) return <ToneBadge tone="danger">Anulado</ToneBadge>;
  if (certificado.actual) return <ToneBadge tone="info">Actual</ToneBadge>;
  return <ToneBadge tone="neutral">Anterior</ToneBadge>;
}

function Condiciones({ cabecera }) {
  const partes = [
    conU(cabecera.temperatura, cabecera.temperaturaU, '°C'),
    conU(cabecera.humedad, cabecera.humedadU, '%HR'),
    conU(cabecera.presion, cabecera.presionU, 'hPa'),
  ].filter(Boolean);
  if (!partes.length) return null;
  return (
    <p className="text-[12.5px] text-fg-muted">
      <span className="font-medium text-fg">Condiciones de la calibración:</span>{' '}
      {partes.join(' · ')}
      {cabecera.condicionesK != null && ` (k = ${formatNumber(cabecera.condicionesK)})`}
    </p>
  );
}

function TablaPesas({ valores, clase }) {
  return (
    <div className="cal-table-wrap">
      <table className="cal-table cal-table-static">
        <caption className="sr-only">Valores de las pesas del certificado</caption>
        <thead>
          <tr>
            <th scope="col">Pieza</th>
            <th scope="col" className="text-right">Corrección (mg)</th>
            <th scope="col" className="text-right">U (mg)</th>
            <th scope="col" className="text-right">k</th>
            {clase && <th scope="col">Clase {clase}</th>}
          </tr>
        </thead>
        <tbody>
          {valores.map(valor => (
            <tr key={valor.piezaId}>
              <td className="font-medium">{piezaLabel(valor)}</td>
              <td className="text-right font-mono">{formatNumber(valor.correccionMg)}</td>
              <td className="text-right font-mono">{formatNumber(valor.uMg)}</td>
              <td className="text-right font-mono">{formatNumber(valor.k)}</td>
              {clase && (
                <td>
                  {valor.apta == null
                    ? <span className="text-fg-subtle">—</span>
                    : <ToneBadge tone={valor.apta ? 'success' : 'danger'}>{valor.apta ? 'Cumple' : 'No cumple'}</ToneBadge>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablaPuntos({ puntos }) {
  return (
    <div className="space-y-4">
      {MAGNITUDES.map((magnitud) => {
        const propios = puntos.filter(punto => punto.magnitud === magnitud.id);
        if (!propios.length) return null;
        const expresion = expresionDe(puntos, magnitud.id);
        const etiqueta = EXPRESIONES.find(e => e.value === expresion)?.label || 'Corrección';
        const conTemperatura = propios.some(punto => punto.temperatura != null);
        return (
          <section key={magnitud.id} aria-label={magnitud.label}>
            <h5 className="mb-1.5 text-[12.5px] font-semibold text-fg">{magnitud.label} <span className="font-normal text-fg-muted">({magnitud.unidad})</span></h5>
            <div className="cal-table-wrap">
              <table className="cal-table cal-table-static">
                <thead>
                  <tr>
                    {conTemperatura && <th scope="col" className="text-right">A °C</th>}
                    <th scope="col" className="text-right">Punto</th>
                    <th scope="col" className="text-right">{etiqueta}</th>
                    <th scope="col" className="text-right">U</th>
                    <th scope="col" className="text-right">k</th>
                  </tr>
                </thead>
                <tbody>
                  {propios.map(punto => (
                    <tr key={`${punto.temperatura}-${punto.punto}`}>
                      {conTemperatura && <td className="text-right font-mono">{formatNumber(punto.temperatura)}</td>}
                      <td className="text-right font-mono font-medium">{formatNumber(punto.punto)}</td>
                      <td className="text-right font-mono">{formatNumber(cambiarExpresion(punto.correccion, punto.expresadoComo))}</td>
                      <td className="text-right font-mono">{formatNumber(punto.u)}</td>
                      <td className="text-right font-mono">{formatNumber(punto.k)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Un servicio que usó el certificado: etapa de su certificado y si su cálculo quedó guardado. */
function Uso({ uso, numero, onAbrir }) {
  const etapa = etapaDe(uso);
  const meta = ETAPAS[etapa];
  return (
    <li>
      <button
        type="button"
        onClick={() => onAbrir(uso.codigo)}
        className="flex w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-fg/[0.03] focus-visible:-outline-offset-2"
      >
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-mono text-[12.5px] font-semibold text-fg">RECA {uso.reca || '—'}</span>
            <span className="text-[12px] text-fg-muted">{[uso.seca && `SECA ${uso.seca}`, formatDate(uso.fecha)].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="block truncate text-[12px] text-fg-subtle">{[uso.cliente, uso.instrumento].filter(Boolean).join(' · ')}</span>
          {uso.congelado && (uso.congelado.coincide ? (
            <span className="mt-0.5 flex items-center gap-1 text-[11.5px] text-fg-muted">
              <Lock className="h-3 w-3 flex-none" aria-hidden="true" />
              Cálculo guardado con este certificado{uso.numero ? ` · N.º ${uso.numero}` : ''}
            </span>
          ) : (
            <span className="mt-0.5 flex items-center gap-1 text-[11.5px] font-medium text-warning">
              <AlertTriangle className="h-3 w-3 flex-none" aria-hidden="true" />
              Se aprobó con el certificado {uso.congelado.certificado || 'sin número'}, no con {numero || 'este'}
            </span>
          ))}
        </span>
        <span className={cn('flex flex-none items-center gap-1.5 text-[12px] font-medium', meta.alerta ? 'text-danger' : 'text-fg')}>
          {meta.alerta
            ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            : <span className={cn('cal-swatch', `cal-etapa-${etapa}`)} aria-hidden="true" />}
          {meta.label}
        </span>
        <ChevronRight className="mt-0.5 h-3.5 w-3.5 flex-none text-fg-subtle" aria-hidden="true" />
      </button>
    </li>
  );
}

/**
 * Datos de un certificado del equipo, actual o anterior, como se registraron
 * (solo lectura): número, fechas, valores transcritos de los patrones y los
 * servicios que se calcularon con él. `onAbrirRegistro(codigo)` lleva al
 * registro de un servicio.
 */
export function CertificadoDatosModal({ equipoId, certificadoId, onClose, onAbrirRegistro }) {
  const load = useCallback(() => calibrationApi.datosCertificado(equipoId, certificadoId), [equipoId, certificadoId]);
  const { data, error, loading } = useResource(load);
  const certificado = data?.certificado;
  const patron = data && ['PESAS', 'AMBIENTE'].includes(data.tipo);
  const hayValores = Boolean(data && (data.valores.length || data.puntos.length));

  return (
    <Modal
      size="lg"
      title={certificado ? `Certificado ${certificado.numero || 'sin número'}` : 'Certificado'}
      subtitle={data ? [data.equipo.codigo, data.equipo.instrumento].filter(Boolean).join(' · ') : undefined}
      onClose={onClose}
    >
      {!data && loading && (
        <div className="flex items-center gap-2 px-6 py-10 text-[13px] text-fg-muted" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando los datos del certificado…
        </div>
      )}
      {!data && error && <p className="px-6 py-10 text-[13px] text-danger" role="alert">No se pudieron leer los datos: {error.message}</p>}
      {data && (
        <ModalColumns>
          <ModalSection
            title="Valores del certificado"
            description={patron ? 'Como se transcribieron del certificado original. No se editan desde aquí.' : undefined}
          >
            {patron && (
              <div className="mb-5 flex items-start gap-2.5 rounded-xl border border-line bg-surface-2/60 px-3.5 py-3 text-[12.5px] leading-relaxed text-fg-muted">
                <Lock className="mt-0.5 h-4 w-4 flex-none text-fg" aria-hidden="true" />
                <p>
                  <span className="font-semibold text-fg">Cada servicio usa el certificado que regía el día de la calibración.</span>{' '}
                  Un certificado nuevo del patrón solo se aplica a servicios posteriores a su fecha, y el resultado
                  de un registro aprobado queda guardado: sus certificados emitidos no cambian.
                </p>
              </div>
            )}
            {data.transcripcion && <div className="mb-4"><Condiciones cabecera={data.transcripcion} /></div>}
            {data.valores.length > 0 && <TablaPesas valores={data.valores} clase={data.clase} />}
            {data.puntos.length > 0 && <TablaPuntos puntos={data.puntos} />}
            {!hayValores && (
              <p className="rounded-xl border border-dashed border-line-strong px-4 py-6 text-center text-[13px] text-fg-muted">
                {patron
                  ? 'Este certificado no tiene valores transcritos en DataMET+.'
                  : 'DataMET+ guarda los valores de los certificados solo para los patrones (juegos de pesas y termohigrómetros).'}
              </p>
            )}
            {data.transcripcion && (
              <p className="mt-3 text-[12px] text-fg-subtle">
                {[
                  data.transcripcion.transcritoPor && `Transcrito por ${data.transcripcion.transcritoPor}`,
                  fechaHora(data.transcripcion.transcritoEn),
                  data.transcripcion.observaciones,
                ].filter(Boolean).join(' · ')}
              </p>
            )}
          </ModalSection>

          <ModalSection aside title="Certificado" action={<Situacion certificado={certificado} />}>
            <dl className="cal-facts">
              <div><dt>Emitido</dt><dd>{formatDate(certificado.fecha)}</dd></div>
              <div><dt>Vence</dt><dd>{certificado.vence ? formatDate(certificado.vence) : '—'}</dd></div>
              <div className="col-span-2"><dt>Ente calibrador</dt><dd>{certificado.ente || '—'}</dd></div>
              {certificado.reemplazadoPor && (
                <div className="col-span-2">
                  <dt>Reemplazado por</dt>
                  <dd>{certificado.reemplazadoPor.numero || 'Sin número'} · {formatDate(certificado.reemplazadoPor.fecha)}</dd>
                </div>
              )}
              <div className="col-span-2">
                <dt>Verificación de los datos</dt>
                <dd>
                  {/* El color va en el texto: .cal-facts dd fija el suyo. */}
                  <span className={certificado.revisadoPor ? 'text-success' : 'text-warning'}>
                    {certificado.revisadoPor
                      ? `Revisado por ${certificado.revisadoPor}${certificado.revisadoEn ? ` · ${fechaHora(certificado.revisadoEn)}` : ''}`
                      : 'Sin revisar'}
                  </span>
                </dd>
              </div>
              {certificado.anulado && (
                <div className="col-span-2"><dt>Anulación</dt><dd><span className="text-danger">{certificado.motivoAnulacion || 'Anulado'}</span></dd></div>
              )}
            </dl>
            {certificado.observaciones && <p className="mt-3 text-[12.5px] text-fg-muted">{certificado.observaciones}</p>}

            {patron && !certificado.anulado && (
              <div className="mt-6">
                <h4 className="mb-2 flex items-baseline gap-2 text-[13px] font-semibold text-fg">
                  Servicios calculados con él
                  <span className="text-xs font-normal text-fg-muted">{data.usos.length}</span>
                </h4>
                {data.usos.length === 0 ? (
                  <p className="text-[12.5px] text-fg-muted">Ningún servicio de DataMET+ lo usó mientras regía.</p>
                ) : (
                  <>
                    <ul className="max-h-[360px] divide-y divide-line overflow-y-auto rounded-xl border border-line bg-surface">
                      {data.usos.map(uso => <Uso key={uso.codigo} uso={uso} numero={certificado.numero} onAbrir={onAbrirRegistro} />)}
                    </ul>
                    <p className="mt-2 text-[12px] text-fg-subtle">
                      {plural(data.usos.filter(uso => uso.congelado).length, 'tiene', 'tienen')} el cálculo aprobado y guardado.
                    </p>
                  </>
                )}
              </div>
            )}
          </ModalSection>
        </ModalColumns>
      )}
    </Modal>
  );
}

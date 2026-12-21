import { AlertTriangle, Lock, RefreshCcw } from 'lucide-react';
import { cn } from '../../../../shared/utils/cn';
import { formatDate } from '../../domain/format';
import { ETAPAS, etapaDelRegistro, hitosDe } from '../../domain/seguimiento';

// Seguimiento dentro de la página del registro: la línea de pasos del
// certificado y el aviso de que el cálculo quedó guardado al aprobarse.

const ETAPA_DEL_HITO = { enviado: 'EN_REVISION', aprobado: 'APROBADO', firmado: 'EMITIDO', entregado: 'ENTREGADO' };
const CORTO = { enviado: 'Enviado a revisión', aprobado: 'Aprobado', firmado: 'Firmado', entregado: 'Entregado al cliente' };
const dia = (iso) => (iso ? formatDate(String(iso).slice(0, 10)) : null);
const APROBADO_O_MAS = ['APROBADO', 'AUTORIZADO', 'EMITIDO'];

/** Fecha y responsable de cada paso, con lo que el registro tiene guardado. */
const detalleDe = (hito, { data, vigente, autorizada }) => {
  const r = data.registro;
  if (hito.estado === 'devuelto') return [r?.revisadoPor && `Devuelto por ${r.revisadoPor}`, dia(r?.revisadoEn)].filter(Boolean).join(' · ');
  if (hito.estado !== 'hecho') {
    if (hito.id === 'firmado' && autorizada) return 'Autorizado: falta subir el PDF firmado';
    return hito.estado === 'actual' ? 'Siguiente paso' : null;
  }
  switch (hito.id) {
    case 'enviado': return [dia(r?.enviadoEn), r?.enviadoPor].filter(Boolean).join(' · ') || null;
    case 'aprobado': {
      const por = data.congelado?.aprobadoPor || (APROBADO_O_MAS.includes(data.estado) ? r?.revisadoPor : null);
      const en = data.congelado?.aprobadoEn || (APROBADO_O_MAS.includes(data.estado) ? r?.revisadoEn : null);
      return [dia(en), por].filter(Boolean).join(' · ') || null;
    }
    case 'firmado': return vigente ? [dia(vigente.firmaFecha), `emisión ${String(vigente.emision).padStart(2, '0')}`].filter(Boolean).join(' · ') : null;
    case 'entregado': {
      const entrega = vigente?.entrega;
      return entrega ? [dia(entrega.fecha), entrega.medioTexto, entrega.destino].filter(Boolean).join(' · ') : null;
    }
    default: return null;
  }
};

const TEXTO_ESTADO = { hecho: 'hecho', actual: 'siguiente paso', devuelto: 'para corregir', pendiente: 'pendiente' };

/**
 * Línea de pasos con la fecha y el responsable de cada uno. `hitos`: los de
 * hitosDe, con su etiqueta; `detalle(hito)`: el texto bajo cada paso.
 * También la usa Soporte técnico para sus informes.
 */
export function LineaPasos({ hitos, detalle, etiqueta }) {
  return (
    <ol className="cal-linea" style={{ '--pasos': hitos.length }} aria-label={etiqueta}>
      {hitos.map((hito, indice) => {
        const siguiente = hitos[indice + 1];
        const texto = detalle(hito);
        return (
          <li key={hito.id}>
            <span className="cal-linea-marca" aria-hidden="true">
              <span className={cn('cal-paso', `cal-etapa-${ETAPA_DEL_HITO[hito.id]}`)} data-estado={hito.estado} />
              {siguiente && (
                <span
                  className={cn('cal-paso-linea', `cal-etapa-${ETAPA_DEL_HITO[siguiente.id]}`)}
                  data-hecho={siguiente.estado === 'hecho'}
                />
              )}
            </span>
            <p className={cn(
              'mt-1.5 text-[12.5px] font-semibold leading-tight',
              hito.estado === 'pendiente' ? 'text-fg-subtle' : hito.estado === 'devuelto' ? 'text-danger' : 'text-fg',
            )}
            >
              {hito.estado === 'devuelto' ? 'Devuelto' : hito.label}
              <span className="sr-only">: {TEXTO_ESTADO[hito.estado]}</span>
            </p>
            {texto && <p className="mt-0.5 text-[11.5px] leading-snug text-fg-muted">{texto}</p>}
          </li>
        );
      })}
    </ol>
  );
}

/** Pasos del certificado del registro, con fecha y responsable. */
export function LineaSeguimiento({ data }) {
  const etapa = etapaDelRegistro(data);
  const vigente = data.emisiones.find(e => e.estado === 'EMITIDO');
  const autorizada = data.emisiones.find(e => e.estado === 'AUTORIZADO');
  const reemision = Boolean(vigente) && data.estado !== 'EMITIDO';
  const hitos = hitosDe({ etapa, estado: data.estado }, { entregas: data.entregas })
    .map(hito => ({ ...hito, label: CORTO[hito.id] }));
  return (
    <div>
      <LineaPasos
        hitos={hitos}
        detalle={hito => detalleDe(hito, { data, vigente, autorizada })}
        etiqueta={`Seguimiento del certificado: ${ETAPAS[etapa].label}`}
      />
      {reemision && (
        <p className="mt-2.5 flex items-start gap-1.5 text-[12px] font-medium text-warning">
          <RefreshCcw className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
          Reemisión en curso: la emisión {String(vigente.emision).padStart(2, '0')} sigue vigente hasta que se firme la siguiente.
        </p>
      )}
      {!data.entregas && vigente && (
        <p className="mt-2.5 text-[12px] text-fg-subtle">La entrega al cliente se podrá registrar cuando Sistemas aplique la migración 041.</p>
      )}
    </div>
  );
}

const textoPatrones = (patrones = []) => patrones
  .map(p => `${p.codigo}${p.certificado ? ` (cert. ${p.certificado})` : ''}`)
  .join(', ');

const CONSEJO = {
  APROBADO: 'Así no se podrá autorizar: reábrelo y envíalo de nuevo a revisión para aprobar el cálculo actualizado.',
  AUTORIZADO: 'El certificado autorizado conserva lo aprobado. Si debe salir con los valores nuevos, anula la autorización y reabre el registro.',
  EMITIDO: 'El certificado emitido no cambia. Si hay que corregirlo, abre una revisión con su motivo.',
};

/**
 * Aviso del cálculo guardado: desde la aprobación, los resultados son los que
 * se aprobaron (patrones, certificados, puntos) y no los recalcula un
 * certificado nuevo de un patrón. En una reemisión, se calcula de nuevo.
 */
export function CalculoCongelado({ congelado, estado }) {
  if (!congelado) return null;
  const { diferencias = [] } = congelado;
  const patrones = textoPatrones(congelado.patrones);
  const cuando = [congelado.aprobadoPor && `por ${congelado.aprobadoPor}`, congelado.aprobadoEn && `el ${dia(congelado.aprobadoEn)}`].filter(Boolean).join(' ');
  return (
    <section
      aria-label="Cálculo aprobado"
      className={cn('rounded-2xl border px-4 py-3 text-[13px]', diferencias.length ? 'border-warning/40 bg-warning/[0.05]' : 'border-line bg-surface')}
    >
      <p className="flex items-start gap-2 text-fg">
        {congelado.vigente
          ? <Lock className="mt-0.5 h-4 w-4 flex-none" aria-hidden="true" />
          : <RefreshCcw className="mt-0.5 h-4 w-4 flex-none text-warning" aria-hidden="true" />}
        <span className="min-w-0">
          {congelado.vigente ? (
            <>
              <strong className="font-semibold">Cálculo guardado.</strong>{' '}
              <span className="text-fg-muted">
                Los resultados son los que se aprobaron{cuando ? ` ${cuando}` : ''}
                {patrones ? `, con ${patrones}` : ''}
                {congelado.termohigrometro ? ` y el termohigrómetro ${congelado.termohigrometro}` : ''}.
                {' '}Un certificado nuevo de los patrones no los cambia.
              </span>
            </>
          ) : (
            <>
              <strong className="font-semibold">Reemisión: el cálculo se rehace con los datos de hoy.</strong>{' '}
              <span className="text-fg-muted">
                La emisión vigente conserva el cálculo aprobado{cuando ? ` ${cuando}` : ''}{patrones ? ` con ${patrones}` : ''}.
              </span>
            </>
          )}
        </span>
      </p>
      {diferencias.length > 0 && (
        <div className="mt-2.5 border-t border-warning/25 pt-2.5">
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-fg">
            <AlertTriangle className="h-3.5 w-3.5 flex-none text-warning" aria-hidden="true" />
            {congelado.vigente ? 'Con los datos actuales de los patrones, el cálculo daría otro resultado' : 'Diferencias con lo aprobado'}
          </p>
          <ul className="mt-1.5 flex flex-col gap-0.5 text-[12px] text-fg-muted">
            {diferencias.slice(0, 6).map(d => (
              <li key={`${d.que}-${d.antes}`}>
                {d.que}: {d.antes} → <span className="font-medium text-fg">{d.ahora}</span>
              </li>
            ))}
            {diferencias.length > 6 && <li>y {diferencias.length - 6} más</li>}
          </ul>
          {congelado.vigente && CONSEJO[estado] && <p className="mt-1.5 text-[12px] text-fg">{CONSEJO[estado]}</p>}
        </div>
      )}
    </section>
  );
}

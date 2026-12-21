import { Fragment, useId, useState } from 'react';
import { AlertTriangle, ArrowRight } from 'lucide-react';
import { cn } from '../../../../shared/utils/cn';
import { formatDate } from '../../domain/format';
import {
  ETAPAS, ORDEN_ETAPAS, TEXTOS_CALIBRACION, descripcionEtapa, detalleEtapa, etapaDe, hitosDe, porcentaje, tramosDe,
} from '../../domain/seguimiento';

// Seguimiento de los certificados: la barra del periodo (filtra la lista),
// la barra fina de cada SECA y los pasos de cada servicio. Mismos colores
// en las tres: la etapa a la que llegó el certificado. Soporte técnico las
// usa para sus informes con sus textos (`textos`, ver TEXTOS_CALIBRACION).

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const emitidosDe = (n) => (n === 1 ? 'emitido' : 'emitidos');

// Color de cada hito: el de la etapa a la que lleva.
const ETAPA_DEL_HITO = { enviado: 'EN_REVISION', aprobado: 'APROBADO', firmado: 'EMITIDO', entregado: 'ENTREGADO' };
const TEXTO_HITO = { hecho: 'hecho', actual: 'siguiente paso', devuelto: 'devuelto para corregir', pendiente: 'pendiente' };
const mayuscula = (texto) => texto.charAt(0).toUpperCase() + texto.slice(1);
const cuantos = (n, textos) => plural(n, textos.uno, textos.varios);

/** Etapas que se muestran: sin la migración de entregas no hay «Entregado». */
const etapasVisibles = (entregas) => ORDEN_ETAPAS.filter(etapa => entregas || etapa !== 'ENTREGADO');

const resumenTexto = (cuenta) => tramosDe(cuenta)
  .map(tramo => `${ETAPAS[tramo.etapa].label}: ${tramo.cantidad}`)
  .join(' · ');

function IconoEtapa({ etapa }) {
  return ETAPAS[etapa].alerta
    ? <AlertTriangle className="h-3.5 w-3.5 flex-none text-[color:var(--etapa)]" aria-hidden="true" />
    : <span className="cal-swatch" aria-hidden="true" />;
}

/**
 * Progreso de los certificados del periodo: cuántos se emitieron y la barra
 * por etapa. La barra y su leyenda filtran la lista (`etapa`, `onEtapa`).
 * `onVerLibro` lleva al libro de certificados emitidos.
 */
export function ProgresoCertificados({ cuenta, etapa = '', onEtapa, entregas = true, onVerLibro, textos = TEXTOS_CALIBRACION }) {
  const tituloId = useId();
  const [tip, setTip] = useState(null);
  const elegir = (valor) => onEtapa(etapa === valor ? '' : valor);

  const tramos = tramosDe(cuenta);
  const { DEVUELTO: devueltos } = cuenta.porEtapa;

  return (
    <section aria-labelledby={tituloId} className="card px-4 pb-4 pt-3.5 shadow-card sm:px-5">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h3 id={tituloId} className="text-[13px] font-semibold text-fg">{textos.titulo}</h3>
            {onVerLibro && (
              <button type="button" onClick={onVerLibro} className="flex items-center gap-1 text-[12px] font-medium text-info underline-offset-4 hover:underline">
                Libro de certificados emitidos <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
            <span className="text-[34px] font-bold leading-none tracking-tight tabular-nums text-fg">{cuenta.emitidos}</span>
            <span className="text-[15px] font-medium text-fg-muted">de {cuenta.total} {emitidosDe(cuenta.total)}</span>
            <span className="cal-pill cal-etapa-EMITIDO tabular-nums">{porcentaje(cuenta.fraccion)}</span>
          </p>
        </div>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-fg-muted">
          {entregas ? (
            <>
              <span><strong className="font-semibold tabular-nums text-fg">{cuenta.entregados}</strong> entregados al cliente</span>
              <span aria-hidden="true">·</span>
              <span><strong className="font-semibold tabular-nums text-fg">{cuenta.porEntregar}</strong> por entregar</span>
            </>
          ) : (
            <span>La entrega al cliente se podrá registrar cuando Sistemas aplique la migración {textos.migracion}.</span>
          )}
          {devueltos > 0 && (
            <span className="flex items-center gap-1 font-medium text-danger">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {plural(devueltos, 'devuelto', 'devueltos')} para corregir
            </span>
          )}
        </p>
      </div>

      <div className="relative mt-3.5">
        {cuenta.total === 0 ? (
          <div className="cal-prog cal-prog-vacia" aria-hidden="true" />
        ) : (
          <div
            role="group"
            aria-label={`${mayuscula(textos.varios)} por etapa: elija una para filtrar la lista`}
            className="cal-prog"
            data-filtrada={Boolean(etapa)}
            onMouseLeave={() => setTip(null)}
          >
            {tramos.map((tramo) => {
              const meta = ETAPAS[tramo.etapa];
              const texto = porcentaje(tramo.fraccion);
              return (
                <button
                  key={tramo.etapa}
                  type="button"
                  className={`cal-etapa-${tramo.etapa}`}
                  style={{ flexGrow: tramo.cantidad, flexBasis: 0 }}
                  aria-pressed={etapa === tramo.etapa}
                  aria-label={`${meta.label}: ${cuantos(tramo.cantidad, textos)} (${texto})`}
                  onClick={() => elegir(tramo.etapa)}
                  onMouseEnter={() => setTip(tramo)}
                  onFocus={() => setTip(tramo)}
                  onBlur={() => setTip(null)}
                >
                  {tramo.fraccion >= 0.1 && <span aria-hidden="true">{texto}</span>}
                </button>
              );
            })}
            {tip && (
              <div className="cal-prog-tip" style={{ left: `${Math.min(86, Math.max(14, (tip.inicio + (tip.fraccion / 2)) * 100))}%` }} aria-hidden="true">
                <strong>{ETAPAS[tip.etapa].label}</strong>
                {' · '}
                {cuantos(tip.cantidad, textos)} ({porcentaje(tip.fraccion)})
                <span className="mt-0.5 block">{descripcionEtapa(tip.etapa, textos)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div role="group" aria-label={`Filtrar por etapa del ${textos.uno}`} className="mt-3 flex flex-wrap gap-1.5">
        {etapasVisibles(entregas).map((clave) => {
          const meta = ETAPAS[clave];
          const cantidad = cuenta.porEtapa[clave];
          return (
            <button
              key={clave}
              type="button"
              aria-pressed={etapa === clave}
              onClick={() => elegir(clave)}
              disabled={!cantidad && etapa !== clave}
              title={descripcionEtapa(clave, textos)}
              className={cn('cal-filter-chip', `cal-etapa-${clave}`)}
            >
              <IconoEtapa etapa={clave} />
              {meta.label}
              <strong>{cantidad}</strong>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * Progreso de un SECA en su cabecera: «9 de 10 emitidos» y una barra fina,
 * sin texto, con los mismos colores que la del periodo.
 */
export function ProgresoSeca({ cuenta, entregas = true, className }) {
  const resumen = resumenTexto(cuenta);
  const devueltos = cuenta.porEtapa.DEVUELTO;
  return (
    <span className={cn('flex flex-col gap-1.5', className)} title={resumen}>
      <span className="flex items-baseline justify-between gap-3 text-[12px] tabular-nums text-fg-muted">
        <span>
          <strong className="font-semibold text-fg">{cuenta.emitidos}</strong> de {cuenta.total} {emitidosDe(cuenta.total)}
        </span>
        {devueltos > 0 ? (
          <span className="flex items-center gap-1 font-medium text-danger">
            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
            {plural(devueltos, 'devuelto', 'devueltos')}
          </span>
        ) : entregas && cuenta.emitidos > 0 && (
          <span>{plural(cuenta.entregados, 'entregado', 'entregados')}</span>
        )}
      </span>
      {cuenta.total > 0 ? (
        <span className="cal-prog-fina" aria-hidden="true">
          {tramosDe(cuenta).map(tramo => (
            <span key={tramo.etapa} className={`cal-etapa-${tramo.etapa}`} style={{ flexGrow: tramo.cantidad, flexBasis: 0 }} />
          ))}
        </span>
      ) : <span className="cal-prog-fina cal-prog-fina-vacia" aria-hidden="true" />}
      <span className="sr-only">{resumen}</span>
    </span>
  );
}

/**
 * Pasos del certificado de un servicio (enviado, aprobado, firmado,
 * entregado). `detalle` reemplaza la línea de abajo (lo que falta, el n.º y
 * la fecha) cuando el módulo la arma con sus propios datos.
 */
export function PasosCertificado({ servicio, entregas = true, textos = TEXTOS_CALIBRACION, detalle: detallePropio }) {
  const etapa = etapaDe(servicio);
  const meta = ETAPAS[etapa];
  const hitos = hitosDe(servicio, { entregas, textos });
  const certificado = servicio.certificado;
  let fecha = null;
  if (etapa === 'ENTREGADO') fecha = certificado?.entrega?.fecha && `entregado el ${formatDate(certificado.entrega.fecha)}`;
  else if (etapa === 'EMITIDO') fecha = certificado?.firmaFecha && `${textos.hecho} el ${formatDate(certificado.firmaFecha)}`;
  const detalle = detallePropio !== undefined ? detallePropio : [
    detalleEtapa(servicio),
    certificado?.numero && `N.º ${certificado.numero}`,
    fecha,
  ].filter(Boolean).join(' · ');

  return (
    <span className="flex flex-col gap-1">
      <span className="flex items-center gap-2.5">
        <span className="cal-pasos" aria-hidden="true">
          {hitos.map((hito, indice) => {
            const color = `cal-etapa-${ETAPA_DEL_HITO[hito.id]}`;
            return (
              <Fragment key={hito.id}>
                {indice > 0 && <span className={cn('cal-paso-linea', color)} data-hecho={hito.estado === 'hecho'} />}
                <span className={cn('cal-paso', color)} data-estado={hito.estado} title={`${hito.label}: ${TEXTO_HITO[hito.estado]}`} />
              </Fragment>
            );
          })}
        </span>
        <span className={cn('flex items-center gap-1 whitespace-nowrap text-[12.5px] font-semibold', meta.alerta ? 'text-danger' : 'text-fg')}>
          {meta.alerta && <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />}
          {meta.label}
        </span>
      </span>
      {detalle && (
        <span className={cn('text-[11.5px]', servicio.reemision ? 'font-medium text-warning' : 'text-fg-subtle')}>{detalle}</span>
      )}
    </span>
  );
}

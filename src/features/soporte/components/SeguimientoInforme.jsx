import { useId, useState } from 'react';
import { RefreshCcw, Send } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { EntregaModal } from '../../calibration/components/seguimiento/EntregaModal';
import { LineaPasos } from '../../calibration/components/seguimiento/SeguimientoRegistro';
import { ETAPAS, hitosDe } from '../../calibration/domain/seguimiento';
import { soporteApi } from '../api/soporte';
import { formatoFecha } from '../domain/informe';
import { TEXTOS_SOPORTE, cuerpoEntrega, descripcionInforme, diaLocal, enReemision } from '../domain/seguimiento';

const CORTO = { enviado: 'Enviado a validación', aprobado: 'Aprobado', firmado: 'Emitido', entregado: 'Entregado al cliente' };
const persona = (p) => p?.nombre || p?.usuario || null;
const dia = (iso) => (iso ? formatoFecha(diaLocal(iso)) : null);
const unir = (...partes) => partes.filter(Boolean).join(' · ') || null;

/**
 * Seguimiento del informe abierto: los pasos (enviado a validación,
 * aprobado, emitido, entregado al cliente) con su fecha y responsable, y el
 * registro de la entrega de la revisión vigente. `onCambio` vuelve a leer el
 * informe.
 */
export function SeguimientoInforme({ informe, tipo, codigo, onCambio }) {
  const tituloId = useId();
  const [entregando, setEntregando] = useState(false);
  const etapa = ETAPAS[informe.etapa] ? informe.etapa : 'PENDIENTE';
  const reemision = enReemision(informe);
  const validacion = informe.validacion || {};
  const vigente = (informe.revisiones || []).find(copia => copia.revision === informe.revision);
  const emitidoEn = vigente?.emitidoEn || informe.trazabilidad?.emitidoEn;
  const emitidoPor = vigente?.emitidoPor || informe.trazabilidad?.emitidoPor;
  const hitos = hitosDe({ etapa, estado: informe.estado }, { entregas: informe.entregas, textos: TEXTOS_SOPORTE })
    .map(hito => ({ ...hito, label: CORTO[hito.id] }));

  const detalle = (hito) => {
    if (hito.estado === 'devuelto') return unir(persona(validacion.resueltaPor) && `Por ${persona(validacion.resueltaPor)}`, dia(validacion.resueltaEn));
    if (hito.estado === 'actual') return 'Siguiente paso';
    if (hito.estado !== 'hecho') return null;
    switch (hito.id) {
      // Con una revisión abierta, la validación es de la revisión siguiente.
      case 'enviado': return reemision ? null : unir(dia(validacion.enviadaEn), persona(validacion.enviadaPor));
      case 'aprobado': return reemision ? null : unir(dia(validacion.resueltaEn), persona(validacion.resueltaPor));
      case 'firmado': return unir(dia(emitidoEn), informe.revision > 0 && `Rev. ${informe.revision}`, persona(emitidoPor));
      case 'entregado': return informe.entrega
        ? unir(formatoFecha(informe.entrega.fecha), informe.entrega.medioTexto, informe.entrega.destino) : null;
      default: return null;
    }
  };

  const certificado = {
    codigo: `${tipo}:${codigo}`,
    numero: informe.numero,
    titulo: informe.tipoLabel,
    detalle: unir(informe.fuente?.cliente, informe.revision > 0 && `Rev. ${informe.revision}`),
    firmaFecha: diaLocal(emitidoEn),
    entrega: informe.entrega || null,
  };

  return (
    <section aria-labelledby={tituloId} className="card px-4 pb-4 pt-3.5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 id={tituloId} className="text-[12px] font-medium text-fg-muted">Seguimiento del informe</h3>
          <p className={`cal-etapa-${etapa} mt-1 flex items-center gap-2 text-[14px] font-semibold text-fg`}>
            <span className="cal-swatch" aria-hidden="true" />
            {ETAPAS[etapa].label}
          </p>
          <p className="mt-0.5 text-[12.5px] text-fg-muted">{descripcionInforme(informe)}</p>
        </div>
        {informe.acciones?.entregar && (
          <Button size="sm" variant={informe.entrega ? 'ghost' : 'secondary'} onClick={() => setEntregando(true)}>
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            {informe.entrega ? 'Corregir entrega' : 'Registrar entrega'}
          </Button>
        )}
      </div>

      <div className="mt-3.5">
        <LineaPasos hitos={hitos} detalle={detalle} etiqueta={`Seguimiento del informe: ${ETAPAS[etapa].label}`} />
      </div>

      {reemision && (
        <p className="mt-3 flex items-start gap-1.5 text-[12px] font-medium text-warning">
          <RefreshCcw className="mt-0.5 h-3.5 w-3.5 flex-none" aria-hidden="true" />
          Reemisión en curso: la Rev. {informe.revision} sigue vigente (es la que tiene el cliente) hasta que se reemita la Rev. {informe.revision + 1}.
        </p>
      )}
      {informe.entregaAnterior && (
        <p className="mt-2 text-[12px] text-fg-muted">
          La Rev. {informe.entregaAnterior.revision} se entregó el {formatoFecha(informe.entregaAnterior.fecha)}
          {' '}({informe.entregaAnterior.medioTexto.toLowerCase()}); la Rev. {informe.revision} todavía no.
        </p>
      )}
      {!informe.entregas && ['EMITIDO', 'EN_REVISION'].includes(informe.estado) && !informe.consulta && (
        <p className="mt-2 text-[12px] text-fg-subtle">
          La entrega al cliente se podrá registrar cuando Sistemas aplique la migración {TEXTOS_SOPORTE.migracion}.
        </p>
      )}

      {entregando && (
        <EntregaModal
          titulo={`Informe ${informe.numero}`}
          certificados={[certificado]}
          textos={TEXTOS_SOPORTE}
          registrar={body => soporteApi.registrarEntrega(cuerpoEntrega(body))}
          onClose={() => setEntregando(false)}
          onDone={onCambio}
        />
      )}
    </section>
  );
}

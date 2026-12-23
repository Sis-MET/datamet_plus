import { useCallback, useState } from 'react';
import { ChevronDown, Paperclip } from 'lucide-react';
import { cn } from '../../../shared/utils/cn';
import { Segmented } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fecha, fechaHora } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { importe } from '../domain/negociaciones';

function Entrada({ titulo, pie, children }) {
  return (
    <li className="py-3 first:pt-0">
      {titulo && <p className="text-[13px] font-semibold text-fg">{titulo}</p>}
      {children}
      {pie && <p className="mt-0.5 text-[11.5px] text-fg-subtle">{pie}</p>}
    </li>
  );
}

const Texto = ({ children }) => (children ? <p className="mt-0.5 whitespace-pre-line break-words text-[13px] text-fg">{children}</p> : null);
const pie = (...partes) => partes.filter(Boolean).join(' · ');

function Datos({ data }) {
  return (
    <div className="flex flex-col gap-5">
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {[data.tipoNegociacion && { nombre: 'Tipo', valor: data.tipoNegociacion }, data.fuente && { nombre: 'Origen', valor: data.fuente }, ...data.campos].filter(Boolean).map((campo, i) => (
          <div key={`${campo.nombre}-${i}`} className="min-w-0">
            <dt className="text-[12px] font-medium text-fg-muted">{campo.nombre}</dt>
            <dd className="mt-0.5 break-words text-[13px] text-fg">{campo.valor}</dd>
          </div>
        ))}
      </dl>
      {data.contactos.length > 0 && (
        <div>
          <p className="field-label">Contactos</p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.contactos.map((contacto, i) => (
              <li key={i} className="rounded-xl border border-line px-3 py-2 text-[13px] text-fg">
                <span className="font-semibold">{contacto.nombre}</span>{contacto.cargo && <span className="text-fg-muted"> · {contacto.cargo}</span>}
                <span className="block break-words text-[12.5px] text-fg-muted">{[...contacto.telefonos, ...contacto.correos].join(' · ') || 'Sin teléfono ni correo'}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {data.productos.length > 0 && (
        <div>
          <p className="field-label">Productos</p>
          <ul className="text-[13px] text-fg">{data.productos.map((producto, i) => <li key={i}>{producto.cantidad ?? 1} × {producto.nombre}</li>)}</ul>
        </div>
      )}
      {data.archivos.length > 0 && (
        <p className="flex items-center gap-2 text-[13px] text-fg-muted">
          <Paperclip className="h-4 w-4 flex-none" aria-hidden="true" />
          {data.archivos.map(archivo => `${archivo.nombre}: ${archivo.cantidad}`).join(' · ')}. Los archivos siguen en Bitrix24: la copia todavía no los trae.
        </p>
      )}
    </div>
  );
}

const PESTANAS = [
  { value: 'datos', label: 'Datos', de: data => data.campos.length + data.contactos.length },
  { value: 'actividades', label: 'Actividades', de: data => data.actividades.length },
  { value: 'comentarios', label: 'Comentarios', de: data => data.comentarios.length },
  { value: 'etapas', label: 'Etapas', de: data => data.etapas.length },
  { value: 'facturas', label: 'Facturas del CRM', de: data => data.facturas.length },
];

function Contenido({ id }) {
  const load = useCallback(() => negociacionesApi.detalleBitrix(id), [id]);
  const { data, error, reload } = useResource(load);
  const [pestana, setPestana] = useState('datos');
  if (error) return <ErrorCarga titulo="No se pudo leer la copia de Bitrix24." error={error} onRetry={reload} />;
  if (!data) return <Cargando label="Cargando lo de Bitrix24" filas={3} />;
  if (!data.disponible) return <p className="text-[13px] text-fg-muted">{data.motivo}</p>;

  const lista = (items, vacio, render) => (items.length ? <ul className="flex flex-col divide-y divide-line">{items.map(render)}</ul> : <p className="text-[13px] text-fg-muted">{vacio}</p>);
  return (
    <div className="flex flex-col gap-4">
      <Segmented label="Qué ver de Bitrix24" value={pestana} onChange={setPestana} options={PESTANAS.map(({ value, label, de }) => ({ value, label, count: de(data) }))} />
      {pestana === 'datos' && <Datos data={data} />}
      {pestana === 'actividades' && lista(data.actividades, 'Sin actividades.', item => (
        <Entrada key={item.id} titulo={item.asunto || item.tipo} pie={pie(item.tipo, item.responsable, fechaHora(item.fecha), item.completada ? 'completada' : 'pendiente')}><Texto>{item.texto}</Texto></Entrada>
      ))}
      {pestana === 'comentarios' && lista(data.comentarios, 'Sin comentarios.', item => (
        <Entrada key={item.id} pie={pie(item.autor, fechaHora(item.fecha), item.archivos.length ? `adjuntos: ${item.archivos.join(', ')}` : null)}><Texto>{item.texto}</Texto></Entrada>
      ))}
      {pestana === 'etapas' && lista(data.etapas, 'Sin cambios de etapa.', (item, i) => <Entrada key={i} titulo={item.etapa} pie={fechaHora(item.fecha)} />)}
      {pestana === 'facturas' && lista(data.facturas, 'Sin facturas en el CRM.', item => (
        <Entrada key={item.id} titulo={item.titulo} pie={pie(importe(item.monto, item.moneda), item.etapa, item.fecha && fecha(item.fecha))} />
      ))}
      {data.recortado && <p className="text-[12px] text-fg-subtle">Se muestran los 300 registros más recientes.</p>}
    </div>
  );
}

/** Todo lo que Bitrix24 sabía de la ficha, desde la copia. Se pide recién al abrirlo. */
export function DetalleBitrix({ ficha }) {
  const [abierto, setAbierto] = useState(false);
  return (
    <section aria-label="Datos de Bitrix24" className="border-t border-line px-5 py-4 sm:px-6">
      <button type="button" aria-expanded={abierto} onClick={() => setAbierto(valor => !valor)} className="flex w-full items-center gap-2 text-left text-[13.5px] font-semibold text-fg">
        Todo lo de Bitrix24
        <span className="font-normal text-fg-muted">{ficha.bitrixId ? `negociación ${ficha.bitrixId}` : `prospecto ${ficha.bitrixProspectoId}`}</span>
        <ChevronDown className={cn('ml-auto h-4 w-4 text-fg-muted transition-transform', abierto && 'rotate-180')} aria-hidden="true" />
      </button>
      {abierto && <div className="pt-4"><Contenido id={ficha.id} /></div>}
    </section>
  );
}

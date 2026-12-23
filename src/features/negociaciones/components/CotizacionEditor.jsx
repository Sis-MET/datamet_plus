import { useCallback, useMemo, useState } from 'react';
import { ArrowLeft, FileDown, Plus, Scale, Trash2, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { navegar, rutaDe } from '../../../shared/navigation/ruta';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { CancelButton, FieldLabel, Modal, PrimaryButton, ToneBadge } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fechaHora } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import {
  AREAS, ESTADOS_COTIZACION, borradorDeCotizacion, calcularTotales, cuerpoDeCotizacion, describirLinea, indicePrecios, leerNumero, lineaNueva, precioSugerido, problemaCotizacion, totalLinea,
} from '../domain/cotizaciones';
import { hayCambios, importe } from '../domain/negociaciones';
import { ElegirEquipos } from './ElegirEquipos';

const CELDA = 'field h-9 rounded-lg px-2 text-[13px]';

function Linea({ linea, n, tarifas, tabla, contexto, editable, onChange, onQuitar, onEquipos }) {
  const tarifa = tarifas.tarifas.find(item => item.area === linea.area);
  const servicio = tarifa.servicios.find(item => item.id === linea.servicioId);
  const categoria = tarifa.categorias.find(item => item.id === linea.categoriaId);
  const sugerido = servicio ? precioSugerido(linea, tabla, contexto) : null;
  const precio = leerNumero(linea.precio);
  const distinto = sugerido !== null && precio !== null && Math.abs(precio - sugerido) > 0.004;

  /** Al cambiar de servicio, categoría o recargo, la descripción y el precio salen de la tarifa. */
  const elegir = (cambios) => {
    const nueva = { ...linea, ...cambios };
    const suyo = tarifa.servicios.find(item => item.id === nueva.servicioId);
    if (!suyo?.porCategoria) nueva.categoriaId = null;
    const texto = describirLinea({ servicio: suyo, categoria: tarifa.categorias.find(item => item.id === nueva.categoriaId), factores: tabla.factores.filter(item => nueva.factores.includes(item.id)) });
    const valor = precioSugerido(nueva, tabla, contexto);
    onChange({ ...cambios, categoriaId: nueva.categoriaId, descripcion: texto || linea.descripcion, precio: valor === null ? '' : String(valor).replace('.', ',') });
  };

  return (
    <li className="flex flex-col gap-2 border-b border-line px-3 py-3 last:border-0">
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="w-6 flex-none text-center text-[12px] tabular-nums text-fg-subtle">{n}</span>
          <Dropdown size="sm" className="min-w-[190px] flex-1" ariaLabel={`Servicio de la línea ${n}`} value={linea.servicioId ?? ''} placeholder={linea.area === 'COM' ? 'Escrito a mano' : 'Elige el servicio'} onChange={(servicioId) => elegir({ servicioId: servicioId || null })}
            options={[{ value: '', label: 'Escrito a mano' }, ...tarifa.servicios.filter(item => item.activo || item.id === linea.servicioId).map(item => ({ value: item.id, label: item.nombre }))]} />
          {servicio?.porCategoria && (
            <Dropdown size="sm" className="min-w-[180px] flex-1" menuWidth={320} ariaLabel={`Categoría de la línea ${n}`} value={linea.categoriaId ?? ''} placeholder="Elige la categoría" onChange={(categoriaId) => elegir({ categoriaId })}
              options={tarifa.categorias.filter(item => item.activo || item.id === linea.categoriaId).map(item => ({ value: item.id, label: item.nombre, hint: item.detalle || undefined }))} />
          )}
          <button type="button" onClick={onQuitar} aria-label={`Quitar la línea ${n}`} className="ml-auto flex h-9 w-9 flex-none items-center justify-center rounded-lg text-fg-muted hover:bg-danger/10 hover:text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
      <div className="flex flex-wrap items-start gap-2 sm:flex-nowrap sm:pl-8">
        <input value={linea.descripcion} disabled={!editable} onChange={(event) => onChange({ descripcion: event.target.value })} maxLength={500} aria-label={`Descripción de la línea ${n}`} placeholder="Descripción" className={cn(CELDA, 'min-w-0 flex-[1_1_100%] font-medium sm:flex-1')} />
        <input value={linea.cantidad} disabled={!editable} onChange={(event) => onChange({ cantidad: event.target.value })} inputMode="decimal" aria-label={`Cantidad de la línea ${n}`} className={cn(CELDA, 'w-[72px] flex-none text-right tabular-nums')} />
        <div className="w-[120px] flex-none">
          <input value={linea.precio} disabled={!editable} onChange={(event) => onChange({ precio: event.target.value })} inputMode="decimal" aria-label={`Precio de la línea ${n}`} placeholder="Precio" className={cn(CELDA, 'text-right tabular-nums')} />
          {distinto && <button type="button" disabled={!editable} onClick={() => onChange({ precio: String(sugerido).replace('.', ',') })} className="mt-0.5 block w-full text-right text-[11.5px] text-warning hover:underline disabled:no-underline" title="Volver al precio de lista">lista {importe(sugerido, contexto.moneda)}</button>}
          {servicio && sugerido === null && <span className="mt-0.5 block text-right text-[11.5px] text-fg-subtle">sin precio de lista</span>}
        </div>
        <span className="w-[120px] flex-none pt-2 text-right text-[13px] font-semibold tabular-nums text-fg">{importe(totalLinea(linea), contexto.moneda)}</span>
      </div>
      {(editable || linea.equipos.length > 0) && ['CAL', 'ST'].includes(linea.area) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12.5px] sm:pl-8">
          <button type="button" onClick={onEquipos} disabled={!editable} className="flex items-center gap-1.5 font-semibold text-fg-muted hover:text-fg disabled:hover:text-fg-muted">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />{linea.equipos.length ? `${linea.equipos.length} de ${linea.cantidad || 0} balanzas elegidas` : 'Elegir balanzas de DataMET'}
          </button>
          {editable && servicio && tabla.factores.filter(item => item.activo || linea.factores.includes(item.id)).map(factor => (
            <label key={factor.id} className="flex cursor-pointer items-center gap-1.5 text-fg-muted">
              <input type="checkbox" checked={linea.factores.includes(factor.id)} onChange={(event) => elegir({ factores: event.target.checked ? [...linea.factores, factor.id] : linea.factores.filter(id => id !== factor.id) })} />
              {factor.nombre} ×{String(factor.factor).replace('.', ',')}
            </label>
          ))}
          {categoria?.detalle && <span className="text-fg-subtle">{categoria.detalle}</span>}
        </div>
      )}
    </li>
  );
}

/** Pide un texto antes de un paso: observación, orden de compra, motivo… */
function PasoModal({ titulo, children, boton, valido = true, ocupado, onClose, onConfirmar }) {
  return (
    <Modal title={titulo} size="md" busy={ocupado} onClose={onClose} footer={(close) => (<><span className="ml-auto" /><CancelButton onClick={close} disabled={ocupado} /><PrimaryButton busy={ocupado} disabled={!valido} onClick={() => onConfirmar(close)}>{boton}</PrimaryButton></>)}>
      <div className="flex flex-col gap-3 px-5 py-6 sm:px-6">{children}</div>
    </Modal>
  );
}

function Contenido({ cotizacion, tarifas, onCotizacion }) {
  const [inicial] = useState(() => borradorDeCotizacion(cotizacion));
  const [borrador, setBorrador] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [equiposDe, setEquiposDe] = useState(null);
  const [paso, setPaso] = useState(null);
  const [texto, setTexto] = useState('');
  const tabla = useMemo(() => ({ precios: indicePrecios(tarifas.precios), factores: tarifas.factores }), [tarifas]);
  const puede = (nombre) => cotizacion.pasos.includes(nombre);
  const editable = puede('editar');
  const cambiado = hayCambios(inicial, borrador);
  const problema = problemaCotizacion(borrador);
  const contexto = { moneda: borrador.moneda, tipoCambio: borrador.tipoCambio };
  const totales = calcularTotales(borrador.lineas, borrador.descuentoPct);
  const estado = ESTADOS_COTIZACION[cotizacion.estado];
  const cambiar = (cambios) => setBorrador(actual => ({ ...actual, ...cambios }));
  const cambiarLinea = (clave, cambios) => setBorrador(actual => ({ ...actual, lineas: actual.lineas.map(linea => (linea.clave === clave ? { ...linea, ...cambios } : linea)) }));
  const sinConfirmar = tarifas.tarifas.filter(item => !item.confirmadaEn && borrador.lineas.some(linea => linea.area === item.area && linea.servicioId)).map(item => item.nombre);

  /** Guarda si hace falta y sigue con el paso; así nunca se envía algo distinto de lo que se ve. */
  const ejecutar = async (trabajo, mensaje) => {
    setOcupado(true);
    try {
      let vigente = cotizacion;
      if (editable && cambiado) vigente = await negociacionesApi.guardarCotizacion(cotizacion.id, { ...cuerpoDeCotizacion(borrador), version: cotizacion.version });
      const nueva = trabajo ? await trabajo(vigente) : vigente;
      if (mensaje) toast.success(mensaje);
      onCotizacion(nueva);
      return nueva;
    } catch (error) {
      toast.error(error.message);
      setOcupado(false);
      return null;
    }
  };
  const hacerPaso = (nombre, cuerpo, mensaje) => ejecutar(vigente => negociacionesApi.pasoCotizacion(vigente.id, nombre, { version: vigente.version, ...cuerpo }), mensaje);
  const descargar = async () => {
    setOcupado(true);
    try {
      // El PDF sale de lo guardado, no de lo que está a medias en pantalla.
      const vigente = editable && cambiado ? await negociacionesApi.guardarCotizacion(cotizacion.id, { ...cuerpoDeCotizacion(borrador), version: cotizacion.version }) : cotizacion;
      const { descargarCotizacion } = await import('../pdf/CotizacionPdf');
      await descargarCotizacion(vigente);
      if (vigente !== cotizacion) onCotizacion(vigente);
    } catch (error) {
      toast.error(error.message);
    }
    setOcupado(false);
  };
  const abrirPaso = (nombre) => { setTexto(''); setPaso(nombre); };
  const lineaEquipos = borrador.lineas.find(linea => linea.clave === equiposDe);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={() => navegar(rutaDe('negociaciones', 'tablero', cotizacion.embudoId, cotizacion.negociacionId), { transicion: 'panel' })} className="flex items-center gap-1.5 text-[13px] font-semibold text-fg-muted hover:text-fg"><ArrowLeft className="h-4 w-4" aria-hidden="true" /> {cotizacion.negociacion}</button>
        <span className="ml-auto" />
        <Button size="sm" variant="secondary" disabled={ocupado || Boolean(problema) || !borrador.lineas.length} onClick={descargar}><FileDown className="h-4 w-4" aria-hidden="true" /> PDF</Button>
        {puede('pedirRevision') && <Button size="sm" variant="secondary" disabled={ocupado || Boolean(problema) || !borrador.lineas.length} onClick={() => hacerPaso('revision', {}, 'Enviada a revisión del área.')}>Pedir revisión</Button>}
        {puede('revisar') && <Button size="sm" variant="secondary" disabled={ocupado} onClick={async () => { const nueva = await hacerPaso('nueva', {}, null); if (nueva) navegar(rutaDe('negociaciones', 'cotizaciones', nueva.id)); }}>Hacer otra revisión</Button>}
        {puede('responder') && <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => abrirPaso('rechazo')}>No aceptó</Button>}
        {puede('responder') && <Button size="sm" disabled={ocupado} onClick={() => abrirPaso('aceptacion')}>El cliente aceptó</Button>}
        {puede('enviar') && <Button size="sm" disabled={ocupado || Boolean(problema) || !borrador.lineas.length} onClick={() => abrirPaso('envio')}>Marcar como enviada</Button>}
      </div>

      <header className="card flex flex-wrap items-start gap-x-8 gap-y-3 p-4 shadow-card">
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-3 font-mono text-[19px] font-semibold text-fg">{cotizacion.codigo} <ToneBadge tone={estado.tone}>{estado.label}</ToneBadge></h2>
          <p className="mt-1 text-[13.5px] text-fg">{cotizacion.cliente.nombre}{cotizacion.cliente.planta ? ` · planta ${cotizacion.cliente.planta}` : ''}</p>
          <p className="text-[12.5px] text-fg-muted">{[cotizacion.cliente.contacto, cotizacion.cliente.telefono, cotizacion.cliente.correo].filter(Boolean).join(' · ') || 'Sin contacto: complétalo en la negociación'}</p>
          <p className="mt-1 text-[12px] text-fg-subtle">{cotizacion.creadoPor}, {fechaHora(cotizacion.creadoEn)}{cotizacion.enviadaEn ? ` · enviada por ${cotizacion.enviadaPor}, ${fechaHora(cotizacion.enviadaEn)}` : ''}</p>
        </div>
        <div className="text-right">
          <p className="text-[12px] text-fg-muted">Total</p>
          <p className="text-[24px] font-semibold tabular-nums leading-tight text-fg">{importe(totales.total, borrador.moneda)}</p>
          {totales.descuento > 0 && <p className="text-[12.5px] text-fg-muted">{importe(totales.subtotal, borrador.moneda)} − {importe(totales.descuento, borrador.moneda)}</p>}
        </div>
        {cotizacion.historial.length > 1 && (
          <p className="flex w-full flex-wrap gap-x-3 border-t border-line pt-2 text-[12.5px] text-fg-muted">Revisiones:
            {cotizacion.historial.map(item => (item.id === cotizacion.id ? <span key={item.id} className="font-semibold text-fg">{item.revision}</span> : <button key={item.id} type="button" onClick={() => navegar(rutaDe('negociaciones', 'cotizaciones', item.id))} className="underline underline-offset-4 hover:text-fg">{item.revision} ({ESTADOS_COTIZACION[item.estado].label.toLowerCase()})</button>))}
          </p>
        )}
      </header>

      {cotizacion.motivo && <p className="rounded-xl border border-line bg-surface-2/60 px-4 py-2.5 text-[13px] text-fg">{cotizacion.motivo}</p>}
      {cotizacion.revisiones.length > 0 && (
        <ul className="flex flex-col gap-2">
          {cotizacion.revisiones.map(revision => (
            <li key={revision.area} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px]">
              <span className="font-semibold text-fg">{revision.nombre}</span>
              <ToneBadge tone={revision.estado === 'APROBADA' ? 'success' : revision.estado === 'OBSERVADA' ? 'warning' : 'neutral'}>{{ APROBADA: 'Aprobó', OBSERVADA: 'Observó', PENDIENTE: 'Por revisar' }[revision.estado]}</ToneBadge>
              <span className="min-w-0 flex-1 text-fg-muted">{revision.nota}{revision.respondidaPor ? ` (${revision.respondidaPor}, ${fechaHora(revision.respondidaEn)})` : ''}</span>
              {cotizacion.puedeRevisar.includes(revision.area) && (<><Button size="sm" variant="secondary" disabled={ocupado} onClick={() => abrirPaso(`observar-${revision.area}`)}>Observar</Button><Button size="sm" disabled={ocupado} onClick={() => hacerPaso('revision/respuesta', { area: revision.area, aprobar: true, nota: '' }, 'Revisión aprobada.')}>Aprobar</Button></>)}
            </li>
          ))}
        </ul>
      )}
      {editable && cotizacion.falta.length > 0 && !cambiado && borrador.lineas.length > 0 && <p className="flex items-center gap-2 text-[13px] text-fg-muted"><TriangleAlert className="h-4 w-4 flex-none text-warning" aria-hidden="true" /> Para enviarla falta {cotizacion.falta.join(', ')}.</p>}
      {sinConfirmar.length > 0 && editable && <p className="flex items-center gap-2 text-[13px] text-fg-muted"><TriangleAlert className="h-4 w-4 flex-none text-warning" aria-hidden="true" /> Los precios de {sinConfirmar.join(' y ')} todavía no fueron confirmados por el área.</p>}

      <section aria-label="Detalle" className="card shadow-card">
        {Object.entries(AREAS).filter(([area]) => borrador.lineas.some(linea => linea.area === area)).map(([area, nombre]) => (
          <div key={area}>
            <h3 className="border-b border-line bg-surface-2/60 px-4 py-2 text-[12.5px] font-semibold text-fg">{nombre}</h3>
            <ul>
              {borrador.lineas.map((linea, i) => (linea.area !== area ? null : (
                <Linea key={linea.clave} linea={linea} n={i + 1} tarifas={tarifas} tabla={tabla} contexto={contexto} editable={editable && !ocupado} onChange={(cambios) => cambiarLinea(linea.clave, cambios)}
                  onQuitar={() => cambiar({ lineas: borrador.lineas.filter(item => item.clave !== linea.clave) })} onEquipos={() => setEquiposDe(linea.clave)} />
              )))}
            </ul>
          </div>
        ))}
        {!borrador.lineas.length && <p className="px-4 py-8 text-center text-[13px] text-fg-muted">Agrega el primer servicio.</p>}
        {editable && (
          <div className="flex flex-wrap gap-2 border-t border-line p-3">
            {Object.entries(AREAS).map(([area, nombre]) => <Button key={area} size="sm" variant="secondary" disabled={ocupado} onClick={() => cambiar({ lineas: [...borrador.lineas, lineaNueva(area)] })}><Plus className="h-4 w-4" aria-hidden="true" /> {nombre}</Button>)}
          </div>
        )}
      </section>

      <section aria-label="Datos de la cotización" className="card grid gap-4 p-4 shadow-card sm:grid-cols-2 lg:grid-cols-4">
        <div><FieldLabel>Moneda</FieldLabel><Dropdown ariaLabel="Moneda" disabled={!editable || ocupado} value={borrador.moneda} onChange={(moneda) => cambiar({ moneda })} options={[{ value: 'BOB', label: 'Bolivianos' }, { value: 'USD', label: 'Dólares' }]} /></div>
        {borrador.moneda !== 'BOB' && <label className="block"><span className="field-label">Tipo de cambio <span className="font-normal text-fg-subtle">Bs por US$</span></span><input value={borrador.tipoCambio} disabled={!editable || ocupado} onChange={(event) => cambiar({ tipoCambio: event.target.value })} inputMode="decimal" className="field h-11 tabular-nums" /></label>}
        <label className="block"><span className="field-label">Descuento <span className="font-normal text-fg-subtle">% en servicios</span></span><input value={borrador.descuentoPct} disabled={!editable || ocupado} onChange={(event) => cambiar({ descuentoPct: event.target.value })} inputMode="decimal" placeholder="0" className="field h-11 tabular-nums" /></label>
        <label className="block"><span className="field-label">Validez <span className="font-normal text-fg-subtle">en días</span></span><input type="number" min={1} max={365} value={borrador.validezDias} disabled={!editable || ocupado} onChange={(event) => cambiar({ validezDias: event.target.value })} className="field h-11 tabular-nums" /></label>
        <label className="block sm:col-span-2"><span className="field-label">Presentación</span><textarea value={borrador.presentacion} disabled={!editable || ocupado} onChange={(event) => cambiar({ presentacion: event.target.value })} maxLength={600} rows={2} className="field min-h-[60px] py-2" /></label>
        <label className="block sm:col-span-2"><span className="field-label">Nota para el cliente <span className="font-normal text-fg-subtle">opcional</span></span><textarea value={borrador.nota} disabled={!editable || ocupado} onChange={(event) => cambiar({ nota: event.target.value })} maxLength={1000} rows={2} className="field min-h-[60px] py-2" /></label>
        <details className="sm:col-span-2 lg:col-span-4">
          <summary className="cursor-pointer text-[13px] font-semibold text-fg-muted hover:text-fg">Condiciones {borrador.condiciones ? `(${borrador.condiciones.length})` : '(salen solas al guardar)'}</summary>
          {borrador.condiciones && (
            <ul className="mt-3 flex flex-col gap-2">
              {borrador.condiciones.map((condicion, i) => (
                <li key={i} className="flex gap-2">
                  <div className="min-w-0 flex-1"><p className="text-[12.5px] font-semibold text-fg">{condicion.titulo}</p>
                    <textarea value={condicion.texto} disabled={!editable || ocupado} aria-label={condicion.titulo} onChange={(event) => cambiar({ condiciones: borrador.condiciones.map((item, j) => (j === i ? { ...item, texto: event.target.value } : item)) })} maxLength={2000} rows={2} className="field min-h-[52px] py-1.5 text-[12.5px]" /></div>
                  {editable && <button type="button" aria-label={`Quitar ${condicion.titulo}`} onClick={() => cambiar({ condiciones: borrador.condiciones.filter((_, j) => j !== i) })} className="mt-5 flex h-8 w-8 flex-none items-center justify-center rounded-lg text-fg-muted hover:bg-danger/10 hover:text-danger"><Trash2 className="h-4 w-4" aria-hidden="true" /></button>}
                </li>
              ))}
            </ul>
          )}
          {editable && borrador.condiciones && <button type="button" onClick={() => cambiar({ condiciones: null })} className="mt-2 text-[12.5px] font-semibold text-fg-muted underline underline-offset-4 hover:text-fg">Volver a las que corresponden a lo cotizado</button>}
        </details>
      </section>

      {puede('anular') && <button type="button" disabled={ocupado} onClick={() => abrirPaso('anulacion')} className="self-start text-[13px] font-semibold text-danger hover:underline">Anular esta cotización</button>}
      {editable && cambiado && (
        <div className="glass sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3">
          <p role="status" className={cn('min-w-0 flex-1 text-[13px]', problema ? 'text-danger' : 'text-fg-muted')}>{problema || 'Hay cambios sin guardar.'}</p>
          <Button variant="ghost" size="sm" disabled={ocupado} onClick={() => setBorrador(inicial)}>Descartar</Button>
          <Button size="sm" isLoading={ocupado} disabled={ocupado || Boolean(problema)} onClick={() => ejecutar(null, 'Cotización guardada.')}>Guardar</Button>
        </div>
      )}

      {lineaEquipos && cotizacion.cliente.codigo && <ElegirEquipos cliente={String(cotizacion.cliente.codigo).padStart(4, '0')} planta={cotizacion.cliente.planta} elegidos={lineaEquipos.equipos} onClose={() => setEquiposDe(null)}
        onElegir={(equipos) => cambiarLinea(lineaEquipos.clave, { equipos, cantidad: equipos.length > (leerNumero(lineaEquipos.cantidad) || 0) ? String(equipos.length) : lineaEquipos.cantidad })} />}
      {lineaEquipos && !cotizacion.cliente.codigo && <Modal title="Elegir balanzas" size="md" onClose={() => setEquiposDe(null)}><p className="px-6 py-8 text-[13.5px] text-fg-muted">Esta negociación todavía no tiene un cliente de DataMET. Elígelo en la ficha para ver sus balanzas, o cotiza por cantidad.</p></Modal>}
      {paso === 'envio' && (
        <PasoModal titulo="Marcar como enviada" boton="Marcar como enviada" ocupado={ocupado} onClose={() => setPaso(null)} onConfirmar={async (close) => { if (await hacerPaso('envio', {}, 'Cotización enviada.')) close(); else setPaso(null); }}>
          <p className="text-[13.5px] text-fg">DataMET+ no manda correos al cliente: descarga el PDF y envíaselo por el medio que uses. Después de esto ya no se modifica; para cambiarla se hace otra revisión.</p>
        </PasoModal>
      )}
      {paso === 'aceptacion' && (
        <PasoModal titulo="El cliente aceptó" boton="Registrar aceptación" ocupado={ocupado} onClose={() => setPaso(null)} onConfirmar={async (close) => { if (await hacerPaso('respuesta', { acepta: true, ordenCompra: texto, motivo: '' }, 'Aceptada. Se crearon las preórdenes de cada área.')) close(); else setPaso(null); }}>
          <p className="text-[13.5px] text-fg-muted">Se crea una orden de trabajo por confirmar en cada área y se avisa a su jefe.</p>
          <label className="block"><span className="field-label">Orden de compra <span className="font-normal text-fg-subtle">si la hay</span></span><input data-autofocus value={texto} onChange={(event) => setTexto(event.target.value)} maxLength={200} className="field h-11" /></label>
        </PasoModal>
      )}
      {['rechazo', 'anulacion'].includes(paso) && (
        <PasoModal titulo={paso === 'rechazo' ? 'El cliente no aceptó' : 'Anular cotización'} boton={paso === 'rechazo' ? 'Registrar' : 'Anular'} valido={paso === 'rechazo' || texto.trim().length >= 10} ocupado={ocupado} onClose={() => setPaso(null)}
          onConfirmar={async (close) => { if (await (paso === 'rechazo' ? hacerPaso('respuesta', { acepta: false, ordenCompra: '', motivo: texto }, 'Respuesta registrada.') : hacerPaso('anulacion', { motivo: texto }, 'Cotización anulada.'))) close(); else setPaso(null); }}>
          <label className="block"><span className="field-label">Motivo {paso === 'rechazo' && <span className="font-normal text-fg-subtle">opcional</span>}</span><input data-autofocus value={texto} onChange={(event) => setTexto(event.target.value)} maxLength={300} className="field h-11" /></label>
        </PasoModal>
      )}
      {paso?.startsWith('observar-') && (
        <PasoModal titulo="Observar la cotización" boton="Devolver con observación" valido={Boolean(texto.trim())} ocupado={ocupado} onClose={() => setPaso(null)} onConfirmar={async (close) => { if (await hacerPaso('revision/respuesta', { area: paso.split('-')[1], aprobar: false, nota: texto }, 'Observación enviada.')) close(); else setPaso(null); }}>
          <label className="block"><span className="field-label">Qué hay que corregir</span><textarea data-autofocus value={texto} onChange={(event) => setTexto(event.target.value)} maxLength={1000} rows={3} className="field min-h-[84px] py-2.5" /></label>
        </PasoModal>
      )}
    </div>
  );
}

/** Una cotización: detalle, revisión de las áreas, envío y respuesta del cliente. */
export function CotizacionEditor({ id }) {
  const load = useCallback(() => Promise.all([negociacionesApi.cotizacion(id), negociacionesApi.tarifas()]).then(([cotizacion, tarifas]) => ({ cotizacion, tarifas })), [id]);
  const { data, error, reload } = useResource(load);
  const [guardada, setGuardada] = useState(null);
  if (error) return <ErrorCarga titulo="No se pudo abrir la cotización." error={error} onRetry={reload} />;
  if (!data) return <Cargando label="Cargando la cotización" filas={6} />;
  const cotizacion = guardada?.id === id ? guardada : data.cotizacion;
  return <Contenido key={`${cotizacion.id}-${cotizacion.version}`} cotizacion={cotizacion} tarifas={data.tarifas} onCotizacion={setGuardada} />;
}

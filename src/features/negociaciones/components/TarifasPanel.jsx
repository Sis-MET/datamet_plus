import { useState } from 'react';
import { ArrowDown, ArrowUp, BadgeCheck, Download, Plus, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { EmptyState, Segmented, Switch } from '../../calibration/components/primitives';
import { Cargando, ErrorCarga } from '../../comercial/components/comunes';
import { fechaHora } from '../../comercial/domain/comercial';
import { useResource } from '../../system/hooks/useResource';
import { negociacionesApi } from '../api/negociaciones';
import { AREAS, borradorDeTarifa, claveNueva, cuerpoDeTarifa, leerNumero, problemaTarifa } from '../domain/cotizaciones';
import { hayCambios, moverElemento } from '../domain/negociaciones';

const CELDA = 'field h-9 rounded-lg px-2 text-[13px]';

/** Barra que aparece con cambios sin guardar; dice qué falta corregir. */
function BarraGuardar({ problema, guardando, onDescartar, onGuardar, texto = 'Hay cambios sin guardar.' }) {
  return (
    <div className="glass sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3">
      <p role="status" className={cn('min-w-0 flex-1 text-[13px]', problema ? 'text-danger' : 'text-fg-muted')}>{problema || texto}</p>
      <Button variant="ghost" size="sm" disabled={guardando} onClick={onDescartar}>Descartar</Button>
      <Button size="sm" isLoading={guardando} disabled={guardando || Boolean(problema)} onClick={onGuardar}>Guardar</Button>
    </div>
  );
}

const useGuardar = (accion, onGuardado, mensaje) => {
  const [guardando, setGuardando] = useState(false);
  const guardar = async (...args) => {
    setGuardando(true);
    try {
      onGuardado(await accion(...args));
      toast.success(mensaje);
    } catch (error) {
      toast.error(error.message);
      setGuardando(false);
    }
  };
  return { guardando, guardar };
};

/** Precios de un área: servicios en columnas y su clasificación de balanzas en filas. */
function ListaPrecios({ tarifa, precios, onGuardada }) {
  const [inicial] = useState(() => borradorDeTarifa(tarifa, precios));
  const [borrador, setBorrador] = useState(inicial);
  const { guardando, guardar } = useGuardar((confirmar) => negociacionesApi.guardarTarifa(tarifa.area, cuerpoDeTarifa(borrador, confirmar)), onGuardada, 'Precios guardados.');
  const cambiado = hayCambios(inicial, borrador);
  const cambiarFila = (grupo, clave, cambios) => setBorrador(actual => ({ ...actual, [grupo]: actual[grupo].map(item => (item.clave === clave ? { ...item, ...cambios } : item)) }));
  const cambiarPrecio = (clave, valor) => setBorrador(actual => ({ ...actual, precios: { ...actual.precios, [clave]: valor } }));
  const agregar = (grupo, fila) => setBorrador(actual => ({ ...actual, [grupo]: [...actual[grupo], { id: null, clave: claveNueva(), activo: true, nombre: '', ...fila }] }));
  const porCategoria = borrador.servicios.filter(item => item.porCategoria);
  const sueltos = borrador.servicios.filter(item => !item.porCategoria);
  const conCategorias = ['CAL', 'ST'].includes(tarifa.area);

  const precio = (clave, etiqueta, apagado) => {
    const valor = borrador.precios[clave] ?? '';
    return (
      <input value={valor} onChange={(event) => cambiarPrecio(clave, event.target.value)} inputMode="decimal" aria-label={etiqueta} placeholder="—"
        className={cn(CELDA, 'w-full min-w-[84px] text-right tabular-nums', valor !== '' && leerNumero(valor) === null && 'field-invalid', apagado && 'opacity-50')} />
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className={cn('flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-[13px]', tarifa.confirmadaEn ? 'border-line bg-surface text-fg-muted' : 'border-warning/40 bg-warning/[0.07] text-fg')}>
        {tarifa.confirmadaEn ? <BadgeCheck className="h-4 w-4 flex-none text-success" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4 flex-none text-warning" aria-hidden="true" />}
        <p className="min-w-0 flex-1">{tarifa.confirmadaEn ? `Precios vigentes, confirmados por ${tarifa.confirmadaPor} el ${fechaHora(tarifa.confirmadaEn)}.` : 'Estos precios vienen de DataMET y nadie los confirmó todavía. Revísalos: algunos son de 2025.'}</p>
        {!tarifa.confirmadaEn && borrador.servicios.length > 0 && <Button size="sm" variant="secondary" disabled={guardando || cambiado} onClick={() => guardar(true)}>Confirmar que están vigentes</Button>}
      </div>

      {conCategorias && (
        <section aria-label={`Precios de ${tarifa.nombre} por categoría`} className="card overflow-x-auto shadow-card">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-line align-bottom">
                <th scope="col" className="sticky left-0 z-[1] min-w-[240px] bg-surface px-3 py-2 text-[12px] font-medium text-fg-muted">Categoría</th>
                {porCategoria.map(servicio => (
                  <th key={servicio.clave} scope="col" className="min-w-[136px] px-1.5 py-2">
                    <textarea rows={3} value={servicio.nombre} onChange={(event) => cambiarFila('servicios', servicio.clave, { nombre: event.target.value })} aria-label="Nombre del servicio" maxLength={120}
                      className={cn('field min-h-[62px] resize-none rounded-lg px-2 py-1.5 text-[12px] font-semibold leading-snug', !servicio.activo && 'line-through opacity-60')} />
                    <label className="mt-1 flex items-center gap-1.5 text-[11.5px] font-normal text-fg-muted"><input type="checkbox" checked={servicio.activo} onChange={(event) => cambiarFila('servicios', servicio.clave, { activo: event.target.checked })} /> Se ofrece</label>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {borrador.categorias.map(categoria => (
                <tr key={categoria.clave} className="border-b border-line last:border-0">
                  <th scope="row" className="sticky left-0 z-[1] bg-surface px-3 py-2 font-normal">
                    <span className="flex items-center gap-2">
                      <input type="checkbox" checked={categoria.activo} onChange={(event) => cambiarFila('categorias', categoria.clave, { activo: event.target.checked })} aria-label={`${categoria.nombre || 'Categoría'} en uso`} title="En uso" />
                      <input value={categoria.nombre} onChange={(event) => cambiarFila('categorias', categoria.clave, { nombre: event.target.value })} maxLength={80} aria-label="Nombre de la categoría" placeholder="Nombre" className={cn(CELDA, 'font-semibold', !categoria.activo && 'line-through opacity-60')} />
                    </span>
                    <input value={categoria.detalle} onChange={(event) => cambiarFila('categorias', categoria.clave, { detalle: event.target.value })} maxLength={200} aria-label={`Qué balanzas son ${categoria.nombre}`} placeholder="Qué balanzas entran" className="mt-1 w-full bg-transparent pl-6 text-[12px] text-fg-muted outline-none placeholder:text-fg-subtle focus-visible:underline" />
                  </th>
                  {porCategoria.map(servicio => <td key={servicio.clave} className="px-1.5 py-2 align-top">{precio(`${servicio.clave}|${categoria.clave}`, `${servicio.nombre}, ${categoria.nombre}, en bolivianos`, !servicio.activo || !categoria.activo)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap gap-2 border-t border-line p-3">
            <Button size="sm" variant="secondary" onClick={() => agregar('categorias', { detalle: '' })}><Plus className="h-4 w-4" aria-hidden="true" /> Categoría</Button>
            <Button size="sm" variant="secondary" onClick={() => agregar('servicios', { codigo: '', unidad: 'balanza', porCategoria: true })}><Plus className="h-4 w-4" aria-hidden="true" /> Servicio por categoría</Button>
          </div>
        </section>
      )}

      <section aria-label="Precios únicos" className="card p-3 shadow-card">
        {conCategorias && <p className="px-1 pb-2 text-[12.5px] text-fg-muted">Servicios con un solo precio, sin categoría</p>}
        <ul className="flex flex-col gap-2">
          {sueltos.map(servicio => (
            <li key={servicio.clave} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <input type="checkbox" checked={servicio.activo} onChange={(event) => cambiarFila('servicios', servicio.clave, { activo: event.target.checked })} aria-label={`${servicio.nombre || 'Servicio'} se ofrece`} title="Se ofrece" />
              <input value={servicio.nombre} onChange={(event) => cambiarFila('servicios', servicio.clave, { nombre: event.target.value })} maxLength={120} aria-label="Nombre" placeholder="Nombre" className={cn(CELDA, 'min-w-0 flex-1 font-medium', !servicio.activo && 'line-through opacity-60')} />
              <div className="w-[120px] flex-none">{precio(`${servicio.clave}|`, `${servicio.nombre}, en bolivianos`, !servicio.activo)}</div>
            </li>
          ))}
          {!sueltos.length && <li className="px-1 text-[13px] text-fg-muted">Todavía no hay ninguno.</li>}
        </ul>
        <Button size="sm" variant="secondary" className="mt-3" onClick={() => agregar('servicios', { codigo: '', unidad: '', porCategoria: false })}><Plus className="h-4 w-4" aria-hidden="true" /> Agregar</Button>
      </section>
      <p className="text-[12.5px] text-fg-muted">Precios en bolivianos. Una casilla vacía significa que ese servicio no se ofrece en esa categoría. Los precios anteriores se conservan, y una cotización ya guardada no cambia.</p>
      {cambiado && <BarraGuardar problema={problemaTarifa(borrador)} guardando={guardando} onDescartar={() => setBorrador(inicial)} onGuardar={() => guardar(false)} texto="Al guardar, los precios quedan vigentes a tu nombre." />}
    </div>
  );
}

function Recargos({ factores, onGuardados }) {
  const preparar = () => factores.map(item => ({ ...item, factor: String(item.factor).replace('.', ','), clave: `f${item.id}` }));
  const [inicial] = useState(preparar);
  const [lista, setLista] = useState(inicial);
  const { guardando, guardar } = useGuardar(() => negociacionesApi.guardarFactores(lista.map(({ clave: _, ...item }) => item)), onGuardados, 'Recargos guardados.');
  const cambiar = (clave, cambios) => setLista(actual => actual.map(item => (item.clave === clave ? { ...item, ...cambios } : item)));
  const problema = lista.some(item => !item.nombre.trim()) ? 'Hay un recargo sin nombre.' : lista.some(item => !(leerNumero(item.factor) > 0)) ? 'Hay un factor que no es un número mayor que cero.' : null;
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Recargos" className="card flex flex-col gap-2 p-4 shadow-card">
        <p className="text-[13px] text-fg-muted">Multiplican el precio de lista. Quien cotiza los marca en cada línea.</p>
        {lista.map(item => (
          <div key={item.clave} className="flex items-center gap-2">
            <input type="checkbox" checked={item.activo} onChange={(event) => cambiar(item.clave, { activo: event.target.checked })} aria-label={`${item.nombre || 'Recargo'} en uso`} />
            <input value={item.nombre} onChange={(event) => cambiar(item.clave, { nombre: event.target.value })} maxLength={80} aria-label="Nombre del recargo" className={cn(CELDA, 'min-w-0 flex-1 font-medium')} />
            <span className="text-[13px] text-fg-muted" aria-hidden="true">×</span>
            <input value={item.factor} onChange={(event) => cambiar(item.clave, { factor: event.target.value })} inputMode="decimal" aria-label={`Factor de ${item.nombre}`} className={cn(CELDA, 'w-[84px] flex-none text-right tabular-nums')} />
          </div>
        ))}
        <Button size="sm" variant="secondary" className="mt-1 self-start" onClick={() => setLista(actual => [...actual, { id: null, clave: claveNueva(), nombre: '', factor: '1', activo: true }])}><Plus className="h-4 w-4" aria-hidden="true" /> Agregar recargo</Button>
      </section>
      {hayCambios(inicial, lista) && <BarraGuardar problema={problema} guardando={guardando} onDescartar={() => setLista(inicial)} onGuardar={() => guardar()} />}
    </div>
  );
}

const CUANDO = [{ value: 'TODAS', label: 'En todas' }, { value: 'CAL', label: 'Con calibración' }, { value: 'ST', label: 'Con soporte técnico' }, { value: 'COM', label: 'Con repuestos' }];

function Condiciones({ condiciones, onGuardadas }) {
  const [inicial] = useState(() => condiciones.map(item => ({ ...item, clave: `c${item.id}` })));
  const [lista, setLista] = useState(inicial);
  const { guardando, guardar } = useGuardar(() => negociacionesApi.guardarCondiciones(lista.map(({ clave: _, ...item }) => item)), onGuardadas, 'Condiciones guardadas.');
  const cambiar = (clave, cambios) => setLista(actual => actual.map(item => (item.clave === clave ? { ...item, ...cambios } : item)));
  const problema = lista.some(item => !item.titulo.trim() || !item.texto.trim()) ? 'Hay una condición sin título o sin texto.' : null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-[13px] text-fg-muted">Salen solas según lo que incluye la cotización, en este orden y agrupadas por título. Cambiarlas no toca las cotizaciones ya enviadas.</p>
      <ol className="flex flex-col gap-2">
        {lista.map((item, i) => (
          <li key={item.clave} className={cn('card flex flex-col gap-2 p-3 shadow-card', !item.activo && 'opacity-60')}>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" aria-label="Subir" disabled={i === 0} onClick={() => setLista(actual => moverElemento(actual, i, i - 1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-fg/[0.06] disabled:opacity-30"><ArrowUp className="h-4 w-4" aria-hidden="true" /></button>
              <button type="button" aria-label="Bajar" disabled={i === lista.length - 1} onClick={() => setLista(actual => moverElemento(actual, i, i + 1))} className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-fg/[0.06] disabled:opacity-30"><ArrowDown className="h-4 w-4" aria-hidden="true" /></button>
              <input value={item.titulo} onChange={(event) => cambiar(item.clave, { titulo: event.target.value })} maxLength={150} aria-label="Título de la condición" placeholder="Título" className={cn(CELDA, 'min-w-[180px] flex-1 font-semibold')} />
              <Dropdown size="sm" className="w-[180px]" ariaLabel="Cuándo sale" value={item.area} onChange={(area) => cambiar(item.clave, { area })} options={CUANDO} />
              <label className="flex items-center gap-1.5 text-[12.5px] text-fg-muted"><input type="checkbox" checked={item.activo} onChange={(event) => cambiar(item.clave, { activo: event.target.checked })} /> En uso</label>
            </div>
            <textarea value={item.texto} onChange={(event) => cambiar(item.clave, { texto: event.target.value })} maxLength={2000} rows={2} aria-label={`Texto de ${item.titulo}`} placeholder="Texto" className="field min-h-[56px] py-2 text-[13px]" />
          </li>
        ))}
      </ol>
      <Button size="sm" variant="secondary" className="self-start" onClick={() => setLista(actual => [...actual, { id: null, clave: claveNueva(), area: 'TODAS', titulo: '', texto: '', predeterminada: true, activo: true }])}><Plus className="h-4 w-4" aria-hidden="true" /> Agregar condición</Button>
      {hayCambios(inicial, lista) && <BarraGuardar problema={problema} guardando={guardando} onDescartar={() => setLista(inicial)} onGuardar={() => guardar()} />}
    </div>
  );
}

function Ajustes({ ajustes, onGuardados }) {
  const [form, setForm] = useState(ajustes);
  const { guardando, guardar } = useGuardar(() => negociacionesApi.guardarAjustes(form), onGuardados, 'Ajustes guardados.');
  const cambiar = (cambios) => setForm(actual => ({ ...actual, ...cambios }));
  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Ajustes de las cotizaciones" className="card flex flex-col gap-5 p-4 shadow-card">
        <label className="block max-w-[220px]"><span className="field-label">Validez <span className="font-normal text-fg-subtle">en días</span></span>
          <input type="number" min={1} max={365} value={form.validezDias} onChange={(event) => cambiar({ validezDias: event.target.value })} className="field h-11 tabular-nums" /></label>
        <label className="block"><span className="field-label">Texto de presentación</span>
          <textarea value={form.presentacion} onChange={(event) => cambiar({ presentacion: event.target.value })} maxLength={600} rows={3} className="field min-h-[76px] py-2.5" /></label>
        <Switch checked={form.revisionCal} onChange={(revisionCal) => cambiar({ revisionCal })} label="Calibración revisa antes de enviar" description="Encendido, una cotización con calibraciones no se puede enviar sin su visto bueno. Apagado, la revisión se puede pedir, pero no es obligatoria." />
        <Switch checked={form.revisionSt} onChange={(revisionSt) => cambiar({ revisionSt })} label="Soporte técnico revisa antes de enviar" description="Lo mismo para los servicios de soporte." />
      </section>
      {hayCambios(ajustes, form) && <BarraGuardar problema={null} guardando={guardando} onDescartar={() => setForm(ajustes)} onGuardar={() => guardar()} />}
    </div>
  );
}

/** Tarifas y condiciones: los precios de cada área, los recargos, los textos y los ajustes. */
export function TarifasPanel() {
  const { data, error, reload } = useResource(negociacionesApi.tarifas);
  const [parte, setParte] = useState('CAL');
  const [ronda, setRonda] = useState(0);
  const [importando, setImportando] = useState(false);
  if (error) return <ErrorCarga titulo="No se pudieron cargar las tarifas." error={error} onRetry={reload} />;
  if (!data) return <Cargando label="Cargando las tarifas" />;

  // Cada guardado vuelve a leer todo y monta el editor con lo guardado.
  const guardado = () => { setRonda(valor => valor + 1); reload(); };
  const importar = async () => {
    setImportando(true);
    try { await negociacionesApi.importarTarifas(); toast.success('Precios y condiciones copiados. Falta que cada área los confirme.'); guardado(); } catch (err) { toast.error(err.message); }
    setImportando(false);
  };
  const vacio = data.tarifas.every(tarifa => !tarifa.servicios.length) && !data.condiciones.length;
  const tarifa = data.tarifas.find(item => item.area === parte);
  const clave = `${parte}-${ronda}-${tarifa?.version ?? data.ajustes.version}-${data.condiciones.length}-${data.factores.length}`;

  return (
    <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-4">
      <Segmented label="Qué configurar" value={parte} onChange={setParte} options={[...Object.entries(AREAS).map(([value, label]) => ({ value, label })), { value: 'RECARGOS', label: 'Recargos' }, { value: 'CONDICIONES', label: 'Condiciones' }, { value: 'AJUSTES', label: 'Ajustes' }]} />
      {vacio && (
        <EmptyState icon={Download} title="Todavía no hay precios" action={<Button isLoading={importando} disabled={importando} onClick={importar}>Copiar los de DataMET</Button>}>
          Puedes empezar con los precios, la clasificación y las condiciones del cotizador de escritorio, o cargarlos a mano. DataMET no se modifica.
        </EmptyState>
      )}
      {tarifa && <ListaPrecios key={clave} tarifa={tarifa} precios={data.precios} onGuardada={guardado} />}
      {parte === 'RECARGOS' && <Recargos key={clave} factores={data.factores} onGuardados={guardado} />}
      {parte === 'CONDICIONES' && <Condiciones key={clave} condiciones={data.condiciones} onGuardadas={guardado} />}
      {parte === 'AJUSTES' && <Ajustes key={`${ronda}-${data.ajustes.version}`} ajustes={data.ajustes} onGuardados={guardado} />}
    </div>
  );
}

import { useId } from 'react';
import { cn } from '../../../shared/utils/cn';
import { Dropdown } from '../../calibration/components/Dropdown';
import { FieldLabel } from '../../calibration/components/primitives';
import { INCLUYE, MONEDAS } from '../domain/negociaciones';
import { usePlantas } from '../hooks/usePlantas';
import { BuscadorCliente } from './BuscadorCliente';
import { CupoFecha } from './Cupo';

function Campo({ label, hint, className, resaltado, children }) {
  const id = useId();
  return (
    <div className={cn('min-w-0', className)} data-falta={resaltado || undefined}>
      <FieldLabel htmlFor={id} hint={hint}>{label}{resaltado && <span className="ml-1.5 font-semibold text-danger">falta</span>}</FieldLabel>
      {children(id)}
    </div>
  );
}

/**
 * Datos de una negociación. Solo el título es obligatorio aquí: lo demás lo
 * pide, si el área quiere, la etapa. `faltan` marca los campos que pidió una
 * etapa a la que no se pudo pasar.
 */
export function FormularioFicha({ form, onChange, personal, faltan = [], disabled, conMotivo = false }) {
  const plantas = usePlantas(form.clienteCodigo);
  const cambiar = (campo) => (event) => onChange({ [campo]: event.target.value });
  const falta = (...campos) => campos.some(campo => faltan.includes(campo));
  const texto = (campo, extra = {}) => (id) => (
    <input id={id} value={form[campo]} onChange={cambiar(campo)} disabled={disabled} autoComplete="off" className="field h-11" {...extra} />
  );
  // Quien ya no trabaja aquí no está en la lista, pero su ficha lo sigue mostrando.
  const fuera = form.responsableId && !personal.some(persona => persona.id === form.responsableId);
  const responsables = [{ value: '', label: 'Sin responsable' }, ...personal.map(persona => ({ value: persona.id, label: persona.nombre, hint: persona.area || undefined })),
    ...(fuera ? [{ value: form.responsableId, label: form.responsableNombre || 'Usuario desactivado', hint: 'desactivado' }] : [])];

  return (
    <fieldset disabled={disabled} className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
      <Campo label="Título" className="sm:col-span-2">
        {(id) => <input id={id} data-autofocus value={form.titulo} onChange={cambiar('titulo')} maxLength={255} placeholder="Ej.: Calibración de 8 balanzas, planta El Alto" autoComplete="off" className="field h-11 font-medium" />}
      </Campo>

      <Campo label="Cliente de DataMET" resaltado={falta('cliente')}>
        {(id) => (
          <BuscadorCliente
            id={id}
            form={form}
            onElegir={(cliente) => onChange({
              clienteCodigo: cliente.codigo,
              clienteNombre: cliente.nombre,
              plantaCodigo: '',
              // Solo completa lo que está vacío: no pisa lo que ya se escribió.
              contacto: form.contacto || cliente.contacto || '',
              telefono: form.telefono || cliente.telefono || '',
              correo: form.correo || cliente.correo || '',
            })}
            onQuitar={() => onChange({ clienteCodigo: '', clienteNombre: '', plantaCodigo: '' })}
          />
        )}
      </Campo>
      {form.clienteCodigo ? (
        <Campo label="Planta" resaltado={falta('planta')}>
          {(id) => (
            <Dropdown id={id} ariaLabel="Planta" value={form.plantaCodigo} onChange={(plantaCodigo) => onChange({ plantaCodigo })} disabled={disabled}
              options={[{ value: '', label: 'Sin planta' }, ...plantas.map(planta => ({ value: planta.codigo_planta, label: `${planta.codigo_planta} · ${planta.dir || 'sin dirección'}`, hint: planta.localidad || undefined }))]} />
          )}
        </Campo>
      ) : (
        <Campo label="Empresa" hint="si todavía no es cliente" resaltado={falta('cliente')}>{texto('empresa', { maxLength: 255 })}</Campo>
      )}

      <Campo label="Contacto" resaltado={falta('contacto')}>{texto('contacto', { maxLength: 150 })}</Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo label="Teléfono" resaltado={falta('telefono')}>{texto('telefono', { maxLength: 60, inputMode: 'tel' })}</Campo>
        <Campo label="Correo" resaltado={falta('telefono')}>{texto('correo', { maxLength: 150, type: 'email' })}</Campo>
      </div>

      <div className="sm:col-span-2">
        <p className="field-label">Qué incluye{falta('incluye') && <span className="ml-1.5 font-semibold text-danger">falta</span>}</p>
        <div className="flex flex-wrap gap-2">
          {INCLUYE.map(item => (
            <label key={item.clave} className={cn('flex h-10 cursor-pointer items-center gap-2 rounded-xl border px-3 text-[13px] font-medium transition-colors',
              form[item.clave] ? 'border-fg/40 bg-fg/[0.06] text-fg' : 'border-line-strong text-fg-muted hover:bg-surface-2')}>
              <input type="checkbox" checked={form[item.clave]} onChange={(event) => onChange({ [item.clave]: event.target.checked })} className="h-4 w-4 accent-[rgb(var(--c-accent))]" />
              {item.nombre}
            </label>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
        <Campo label="Monto" resaltado={falta('monto')}>{texto('monto', { inputMode: 'decimal', placeholder: '0,00', className: 'field h-11 tabular-nums' })}</Campo>
        <Campo label="Moneda">
          {(id) => <Dropdown id={id} ariaLabel="Moneda" value={form.moneda} onChange={(moneda) => onChange({ moneda })} disabled={disabled} options={Object.entries(MONEDAS).map(([value, label]) => ({ value, label }))} />}
        </Campo>
      </div>
      <Campo label="Responsable" hint={!form.responsableId && form.responsableNombre ? `en Bitrix24: ${form.responsableNombre}` : undefined} resaltado={falta('responsable')}>
        {(id) => <Dropdown id={id} ariaLabel="Responsable" value={form.responsableId} onChange={(responsableId) => onChange({ responsableId })} disabled={disabled} options={responsables} />}
      </Campo>

      <Campo label="Cotización" resaltado={falta('cotizacion')}>{texto('cotizacion', { maxLength: 400 })}</Campo>
      <Campo label="Orden de compra" resaltado={falta('ordenCompra')}>{texto('ordenCompra', { maxLength: 200 })}</Campo>
      <Campo label="Fecha prevista" hint="cierre o servicio" resaltado={falta('fechaPrevista')}>
        {(id) => (<>{texto('fechaPrevista', { type: 'date', className: 'field h-11 tabular-nums' })(id)}<CupoFecha fecha={form.fechaPrevista} areas={[form.incluyeCal && 'CAL', form.incluyeSt && 'ST'].filter(Boolean)} /></>)}
      </Campo>
      {(conMotivo || form.motivoPerdida || falta('motivoPerdida')) && (
        <Campo label="Motivo de la pérdida" resaltado={falta('motivoPerdida')}>{texto('motivoPerdida', { maxLength: 300 })}</Campo>
      )}
      <Campo label="Descripción" className="sm:col-span-2">
        {(id) => <textarea id={id} value={form.descripcion} onChange={cambiar('descripcion')} maxLength={2000} rows={3} className="field min-h-[84px] py-2.5" />}
      </Campo>
    </fieldset>
  );
}

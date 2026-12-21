import { useState } from 'react';
import { AlertCircle, FileText, Loader2, RotateCcw, RotateCw, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '../../../shared/components/ui/Button';
import { useResource } from '../../system/hooks/useResource';
import { soporteApi } from '../api/soporte';
import { fechaHora } from '../domain/informe';
import { TIPOS_SERVICIO } from '../domain/plantillas';
import { MODULOS } from '../domain/propios';
import { NIVELES } from '../domain/tolerancias';
import { olvidarAjustesFormato } from '../hooks/useAjustesFormato';

const LISTAS = [
  { clave: 'estados', label: 'Estados al recibir y al entregar' },
  { clave: 'componentes', label: 'Componentes (clasificación de la falla)' },
  { clave: 'fallas', label: 'Fallas' },
  { clave: 'causas', label: 'Causas probables' },
  { clave: 'ajustes', label: 'Tipos de ajuste' },
];

const OPCIONES_NIVEL = Object.entries(NIVELES).map(([value, label]) => ({ value, label: label.charAt(0).toUpperCase() + label.slice(1) }));

/** Contenido como se edita: las listas como texto, una opción por línea. */
const aBorrador = (contenido) => ({
  ...structuredClone(contenido),
  listas: Object.fromEntries(Object.entries(contenido.listas).map(([clave, lista]) => [clave, lista.join('\n')])),
});

const aContenido = (borrador) => ({
  ...borrador,
  tolerancias: { ...borrador.tolerancias, factorServicio: Number(String(borrador.tolerancias.factorServicio).replace(',', '.')) },
  listas: Object.fromEntries(Object.entries(borrador.listas).map(([clave, texto]) => [
    clave,
    [...new Set(texto.split('\n').map(linea => linea.trim()).filter(Boolean))],
  ])),
});

const checkbox = 'h-4 w-4 shrink-0 accent-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-fg';

function SelectorNivel({ id, label, value, onChange }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="field-label">{label}</label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} className="field h-11 font-medium">
        {OPCIONES_NIVEL.map(opcion => <option key={opcion.value} value={opcion.value}>{opcion.label}</option>)}
      </select>
    </div>
  );
}

/**
 * Configuración del formato nuevo del informe (fase B): la tolerancia de
 * referencia de las pruebas, las listas del formulario y qué módulos usa cada
 * tipo de informe. La cambia el jefe de área; mientras el formato está en
 * prueba solo afecta la vista previa.
 */
export function FormatoInformePanel() {
  const { data, error, loading, reload } = useResource(soporteApi.formato);
  const [guardado, setGuardado] = useState(null);
  const [borrador, setBorrador] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [fallo, setFallo] = useState(null);
  const actual = guardado || data;
  const editado = borrador || (actual ? aBorrador(actual.contenido) : null);
  const cambios = Boolean(actual && borrador) && JSON.stringify(aContenido(borrador)) !== JSON.stringify(actual.contenido);
  const porDefecto = Boolean(actual) && JSON.stringify(aContenido(editado)) === JSON.stringify(actual.porDefecto);
  const bloqueado = !actual?.puedeEditar || guardando;

  const cambiar = (seccion, clave, valor) => setBorrador({ ...editado, [seccion]: { ...editado[seccion], [clave]: valor } });
  const alternarTipo = (seccion, clave, tipo, marcado) => {
    const lista = editado[seccion][clave];
    cambiar(seccion, clave, marcado ? [...lista, tipo] : lista.filter(otro => otro !== tipo));
  };

  const recargar = () => {
    setBorrador(null);
    setGuardado(null);
    setFallo(null);
    reload();
  };

  const guardar = async () => {
    setGuardando(true);
    setFallo(null);
    try {
      const nuevo = await soporteApi.guardarFormato({ version: actual.version, contenido: aContenido(editado) });
      olvidarAjustesFormato();
      setGuardado(nuevo);
      setBorrador(null);
      toast.success('Formato del informe actualizado.');
    } catch (failure) {
      setFallo(failure.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section aria-labelledby="formato-titulo" className="max-w-5xl rounded-2xl border border-line bg-surface p-4 sm:p-6">
      <div className="flex items-center gap-2.5">
        <FileText className="h-5 w-5 text-fg-muted" aria-hidden="true" />
        <h2 id="formato-titulo" className="text-lg font-semibold text-fg">Formato nuevo del informe</h2>
        <span className="cal-badge cal-tone-info">En prueba</span>
      </div>
      <p className="mt-2 max-w-prose text-sm leading-relaxed text-fg-muted">
        Cómo se evalúan las pruebas, qué opciones ofrece el formulario y qué módulos usa cada tipo de informe. Mientras el formato
        está en prueba, solo cambia la vista previa: el informe se emite con el formato actual.
      </p>

      {loading && (
        <p role="status" className="mt-5 flex items-center gap-2 text-sm text-fg-muted">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Cargando configuración…
        </p>
      )}
      {(error || fallo) && (
        <div role="alert" className="mt-5 flex flex-wrap items-center gap-3 rounded-xl border border-danger/30 p-3 text-sm text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{fallo || error.message}</span>
          <Button variant="secondary" onClick={recargar} disabled={guardando || loading}>
            <RotateCw className="h-4 w-4" aria-hidden="true" /> Recargar configuración
          </Button>
        </div>
      )}
      {actual && !actual.migracion && (
        <p role="note" className="mt-5 rounded-xl border border-warning/40 bg-warning/5 p-3 text-sm text-fg">
          Falta la migración 043 en la base de datos: rigen los valores por defecto y no se pueden guardar cambios.
        </p>
      )}

      {/* min-w-0: un fieldset se ensancha hasta su contenido; sin esto la tabla de
          módulos desbordaría la página en el teléfono en vez de desplazarse. */}
      {editado && !loading && !error && (
        <fieldset disabled={bloqueado} className="mt-5 flex min-w-0 flex-col gap-6">
          <div className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold text-fg">Tolerancia de referencia</h3>
            <p className="max-w-prose text-[13px] leading-relaxed text-fg-muted">
              Error máximo permitido (emp) de OIML R 76-1 según la clase de exactitud del instrumento, el que aplica IBMETRO al
              verificar. Es una referencia para el cliente. Sin la clase, las pruebas salen sin evaluar.
            </p>
            <label className="flex w-max cursor-pointer items-center gap-2.5 text-sm text-fg">
              <input
                type="checkbox"
                className={checkbox}
                checked={editado.tolerancias.evaluar}
                onChange={(event) => cambiar('tolerancias', 'evaluar', event.target.checked)}
              />
              Evaluar las pruebas con ✓ / ✗
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0">
                <label htmlFor="formato-factor" className="field-label">Factor del emp en servicio</label>
                <input
                  id="formato-factor"
                  inputMode="decimal"
                  aria-describedby="formato-factor-ayuda"
                  value={editado.tolerancias.factorServicio}
                  onChange={(event) => cambiar('tolerancias', 'factorServicio', event.target.value)}
                  className="field h-11 font-medium tabular-nums"
                />
                <p id="formato-factor-ayuda" className="mt-1 text-[12px] text-fg-muted">Veces el emp de verificación inicial. OIML R 76-1: 2.</p>
              </div>
              <SelectorNivel id="formato-antes" label="Antes del servicio" value={editado.tolerancias.antes} onChange={valor => cambiar('tolerancias', 'antes', valor)} />
              <SelectorNivel id="formato-despues" label="Después del servicio" value={editado.tolerancias.despues} onChange={valor => cambiar('tolerancias', 'despues', valor)} />
              <SelectorNivel
                id="formato-ajuste"
                label="Después del servicio, si hubo ajuste"
                value={editado.tolerancias.despuesConAjuste}
                onChange={valor => cambiar('tolerancias', 'despuesConAjuste', valor)}
              />
            </div>
            <div>
              <p className="field-label">Servicios con ajuste (rige «Después del servicio, si hubo ajuste»)</p>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {TIPOS_SERVICIO.map(tipo => (
                  <label key={tipo.value} className="flex cursor-pointer items-center gap-2 text-[13px] text-fg">
                    <input
                      type="checkbox"
                      className={checkbox}
                      checked={editado.tolerancias.tiposConAjuste.includes(tipo.value)}
                      onChange={(event) => alternarTipo('tolerancias', 'tiposConAjuste', tipo.value, event.target.checked)}
                    />
                    {tipo.corto}
                  </label>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-fg">Módulos de cada tipo de informe</h3>
            <p className="max-w-prose text-[13px] leading-relaxed text-fg-muted">
              El formulario ofrece los módulos marcados y el informe los imprime cuando tienen datos.
            </p>
            <div className="overflow-x-auto rounded-xl border border-line">
              <table className="w-full min-w-[44rem] text-[13px]">
                <caption className="sr-only">Módulos que usa cada tipo de informe</caption>
                <thead>
                  <tr className="border-b border-line text-left text-[12px] text-fg-muted">
                    <th scope="col" className="px-3 py-2 font-medium">Módulo</th>
                    {TIPOS_SERVICIO.map(tipo => (
                      <th key={tipo.value} scope="col" className="px-2 py-2 text-center font-medium" title={tipo.label}>{tipo.value}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {MODULOS.map(modulo => (
                    <tr key={modulo.value}>
                      <th scope="row" className="px-3 py-2 text-left font-medium text-fg">{modulo.label}</th>
                      {TIPOS_SERVICIO.map(tipo => (
                        <td key={tipo.value} className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            className={checkbox}
                            aria-label={`${modulo.label} en ${tipo.label}`}
                            checked={editado.modulos[modulo.value].includes(tipo.value)}
                            onChange={(event) => alternarTipo('modulos', modulo.value, tipo.value, event.target.checked)}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 className="text-sm font-semibold text-fg">Opciones del formulario</h3>
            <p className="max-w-prose text-[13px] leading-relaxed text-fg-muted">
              Una opción por línea. El formulario las sugiere y también admite otro texto.
            </p>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {LISTAS.map(lista => (
                <div key={lista.clave} className="min-w-0">
                  <label htmlFor={`formato-lista-${lista.clave}`} className="field-label">{lista.label}</label>
                  <textarea
                    id={`formato-lista-${lista.clave}`}
                    rows={Math.min(10, Math.max(4, editado.listas[lista.clave].split('\n').length + 1))}
                    value={editado.listas[lista.clave]}
                    onChange={(event) => cambiar('listas', lista.clave, event.target.value)}
                    className="field resize-y py-2.5 leading-relaxed"
                  />
                </div>
              ))}
            </div>
          </div>
        </fieldset>
      )}

      {editado && !loading && !error && (
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          {actual.puedeEditar && (
            <Button onClick={guardar} disabled={!cambios || guardando} isLoading={guardando}>
              <Save className="h-4 w-4" aria-hidden="true" /> Guardar formato
            </Button>
          )}
          {cambios && <Button variant="ghost" onClick={() => { setBorrador(null); setFallo(null); }} disabled={guardando}>Descartar cambios</Button>}
          {actual.puedeEditar && !porDefecto && (
            <Button variant="ghost" onClick={() => setBorrador(aBorrador(actual.porDefecto))} disabled={guardando}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Valores por defecto
            </Button>
          )}
          {!cambios && actual.actualizadoEn && (
            <p className="text-xs text-fg-muted">Actualizado por {actual.actualizadoPor} · {fechaHora(actual.actualizadoEn)}</p>
          )}
        </div>
      )}
    </section>
  );
}

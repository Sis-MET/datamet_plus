import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { AlertCircle, ChevronDown, FileText, PackageCheck, RefreshCw, Search, ShieldCheck, UserRound } from 'lucide-react';
import { Button } from '../../../shared/components/ui/Button';
import { cn } from '../../../shared/utils/cn';
import { useResource } from '../../system/hooks/useResource';
import { calibrationApi } from '../api/calibration';
import { formatDate } from '../domain/format';
import {
  CALIDADES, agruparPorSeca, conUnidad, contarCalidades, filtrarServicios, instrumentoTexto, tecnicosDe,
} from '../domain/servicios';
import { contarEtapas, filtrarPorEtapa, porEntregar } from '../domain/seguimiento';
import { AprobadoresModal } from './AprobadoresModal';
import { Dropdown } from './Dropdown';
import { EmptyState, ToneBadge } from './primitives';
import { AvisoPatrones } from './patrones/AvisoPatrones';
import { EntregaModal } from './seguimiento/EntregaModal';
import { PasosCertificado, ProgresoCertificados, ProgresoSeca } from './seguimiento/Seguimiento';

const CONTROL = 'flex h-9 items-center rounded-xl border border-line bg-surface text-fg shadow-xs transition-colors';

const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
const lista = (valores, max = 2) => (valores.length > max ? `${valores.slice(0, max).join(', ')} y ${valores.length - max} más` : valores.join(', '));
const rangoFechas = (desde, hasta) => {
  if (!desde) return null;
  return desde === hasta ? formatDate(desde) : `${formatDate(desde)} – ${formatDate(hasta)}`;
};

function Busqueda({ value, onChange }) {
  return (
    <label className={cn(CONTROL, 'w-full min-w-0 gap-2 px-3 xl:w-auto xl:max-w-[320px] xl:flex-1 focus-within:border-focus focus-within:ring-4 focus-within:ring-focus/15')}>
      <Search className="h-4 w-4 flex-none text-fg-subtle" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Buscar SECA, cliente, código, serie…"
        aria-label="Buscar servicios"
        className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-fg outline-none placeholder:text-fg-subtle"
      />
    </label>
  );
}

function Fecha({ id, label, value, min, max, onChange }) {
  return (
    <label htmlFor={id} className={cn(CONTROL, 'gap-2 pl-3 pr-1.5 text-[12.5px] text-fg-muted')}>
      {label}
      <input
        id={id}
        type="date"
        value={value}
        min={min || undefined}
        max={max || undefined}
        onChange={(event) => onChange(event.target.value)}
        className="h-7 rounded-lg bg-transparent px-1 text-[13px] font-medium tabular-nums text-fg outline-none"
      />
    </label>
  );
}

/** Errores y avisos de un servicio, como insignias. */
function Avisos({ avisos }) {
  if (!avisos.errores && !avisos.avisos) return <ToneBadge tone="success">Sin observaciones</ToneBadge>;
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {avisos.errores > 0 && <ToneBadge tone="danger">{plural(avisos.errores, 'error', 'errores')}</ToneBadge>}
      {avisos.avisos > 0 && <ToneBadge tone="warning">{plural(avisos.avisos, 'aviso', 'avisos')}</ToneBadge>}
    </span>
  );
}

function Tecnico({ tecnico }) {
  if (tecnico.usuario) {
    return (
      <span className="flex flex-col">
        <span className="font-medium text-fg">{tecnico.iniciales || tecnico.usuario}</span>
        <span className="text-[12px] text-fg-subtle">{tecnico.nombre}</span>
      </span>
    );
  }
  return (
    <span className="flex flex-col items-start gap-0.5">
      <ToneBadge tone="warning">Sin identificar</ToneBadge>
      <span className="text-[12px] text-fg-subtle">{tecnico.original || 'vacío'}</span>
    </span>
  );
}

function Fila({ servicio, onOpen, entregas }) {
  const abrir = () => onOpen(servicio);
  return (
    <tr
      tabIndex={0}
      onClick={abrir}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          abrir();
        }
      }}
      className="cursor-pointer align-top transition-colors hover:bg-fg/[0.025] focus-visible:-outline-offset-2"
    >
      <td className="px-4 py-3">
        <span className="block whitespace-nowrap font-mono text-[13.5px] font-semibold text-fg">RECA {servicio.reca || '—'}</span>
        <span className="block text-[11.5px] text-fg-subtle">Sticker {servicio.sticker || '—'}</span>
      </td>
      <td className="whitespace-nowrap px-3 py-3 text-[13px] text-fg-muted">{formatDate(servicio.fecha)}</td>
      <td className="px-3 py-3 text-[13px]">
        <span className="block font-medium text-fg">{servicio.instrumento.codigoMetrica || 'Sin código'}</span>
        <span className="block text-fg-muted">
          {[instrumentoTexto(servicio.instrumento), servicio.instrumento.max && `Max ${conUnidad(servicio.instrumento.max, servicio.instrumento.unidad)}`]
            .filter(Boolean).join(' · ')}
        </span>
      </td>
      <td className="px-3 py-3 text-[13px]"><Tecnico tecnico={servicio.tecnico} /></td>
      <td className="px-3 py-3"><PasosCertificado servicio={servicio} entregas={entregas} /></td>
      <td className="px-4 py-3 text-right">
        <Avisos avisos={servicio.avisos} />
      </td>
    </tr>
  );
}

function Tarjeta({ servicio, onOpen, entregas }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(servicio)}
        className="flex w-full flex-col gap-1.5 px-4 py-3.5 text-left transition-colors hover:bg-fg/[0.025] focus-visible:-outline-offset-2"
      >
        <span className="flex items-start justify-between gap-3">
          <span className="font-mono text-[13.5px] font-semibold text-fg">RECA {servicio.reca || '—'}</span>
          <Avisos avisos={servicio.avisos} />
        </span>
        <span className="text-[12.5px] text-fg-muted">
          {[servicio.instrumento.codigoMetrica, instrumentoTexto(servicio.instrumento)].filter(Boolean).join(' · ')}
        </span>
        <span className="text-[12.5px] text-fg-muted">
          {[formatDate(servicio.fecha), servicio.tecnico.iniciales || 'Técnico sin identificar'].filter(Boolean).join(' · ')}
        </span>
        <span className="mt-1"><PasosCertificado servicio={servicio} entregas={entregas} /></span>
      </button>
    </li>
  );
}

/**
 * Calidad de los datos de un SECA en una línea: un punto de color y el
 * texto. Ocupa poco y no empuja la barra de avance, que queda siempre en la
 * misma columna en todos los SECA.
 */
function CalidadGrupo({ grupo, className }) {
  if (!grupo.conErrores && !grupo.conAvisos) {
    return (
      <span className={cn('flex items-center gap-1.5 text-[11.5px] text-fg-subtle', className)}>
        <span className="cal-dot cal-tone-success" aria-hidden="true" />
        Sin observaciones
      </span>
    );
  }
  return (
    <span className={cn('flex items-center gap-3 whitespace-nowrap text-[11.5px]', className)}>
      {grupo.conErrores > 0 && (
        <span className="flex items-center gap-1.5 font-semibold text-danger">
          <span className="cal-dot cal-tone-danger" aria-hidden="true" />
          {grupo.conErrores} con errores
        </span>
      )}
      {grupo.conAvisos > 0 && (
        <span className="flex items-center gap-1.5 font-medium text-fg-muted">
          <span className="cal-dot cal-tone-warning" aria-hidden="true" />
          {grupo.conAvisos} con avisos
        </span>
      )}
    </span>
  );
}

/**
 * Un SECA: cabecera con su progreso (de todos sus servicios del periodo, no
 * solo los filtrados) y, abierta, la lista de servicios. `paraEntregar`: sus
 * certificados emitidos sin entrega registrada, si se puede registrar.
 */
function Grupo({ grupo, cuenta, entregas, paraEntregar = [], abierto, onToggle, onOpen, onEntregar }) {
  const contenidoId = useId();
  const total = cuenta?.total ?? grupo.total;
  // Con un filtro de calidad o de etapa se ven menos servicios que los del SECA.
  const servicios = grupo.total < total
    ? `${grupo.total} de ${plural(total, 'servicio', 'servicios')}`
    : plural(total, 'servicio', 'servicios');
  return (
    <section className="card overflow-hidden shadow-card">
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={abierto}
          aria-controls={contenidoId}
          className={cn(
            'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-fg/[0.025] focus-visible:-outline-offset-2',
            abierto && 'bg-surface-2/50',
          )}
        >
          <ChevronDown className={cn('h-4 w-4 flex-none text-fg-subtle transition-transform duration-150', !abierto && '-rotate-90')} aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
              <span className="font-mono text-[14px] font-semibold tracking-wide text-fg">{grupo.clave}</span>
              <span className="min-w-0 truncate text-[13.5px] font-semibold text-fg">{lista(grupo.clientes, 1)}</span>
            </span>
            <span className="block truncate text-[12.5px] text-fg-muted">
              {[lista(grupo.plantas), rangoFechas(grupo.desde, grupo.hasta), lista(grupo.tecnicos, 3)].filter(Boolean).join(' · ')}
            </span>
            <CalidadGrupo grupo={grupo} className="mt-1.5 sm:hidden" />
            {cuenta && <ProgresoSeca cuenta={cuenta} entregas={entregas} className="mt-2 max-w-[280px] sm:hidden" />}
          </span>
          {/* Como en Soporte técnico: la cantidad y la calidad a la izquierda,
              la barra al final con ancho fijo, alineada en todos los SECA. */}
          <span className="hidden flex-none flex-col items-end gap-1 text-right sm:flex">
            <span className="text-[12.5px] font-medium tabular-nums text-fg-muted">{servicios}</span>
            <CalidadGrupo grupo={grupo} />
          </span>
          {cuenta && <ProgresoSeca cuenta={cuenta} entregas={entregas} className="hidden w-44 flex-none sm:flex" />}
        </button>
      </h3>
      {abierto && (
        <div id={contenidoId} className="border-t border-line">
          {paraEntregar.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface-2/40 px-4 py-2.5">
              <PackageCheck className="h-4 w-4 flex-none text-fg-muted" aria-hidden="true" />
              <p className="min-w-0 flex-1 text-[12.5px] text-fg-muted">
                <strong className="font-semibold text-fg">{plural(paraEntregar.length, 'certificado emitido', 'certificados emitidos')}</strong>
                {' '}sin entrega registrada al cliente.
              </p>
              <Button size="sm" variant="secondary" onClick={onEntregar}>Registrar entrega</Button>
            </div>
          )}
          <table className="hidden w-full text-left md:table">
            <caption className="sr-only">Servicios del SECA {grupo.clave}</caption>
            <thead className="border-b border-line bg-surface-2/60 text-xs text-fg-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Registro</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Fecha</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Instrumento</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Técnico</th>
                <th scope="col" className="px-3 py-2.5 font-medium">Certificado</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Datos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {grupo.servicios.map(servicio => <Fila key={servicio.codigo} servicio={servicio} onOpen={onOpen} entregas={entregas} />)}
            </tbody>
          </table>
          <ul className="divide-y divide-line md:hidden">
            {grupo.servicios.map(servicio => <Tarjeta key={servicio.codigo} servicio={servicio} onOpen={onOpen} entregas={entregas} />)}
          </ul>
        </div>
      )}
    </section>
  );
}

function Esqueleto() {
  return (
    <div className="card animate-pulse shadow-card" role="status" aria-label="Cargando servicios">
      {[0, 1, 2, 3].map(index => (
        <div key={index} className="flex h-[62px] items-center gap-4 border-b border-line px-4 last:border-0">
          <div className="h-3 w-28 rounded-full bg-fg/[0.07]" />
          <div className="h-3 w-56 rounded-full bg-fg/[0.07]" />
        </div>
      ))}
    </div>
  );
}

const inicioDelAnio = () => `${new Date().getFullYear()}-01-01`;

const claveSeca = (servicio) => servicio.secaLibro || servicio.seca || 'Sin SECA';

/** Certificados de una lista de servicios, como los pide EntregaModal. */
const certificadosParaEntrega = (servicios) => servicios.map(servicio => ({
  codigo: servicio.codigo,
  numero: servicio.certificado?.numero || null,
  titulo: `RECA ${servicio.reca || '—'}`,
  detalle: [servicio.instrumento.codigoMetrica, instrumentoTexto(servicio.instrumento)].filter(Boolean).join(' · '),
  firmaFecha: servicio.certificado?.firmaFecha || null,
  entrega: servicio.certificado?.entrega || null,
}));

/**
 * Servicios de calibración que subió ServiceMET, agrupados por SECA, con el
 * avance de su certificado (en el periodo, por SECA y por servicio) y los
 * avisos de calidad de sus datos. Aquí se sigue el trabajo; el libro oficial
 * de los certificados está en «Certificados emitidos».
 *
 * `onAbrir(codigo)` abre la página del registro del servicio. `actualizar`
 * cambia al volver de un registro, para releer los estados. `onVerPatrones`
 * lleva a Gestión de patrones desde el aviso de cálculos provisionales;
 * `onVerEmitidos`, al libro de certificados emitidos.
 */
export function ServiciosPanel({ onAbrir, actualizar = 0, onVerPatrones, onVerEmitidos }) {
  const baseId = useId();
  const [desde, setDesde] = useState(inicioDelAnio);
  const [hasta, setHasta] = useState('');
  const [q, setQ] = useState('');
  const [tecnico, setTecnico] = useState('');
  const [calidad, setCalidad] = useState('');
  const [etapa, setEtapa] = useState('');
  const [entrega, setEntrega] = useState(null);
  const [abiertos, setAbiertos] = useState(() => new Set());
  // Con pocos grupos (por ejemplo, al buscar un SECA) se muestran abiertos
  // salvo que se cierren a mano.
  const [cerrados, setCerrados] = useState(() => new Set());
  const [aprobadores, setAprobadores] = useState(false);

  const load = useCallback(() => calibrationApi.servicios({ desde: desde || undefined, hasta: hasta || undefined }), [desde, hasta]);
  const { data, error, loading, reload } = useResource(load);
  // Al volver de un registro se releen los estados.
  useEffect(() => {
    if (actualizar) reload();
  }, [actualizar, reload]);
  const servicios = useMemo(() => data?.servicios || [], [data]);

  const tecnicos = useMemo(() => tecnicosDe(servicios), [servicios]);
  const porTexto = useMemo(() => filtrarServicios(servicios, { q, tecnico }), [servicios, q, tecnico]);
  const conteos = useMemo(() => contarCalidades(porTexto), [porTexto]);
  // El avance se cuenta sobre la búsqueda (periodo, texto, técnico), no
  // sobre los filtros de calidad o de etapa: así no cambia al filtrar.
  const cuenta = useMemo(() => contarEtapas(porTexto), [porTexto]);
  const porSeca = useMemo(() => {
    const mapa = new Map();
    for (const servicio of porTexto) {
      const clave = claveSeca(servicio);
      if (!mapa.has(clave)) mapa.set(clave, []);
      mapa.get(clave).push(servicio);
    }
    return new Map([...mapa].map(([clave, lista]) => [clave, { cuenta: contarEtapas(lista), porEntregar: porEntregar(lista) }]));
  }, [porTexto]);
  const visibles = useMemo(
    () => filtrarPorEtapa(filtrarServicios(porTexto, { calidad }), etapa),
    [porTexto, calidad, etapa],
  );
  const grupos = useMemo(() => agruparPorSeca(visibles), [visibles]);
  const entregas = Boolean(data?.entregas);
  const puedeEntregar = Boolean(data?.permisos?.entregar);
  const pocos = grupos.length > 0 && grupos.length <= 2;
  const estaAbierto = (clave) => abiertos.has(clave) || (pocos && !cerrados.has(clave));
  const algunoAbierto = grupos.some(grupo => estaAbierto(grupo.clave));
  const hayFiltros = Boolean(q || tecnico || calidad || etapa || hasta || desde !== inicioDelAnio());

  const alternar = (clave) => {
    const abrir = !estaAbierto(clave);
    const cambiar = (incluir) => (actuales) => {
      const siguiente = new Set(actuales);
      if (incluir) siguiente.add(clave);
      else siguiente.delete(clave);
      return siguiente;
    };
    setAbiertos(cambiar(abrir));
    setCerrados(cambiar(!abrir));
  };

  const todos = (abrir) => {
    const claves = grupos.map(grupo => grupo.clave);
    setAbiertos(abrir ? new Set(claves) : new Set());
    setCerrados(abrir ? new Set() : new Set(claves));
  };

  const limpiar = () => {
    setQ('');
    setTecnico('');
    setCalidad('');
    setEtapa('');
    setDesde(inicioDelAnio());
    setHasta('');
  };

  return (
    <div className="flex flex-col gap-4">
      <h2 className="sr-only">Servicios de calibración de ServiceMET</h2>
      <AvisoPatrones onVer={onVerPatrones} />

      {/* El resumen va primero, como en Soporte técnico: la barra y su leyenda
          filtran la lista por etapa. */}
      {data && servicios.length > 0 && (
        <ProgresoCertificados cuenta={cuenta} etapa={etapa} onEtapa={setEtapa} entregas={entregas} onVerLibro={onVerEmitidos} />
      )}

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Busqueda value={q} onChange={setQ} />
          <Fecha id={`${baseId}-desde`} label="Desde" value={desde} max={hasta} onChange={setDesde} />
          <Fecha id={`${baseId}-hasta`} label="Hasta" value={hasta} min={desde} onChange={setHasta} />
          <div className="w-full sm:w-[230px]">
            <Dropdown
              ariaLabel="Técnico"
              value={tecnico}
              onChange={setTecnico}
              options={[{ value: '', label: 'Todos los técnicos' }, ...tecnicos]}
              className="[&_button]:h-9 [&_select]:h-9"
            />
          </div>
          <button
            type="button"
            onClick={reload}
            disabled={loading}
            className={cn(CONTROL, 'w-9 justify-center hover:bg-surface-2 disabled:opacity-60')}
            aria-label="Volver a leer los servicios"
            title="Volver a leer los servicios"
          >
            <RefreshCw className={cn('h-4 w-4', loading && 'animate-spin text-fg-muted')} />
          </button>
          {data?.permisos?.configurarAprobadores && (
            <button
              type="button"
              onClick={() => setAprobadores(true)}
              className={cn(CONTROL, 'ml-auto gap-1.5 px-3 font-semibold hover:bg-surface-2')}
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Aprobadores
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
          <div role="group" aria-label="Filtrar por calidad de los datos" className="flex flex-wrap gap-1.5">
            {Object.entries(CALIDADES).map(([clave, meta]) => (
              <button
                key={clave}
                type="button"
                aria-pressed={calidad === clave}
                onClick={() => setCalidad(calidad === clave ? '' : clave)}
                disabled={!conteos[clave] && calidad !== clave}
                title={meta.descripcion}
                className={cn('cal-filter-chip', `cal-tone-${meta.tone}`)}
              >
                <span className="cal-dot" aria-hidden="true" />
                {meta.label}
                <strong>{conteos[clave]}</strong>
              </button>
            ))}
          </div>
          {hayFiltros && (
            <button
              type="button"
              onClick={limpiar}
              className="ml-1 text-[13px] font-medium text-fg-muted underline decoration-fg/30 underline-offset-4 hover:text-fg"
            >
              Quitar filtros
            </button>
          )}
          {data && (
            <span className="text-xs text-fg-muted sm:ml-auto">
              {plural(grupos.length, 'SECA', 'SECA')} · {plural(visibles.length, 'servicio', 'servicios')}
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-danger/30 bg-danger/5 px-4 py-3" role="alert">
          <AlertCircle className="h-[18px] w-[18px] flex-none text-danger" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-[13px] text-fg">
            <span className="font-semibold">No se pudieron leer los servicios.</span>{' '}
            <span className="text-fg-muted">{error.message}</span>
          </p>
          <Button size="sm" variant="secondary" onClick={reload}>Reintentar</Button>
        </div>
      )}

      {!data && !error && <Esqueleto />}

      {data && grupos.length === 0 && (
        <EmptyState icon={FileText} title={servicios.length ? 'Ningún servicio coincide con los filtros' : 'No hay servicios en estas fechas'}>
          {servicios.length
            ? 'Cambie o quite los filtros para ver otros servicios.'
            : 'Los servicios aparecen aquí cuando el técnico los sube desde ServiceMET. Pruebe con otro rango de fechas.'}
        </EmptyState>
      )}

      {grupos.length > 0 && (
        <>
          <div className="-mb-1 flex items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-[12.5px] text-fg-muted">
              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
              Los datos de ServiceMET no se modifican: las correcciones quedan en el registro, con su historial.
            </p>
            <button
              type="button"
              onClick={() => todos(!algunoAbierto)}
              className="text-[12.5px] font-medium text-fg-muted underline decoration-fg/30 underline-offset-4 hover:text-fg"
            >
              {algunoAbierto ? 'Cerrar todos' : 'Abrir todos'}
            </button>
          </div>
          <div className={cn('flex flex-col gap-2.5 transition-opacity', loading && 'opacity-60')}>
            {grupos.map((grupo) => {
              const seca = porSeca.get(grupo.clave);
              const paraEntregar = puedeEntregar ? seca?.porEntregar || [] : [];
              return (
                <Grupo
                  key={grupo.clave}
                  grupo={grupo}
                  cuenta={seca?.cuenta}
                  entregas={entregas}
                  paraEntregar={paraEntregar}
                  abierto={estaAbierto(grupo.clave)}
                  onToggle={() => alternar(grupo.clave)}
                  onOpen={servicio => onAbrir(servicio.codigo)}
                  onEntregar={() => setEntrega({
                    titulo: `SECA ${grupo.clave} · ${lista(grupo.clientes, 1)}`,
                    certificados: certificadosParaEntrega(paraEntregar),
                  })}
                />
              );
            })}
          </div>
        </>
      )}

      {aprobadores && <AprobadoresModal onClose={() => setAprobadores(false)} />}
      {entrega && (
        <EntregaModal
          titulo={entrega.titulo}
          certificados={entrega.certificados}
          onClose={() => setEntrega(null)}
          onDone={reload}
        />
      )}
    </div>
  );
}

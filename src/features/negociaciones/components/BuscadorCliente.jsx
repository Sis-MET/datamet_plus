import { useEffect, useRef, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { negociacionesApi } from '../api/negociaciones';

/** Busca un cliente de DataMET por nombre, código o NIT; al elegirlo entrega la fila completa. */
export function BuscadorCliente({ id, form, onElegir, onQuitar }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState([]);
  const [buscando, setBuscando] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const ultimo = useRef('');

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) return undefined;
    const timer = setTimeout(() => {
      ultimo.current = q;
      setBuscando(true);
      negociacionesApi.clientes(q)
        .then((lista) => { if (ultimo.current === q) setResultados(lista); })
        .catch(() => { if (ultimo.current === q) setResultados([]); })
        .finally(() => { if (ultimo.current === q) setBuscando(false); });
    }, 300);
    return () => clearTimeout(timer);
  }, [texto]);

  if (form.clienteCodigo) {
    return (
      <div className="flex min-h-11 items-center gap-3 rounded-xl border border-line bg-surface-2/60 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-fg">{form.clienteNombre || `Cliente ${form.clienteCodigo}`}</p>
          <p className="text-[12px] text-fg-muted">Código {form.clienteCodigo}</p>
        </div>
        <button type="button" onClick={onQuitar} className="text-[13px] font-medium text-fg-muted underline decoration-fg/30 underline-offset-4 hover:text-fg">Cambiar</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <div className="flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-3 focus-within:border-focus focus-within:ring-4 focus-within:ring-focus/15">
        <Search className="h-4 w-4 flex-none text-fg-subtle" aria-hidden="true" />
        <input
          id={id}
          value={texto}
          onChange={(event) => { setTexto(event.target.value); setAbierto(true); }}
          onFocus={() => setAbierto(true)}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          placeholder="Nombre, código o NIT"
          autoComplete="off"
          className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-fg outline-none placeholder:text-fg-subtle"
        />
        {buscando && <Loader2 className="h-4 w-4 animate-spin text-fg-subtle" aria-hidden="true" />}
      </div>
      {abierto && texto.trim().length >= 2 && (
        <ul className="glass absolute inset-x-0 top-full z-20 mt-1 max-h-64 overflow-y-auto rounded-xl border p-1">
          {resultados.length === 0 && !buscando && (
            <li className="px-3 py-2 text-[13px] text-fg-muted">Ningún cliente coincide. Si es un prospecto, escribe su nombre en «Empresa».</li>
          )}
          {resultados.map(cliente => (
            <li key={`${cliente.codigo}-${cliente.nombre}`}>
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => { onElegir(cliente); setTexto(''); setAbierto(false); }}
                className="flex w-full flex-col rounded-lg px-3 py-2 text-left hover:bg-fg/[0.05]"
              >
                <span className="text-[13px] font-semibold text-fg">{cliente.nombre}</span>
                <span className="text-[12px] text-fg-muted">{cliente.codigo}{cliente.nit ? ` · NIT ${cliente.nit}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

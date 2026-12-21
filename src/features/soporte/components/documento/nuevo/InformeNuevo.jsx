import { forwardRef, useMemo, useRef } from 'react';
import logoMetrica from '../../../../../assets/logoMetrica2.png';
import { decimalesInstrumento, rangosInstrumento } from '../../../domain/calculos';
import { bloqueConDatos, formatoNuevo } from '../../../domain/formato';
import { fotosPorCampo } from '../../../domain/fotosCampo';
import { FOTOS_POR_HOJA, hojasDeFotos, textoPie } from '../../../domain/informe';
import { criterioEvaluacion } from '../../../domain/tolerancias';
import { usePaginacion } from '../usePaginacion';
import { BloqueNuevo, TituloInforme } from './bloques';
import { numerarSecciones, rangosConDatos, unirPruebasPorPartes } from './estructura';
import './informe-nuevo.css';

const DIRECCION = 'METRICA Ltda. · La Paz: Pje. Gral. Donato Cardozo N° 715-B, Sopocachi · 591 2 2422060 · '
  + 'Santa Cruz: Prolongación Mutualista N° 6170 · +591 67010001 · www.metrica.com.bo';

/** «Rev. 0», o «Borrador» si el informe no está emitido. */
function textoRevision(pie) {
  if (pie?.estado === 'EMITIDO') return `Rev. ${pie.revision}`;
  if (pie?.estado === 'EN_REVISION') return `Rev. ${pie.revisionBorrador} · borrador`;
  return 'Borrador';
}

/** Encabezado de cada hoja: logotipo, número del informe, revisión y hoja. */
function Cabecera({ numero, pie, pagina, total }) {
  return (
    <>
      <header className="sn-cabecera">
        <img className="sn-logo" src={logoMetrica} alt="Métrica Ltda. Expertos en sistemas de pesaje" />
        <div>
          <div className="sn-tipo">Informe de soporte técnico</div>
          <div className="sn-num">{numero || 'Sin número'}</div>
        </div>
        <div className="sn-caja">
          <div><strong>{textoRevision(pie)}</strong></div>
          <div>Página {pagina} de {total}</div>
        </div>
      </header>
      <div className="sn-acento" aria-hidden="true" />
    </>
  );
}

/**
 * Pie de cada hoja (NB/ISO/IEC 17025, 7.8.2.1 y 7.8.8): informe, revisión,
 * quién la emitió y cuándo, a qué revisión reemplaza, número de hoja y el fin
 * del informe en la última; debajo, las direcciones de Métrica.
 */
function Pie({ pie, pagina, total }) {
  return (
    <footer className="sn-pie">
      <span>{textoPie(pie)}</span>
      <span className="sn-pie-hoja">
        Página {pagina} de {total}
        {pagina === total && <strong> · Fin del informe</strong>}
      </span>
      <span className="sn-dir">{DIRECCION}</span>
    </footer>
  );
}

/** Marca de agua: BORRADOR sin emitir; si no, la que se pida (PRUEBA). */
function Hoja({ numero, borrador, marca, pie, pagina, total, children }) {
  const texto = borrador ? 'BORRADOR' : marca;
  return (
    <section className="st-pagina">
      <Cabecera numero={numero} pie={pie} pagina={pagina} total={total} />
      <div className="st-cuerpo">{children}</div>
      <Pie pie={pie} pagina={pagina} total={total} />
      {texto && <div className="st-marca" aria-hidden="true">{texto}</div>}
    </section>
  );
}

/** Registro fotográfico: hasta 6 fotos por hoja, solo las que hay. */
function HojaFotos({ fotos, inicio, seccion, ...hoja }) {
  return (
    <Hoja {...hoja}>
      <h2 className="sn-h2">
        <span>{seccion}</span>
        Registro fotográfico
      </h2>
      <div className="sn-fotos">
        {fotos.map((foto, index) => (
          <figure key={foto.id ?? foto.url} className="sn-foto">
            <div className="sn-foto-marco">
              <img src={foto.url} alt={foto.descripcion || `Foto ${inicio + index}`} />
            </div>
            <figcaption>
              <strong>Foto {inicio + index}</strong>
              {foto.descripcion && <span>{foto.descripcion}</span>}
            </figcaption>
          </figure>
        ))}
      </div>
    </Hoja>
  );
}

const BLOQUE_REVISIONES = { tipo: 'texto', id: 'revisiones', titulo: 'Revisiones del informe:', campo: 'revisiones' };

/**
 * Formato nuevo del informe (en prueba, ver domain/formato.js): el contenido
 * de la plantilla del servicio con el diseño del modelo sugerido del
 * certificado de Calibración. Se pagina igual que el formato actual.
 */
export const InformeNuevo = forwardRef(function InformeNuevo(
  { plantilla: base, numero, valores, fotos = [], borrador = false, pie = null, notas = null, revisado = null, marca = null,
    tipo = null, ajustes = null },
  ref,
) {
  const medidorRef = useRef(null);
  const plantilla = formatoNuevo(base);

  const contexto = useMemo(() => ({
    rangos: rangosInstrumento(valores),
    decimales: decimalesInstrumento(valores),
    unidad: String(valores.unidades ?? '').trim(),
    // La foto 1 va en la primera hoja como foto general del equipo.
    fotoGeneral: fotos[0] || null,
    // Fotos de campo de cada parámetro, para citarlas en la inspección.
    fotosPorCampo: fotosPorCampo(fotos),
    revisado,
    borrador,
    tipo,
    ajustes,
    // Cómo se evalúan las pruebas (la clase la registra el área).
    criterio: criterioEvaluacion(ajustes, tipo, valores.dm_clase),
  }), [valores, fotos, revisado, borrador, tipo, ajustes]);

  // Los bloques opcionales (p. ej. la conclusión del técnico) sin texto no se imprimen.
  const conTexto = (bloque) => !bloque.opcional || String(valores[bloque.campo] ?? '').trim() !== '';
  const bloques = [
    { tipo: 'encabezado', id: 'encabezado' },
    ...unirPruebasPorPartes(plantilla.bloques)
      // Con el nombre junto a cada símbolo, la leyenda sobra.
      .filter(bloque => bloque.tipo !== 'leyenda')
      .filter(conTexto)
      .filter(bloque => bloqueConDatos(bloque, valores, contexto))
      .filter(bloque => bloque.tipo !== 'rangos' || rangosConDatos(bloque, valores).length > 0)
      // Las firmas no quedan solas en la última hoja.
      .map(bloque => (bloque.tipo === 'firmas' ? { ...bloque, conAnterior: true } : bloque)),
    // Con reemisiones, el informe cierra con el motivo de cada revisión (7.8.8).
    ...(notas ? [BLOQUE_REVISIONES] : []),
  ];
  const { secciones, siguiente } = numerarSecciones(bloques);

  const render = (bloque, index) => {
    if (bloque.tipo === 'encabezado') return <TituloInforme titulo={plantilla.titulo} valores={valores} />;
    const datos = bloque === BLOQUE_REVISIONES ? { [bloque.campo]: notas } : valores;
    return <BloqueNuevo bloque={bloque} valores={datos} contexto={contexto} seccion={secciones[index]} />;
  };

  const hojas = usePaginacion(medidorRef, bloques);
  // La foto 1 ya está en la primera hoja.
  const hojasFotos = hojasDeFotos(fotos.slice(1));
  const total = hojas.length + hojasFotos.length;

  return (
    <>
      {/* Medidor fuera de pantalla, sin escala: una hoja con todos los bloques. */}
      <div className="st-doc sn-doc st-medidor" aria-hidden="true" ref={medidorRef}>
        <Hoja numero={numero} pie={pie} pagina={1} total={1}>
          {bloques.map((bloque, index) => (
            <div key={bloque.id} data-bloque className="st-bloque">{render(bloque, index)}</div>
          ))}
        </Hoja>
      </div>

      <div className="st-doc sn-doc" ref={ref}>
        {hojas.map((indices, numeroHoja) => (
          <Hoja key={`h${numeroHoja}`} numero={numero} borrador={borrador} marca={marca} pie={pie} pagina={numeroHoja + 1} total={total}>
            {indices.map(index => (
              <div key={bloques[index].id} className="st-bloque">{render(bloques[index], index)}</div>
            ))}
          </Hoja>
        ))}
        {hojasFotos.map((hoja, index) => (
          <HojaFotos
            key={`f${index}`}
            fotos={hoja}
            inicio={index * FOTOS_POR_HOJA + 2}
            seccion={siguiente}
            numero={numero}
            borrador={borrador}
            marca={marca}
            pie={pie}
            pagina={hojas.length + index + 1}
            total={total}
          />
        ))}
      </div>
    </>
  );
});

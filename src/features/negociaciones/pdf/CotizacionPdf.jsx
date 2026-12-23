/* eslint-disable react-refresh/only-export-components */
import { Document, Image, Page, StyleSheet, Text, View, pdf } from '@react-pdf/renderer';
import logoMetrica from '../../../assets/logoMetrica2.png';
import { AREAS, fechaLarga, totalLinea } from '../domain/cotizaciones';

/** Cotización de servicios, con el encabezado y los colores de los documentos de Métrica. */
const AZUL = '#1E3E70';
const s = StyleSheet.create({
  page: { paddingTop: 30, paddingHorizontal: 36, paddingBottom: 50, fontFamily: 'Helvetica', fontSize: 9, color: '#222', lineHeight: 1.35 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10 },
  logo: { width: 140, height: 55, objectFit: 'contain' },
  oficinas: { flexDirection: 'row', fontSize: 6.5, gap: 12, lineHeight: 1.2 },
  negrita: { fontFamily: 'Helvetica-Bold' },
  titulo: { color: AZUL, fontSize: 14, fontFamily: 'Helvetica-Bold', marginBottom: 5 },
  codigo: { fontSize: 11, fontFamily: 'Helvetica-Bold', marginTop: 1 },
  cabeza: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1.5, borderTopColor: AZUL, paddingTop: 8, marginBottom: 8 },
  derecha: { textAlign: 'right' },
  datos: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 8 },
  dato: { width: '50%', paddingRight: 10, marginBottom: 2 },
  presentacion: { marginBottom: 8 },
  fila: { flexDirection: 'row', borderBottomWidth: 0.5, borderBottomColor: '#cfd6e0', paddingVertical: 4 },
  encabezado: { flexDirection: 'row', backgroundColor: AZUL, color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 8, paddingVertical: 4 },
  area: { backgroundColor: '#e8edf5', color: AZUL, fontFamily: 'Helvetica-Bold', fontSize: 8.5, paddingVertical: 3, paddingHorizontal: 5 },
  n: { width: 26, textAlign: 'center' }, desc: { flex: 1, paddingRight: 6 }, cant: { width: 42, textAlign: 'right' }, precio: { width: 74, textAlign: 'right' }, importe: { width: 80, textAlign: 'right', paddingRight: 5 },
  totales: { marginTop: 6, marginLeft: 'auto', width: 230 },
  total: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2, paddingHorizontal: 5 },
  totalFinal: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, paddingHorizontal: 5, backgroundColor: AZUL, color: '#fff', fontFamily: 'Helvetica-Bold', fontSize: 10 },
  nota: { marginTop: 10 },
  seccion: { color: AZUL, fontFamily: 'Helvetica-Bold', fontSize: 9, marginTop: 9, marginBottom: 2 },
  condicion: { fontSize: 8, marginBottom: 1.5, textAlign: 'justify' },
  firma: { marginTop: 26 },
  borrador: { position: 'absolute', top: 330, left: 60, right: 60, textAlign: 'center', fontSize: 64, color: '#eceff4', fontFamily: 'Helvetica-Bold' },
  pie: { position: 'absolute', bottom: 22, left: 36, right: 36, flexDirection: 'row', justifyContent: 'space-between', fontSize: 7, color: '#666', borderTopWidth: 0.5, borderTopColor: '#bbb', paddingTop: 4 },
});

const NUMERO = new Intl.NumberFormat('es-BO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plata = (n) => NUMERO.format(n).replace(/\u00a0/g, ' ');
const MONEDA = { BOB: 'Bs', USD: 'US$' };

const agrupar = (condiciones) => {
  const grupos = [];
  for (const { titulo, texto } of condiciones) {
    const grupo = grupos.find(item => item.titulo === titulo);
    if (grupo) grupo.textos.push(texto); else grupos.push({ titulo, textos: [texto] });
  }
  return grupos;
};

const Dato = ({ nombre, children }) => (children ? <Text style={s.dato}><Text style={s.negrita}>{nombre}: </Text>{children}</Text> : null);

const Pie = ({ codigo }) => (
  <View style={s.pie} fixed><Text>METRICA LTDA. · {codigo}</Text><Text render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`} /></View>
);

export function CotizacionDocument({ cotizacion }) {
  const { cliente, lineas, moneda } = cotizacion;
  const simbolo = MONEDA[moneda];
  const numeradas = lineas.map((linea, i) => ({ ...linea, n: i + 1 }));
  const areas = Object.keys(AREAS).filter(area => lineas.some(linea => linea.area === area));
  const equipos = numeradas.flatMap(linea => linea.equipos.map(equipo => ({ ...equipo, linea: linea.n })));
  const fecha = (cotizacion.enviadaEn || new Date().toISOString()).slice(0, 10);
  const borrador = !['ENVIADA', 'ACEPTADA', 'RECHAZADA', 'REEMPLAZADA'].includes(cotizacion.estado);
  return (
    <Document title={`Cotización ${cotizacion.codigo}`} author="Métrica Ltda." creator="DataMET+">
      <Page size="LETTER" style={s.page}>
        {borrador && <Text style={s.borrador} fixed>BORRADOR</Text>}
        <View style={s.header}>
          <Image src={logoMetrica} style={s.logo} />
          <View style={s.oficinas}>
            <View style={s.derecha}><Text style={s.negrita}>LA PAZ</Text><Text>Pje. Gral. Donato Cardozo N° 715-B</Text><Text>Fernando Guachalla, Sopocachi</Text><Text>591 2 2422060 - 591 2 2910878</Text><Text>comercial@metrica.com.bo</Text></View>
            <View><Text style={s.negrita}>SANTA CRUZ</Text><Text>Prolongación Mutualista N° 6170</Text><Text>Entre 6to y 7mo Anillo</Text><Text>+591 67010001</Text><Text>www.metrica.com.bo</Text></View>
          </View>
        </View>
        <View style={s.cabeza}>
          <View><Text style={s.titulo}>COTIZACIÓN DE SERVICIOS</Text><Text style={s.codigo}>{cotizacion.codigo}</Text></View>
          <View style={s.derecha}><Text>{fechaLarga(fecha)}</Text><Text>Válida por {cotizacion.validezDias} días</Text></View>
        </View>
        <View style={s.datos}>
          <Dato nombre="Cliente">{cliente.nombre}</Dato><Dato nombre="NIT">{cliente.nit}</Dato>
          <Dato nombre="Atención">{cliente.contacto}</Dato><Dato nombre="Teléfono">{cliente.telefono}</Dato>
          <Dato nombre="Correo">{cliente.correo}</Dato><Dato nombre="Planta">{[cliente.planta, cliente.direccion].filter(Boolean).join(' · ')}</Dato>
        </View>
        {cotizacion.presentacion ? <Text style={s.presentacion}>{cotizacion.presentacion}</Text> : null}

        {/* En su propio bloque, el encabezado se repite solo mientras sigue la tabla. */}
        <View>
        <View style={s.encabezado} fixed><Text style={s.n}>N.º</Text><Text style={s.desc}>DESCRIPCIÓN</Text><Text style={s.cant}>CANT.</Text><Text style={s.precio}>PRECIO ({simbolo})</Text><Text style={s.importe}>IMPORTE ({simbolo})</Text></View>
        {areas.map(area => (
          <View key={area}>
            <Text style={s.area} minPresenceAhead={30}>{AREAS[area].toUpperCase()}</Text>
            {numeradas.filter(linea => linea.area === area).map(linea => (
              <View key={linea.n} style={s.fila} wrap={false}><Text style={s.n}>{linea.n}</Text><Text style={s.desc}>{linea.descripcion}</Text><Text style={s.cant}>{Number(linea.cantidad).toLocaleString('es-BO')}</Text><Text style={s.precio}>{plata(linea.precio)}</Text><Text style={s.importe}>{plata(totalLinea(linea))}</Text></View>
            ))}
          </View>
        ))}
        </View>
        <View style={s.totales} wrap={false}>
          {cotizacion.descuento > 0 && <View style={s.total}><Text>Subtotal</Text><Text>{plata(cotizacion.subtotal)}</Text></View>}
          {cotizacion.descuento > 0 && <View style={s.total}><Text>Descuento en servicios ({cotizacion.descuentoPct.toLocaleString('es-BO')} %)</Text><Text>-{plata(cotizacion.descuento)}</Text></View>}
          <View style={s.totalFinal}><Text>TOTAL {simbolo}</Text><Text>{plata(cotizacion.total)}</Text></View>
        </View>
        {cotizacion.nota ? <Text style={s.nota}><Text style={s.negrita}>Nota: </Text>{cotizacion.nota}</Text> : null}

        {agrupar(cotizacion.condiciones).map(grupo => (
          <View key={grupo.titulo}><Text style={s.seccion} minPresenceAhead={24}>{grupo.titulo}</Text>{grupo.textos.map((texto, i) => <Text key={i} style={s.condicion}>{grupo.textos.length > 1 ? '• ' : ''}{texto}</Text>)}</View>
        ))}
        <View style={s.firma} wrap={false}><Text>Atentamente,</Text><Text style={[s.negrita, { marginTop: 16 }]}>{cotizacion.enviadaPor || cotizacion.creadoPor}</Text><Text>METRICA LTDA.</Text></View>

        <Pie codigo={cotizacion.codigo} />
      </Page>
      {equipos.length > 0 && (
        <Page size="LETTER" style={s.page}>
          <Text style={s.titulo}>Anexo: equipos incluidos</Text>
          <View style={s.encabezado} fixed><Text style={s.n}>ÍTEM</Text><Text style={{ width: 90 }}>CÓDIGO MÉTRICA</Text><Text style={s.desc}>EQUIPO</Text></View>
          {equipos.map((equipo, i) => <View key={i} style={s.fila} wrap={false}><Text style={s.n}>{equipo.linea}</Text><Text style={{ width: 90 }}>{equipo.codMetrica}</Text><Text style={s.desc}>{equipo.descripcion}</Text></View>)}
          <Pie codigo={cotizacion.codigo} />
        </Page>
      )}
    </Document>
  );
}

/** Genera el PDF y lo descarga con el código como nombre. */
export async function descargarCotizacion(cotizacion) {
  const blob = await pdf(<CotizacionDocument cotizacion={cotizacion} />).toBlob();
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `Cotización ${cotizacion.codigo}.pdf`;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

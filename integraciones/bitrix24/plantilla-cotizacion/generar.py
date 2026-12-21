"""Genera las plantillas .docx de cotización para Bitrix24, una por tipo.

Uso:
    python integraciones/bitrix24/plantilla-cotizacion/generar.py CARPETA

Escribe en CARPETA las siete plantillas de TIPOS_COTIZACION: venta de balanzas,
calibración, soporte técnico y sus combinaciones. Todas siguen el formato de las
cotizaciones de DataMET (encabezado con el logo y las oficinas, tabla azul,
condiciones y firma); cambian la referencia, las condiciones, los datos
administrativos, la firma, el pie y el anexo de equipos.

Bitrix24 toma el nombre de la plantilla del nombre del archivo, así que cada
archivo se llama como debe aparecer en el menú «Documento» de la cotización.

Bitrix24 reemplaza cada {Marcador} con un dato de la cotización. Los nombres
siguen la ruta del campo en CamelCase, igual que la plantilla nativa
(MY_COMPANY.REQUISITE.RQ_COMPANY_NAME -> MyCompanyRequisiteRqCompanyName).
Lo que va después de «~» es un modificador (formato de fecha, mayúsculas...).
La fila de la tabla con marcadores Products* se repite por cada producto.

El texto entre corchetes ([a definir]) sale en rojo: marca lo que Comercial
todavía tiene que completar.

El encabezado va en el cuerpo de la primera página, como en el original: no
usa la cabecera de Word. El logo es logo-metrica.png, sacado del PDF de una
cotización de DataMET.

Solo usa la biblioteca estándar.
"""
import os
import re
import sys
import zipfile
from xml.sax.saxutils import escape

AQUI = os.path.dirname(os.path.abspath(__file__))
LOGO = os.path.join(AQUI, 'logo-metrica.png')
LOGO_PX = (2373, 739)

# Campos de la cotización en Bitrix24 (cuenta de prueba).
# «DATOS DEL INSTRUMENTO» (múltiple). Sin modificador, Bitrix24 junta los
# valores con comas en una sola línea; mseparator=2 pone uno por línea.
ANEXO = '{UfCrm692e148f5f5aa~mfirst=n,mseparator=2}'
# La fecha va en un solo marcador, con «de» escapado (\d\e). En la cuenta real,
# «format=Y» solo devuelve «1»: Bitrix24 toma el valor «Y» como un «sí».
FECHA = '{DocumentCreateTime~format=d \\d\\e F \\d\\e Y,letterCase=lower}'
RESPONSABLE = '{AssignedFormattedName}'

# Colores y letra de la cotización de DataMET.
AZUL = '004794'
AZUL_CLARO = 'D6E1F0'
GRIS_FILA = 'F2F2F2'
CAFE = 'B98542'
CAFE_CLARO = 'DCC19E'
AMARILLO = 'F6FF9B'
GRIS_TEXTO = '5C6B75'
ROJO = 'C00000'
# El original usa Century Gothic, pero el conversor a PDF de Bitrix24 no la tiene
# y la cambia por una letra con serifas. Arial sí la tiene (Liberation Sans).
LETRA = 'Arial'

# Página A4 en vigésimos de punto (twips).
PAGINA = (11906, 16838)
MARGEN_IZQ, MARGEN_DER = 600, 520
ANCHO = PAGINA[0] - MARGEN_IZQ - MARGEN_DER

W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
WP = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing'
A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
PIC = 'http://schemas.openxmlformats.org/drawingml/2006/picture'


# --- Tipos de cotización ---------------------------------------------------------

class Tipo:
    """Una plantilla: qué incluye la cotización (venta, calibración, soporte)."""

    def __init__(self, venta=False, cal=False, st=False):
        self.venta, self.cal, self.st = venta, cal, st
        self.servicio = cal or st
        self.mixta = venta and self.servicio

    @property
    def archivo(self):
        partes = [n for n, si in (('Venta', self.venta), ('Calibración', self.cal),
                                  ('Soporte técnico', self.st)) if si]
        return 'Cotización - ' + ' + '.join(partes) + '.docx'

    @property
    def referencia(self):
        partes = ['VENTA DE BALANZAS'] if self.venta else []
        servicios = [n for n, si in (('CALIBRACIÓN', self.cal), ('SOPORTE TÉCNICO', self.st)) if si]
        if servicios:
            partes.append('SERVICIOS DE ' + ' Y '.join(servicios))
        return 'REF.- COTIZACIÓN DE ' + ' Y '.join(partes)

    def segun(self, venta, servicio, mixta):
        """Elige el texto que corresponde: solo venta, solo servicios o los dos."""
        return mixta if self.mixta else (venta if self.venta else servicio)


# En el orden en que las pidió Comercial (08/12/2026).
TIPOS_COTIZACION = [
    Tipo(venta=True),
    Tipo(cal=True),
    Tipo(st=True),
    Tipo(venta=True, cal=True),
    Tipo(venta=True, st=True),
    Tipo(venta=True, cal=True, st=True),
    Tipo(cal=True, st=True),
]


# --- Condiciones ---------------------------------------------------------------------
# Las de calibración son las de la cotización de DataMET. Las de venta y soporte
# técnico están por definir: el original deja vacías las de soporte.

GENERALES_SERVICIO = [
    '- La logística del servicio contempla el desplazamiento autónomo del personal técnico, los equipos y '
    'los patrones de calibración hacia y desde las instalaciones del cliente.',
    '- El presente documento ha sido elaborado con base en la información proporcionada por el cliente. '
    'En caso de que, durante la ejecución del servicio, se identifiquen diferencias respecto a la cantidad, '
    'capacidad máxima, resolución y/o ubicación de los equipos cotizados, se podrá requerir una '
    'actualización de la presente cotización.',
]

VENTA = [
    ('VENTA DE BALANZAS', [
        '- Lugar de entrega: [a definir].',
        '- Garantía: [a definir].',
        '- Instalación y capacitación: [a definir].',
    ]),
]

CALIBRACION = [
    ('SERVICIO DE CALIBRACIÓN', [
        '- Los ítems marcados con (*) se encuentran dentro del Alcance de Acreditación del Laboratorio de '
        'Calibración de METRICA Ltda. Certificado de Acreditación N° IBMETRO DTA-CET-041 - Dirección Técnica '
        'de Acreditación del Instituto Boliviano de Metrología (IBMETRO).',
        '**- La logística del servicio incluye el desplazamiento del personal y equipos hasta y desde las '
        'instalaciones del cliente.',
        '- Los certificados de calibración se emiten digitalmente, de modo que los mismos serán compartidos '
        'mediante un link de almacenamiento en la nube, e-mail o el medio que corresponda.',
        '- La información obtenida antes, durante y después del servicio de calibración será gestionada de '
        'acuerdo a lo estipulado en nuestro sistema de gestión; por lo que, en caso necesario, (por ejemplo si '
        'es requerido por ley o alguna autoridad) se comunicará al cliente acerca de la información a '
        'proporcionar. En caso de cualquier conflicto o discrepancia que pueda surgir en relación, nos '
        'someteremos expresamente a lo dispuesto por la ley boliviana vigente.',
        '- La aceptación del servicio puede realizarse mediante correo electrónico, vía telefónica, mensajería, '
        'de manera personal realizando la entrega de los ítems a calibrar al laboratorio o permitiendo que el '
        'mismo empiece con sus actividades.',
    ]),
    ('DE LA PRESTACIÓN DEL SERVICIO (Calibración de balanzas)', [
        '- El método de calibración es el escrito en el alcance de acreditación: P-VMET-02-7.2, basado en Guía '
        'SIM MWG7/cg-01/v.00. La trazabilidad de las mediciones está referida al Sistema Internacional de '
        'Unidades a través del Instituto Boliviano de Metrología y/u otro instituto nacional de metrología.',
        '- El cliente debe garantizar la disponibilidad de los equipos de acuerdo a las fechas y horarios '
        'coordinados previamente. Las balanzas deberán estar operando. El cliente deberá informar oportunamente '
        'a METRICA Ltda. si algún equipo a calibrar presenta anomalías o desperfectos que puedan afectar al '
        'desarrollo del servicio de calibración.',
        '- Para balanzas con capacidades mayores a 500 kg, el cliente debe disponer de la CARGA SUSTITUTIVA '
        'necesaria. Se utilizarán los medios de manipulación usuales del cliente (por ejemplo: montacargas).',
        '- El presente documento fue elaborado en base a la información proporcionada por el cliente. En caso '
        'de que, durante el servicio, se evidencien diferencias respecto a la cantidad, capacidad máxima, '
        'resolución y/o ubicación de los equipos cotizados, podría ser necesario actualizar la presente '
        'cotización.',
        '- Para la calibración de tanques y/o balanzas de volteo, el cliente debe encargarse de disponer de la '
        'carga sustitutiva requerida y de los medios de manipulación y transporte de la misma durante el tiempo '
        'necesario para la calibración (por ejemplo: cisternas con agua, sustancia o material que no almacenen '
        'en los tanques), además del personal necesario para este propósito.',
    ]),
]

SOPORTE = [
    ('SERVICIO DE SOPORTE TÉCNICO', ['[Condiciones del servicio de soporte técnico: a definir.]']),
    ('DE LA PRESTACIÓN DEL SERVICIO (Balanzas)', ['[Condiciones de la prestación: a definir.]']),
]


def condiciones_de(tipo):
    secciones = list(VENTA) if tipo.venta else []
    if tipo.servicio:
        secciones.append(('GENERALES DEL SERVICIO' if tipo.venta else 'GENERALES', GENERALES_SERVICIO))
    if tipo.cal:
        secciones += CALIBRACION
    if tipo.st:
        secciones += SOPORTE
    return secciones


def administrativos_de(tipo):
    filas = [tipo.segun(
        venta=('Confirmación del pedido:', 'Mediante orden de compra o nota de aceptación de cotización.'),
        servicio=('Confirmación del servicio:', 'Mediante orden de trabajo o nota de aceptación de cotización.'),
        mixta=('Confirmación:', 'Mediante orden de compra, orden de trabajo o nota de aceptación de cotización.'),
    )]
    if tipo.venta:
        filas.append(('Plazo de entrega:', '[A definir] a partir de la confirmación del pedido.'))
    if tipo.servicio:
        filas.append(('Programación y ejecución del servicio:', 'A coordinar con el cliente.'))
    pago_servicio = 'Pago contra entrega de documentos (certificados de calibración o informes y factura).'
    filas.append(('Forma de pago:', tipo.segun(
        venta='[A definir].',
        servicio=pago_servicio,
        mixta='Venta: [a definir]. Servicios: ' + pago_servicio[0].lower() + pago_servicio[1:],
    )))
    filas.append(('Validez de propuesta:', '20 días.'))
    return filas


# --- Piezas de WordprocessingML -------------------------------------------

def run(texto, negrita=False, tam=None, color=None, cursiva=False):
    props = ''
    if negrita:
        props += '<w:b/>'
    if cursiva:
        props += '<w:i/>'
    if color:
        props += f'<w:color w:val="{color}"/>'
    if tam:
        props += f'<w:sz w:val="{tam}"/><w:szCs w:val="{tam}"/>'
    rpr = f'<w:rPr>{props}</w:rPr>' if props else ''
    return f'<w:r>{rpr}<w:t xml:space="preserve">{escape(texto)}</w:t></w:r>'


def runs_marcados(texto, tam, negrita=False):
    """Texto normal, con lo que va entre corchetes en rojo (falta completarlo)."""
    return ''.join(
        run(parte, negrita=True, tam=tam, color=ROJO) if parte.startswith('[')
        else run(parte, negrita=negrita, tam=tam)
        for parte in re.split(r'(\[[^\]]*\])', texto) if parte
    )


def parrafo(*runs, alinear=None, antes=0, despues=60, salto_pagina=False, sangria=None, mantener=False):
    ppr = ''
    if mantener:
        ppr += '<w:keepNext/>'
    if salto_pagina:
        ppr += '<w:pageBreakBefore/>'
    ppr += f'<w:spacing w:before="{antes}" w:after="{despues}"/>'
    if sangria:
        ppr += f'<w:ind w:left="{sangria}"/>'
    if alinear:
        ppr += f'<w:jc w:val="{alinear}"/>'
    return f'<w:p><w:pPr>{ppr}</w:pPr>{"".join(runs)}</w:p>'


def celda(ancho, *parrafos, fondo=None, vertical=None, span=None, margen=None):
    props = f'<w:tcW w:w="{ancho}" w:type="dxa"/>'
    if span:
        props += f'<w:gridSpan w:val="{span}"/>'
    if fondo:
        props += f'<w:shd w:val="clear" w:color="auto" w:fill="{fondo}"/>'
    if margen:
        props += ('<w:tcMar>' + ''.join(f'<w:{lado} w:w="{margen}" w:type="dxa"/>'
                                         for lado in ('top', 'bottom')) + '</w:tcMar>')
    if vertical:
        props += f'<w:vAlign w:val="{vertical}"/>'
    return f'<w:tc><w:tcPr>{props}</w:tcPr>{"".join(parrafos) or parrafo()}</w:tc>'


def bordes(color=None, grosor=4, interior=True):
    lados = ('top', 'left', 'bottom', 'right') + (('insideH', 'insideV') if interior else ())
    if color is None:
        return '<w:tblBorders>' + ''.join(f'<w:{l} w:val="nil"/>' for l in lados) + '</w:tblBorders>'
    return '<w:tblBorders>' + ''.join(
        f'<w:{l} w:val="single" w:sz="{grosor}" w:space="0" w:color="{color}"/>' for l in lados
    ) + '</w:tblBorders>'


def tabla(anchos, filas, borde=None, grosor=4, margen_celda=80, encabezado=False):
    grid = ''.join(f'<w:gridCol w:w="{a}"/>' for a in anchos)
    cuerpo = ''
    for i, fila in enumerate(filas):
        trpr = '<w:trPr><w:cantSplit/>' + ('<w:tblHeader/>' if encabezado and i == 0 else '') + '</w:trPr>'
        cuerpo += f'<w:tr>{trpr}{fila}</w:tr>'
    return (
        # El orden de los elementos de tblPr lo exige Word: tblW, tblBorders, tblLayout, tblCellMar.
        f'<w:tbl><w:tblPr><w:tblW w:w="{sum(anchos)}" w:type="dxa"/>'
        f'{bordes(borde, grosor)}<w:tblLayout w:type="fixed"/>'
        f'<w:tblCellMar><w:left w:w="{margen_celda}" w:type="dxa"/>'
        f'<w:right w:w="{margen_celda}" w:type="dxa"/></w:tblCellMar>'
        f'</w:tblPr><w:tblGrid>{grid}</w:tblGrid>{cuerpo}</w:tbl>'
    )


def banda(texto, fondo, color='000000', alinear=None, tam=18, antes=160):
    """Barra de color a todo el ancho, como los títulos de las condiciones."""
    return (parrafo(antes=antes, despues=0)
            + tabla([ANCHO], [celda(ANCHO, parrafo(run(texto, negrita=True, tam=tam, color=color),
                                                    alinear=alinear, antes=30, despues=30, mantener=True),
                                    fondo=fondo)]))


def imagen(rid, ancho_emu, alto_emu, nombre='Logo METRICA'):
    return (
        '<w:r><w:drawing>'
        f'<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="{ancho_emu}" cy="{alto_emu}"/>'
        f'<wp:docPr id="1" name="{nombre}"/>'
        f'<a:graphic><a:graphicData uri="{PIC}"><pic:pic>'
        f'<pic:nvPicPr><pic:cNvPr id="1" name="logo-metrica.png"/><pic:cNvPicPr/></pic:nvPicPr>'
        f'<pic:blipFill><a:blip r:embed="{rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>'
        f'<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="{ancho_emu}" cy="{alto_emu}"/></a:xfrm>'
        '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>'
        '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    )


# --- Contenido ---------------------------------------------------------------

def encabezado():
    """Logo a la izquierda y las dos oficinas a la derecha, como en DataMET."""
    ancho_logo = int(180 * 12700)  # 180 pt
    alto_logo = int(ancho_logo * LOGO_PX[1] / LOGO_PX[0])
    col = [5900, 2500, ANCHO - 5900 - 2500]
    t = 13  # 6,5 pt
    logo = celda(col[0],
                 parrafo(imagen('rIdLogo', ancho_logo, alto_logo), despues=20),
                 parrafo(run('www.metrica.com.bo', negrita=True, tam=19), despues=0, sangria=1050))
    la_paz = celda(col[1], *[
        parrafo(run(texto, negrita=negrita, tam=t), alinear='right', antes=antes, despues=0)
        for texto, negrita, antes in [
            ('LA PAZ ▼', True, 260),
            ('Pje. Gral. Donato Cardozo Nº 715-B', False, 0),
            ('Fernando Guachalla, Sopocachi', False, 0),
            ('591 2 2422060 - 591 2 2910878', False, 0),
            ('* comercial@metrica.com.bo', True, 0),
        ]
    ])
    santa_cruz = celda(col[2], *[
        parrafo(run(texto, negrita=negrita, tam=t), antes=antes, despues=0)
        for texto, negrita, antes in [
            ('▼ SANTA CRUZ', True, 260),
            ('Prolongación Mutualista Nº 6170', False, 0),
            ('Entre 6to y 7mo Anillo', False, 0),
            ('+591 67010001', False, 0),
            ('* info@metrica.com.bo', True, 0),
        ]
    ])
    return tabla(col, [logo + la_paz + santa_cruz], margen_celda=40)


def productos():
    col = [700, ANCHO - 700 - 900 - 1500 - 1500, 900, 1500, 1500]
    blanco = 'FFFFFF'

    def titulo(texto, alinear='center'):
        return parrafo(run(texto, negrita=True, tam=17, color=blanco), alinear=alinear, antes=20, despues=20)

    cabeza = ''.join(celda(a, titulo(t, al), fondo=AZUL, vertical='center') for a, t, al in zip(
        col, ['ITEM', 'DESCRIPCIÓN', 'CANT.', 'PRECIO UNIT.', 'IMPORTE'],
        ['center', 'center', 'center', 'right', 'right']))
    t = 19
    fila = (
        celda(col[0], parrafo(run('{ProductsIndex}', tam=t), alinear='center', despues=0), fondo=GRIS_FILA)
        + celda(col[1],
                parrafo(run('{ProductsProductName}', tam=t), despues=0),
                parrafo(run('{ProductsProductDescription}', tam=15, color=GRIS_TEXTO), despues=0),
                fondo=GRIS_FILA)
        + celda(col[2], parrafo(run('{ProductsProductQuantity}', tam=t), alinear='center', despues=0),
                fondo=GRIS_FILA)
        + celda(col[3], parrafo(run('{ProductsProductPriceRawNetto~WZ=Y}', tam=t), alinear='right', despues=0),
                fondo=GRIS_FILA)
        + celda(col[4], parrafo(run('{ProductsProductPriceRawSum~WZ=Y}', tam=t), alinear='right', despues=0),
                fondo=GRIS_FILA)
    )
    detalle = tabla(col, [cabeza, fila], borde='FFFFFF', grosor=12, margen_celda=70, encabezado=True)

    total = tabla([ANCHO - 2600, 2600], [
        celda(ANCHO - 2600, parrafo(run('TOTAL FINAL:', negrita=True, tam=26, color=AZUL), alinear='right',
                                    antes=40, despues=40), fondo=AZUL_CLARO, vertical='center')
        + celda(2600, parrafo(run('{TotalSum~WZ=Y,NS=N}', negrita=True, tam=26, color=AZUL), alinear='right',
                              antes=40, despues=40), fondo=AZUL_CLARO, vertical='center')
    ], margen_celda=100)
    return detalle + parrafo(antes=0, despues=0) + total


def nota_adicional():
    return tabla([ANCHO], [celda(ANCHO, parrafo(
        run('NOTA ADICIONAL: ', negrita=True, tam=19, color=AZUL),
        run('{DocumentTerms}', tam=19, color=AZUL), antes=40, despues=40), fondo=AMARILLO)], margen_celda=100)


def condiciones(tipo):
    titulo_general = tipo.segun(venta='CONDICIONES DE LA VENTA', servicio='CONDICIONES DEL SERVICIO',
                                mixta='CONDICIONES DE LA VENTA Y DEL SERVICIO')
    partes = [banda(titulo_general, CAFE, color='FFFFFF', alinear='center', antes=200)]
    for titulo, textos in condiciones_de(tipo):
        partes.append(banda(f'■ {titulo}:', CAFE_CLARO))
        for texto in textos:
            partes.append(parrafo(runs_marcados(texto, 19), alinear='both', antes=80, despues=40))
    partes.append(banda('■ ADMINISTRATIVOS:', CAFE_CLARO))
    partes.append(parrafo(antes=0, despues=0))  # dos tablas seguidas se juntan en una
    col = [2800, ANCHO - 2800]
    partes.append(tabla(col, [
        celda(col[0], parrafo(run(etiqueta, negrita=True, tam=19), despues=20))
        + celda(col[1], parrafo(runs_marcados(valor, 19), despues=20))
        for etiqueta, valor in administrativos_de(tipo)
    ], margen_celda=0))
    partes += [
        parrafo(run('■ DATOS DE PAGO:', negrita=True, tam=18), antes=240, despues=80, sangria=300, mantener=True),
        # Sin punto final: el titular de la cuenta real ya termina en punto («METRICA LTDA.»).
        parrafo(run('- Cuenta corriente del {MyCompanyBankDetailRqBankName}, Nº {MyCompanyBankDetailRqAccNum} '
                    'a nombre de {MyCompanyBankDetailRqAccName}', tam=18), sangria=300, despues=80),
        parrafo(run('- Una vez recibido el comprobante de depósito o transferencia, METRICA Ltda. solicitará al '
                    'cliente la confirmación y aprobación de los datos para la emisión de la factura electrónica.',
                    tam=18), sangria=300, despues=80),
    ]
    return ''.join(partes)


def firma(tipo):
    oportunidad = 'atenderle' if tipo.venta else 'brindarle nuestros servicios'
    cargo = tipo.segun(venta='Encargado(a) de Ventas', servicio='Encargado(a) de Servicios',
                       mixta='Encargado(a) Comercial')
    return ''.join([
        parrafo(run(f'En espera de contar con su confianza y la oportunidad de {oportunidad}, nos '
                    'despedimos con las consideraciones más distinguidas.', tam=19), antes=360, despues=700,
                mantener=True),
        parrafo(run(RESPONSABLE, tam=19), alinear='center', despues=0, mantener=True),
        parrafo(run('------------------------------------------', tam=19), alinear='center', despues=0,
                mantener=True),
        parrafo(run(cargo, negrita=True, tam=19), alinear='center', despues=0),
        parrafo(run('CC. Arch.', tam=12), antes=0, despues=0),
    ])


def anexo():
    return ''.join([
        parrafo(salto_pagina=True, despues=0),
        tabla([ANCHO], [celda(ANCHO, parrafo(run('ANEXO: EQUIPOS DEL CLIENTE', negrita=True, tam=20,
                                                  color='FFFFFF'), alinear='center', antes=30, despues=30),
                              fondo=AZUL)]),
        parrafo(run('CITE: {DocumentNumber} · {CompanyTitle}', negrita=True, tam=19), antes=160, despues=60),
        parrafo(run('Lista informativa de los equipos incluidos en la cotización. Cada línea: código Métrica · '
                    'instrumento · marca y modelo · serie · capacidad · división.', tam=17,
                    color=GRIS_TEXTO), despues=160),
        parrafo(run(ANEXO, tam=18), despues=0),
    ])


def documento(tipo):
    t = 21  # 10,5 pt
    que = tipo.segun(venta='los equipos', servicio='los servicios', mixta='los equipos y servicios')
    partes = [
        encabezado(),
        parrafo(run('La Paz, ' + FECHA, tam=22), alinear='right', antes=300, despues=0),
        parrafo(run('CITE: {DocumentNumber}', negrita=True, tam=22), alinear='right', despues=300),
        parrafo(run('Señores:', tam=t), despues=0),
        parrafo(run('{CompanyTitle}', negrita=True, tam=t), despues=0),
        parrafo(run('Atn.:  {ContactFormattedName}', negrita=True, tam=t), despues=300),
        parrafo(run(tipo.referencia, negrita=True, tam=t), alinear='right', despues=240),
        parrafo(run('De nuestra consideración:', tam=t), despues=0),
        parrafo(run('En atención a su requerimiento, tenemos el agrado de presentar nuestra propuesta económica '
                    f'para {que} especificados en el siguiente detalle:', tam=t), alinear='both', despues=120),
        productos(),
        # Sin «Son: …»: en la cuenta de prueba {TotalSum~W=Y} repite el número, no lo escribe en palabras.
        parrafo(run('Incluye impuestos de ley.', tam=19), alinear='right', antes=80, despues=200),
        nota_adicional(),
        parrafo(run('Las notas y condiciones forman parte de la presente cotización.', tam=19),
                antes=240, despues=0),
        condiciones(tipo),
        firma(tipo),
    ]
    if tipo.servicio:
        # La venta es de equipos nuevos, que todavía no tienen código Métrica.
        partes.append(anexo())
    sect = (f'<w:sectPr><w:footerReference w:type="default" r:id="rIdPie"/>'
            f'<w:pgSz w:w="{PAGINA[0]}" w:h="{PAGINA[1]}"/>'
            f'<w:pgMar w:top="840" w:right="{MARGEN_DER}" w:bottom="1040" w:left="{MARGEN_IZQ}" '
            'w:header="400" w:footer="400" w:gutter="0"/></w:sectPr>')
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            f'<w:document xmlns:w="{W}" xmlns:r="{R}" xmlns:wp="{WP}" xmlns:a="{A}" xmlns:pic="{PIC}">'
            f'<w:body>{"".join(partes)}{sect}</w:body></w:document>')


def campo(instruccion, muestra):
    return (f'<w:r><w:fldChar w:fldCharType="begin"/></w:r>'
            f'<w:r><w:instrText xml:space="preserve"> {instruccion} </w:instrText></w:r>'
            f'<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
            f'<w:r><w:t>{muestra}</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r>')


def pie(tipo):
    """Pie de página sin marcadores de Bitrix24: solo texto fijo y el número de página."""
    rpr = f'<w:rPr><w:i/><w:color w:val="{GRIS_TEXTO}"/><w:sz w:val="14"/><w:szCs w:val="14"/></w:rPr>'
    texto = lambda t: f'<w:r>{rpr}<w:t xml:space="preserve">{escape(t)}</w:t></w:r>'
    campo_i = lambda ins, m: campo(ins, m).replace('<w:r>', f'<w:r>{rpr}')
    area = 'GESTIÓN COMERCIAL' if tipo.venta else 'GESTIÓN DE SERVICIOS'
    nombre = tipo.segun(venta='Cotización de venta', servicio='Cotización de servicios',
                        mixta='Cotización de venta y servicios')
    return (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:ftr xmlns:w="{W}">'
            f'<w:p><w:pPr><w:tabs><w:tab w:val="right" w:pos="{ANCHO}"/></w:tabs>'
            '<w:spacing w:before="0" w:after="0"/></w:pPr>'
            + texto(f'{area} - Bitrix24')
            + f'<w:r>{rpr}<w:tab/></w:r>'
            + texto(f'METRICA LTDA. - {nombre} - Página ')
            + campo_i('PAGE', '1') + texto(' de ') + campo_i('NUMPAGES', '1')
            + '</w:p></w:ftr>')


ESTILOS = f'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="{W}">
<w:docDefaults><w:rPrDefault><w:rPr>
<w:rFonts w:ascii="{LETRA}" w:hAnsi="{LETRA}" w:cs="{LETRA}" w:eastAsia="{LETRA}"/>
<w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="es-BO"/>
</w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="60" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>
<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>
</w:styles>'''

TIPOS_CONTENIDO = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
<Override PartName="/word/footer1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/>
</Types>'''

RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>'''

DOC_RELS = '''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rIdEstilos" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
<Relationship Id="rIdLogo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo-metrica.png"/>
<Relationship Id="rIdPie" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>
</Relationships>'''


def escribir(tipo, ruta, logo):
    with zipfile.ZipFile(ruta, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', TIPOS_CONTENIDO)
        z.writestr('_rels/.rels', RELS)
        z.writestr('word/_rels/document.xml.rels', DOC_RELS)
        z.writestr('word/styles.xml', ESTILOS)
        z.writestr('word/document.xml', documento(tipo))
        z.writestr('word/footer1.xml', pie(tipo))
        z.writestr('word/media/logo-metrica.png', logo)


def main():
    if len(sys.argv) != 2:
        sys.exit('Uso: python generar.py CARPETA')
    carpeta = sys.argv[1]
    os.makedirs(carpeta, exist_ok=True)
    with open(LOGO, 'rb') as f:
        logo = f.read()
    for tipo in TIPOS_COTIZACION:
        ruta = os.path.join(carpeta, tipo.archivo)
        escribir(tipo, ruta, logo)
        print('Plantilla escrita en', ruta)


if __name__ == '__main__':
    main()

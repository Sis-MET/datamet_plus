import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PLANTILLAS } from '../../domain/plantillas';
import { InformeDocumento } from './InformeDocumento';

const valores = {
  cliente: 'ILLAPA',
  razon_social: 'SOCIEDAD MINERA ILLAPA S.A.',
  otst: '26-0090',
  fecha_servicio: '2026-12-10',
  hora_inicio: '10:50',
  hora_fin: '11:23',
  d1: 0.1,
  unidades: 'kg',
  carga_exc_inicial: 10,
  indicacion_inicial_1: 10,
  indicacion_inicial_2: 10.2,
  carga_exc_final: 10,
  indicacion_final_1: 10,
  indicacion_final_2: 10,
  estado_fisico: 'Bueno',
  estado_operacional: 'Bueno',
  estado_metrologico: 'Regular',
  recomendacion: 'Mnt Preventivo Regular',
  fecha_prox_servicio: '2027-05-15',
  personal: 'Juan Pérez',
};

const dibujar = (props) => renderToStaticMarkup(
  <InformeDocumento plantilla={PLANTILLAS.MPR} numero="IMPR-26-0090" valores={valores} {...props} />,
);

describe('informe impreso', () => {
  it('el formato actual no cambia', () => {
    const html = dibujar({});
    expect(html).toContain('Datos del Cliente:');
    expect(html).toContain('ILLAPA');
    expect(html).not.toContain('SOCIEDAD MINERA ILLAPA');
    expect(html).not.toContain('Resultado del Servicio');
    expect(html).toContain('Técnico Especialista:');
  });

  it('el formato nuevo da el resultado en la primera hoja', () => {
    const html = dibujar({
      formato: 'nuevo',
      fotos: [{ url: 'general.jpg', descripcion: 'Vista general' }],
      revisado: { nombre: 'María López', fecha: '2026-12-12T15:00:00Z' },
    });
    expect(html).toContain('<span>1</span>Datos del servicio</h2>');
    expect(html).toContain('SOCIEDAD MINERA ILLAPA S.A.');
    expect(html).toContain('11:23 · 33 min');
    expect(html).toContain('Resultado del servicio</h2>');
    expect(html).toContain('Próximo servicio sugerido');
    expect(html).toContain('15/05/2027');
    expect(html).toContain('<strong>Foto 1</strong><span>Vista general</span>');
    expect(html).toContain('Resumen de pruebas');
    expect(html).toContain('Antes del servicio');
    expect(html).toContain('Después del servicio');
    expect(html).toContain('Revisado y aprobado por');
    expect(html).toContain('María López');
    // La conclusión ya no se repite al final, y sin leyenda: cada símbolo lleva su nombre.
    expect(html).not.toContain('Conclusión');
    expect(html).not.toContain('No Aplica:');
  });

  it('un borrador sin aprobar lo dice en las firmas; uno antiguo emitido, no', () => {
    expect(dibujar({ formato: 'nuevo', borrador: true })).toContain('Pendiente de aprobación');
    const emitido = dibujar({ formato: 'nuevo', borrador: false });
    expect(emitido).not.toContain('Pendiente de aprobación');
    expect(emitido).not.toContain('Revisado y aprobado por');
    expect(emitido).toContain('Elaborado por · Técnico Especialista');
  });

  it('el formato nuevo numera las secciones y agrupa las tablas de inspección', () => {
    const html = dibujar({ formato: 'nuevo' });
    const secciones = [...html.matchAll(/<h2 class="sn-h2"><span>(\d+)<\/span>([^<]+)<\/h2>/g)].map(m => `${m[1]} ${m[2]}`);
    // Las del medidor y las de las hojas: se cuentan una vez.
    const unicas = [...new Set(secciones)];
    expect(unicas.slice(0, 4)).toEqual(['1 Datos del servicio', '2 Detalles del instrumento', '3 Resultado del servicio', '4 Alcance del servicio']);
    expect(unicas).toContain('6 Inspección');
    expect(html).toContain('<h3 class="sn-h3">Entorno de trabajo</h3>');
    expect(html).toContain('<h3 class="sn-h3">Terminal de pesaje</h3>');
    expect(unicas.filter(seccion => seccion.endsWith('Inspección'))).toHaveLength(1);
  });

  it('la hoja de fotos del formato nuevo sigue desde la foto 2 y solo con las que hay', () => {
    const fotos = [1, 2, 3].map(n => ({ id: n, url: `foto${n}.jpg`, descripcion: `Detalle ${n}` }));
    const html = dibujar({ formato: 'nuevo', fotos });
    expect(html).toContain('Registro fotográfico</h2>');
    expect(html).toContain('<strong>Foto 2</strong><span>Detalle 2</span>');
    expect(html).toContain('<strong>Foto 3</strong><span>Detalle 3</span>');
    expect(html).not.toContain('Foto 4');
    expect(html).not.toContain('SIN FOTOGRAFIA');
    // Con una sola foto, va en la primera hoja y no hay registro fotográfico.
    expect(dibujar({ formato: 'nuevo', fotos: fotos.slice(0, 1) })).not.toContain('Registro fotográfico');
  });

  it('la impresión de prueba lleva la marca PRUEBA, salvo un borrador', () => {
    expect(dibujar({ formato: 'nuevo', marca: 'PRUEBA' })).toContain('>PRUEBA<');
    const borrador = dibujar({ formato: 'nuevo', marca: 'PRUEBA', borrador: true });
    expect(borrador).toContain('>BORRADOR<');
    expect(borrador).not.toContain('>PRUEBA<');
  });

  describe('fase B', () => {
    const AJUSTES = {
      tolerancias: {
        evaluar: true, factorServicio: 2, antes: 'SERVICIO', despues: 'SERVICIO', despuesConAjuste: 'INICIAL', tiposConAjuste: ['MPA'],
      },
      modulos: { falla: ['MPR'], ajustes: ['MPR'], repuestos: ['MPR'], precintos: ['MPR'], recomendaciones: ['MPR'] },
    };
    const completos = {
      ...valores,
      e1: 0.1,
      dm_clase: 'III',
      dm_min: 2,
      dm_estado_recibido: 'Operativo con observaciones',
      dm_estado_entregado: 'Operativo',
      dm_precinto_encontrado: 'N° 01234',
      dm_precinto_colocado: 'N° 01290',
      dm_falla_componente: 'Celda de carga',
      dm_falla_tipo: 'Deriva',
      dm_falla_causa: 'Humedad o corrosión',
      dm_ajustes: JSON.stringify([{ tipo: 'Cero', antes: '0.2', despues: '0.0' }]),
      dm_respaldo_config: 'SI',
      dm_repuestos: JSON.stringify([{ descripcion: 'Cable de celda', cantidad: '1', uso: 'USADO' }]),
      dm_recomendaciones: JSON.stringify([
        { texto: 'Cambiar la celda 2', prioridad: 'INMEDIATA', responsable: 'METRICA' },
        { texto: 'Nivelar la plataforma', prioridad: 'MEJORA', responsable: 'CLIENTE' },
      ]),
      dm_recibido_nombre: 'Carla Mamani',
      dm_recibido_cargo: 'Jefa de planta',
    };
    const nuevo = (props = {}) => dibujar({ formato: 'nuevo', tipo: 'MPR', ajustes: AJUSTES, valores: completos, ...props });

    it('imprime lo que completó el área y evalúa las pruebas', () => {
      const html = nuevo();
      expect(html).toContain('<dt>Clase</dt><dd>III</dd>');
      expect(html).toContain('2.0 kg');
      expect(html).toContain('Estado al entregar');
      expect(html).toContain('Al recibir: Operativo con observaciones');
      // Antes: 0.2 kg de excentricidad con ± 0.1 kg; después, 0.0 kg.
      expect(html).toContain('Pruebas después del servicio');
      expect(html).toContain('Dentro de tolerancia');
      expect(html).toContain('Antes del servicio: fuera de tolerancia');
      expect(html).toContain('fuera de ± 0.1 kg');
      expect(html).toContain('para la clase III (en servicio)');
      expect(html).toContain('Encontrado: N° 01234 · colocado: N° 01290');
      expect(html).toContain('Acciones urgentes');
      expect(html).toContain('Cambiar la celda 2');
      expect(html).toContain('Clasificación de la falla</h2>');
      expect(html).toContain('Humedad o corrosión');
      expect(html).toContain('Ajustes realizados</h2>');
      expect(html).toContain('Respaldo de la configuración del indicador: Sí');
      expect(html).toContain('Repuestos y materiales</h2>');
      expect(html).toContain('Usado');
      expect(html).toContain('Recomendaciones</h2>');
      expect(html).toContain('Nivelar la plataforma');
      expect(html).toContain('Próximo servicio');
      expect(html).toContain('Recibido por · Jefa de planta');
      expect(html).toContain('Carla Mamani');
    });

    it('sin clase, sin evaluar; un módulo que el tipo no usa no sale', () => {
      const html = nuevo({ valores: { ...completos, dm_clase: null }, tipo: 'VFI', plantilla: PLANTILLAS.MPR });
      expect(html).toContain('falta la clase de exactitud');
      expect(html).not.toContain('Clasificación de la falla');
      expect(html).not.toContain('Nivelar la plataforma');
      expect(html).not.toContain('Acciones urgentes');
      expect(html).not.toContain('<dt>Precintos</dt>');
      // Lo demás sí: estados y quién recibió.
      expect(html).toContain('Estado al entregar');
      expect(html).toContain('Recibido por');
    });

    it('el formato actual no imprime nada de esto', () => {
      const html = dibujar({ valores: completos, tipo: 'MPR', ajustes: AJUSTES });
      expect(html).not.toContain('Clasificación de la');
      expect(html).not.toContain('Recibido por');
      expect(html).not.toContain('Tolerancia de referencia');
    });
  });
});

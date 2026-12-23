import { useState } from 'react';
import { toast } from 'sonner';
import { Dropdown } from '../../calibration/components/Dropdown';
import { CancelButton, FieldLabel, Modal, PrimaryButton } from '../../calibration/components/primitives';
import { negociacionesApi } from '../api/negociaciones';
import { cuerpoDeFormulario, formularioVacio } from '../domain/negociaciones';
import { FormularioFicha } from './FormularioFicha';

/** Alta de una negociación: con el título basta; entra a la etapa elegida. */
export function NuevaNegociacionModal({ embudo, personal, yo, onClose, onCreada }) {
  const [form, setForm] = useState(() => formularioVacio({ responsableId: personal.some(persona => persona.id === yo) ? yo : '' }));
  const [etapaId, setEtapaId] = useState(() => (embudo.etapas.find(etapa => etapa.resultado === 'ABIERTA') || embudo.etapas[0]).id);
  const [guardando, setGuardando] = useState(false);
  const [faltan, setFaltan] = useState([]);

  const guardar = async (close) => {
    setGuardando(true);
    try {
      const ficha = await negociacionesApi.crear({ ...cuerpoDeFormulario(form), embudoId: embudo.id, etapaId });
      toast.success(`Negociación #${ficha.id} creada.`);
      onCreada(ficha);
      close();
    } catch (error) {
      setFaltan((error.data?.faltan || []).map(item => item.campo));
      toast.error(error.message);
      setGuardando(false);
    }
  };

  return (
    <Modal title="Nueva negociación" subtitle={embudo.nombre} size="md" busy={guardando} onClose={onClose}
      footer={(close) => (
        <>
          <CancelButton onClick={close} disabled={guardando} />
          <span className="ml-auto" />
          <PrimaryButton onClick={() => guardar(close)} busy={guardando} disabled={form.titulo.trim().length < 3}>Crear</PrimaryButton>
        </>
      )}>
      <div className="flex flex-col gap-4 px-5 py-6 sm:px-6">
        <FormularioFicha form={form} onChange={(cambios) => setForm(actual => ({ ...actual, ...cambios }))} personal={personal} faltan={faltan} disabled={guardando} />
        <div>
          <FieldLabel>Entra en la etapa</FieldLabel>
          <Dropdown ariaLabel="Etapa inicial" value={etapaId} onChange={setEtapaId} options={embudo.etapas.map(etapa => ({ value: etapa.id, label: etapa.nombre }))} />
        </div>
      </div>
    </Modal>
  );
}

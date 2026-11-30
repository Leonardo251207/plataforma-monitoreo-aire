import { useEffect, useState } from 'react';
import { ChartLine, GitCompareArrows } from 'lucide-react';
import { getEstaciones } from '../../api/monitoring';
import type { Contaminante, EstacionMonitoreo } from '../../types/contracts';
import { contLabel } from '../../utils/labels';
import { CONTAMINANTES } from '../../utils/capture';
import EvolucionTab from './EvolucionTab';
import CompararTab from './CompararTab';

type Tab = 'evolucion' | 'comparar';

export default function ComparacionPage() {
  const [tab, setTab] = useState<Tab>('evolucion');
  const [cont, setCont] = useState<Contaminante>('PM2.5');
  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [error, setError] = useState('');
  useEffect(() => { getEstaciones(true).then(setEstaciones).catch((e) => setError(e.message)); }, []);

  return (
    <div className="page wide">
      <div className="page-head">
        <div><h1>Comparación temporal</h1><p className="muted">Consulta la evolución por día, semana, mes o año y compara fechas entre sí.</p></div>
      </div>
      <div className="chips" style={{ marginBottom: 14 }}>
        {CONTAMINANTES.map((c) => <button key={c} className={c === cont ? 'chip on' : 'chip'} onClick={() => setCont(c)}>{contLabel(c)}</button>)}
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'evolucion'} className={tab === 'evolucion' ? 'tab on' : 'tab'} onClick={() => setTab('evolucion')}><ChartLine size={16} /> Evolución</button>
        <button role="tab" aria-selected={tab === 'comparar'} className={tab === 'comparar' ? 'tab on' : 'tab'} onClick={() => setTab('comparar')}><GitCompareArrows size={16} /> Comparar fechas</button>
      </div>
      {error && <div className="error">{error}</div>}
      {estaciones.length > 0 && (tab === 'evolucion'
        ? <EvolucionTab cont={cont} estaciones={estaciones} />
        : <CompararTab cont={cont} estaciones={estaciones} />)}
    </div>
  );
}

import { useEffect, useState } from 'react';
import { ClipboardList, CloudSun, FileUp } from 'lucide-react';
import { useToast } from '../../components/Toast';
import { getEstaciones } from '../../api/monitoring';
import type { EstacionMonitoreo } from '../../types/contracts';
import MedicionesTab from './MedicionesTab';
import MeteoTab from './MeteoTab';
import ImportTab from './ImportTab';

type Tab = 'mediciones' | 'meteo' | 'importar';
const TABS: { id: Tab; label: string; icon: typeof FileUp }[] = [
  { id: 'mediciones', label: 'Mediciones', icon: ClipboardList },
  { id: 'meteo', label: 'Meteorología', icon: CloudSun },
  { id: 'importar', label: 'Importar archivo', icon: FileUp },
];

export default function CapturaPage() {
  const { toast, notify } = useToast();
  const [tab, setTab] = useState<Tab>('mediciones');
  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    getEstaciones(true).then(setEstaciones).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, []);

  return (
    <div className="page wide">
      <div className="page-head">
        <div><h1>Captura de datos</h1><p className="muted">Registra mediciones y variables meteorológicas, o impórtalas desde CSV / Excel.</p></div>
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'tab on' : 'tab'} onClick={() => setTab(id)}>
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {error && <div className="error">{error}</div>}
      {loading ? <p className="muted">Cargando…</p> : (
        <>
          {!estaciones.length && tab !== 'importar' && (
            <div className="error">No hay estaciones activas. Un administrador debe crear o activar una estación antes de capturar datos.</div>
          )}
          {tab === 'mediciones' && <MedicionesTab estaciones={estaciones} notify={notify} />}
          {tab === 'meteo' && <MeteoTab estaciones={estaciones} notify={notify} />}
          {tab === 'importar' && <ImportTab notify={notify} />}
        </>
      )}
      {toast}
    </div>
  );
}

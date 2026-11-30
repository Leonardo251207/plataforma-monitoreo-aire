import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import type { Contaminante, EstacionMonitoreo } from '../types/contracts';
import { nivelLabel, contLabel } from '../utils/labels';
import { bubbleIcon, nivelDe } from '../utils/colors';
import { getEstaciones, getUltimasMediciones, getUmbrales, type UltimaMedicion, type Umbral } from '../api/monitoring';

const CONTAMINANTES: Contaminante[] = ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3'];
const CENTRO: [number, number] = [19.42, -99.12]; // Valle de México (zona del seed)

export default function MapPage() {
  const [cont, setCont] = useState<Contaminante>('PM2.5');
  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [medidas, setMedidas] = useState<UltimaMedicion[]>([]);
  const [umbrales, setUmbrales] = useState<Umbral[]>([]);
  const [error, setError] = useState('');

  useEffect(() => { getEstaciones().then(setEstaciones).catch((e) => setError(e.message)); }, []);
  useEffect(() => {
    setError('');
    Promise.all([getUltimasMediciones(cont), getUmbrales(cont)])
      .then(([m, u]) => { setMedidas(m); setUmbrales(u); })
      .catch((e) => setError(e.message));
  }, [cont]);

  const porEstacion = useMemo(() => new Map(medidas.map((m) => [m.estacionId, m])), [medidas]);

  return (
    <div className="map-page">
      <div className="map-toolbar">
        {CONTAMINANTES.map((c) => (
          <button key={c} className={c === cont ? 'chip on' : 'chip'} onClick={() => setCont(c)}>{contLabel(c)}</button>
        ))}
        {error && <span className="error inline">{error}</span>}
      </div>
      <MapContainer center={CENTRO} zoom={10} className="map">
        <TileLayer attribution="&copy; OpenStreetMap" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {estaciones.map((s) => {
          const m = porEstacion.get(s.id);
          const { color, nivel } = nivelDe(m?.valor, umbrales);
          return (
            <Marker key={s.id} position={[s.latitud, s.longitud]} icon={bubbleIcon(m?.valor, color)}>
              <Popup>
                <strong>{s.nombre}</strong><br />
                {s.ubicacionTexto} · {s.elevacionMsnm} m.s.n.m.<br />
                {contLabel(cont)}: <b>{m ? m.valor : 's/d'}</b> — {nivel}<br />
                <small>Medición real de estación</small>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
      <div className="legend">
        {umbrales.map((u) => (
          <span key={u.id}><i style={{ background: u.colorHex }} />{nivelLabel(u.nivel)}</span>
        ))}
      </div>
    </div>
  );
}

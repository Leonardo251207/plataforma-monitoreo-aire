import { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import type { Contaminante, EstacionMonitoreo } from '../types/contracts';
import { nivelLabel, contLabel, textOn } from '../utils/labels';
import { getEstaciones, getUltimasMediciones, getUmbrales, type UltimaMedicion, type Umbral } from '../api/monitoring';

const CONTAMINANTES: Contaminante[] = ['PM2.5', 'PM10', 'NO2', 'SO2', 'CO', 'O3'];
const CENTRO: [number, number] = [19.42, -99.12]; // Valle de México (zona del seed)

function colorFor(valor: number | undefined, umbrales: Umbral[]) {
  if (valor === undefined) return { color: '#9ca3af', nivel: 'Sin dato' };
  const u = umbrales.find((x) => valor >= x.valorMin && valor <= x.valorMax) ?? umbrales[umbrales.length - 1];
  return u ? { color: u.colorHex, nivel: nivelLabel(u.nivel) } : { color: '#9ca3af', nivel: 'Sin dato' };
}

// Burbuja numérica estilo waqi.info
const bubble = (valor: number | undefined, color: string) =>
  L.divIcon({
    className: 'aqi-bubble-wrap',
    html: `<div class="aqi-bubble" style="background:${color};color:${textOn(color)}">${valor === undefined ? '–' : Math.round(valor)}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });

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
          const { color, nivel } = colorFor(m?.valor, umbrales);
          return (
            <Marker key={s.id} position={[s.latitud, s.longitud]} icon={bubble(m?.valor, color)}>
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

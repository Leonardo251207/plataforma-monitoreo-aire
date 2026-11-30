import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  cargarDemDesdeArchivo,
  Terrain3D,
  type InterpolacionResponse as TerrainInterp,
  type Malla3DResponse,
} from '@monitoreo/terrain-3d';
import { RotateCcw, Upload } from 'lucide-react';
import { getEstaciones } from '../api/monitoring';
import { datosParaInterpolar, interpolar } from '../api/interpolation';
import type { Contaminante, EstacionMonitoreo, MetodoInterpolacion } from '../types/contracts';
import type { PuntoEstacion } from '../types/interpolation';
import { CONTAMINANTES, nowLocalInput, localInputToIso } from '../utils/capture';
import { contLabel } from '../utils/labels';

function buildDefaultValleMexicoDem(): Malla3DResponse {
  const filas = 36;
  const columnas = 36;
  const minLat = 19.24;
  const maxLat = 19.56;
  const minLon = -99.26;
  const maxLon = -98.96;

  const vertices: number[] = [];
  const indices: number[] = [];
  let elevacionMin = Infinity;
  let elevacionMax = -Infinity;

  for (let i = 0; i < filas; i++) {
    const lat = maxLat - ((maxLat - minLat) * i) / (filas - 1);
    for (let j = 0; j < columnas; j++) {
      const lon = minLon + ((maxLon - minLon) * j) / (columnas - 1);
      const ajusco = 890 * Math.exp(-(((lat - 19.24) / 0.09) ** 2 + ((lon + 99.23) / 0.11) ** 2));
      const staCatarina = 420 * Math.exp(-(((lat - 19.33) / 0.05) ** 2 + ((lon + 99.01) / 0.06) ** 2));
      const sierraGpe = 480 * Math.exp(-(((lat - 19.57) / 0.05) ** 2 + ((lon + 99.13) / 0.07) ** 2));
      const elev = Math.round((2235 + ajusco + staCatarina + sierraGpe) * 10) / 10;
      elevacionMin = Math.min(elevacionMin, elev);
      elevacionMax = Math.max(elevacionMax, elev);
      vertices.push(lon, lat, elev);
    }
  }

  for (let r = 0; r < filas - 1; r++) {
    for (let c = 0; c < columnas - 1; c++) {
      const a = r * columnas + c;
      const b = a + 1;
      const d = (r + 1) * columnas + c;
      const e = d + 1;
      indices.push(a, d, b, b, d, e);
    }
  }

  return {
    id: 'dem-valle-mexico-default',
    nombre: 'DEM Valle de México (36×36)',
    filas,
    columnas,
    bbox: { minLat, maxLat, minLon, maxLon },
    resolucionM: 900,
    elevacionMin,
    elevacionMax,
    vertices,
    indices,
  };
}

export default function Terreno3DPage() {
  const defaultMalla = useMemo(() => buildDefaultValleMexicoDem(), []);
  const [malla, setMalla] = useState<Malla3DResponse>(defaultMalla);
  const [cont, setCont] = useState<Contaminante>('PM2.5');
  const [metodo, setMetodo] = useState<MetodoInterpolacion>('IDW');
  const [exageracion, setExageracion] = useState(2.2);
  const [opacidad, setOpacidad] = useState(0.72);
  const [wireframe, setWireframe] = useState(false);
  const [mostrarCont, setMostrarCont] = useState(true);
  const [mostrarEst, setMostrarEst] = useState(true);
  const [mostrarHillshade, setMostrarHillshade] = useState(true);
  const [resetSignal, setResetSignal] = useState(0);

  const [estaciones, setEstaciones] = useState<EstacionMonitoreo[]>([]);
  const [puntos, setPuntos] = useState<PuntoEstacion[]>([]);
  const [interp, setInterp] = useState<TerrainInterp | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedEst, setSelectedEst] = useState<PuntoEstacion | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getEstaciones(true).then(setEstaciones).catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    if (!estaciones.length) return;
    let active = true;
    setLoading(true);
    setError('');
    const iso = localInputToIso(nowLocalInput());
    datosParaInterpolar(estaciones, cont, iso)
      .then(async (d) => {
        if (!active) return;
        setPuntos(d.puntos);
        if (d.puntos.length >= 2) {
          const r = await interpolar(cont, iso, d.puntos, { metodo, resolucionGrid: 35, potenciaIdw: 2 });
          if (active) setInterp(r.data as unknown as TerrainInterp);
        } else {
          setInterp(null);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Error cargando capa 3D');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [estaciones, cont, metodo]);

  async function onUploadDem(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const { malla: nuevaMalla } = await cargarDemDesdeArchivo(file, file.name);
      setMalla(nuevaMalla);
      setResetSignal((n) => n + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo importar el DEM desde calc-engine');
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  return (
    <div className="maps-page">
      <div className="map-toolbar">
        {CONTAMINANTES.map((c) => (
          <button key={c} className={c === cont ? 'chip on' : 'chip'} onClick={() => setCont(c)}>
            {contLabel(c)}
          </button>
        ))}
        <div className="seg" role="group" aria-label="Método">
          {(['IDW', 'KRIGING'] as const).map((m) => (
            <button key={m} className={m === metodo ? 'on' : ''} onClick={() => setMetodo(m)}>
              {m === 'KRIGING' ? 'Kriging' : 'IDW'}
            </button>
          ))}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".asc,.csv,.json,.tif,.tiff,.xyz"
          style={{ display: 'none' }}
          onChange={onUploadDem}
        />
        <button className="secondary sm" onClick={() => fileRef.current?.click()}>
          <Upload size={14} /> Importar DEM
        </button>
        <button className="secondary sm" onClick={() => setResetSignal((n) => n + 1)}>
          <RotateCcw size={14} /> Centrar 3D
        </button>
      </div>

      <div className="maps-layout">
        <div className="map-wrap" style={{ minHeight: '540px', position: 'relative' }}>
          <Terrain3D
            malla={malla}
            exageracion={exageracion}
            wireframe={wireframe}
            resetSignal={resetSignal}
            isLoading={loading}
            interpolacion={interp}
            estaciones={puntos}
            mostrarContaminacion={mostrarCont}
            mostrarEstaciones={mostrarEst}
            opacidadContaminacion={opacidad}
            mostrarHillshade={mostrarHillshade}
            onEstacionClick={(est) => setSelectedEst(est as PuntoEstacion)}
          />
        </div>

        <aside className="maps-panel">
          {error && <div className="error">{error}</div>}
          <h2>Terreno 3D · {malla.nombre}</h2>
          <p className="muted small">
            Superposición de estaciones y malla <b>{metodo}</b> de {contLabel(cont)} sobre el modelo digital de elevación ({malla.elevacionMin}–{malla.elevacionMax} m.s.n.m.).
          </p>

          <label className="small" style={{ display: 'block', marginTop: '10px' }}>
            Exageración vertical: <b>{exageracion.toFixed(1)}×</b>
            <input
              type="range"
              min={1}
              max={6}
              step={0.2}
              value={exageracion}
              onChange={(e) => setExageracion(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>

          <label className="small" style={{ display: 'block', marginTop: '10px' }}>
            Opacidad contaminación: <b>{Math.round(opacidad * 100)}%</b>
            <input
              type="range"
              min={0.1}
              max={1}
              step={0.05}
              value={opacidad}
              onChange={(e) => setOpacidad(Number(e.target.value))}
              style={{ width: '100%' }}
            />
          </label>

          <div style={{ display: 'grid', gap: '6px', marginTop: '12px' }} className="small">
            <label><input type="checkbox" checked={mostrarCont} onChange={(e) => setMostrarCont(e.target.checked)} /> Mostrar mapa de contaminación</label>
            <label><input type="checkbox" checked={mostrarEst} onChange={(e) => setMostrarEst(e.target.checked)} /> Mostrar estaciones de monitoreo</label>
            <label><input type="checkbox" checked={mostrarHillshade} onChange={(e) => setMostrarHillshade(e.target.checked)} /> Relieve sombreado (Hillshade)</label>
            <label><input type="checkbox" checked={wireframe} onChange={(e) => setWireframe(e.target.checked)} /> Malla alámbrica (Wireframe)</label>
          </div>

          {selectedEst && (
            <div className="notice" style={{ marginTop: '12px' }}>
              <div>
                <strong>{selectedEst.codigo ?? selectedEst.estacionId}</strong><br />
                Valor real: <b>{selectedEst.valorReal}</b> · Elevación: {selectedEst.elevacionMsnm} m
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

import { useRef, useState, type DragEvent } from 'react';
import { CheckCircle2, Download, FileSpreadsheet, TriangleAlert, Upload, X } from 'lucide-react';
import { importarArchivo } from '../../api/capture';
import type { ImportResult } from '../../types/capture';
import { MAX_IMPORT_BYTES, PLANTILLAS, descargarTexto } from '../../utils/capture';

type Notify = (m: string, k?: 'ok' | 'err') => void;

export default function ImportTab({ notify }: { notify: Notify }) {
  return (
    <div className="grid-cards">
      <ImportCard tipo="mediciones" titulo="Mediciones de contaminantes" notify={notify}
        columnas="codigo_estacion, contaminante, valor, unidad, fecha_hora"
        nota="Si ya existe un registro con la misma estación, contaminante y fecha/hora, se actualiza en lugar de duplicarse." />
      <ImportCard tipo="meteorologia" titulo="Variables meteorológicas" notify={notify}
        columnas="codigo_estacion, fecha_hora, temperatura_c, velocidad_viento, unidad_viento, direccion_grados, direccion_cardinal"
        nota="La dirección puede venir en grados, como punto cardinal, o ambas." />
    </div>
  );
}

function ImportCard({ tipo, titulo, columnas, nota, notify }: {
  tipo: 'mediciones' | 'meteorologia'; titulo: string; columnas: string; nota: string; notify: Notify;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [res, setRes] = useState<ImportResult | null>(null);

  const pick = (f: File | undefined | null) => {
    setRes(null); setErr('');
    if (!f) return;
    const n = f.name.toLowerCase();
    if (!n.endsWith('.csv') && !n.endsWith('.xlsx')) return setErr('Formato no soportado. Usa archivos .csv o .xlsx');
    if (f.size > MAX_IMPORT_BYTES) return setErr('El archivo supera el límite de 10 MB');
    setFile(f);
  };
  const onDrop = (e: DragEvent) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files?.[0]); };
  const reset = () => { setFile(null); setRes(null); setErr(''); if (inputRef.current) inputRef.current.value = ''; };

  const importar = async () => {
    if (!file) return;
    setBusy(true); setErr(''); setRes(null);
    try {
      const r = await importarArchivo(tipo, file);
      setRes(r);
      if (r.importados > 0) notify(`${r.importados} de ${r.totalFilas} registros importados`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Error al importar'); }
    setBusy(false);
  };

  return (
    <section className="card">
      <h2>{titulo}</h2>
      <p className="muted small">Columnas: <code>{columnas}</code></p>
      <p className="muted small">{nota}</p>
      <button className="link with-icon" onClick={() => descargarTexto(`plantilla_${tipo}.csv`, PLANTILLAS[tipo]())}>
        <Download size={15} /> Descargar plantilla CSV
      </button>

      <div className={over ? 'dropzone over' : 'dropzone'} onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)} onDrop={onDrop} onClick={() => inputRef.current?.click()}>
        <input ref={inputRef} type="file" accept=".csv,.xlsx" hidden onChange={(e) => pick(e.target.files?.[0])} />
        {file ? (
          <div className="file-chip" onClick={(e) => e.stopPropagation()}>
            <FileSpreadsheet size={18} /><span>{file.name}</span><small>{(file.size / 1024).toFixed(1)} KB</small>
            <button className="icon-btn" onClick={reset} aria-label="Quitar archivo"><X size={16} /></button>
          </div>
        ) : (
          <><Upload size={22} /><strong>Arrastra un archivo aquí</strong><span className="muted small">o haz clic para elegirlo · .csv o .xlsx · máx. 10 MB</span></>
        )}
      </div>

      {err && <div className="error">{err}</div>}
      <div className="form-actions">
        <button className="primary with-icon" disabled={!file || busy} onClick={importar}><Upload size={16} />{busy ? 'Importando…' : 'Importar'}</button>
      </div>

      {res && (
        <div className="result">
          <div className="stats">
            <div className="stat"><b>{res.totalFilas}</b><span>Filas</span></div>
            <div className="stat ok"><b>{res.importados}</b><span>Importadas</span></div>
            <div className={res.errores.length ? 'stat bad' : 'stat'}><b>{res.errores.length}</b><span>Con error</span></div>
          </div>
          {!res.errores.length
            ? <p className="ok-line"><CheckCircle2 size={16} /> Todas las filas se importaron correctamente.</p>
            : (
              <>
                <p className="bad-line"><TriangleAlert size={16} /> Estas filas no se importaron (el número es la fila del archivo, contando el encabezado):</p>
                <div className="err-list">
                  <table className="table inner">
                    <thead><tr><th>Fila</th><th>Motivo</th></tr></thead>
                    <tbody>{res.errores.map((e, i) => <tr key={i}><td data-label="Fila">{e.fila}</td><td data-label="Motivo">{e.motivo}</td></tr>)}</tbody>
                  </table>
                </div>
              </>
            )}
        </div>
      )}
    </section>
  );
}

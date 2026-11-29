// Parser CSV equivalente al del backend (solo se usa en modo demo).
const norm = (h: string) =>
  h.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s-]+/g, '_');

function splitLine(line: string, delim: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === delim && !q) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

export function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('El archivo CSV debe incluir encabezados y al menos una fila de datos');
  const delim = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ',';
  const headers = splitLine(lines[0], delim).map(norm);
  return lines.slice(1).map((l) => {
    const v = splitLine(l, delim);
    const o: Record<string, string> = {};
    headers.forEach((h, i) => { if (h) o[h] = v[i] ?? ''; });
    return o;
  });
}

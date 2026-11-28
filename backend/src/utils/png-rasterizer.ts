import zlib from 'zlib';

export interface SpatialPointForPng {
  latitud: number;
  longitud: number;
  valor: number;
  esEstimacion: boolean;
  colorHex?: string;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [59, 130, 246];
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

export function colorByConcentration(val: number): [number, number, number] {
  if (val <= 12) return [0, 153, 102]; // Bueno
  if (val <= 35.4) return [255, 222, 51]; // Moderado
  if (val <= 55.4) return [255, 153, 51]; // Dañino sensibles
  if (val <= 150.4) return [204, 0, 51]; // Dañino
  if (val <= 250.4) return [102, 0, 153]; // Muy dañino
  return [126, 0, 35]; // Peligroso
}

/**
 * Genera una imagen PNG RGBA válida (sin dependencias nativas) representando
 * estaciones reales (círculo con borde oscuro) y celdas estimadas (halo difuminado).
 */
export function renderSpatialMapPng(
  points: SpatialPointForPng[],
  width = 640,
  height = 400
): Buffer {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);

  // Fondo claro estilo mapa cartográfico + cuadrícula
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const p = rowStart + 1 + x * 4;
      const isGrid = x % 64 === 0 || y % 64 === 0;
      const isBorder = x < 4 || x >= width - 4 || y < 4 || y >= height - 4;
      if (isBorder) {
        raw[p] = 30;
        raw[p + 1] = 41;
        raw[p + 2] = 59;
        raw[p + 3] = 255;
      } else if (isGrid) {
        raw[p] = 226;
        raw[p + 1] = 232;
        raw[p + 2] = 240;
        raw[p + 3] = 255;
      } else {
        raw[p] = 248;
        raw[p + 1] = 250;
        raw[p + 2] = 252;
        raw[p + 3] = 255;
      }
    }
  }

  if (points.length > 0) {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    for (const pt of points) {
      minLat = Math.min(minLat, pt.latitud);
      maxLat = Math.max(maxLat, pt.latitud);
      minLon = Math.min(minLon, pt.longitud);
      maxLon = Math.max(maxLon, pt.longitud);
    }

    const latSpan = Math.max(maxLat - minLat, 0.05);
    const lonSpan = Math.max(maxLon - minLon, 0.05);
    const pad = 44;

    const plotCircle = (cx: number, cy: number, radius: number, rgb: [number, number, number], border: boolean) => {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const dist2 = dx * dx + dy * dy;
          if (dist2 > radius * radius) continue;
          const px = Math.round(cx + dx);
          const py = Math.round(cy + dy);
          if (px < 4 || px >= width - 4 || py < 4 || py >= height - 4) continue;
          const idx = py * stride + 1 + px * 4;
          const isEdge = border && dist2 >= (radius - 2) * (radius - 2);
          raw[idx] = isEdge ? 15 : rgb[0];
          raw[idx + 1] = isEdge ? 23 : rgb[1];
          raw[idx + 2] = isEdge ? 42 : rgb[2];
          raw[idx + 3] = 255;
        }
      }
    };

    // Dibujar primero estimaciones (halos grandes) y encima mediciones reales (círculos nítidos)
    const sorted = [...points].sort((a, b) => Number(b.esEstimacion) - Number(a.esEstimacion));
    for (const pt of sorted) {
      const x = pad + ((pt.longitud - minLon) / lonSpan) * (width - pad * 2);
      const y = height - pad - ((pt.latitud - minLat) / latSpan) * (height - pad * 2);
      const rgb = pt.colorHex ? hexToRgb(pt.colorHex) : colorByConcentration(pt.valor);
      plotCircle(x, y, pt.esEstimacion ? 22 : 12, rgb, !pt.esEstimacion);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

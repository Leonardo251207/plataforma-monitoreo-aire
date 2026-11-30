import * as THREE from "three";

/** PRNG determinista Mulberry32. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/**
 * Genera un campo de ruido determinista suavizado de `size × size` con valores en [0, 1].
 * Usa bordes periódicos para que pueda repetirse sin costuras como textura.
 */
export function createNoiseField(size = 128, seed = 42): Float32Array {
  const n = Math.max(1, Math.floor(size));
  const rng = mulberry32(seed);
  let field = new Float32Array(n * n);

  for (let i = 0; i < field.length; i++) {
    field[i] = rng();
  }

  if (n < 2) {
    return field;
  }

  // Dos pasadas de suavizado 3×3 con envoltura toroidal
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(n * n);
    for (let y = 0; y < n; y++) {
      const yPrev = (y - 1 + n) % n;
      const yNext = (y + 1) % n;
      for (let x = 0; x < n; x++) {
        const xPrev = (x - 1 + n) % n;
        const xNext = (x + 1) % n;

        const sum =
          field[yPrev * n + xPrev] +
          field[yPrev * n + x] * 2 +
          field[yPrev * n + xNext] +
          field[y * n + xPrev] * 2 +
          field[y * n + x] * 4 +
          field[y * n + xNext] * 2 +
          field[yNext * n + xPrev] +
          field[yNext * n + x] * 2 +
          field[yNext * n + xNext];

        next[y * n + x] = Math.max(0, Math.min(1, sum / 16));
      }
    }
    field = next;
  }

  return field;
}

/**
 * Construye una textura procedural de grano orgánico de bajo contraste
 * lista para multiplicarse con `vertexColors` en el material del terreno.
 */
export function createNoiseTexture(
  size = 128,
  seed = 42,
): THREE.CanvasTexture {
  const n = Math.max(1, Math.floor(size));
  const field = createNoiseField(n, seed);

  const canvas = document.createElement("canvas");
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext("2d");

  if (ctx) {
    const imageData = ctx.createImageData(n, n);
    const data = imageData.data;

    for (let i = 0; i < field.length; i++) {
      // Gris claro de bajo contraste [218, 255] para dar relieve sutil sin oscurecer
      const lum = Math.round(218 + field[i] * 37);
      const idx = i * 4;
      data[idx] = lum;
      data[idx + 1] = lum;
      data[idx + 2] = lum;
      data[idx + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(8, 8);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;

  return texture;
}

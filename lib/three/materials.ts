import * as THREE from "three";

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function hash2D(ix: number, iy: number, period: number, seed: number): number {
  const wx = ((ix % period) + period) % period;
  const wy = ((iy % period) + period) % period;
  let h = (wx * 374761393 + wy * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967296;
}

function smoothstep01(t: number): number {
  return t * t * (3 - 2 * t);
}

function tileableValueNoise(
  u: number,
  v: number,
  period: number,
  seed: number,
): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep01(x - ix);
  const fy = smoothstep01(y - iy);

  const a = hash2D(ix, iy, period, seed);
  const b = hash2D(ix + 1, iy, period, seed);
  const c = hash2D(ix, iy + 1, period, seed);
  const d = hash2D(ix + 1, iy + 1, period, seed);

  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

function tileableFbm(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileableValueNoise(u, v, period, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

function configureTexture(
  canvas: HTMLCanvasElement,
  colorSpace: THREE.ColorSpace,
  anisotropy: number,
  wrap: THREE.Wrapping = THREE.RepeatWrapping,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = colorSpace;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates a seamless toroidal tangent-space normal map from a grayscale
 * height canvas using a 3x3 Sobel filter (OpenGL +Y up convention).
 */
function buildNormalMapFromHeightCanvas(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext("2d")!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const normalCanvas = makeCanvas(w, h);
  const dstCtx = normalCanvas.getContext("2d")!;
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      // Sobel horizontal & vertical height derivatives
      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      // Positive canvas Y goes downward; invert so OpenGL +Y points up
      const dy = (tl + 2 * t + tr - (bl + 2 * b + br)) * strength;

      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);
  return configureTexture(normalCanvas, THREE.NoColorSpace, anisotropy);
}

/**
 * 1024x1024 board-formed architectural concrete PBR texture set with true
 * Sobel tangent-space normal map, formwork seams, timber grain transfer,
 * efflorescence/moisture mottling, bugholes, and cone tie-rod recesses.
 */
export function createConcreteTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 1024;
  const rand = createSeededRandom(8421);

  const albedoCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const aCtx = albedoCanvas.getContext("2d")!;
  const bCtx = bumpCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  aCtx.fillStyle = "#b8b5ae";
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#848484";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#c8c8c8";
  rCtx.fillRect(0, 0, size, size);

  // Multi-scale horizontal formwork boards
  const boardCount = 10;
  const boardH = size / boardCount;

  for (let i = 0; i < boardCount; i++) {
    const y = i * boardH;
    const h = Math.ceil(boardH);
    const toneShift = (rand() - 0.5) * 24;
    const base = Math.round(178 + toneShift);
    const warm = Math.round(base + 3);
    const cool = Math.round(base - 5);

    aCtx.fillStyle = `rgb(${warm}, ${base}, ${cool})`;
    aCtx.fillRect(0, y, size, h);

    const bBase = Math.round(126 + (rand() - 0.5) * 38);
    bCtx.fillStyle = `rgb(${bBase}, ${bBase}, ${bBase})`;
    bCtx.fillRect(0, y, size, h);

    // Subtle variation between smoother formwork-oiled vs matte boards
    const rBase = Math.round(188 + (rand() - 0.5) * 44);
    rCtx.fillStyle = `rgb(${rBase}, ${rBase}, ${rBase})`;
    rCtx.fillRect(0, y, size, h);

    // Transferred fine timber grain streaks
    for (let g = 0; g < 36; g++) {
      const gy = y + rand() * boardH;
      const gh = 0.9 + rand() * 3.2;
      const alpha = 0.035 + rand() * 0.065;
      const dark = rand() > 0.38;
      aCtx.fillStyle = dark
        ? `rgba(68, 66, 61, ${alpha})`
        : `rgba(232, 230, 224, ${alpha})`;
      aCtx.fillRect(0, gy, size, gh);

      bCtx.fillStyle = dark
        ? `rgba(62, 62, 62, ${alpha * 1.55})`
        : `rgba(206, 206, 206, ${alpha * 1.35})`;
      bCtx.fillRect(0, gy, size, gh);

      rCtx.fillStyle = dark
        ? `rgba(232, 232, 232, ${alpha * 1.2})`
        : `rgba(155, 155, 155, ${alpha * 0.9})`;
      rCtx.fillRect(0, gy, size, gh);
    }

    // Occasional faint timber knot whorl imprint
    if (rand() > 0.45) {
      const kx = (0.15 + rand() * 0.7) * size;
      const ky = y + (0.28 + rand() * 0.44) * boardH;
      const krx = 18 + rand() * 28;
      const kry = 6 + rand() * 10;
      aCtx.save();
      aCtx.translate(kx, ky);
      aCtx.scale(1, kry / krx);
      for (let ring = 3; ring >= 1; ring--) {
        aCtx.strokeStyle = `rgba(74, 71, 66, ${0.06 * ring * 0.45})`;
        aCtx.lineWidth = 1.6;
        aCtx.beginPath();
        aCtx.arc(0, 0, krx * (ring / 3), 0, Math.PI * 2);
        aCtx.stroke();
      }
      aCtx.restore();
    }

    // Proud formwork lip & recessed horizontal seam with richer cast depth
    aCtx.fillStyle = "rgba(42, 40, 36, 0.56)";
    aCtx.fillRect(0, y, size, 3.5);
    aCtx.fillStyle = "rgba(240, 238, 232, 0.26)";
    aCtx.fillRect(0, y + 3.5, size, 2.2);

    bCtx.fillStyle = "rgba(10, 10, 10, 0.94)";
    bCtx.fillRect(0, y, size, 3.5);
    bCtx.fillStyle = "rgba(232, 232, 232, 0.65)";
    bCtx.fillRect(0, y + 3.5, size, 2.5);

    rCtx.fillStyle = "rgba(248, 248, 248, 0.72)";
    rCtx.fillRect(0, y, size, 4);

    // Staggered vertical plank joint
    const jointX = Math.floor(
      ((i % 2 === 0 ? 0.31 : 0.67) + (rand() - 0.5) * 0.12) * size,
    );
    aCtx.fillStyle = "rgba(58, 56, 52, 0.3)";
    aCtx.fillRect(jointX, y, 2.5, h);
    aCtx.fillStyle = "rgba(228, 226, 220, 0.12)";
    aCtx.fillRect(jointX + 2.5, y, 1.5, h);

    bCtx.fillStyle = "rgba(28, 28, 28, 0.72)";
    bCtx.fillRect(jointX, y, 2.5, h);
    rCtx.fillStyle = "rgba(236, 236, 236, 0.55)";
    rCtx.fillRect(jointX, y, 2.5, h);
  }

  // Seamless tileable macro curing & surface roughness mottling (breaks base tile repetition)
  // Precompute smooth low-frequency field at 256x256 and bilinearly sample at 1024x1024 for fast startup
  const grid = 256;
  const macroGrid = new Float32Array(grid * grid);
  const fineGrid = new Float32Array(grid * grid);
  for (let gy = 0; gy < grid; gy++) {
    const v = gy / grid;
    for (let gx = 0; gx < grid; gx++) {
      const u = gx / grid;
      const gi = gy * grid + gx;
      macroGrid[gi] = tileableFbm(u, v, 3, 4, 307);
      fineGrid[gi] = tileableValueNoise(u, v, 24, 521);
    }
  }
  const sampleGrid = (buf: Float32Array, fx: number, fy: number): number => {
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const x1 = (x0 + 1) & 255;
    const y1 = (y0 + 1) & 255;
    const r0 = y0 * grid;
    const r1 = y1 * grid;
    const a = buf[r0 + x0];
    const b = buf[r0 + x1];
    const c = buf[r1 + x0];
    const d = buf[r1 + x1];
    return a + (b - a) * tx + (c + (d - c) * tx - (a + (b - a) * tx)) * ty;
  };

  const macroImg = aCtx.getImageData(0, 0, size, size);
  const rMacroImg = rCtx.getImageData(0, 0, size, size);
  const mData = macroImg.data;
  const rData = rMacroImg.data;
  const scaleToGrid = grid / size;
  for (let y = 0; y < size; y++) {
    const fy = y * scaleToGrid;
    for (let x = 0; x < size; x++) {
      const fx = x * scaleToGrid;
      const nMacro = sampleGrid(macroGrid, fx, fy);
      const nFine = sampleGrid(fineGrid, fx, fy);
      const shade = 0.89 + nMacro * 0.19 + (nFine - 0.5) * 0.05;
      const warmShift = (nMacro - 0.5) * 6;
      const idx = (y * size + x) * 4;
      mData[idx] = Math.min(255, Math.max(0, Math.round(mData[idx] * shade + warmShift)));
      mData[idx + 1] = Math.min(255, Math.max(0, Math.round(mData[idx + 1] * shade)));
      mData[idx + 2] = Math.min(255, Math.max(0, Math.round(mData[idx + 2] * shade - warmShift * 0.8)));

      const rMod = 0.84 + (1 - nMacro) * 0.28 + (nFine - 0.5) * 0.08;
      const rVal = Math.min(252, Math.max(108, Math.round(rData[idx] * rMod)));
      rData[idx] = rVal;
      rData[idx + 1] = rVal;
      rData[idx + 2] = rVal;
    }
  }
  aCtx.putImageData(macroImg, 0, 0);
  rCtx.putImageData(rMacroImg, 0, 0);

  // Subtle vertical mineral & iron-oxide runoff streaks dripping from formwork seams
  for (let i = 0; i < 44; i++) {
    const sx = rand() * size;
    const sy = Math.floor(rand() * boardCount) * boardH + 2;
    const sw = 2.5 + rand() * 8.5;
    const sh = 26 + rand() * 88;
    const isRust = rand() > 0.62;
    const streakGrad = aCtx.createLinearGradient(sx, sy, sx, sy + sh);
    streakGrad.addColorStop(
      0,
      isRust ? "rgba(104, 72, 48, 0.18)" : "rgba(54, 52, 48, 0.16)",
    );
    streakGrad.addColorStop(
      0.45,
      isRust ? "rgba(92, 68, 50, 0.09)" : "rgba(62, 60, 56, 0.08)",
    );
    streakGrad.addColorStop(1, "rgba(70, 68, 64, 0)");
    aCtx.fillStyle = streakGrad;
    aCtx.fillRect(sx - sw * 0.5, sy, sw, sh);

    const rStreak = rCtx.createLinearGradient(sx, sy, sx, sy + sh);
    rStreak.addColorStop(0, "rgba(136, 136, 136, 0.18)");
    rStreak.addColorStop(1, "rgba(200, 200, 200, 0)");
    rCtx.fillStyle = rStreak;
    rCtx.fillRect(sx - sw * 0.5, sy, sw, sh);
  }

  // Moisture darkening & pale chalky efflorescence blotches
  for (let i = 0; i < 64; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 38 + rand() * 112;
    const isEfflorescence = rand() > 0.64;

    const grad = aCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(
      0,
      isEfflorescence
        ? "rgba(240, 239, 234, 0.11)"
        : "rgba(82, 79, 74, 0.10)",
    );
    grad.addColorStop(1, "rgba(180, 178, 172, 0)");
    aCtx.fillStyle = grad;
    aCtx.beginPath();
    aCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    aCtx.fill();

    const rGrad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    rGrad.addColorStop(
      0,
      isEfflorescence
        ? "rgba(238, 238, 238, 0.22)"
        : "rgba(148, 148, 148, 0.16)",
    );
    rGrad.addColorStop(1, "rgba(200, 200, 200, 0)");
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine mineral sand aggregate, iron/basalt flecks & air-void bugholes
  for (let i = 0; i < 16000; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const roll = rand();
    const s = roll > 0.968 ? 3.2 : roll > 0.86 ? 2 : 1.05;
    const isPit = roll > 0.928;
    const isRustFleck = roll > 0.916 && roll <= 0.928;
    const isDark = rand() > 0.44;

    if (isPit) {
      aCtx.fillStyle = `rgba(34, 32, 30, ${0.26 + rand() * 0.34})`;
      aCtx.beginPath();
      aCtx.arc(px, py, s * 0.64, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = `rgba(10, 10, 10, ${0.65 + rand() * 0.32})`;
      bCtx.beginPath();
      bCtx.arc(px, py, s * 0.72, 0, Math.PI * 2);
      bCtx.fill();

      rCtx.fillStyle = "rgba(250, 250, 250, 0.68)";
      rCtx.beginPath();
      rCtx.arc(px, py, s * 0.74, 0, Math.PI * 2);
      rCtx.fill();
    } else if (isRustFleck) {
      // Subtle iron-oxide / laterite aggregate variation authentic to tropical pours
      aCtx.fillStyle = `rgba(128, 86, 62, ${0.14 + rand() * 0.16})`;
      aCtx.fillRect(px, py, s, s);
      rCtx.fillStyle = "rgba(220, 220, 220, 0.2)";
      rCtx.fillRect(px, py, s, s);
    } else {
      aCtx.fillStyle = isDark
        ? `rgba(56, 54, 49, ${0.07 + rand() * 0.14})`
        : `rgba(240, 238, 232, ${0.06 + rand() * 0.1})`;
      aCtx.fillRect(px, py, s, s);

      bCtx.fillStyle = isDark
        ? `rgba(48, 48, 48, ${0.14 + rand() * 0.2})`
        : `rgba(208, 208, 208, ${0.1 + rand() * 0.16})`;
      bCtx.fillRect(px, py, s, s);

      rCtx.fillStyle = isDark
        ? `rgba(232, 232, 232, ${0.14 + rand() * 0.18})`
        : `rgba(148, 148, 148, ${0.09 + rand() * 0.14})`;
      rCtx.fillRect(px, py, s, s);
    }
  }

  // Architectural form tie-rod cone recesses (2x2 repeating grid)
  const tieCoords = [size * 0.25, size * 0.75];
  for (const tx of tieCoords) {
    for (const ty of tieCoords) {
      // Subtle downward rust/moisture weep stain from recessed tie steel
      const weep = aCtx.createLinearGradient(tx, ty, tx, ty + 54);
      weep.addColorStop(0, "rgba(86, 62, 44, 0.28)");
      weep.addColorStop(0.35, "rgba(78, 66, 54, 0.14)");
      weep.addColorStop(1, "rgba(74, 68, 60, 0)");
      aCtx.fillStyle = weep;
      aCtx.fillRect(tx - 6.5, ty + 4, 13, 50);

      // Albedo cone recess
      const holeGrad = aCtx.createRadialGradient(tx, ty, 2, tx, ty, 16);
      holeGrad.addColorStop(0, "rgba(32, 30, 28, 0.92)");
      holeGrad.addColorStop(0.45, "rgba(58, 56, 52, 0.62)");
      holeGrad.addColorStop(0.75, "rgba(128, 126, 120, 0.18)");
      holeGrad.addColorStop(1, "rgba(180, 178, 172, 0)");
      aCtx.fillStyle = holeGrad;
      aCtx.beginPath();
      aCtx.arc(tx, ty, 16, 0, Math.PI * 2);
      aCtx.fill();

      // Deep bump depression with slight chamfer rim
      const bumpGrad = bCtx.createRadialGradient(tx, ty, 2, tx, ty, 18);
      bumpGrad.addColorStop(0, "rgba(6, 6, 6, 1)");
      bumpGrad.addColorStop(0.55, "rgba(42, 42, 42, 0.85)");
      bumpGrad.addColorStop(0.84, "rgba(168, 168, 168, 0.45)");
      bumpGrad.addColorStop(1, "rgba(128, 128, 128, 0)");
      bCtx.fillStyle = bumpGrad;
      bCtx.beginPath();
      bCtx.arc(tx, ty, 18, 0, Math.PI * 2);
      bCtx.fill();

      const roughGrad = rCtx.createRadialGradient(tx, ty, 1, tx, ty, 16);
      roughGrad.addColorStop(0, "rgba(250, 250, 250, 0.85)");
      roughGrad.addColorStop(1, "rgba(200, 200, 200, 0)");
      rCtx.fillStyle = roughGrad;
      rCtx.beginPath();
      rCtx.arc(tx, ty, 16, 0, Math.PI * 2);
      rCtx.fill();
    }
  }

  return {
    map: configureTexture(albedoCanvas, THREE.SRGBColorSpace, 8),
    bumpMap: configureTexture(bumpCanvas, THREE.NoColorSpace, 8),
    normalMap: buildNormalMapFromHeightCanvas(bumpCanvas, 3.85, 8),
    roughnessMap: configureTexture(roughCanvas, THREE.NoColorSpace, 8),
  };
}

/**
 * 512x512 broom-finished PCCP concrete roadway / industrial pavement PBR set.
 */
export function createPavementTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(3182);

  const albedoCanvas = makeCanvas(size, size);
  const heightCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const aCtx = albedoCanvas.getContext("2d")!;
  const hCtx = heightCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  aCtx.fillStyle = "#9d9c96";
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = "#848484";
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#c4c4c4";
  rCtx.fillRect(0, 0, size, size);

  // Multi-octave tileable curing variation + organic rain-damp puddle basins
  // (blender-car-film / blender-film wet-road roughness masking: 0.06..0.14 puddles vs 0.78..0.92 dry)
  const aImg = aCtx.getImageData(0, 0, size, size);
  const hImg = hCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Wheel-track lanes centered along v ≈ 0.26 and v ≈ 0.74
    const trackA = Math.exp(-Math.pow((v - 0.26) / 0.095, 2));
    const trackB = Math.exp(-Math.pow((v - 0.74) / 0.095, 2));
    const wheelTrack = Math.min(1, trackA + trackB);

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 3, 4, 409);
      const puddleField = tileableFbm(u, v, 2, 4, 881);
      const micro = tileableValueNoise(u, v, 24, 919);

      // Puddles pool preferentially along slight depressions & wheel tracks
      const wetnessRaw = puddleField * 0.74 + wheelTrack * 0.22 + (micro - 0.5) * 0.08;
      const dampMask = smoothstep01(Math.max(0, Math.min(1, (wetnessRaw - 0.46) / 0.24)));
      const puddleMask = smoothstep01(Math.max(0, Math.min(1, (wetnessRaw - 0.62) / 0.14)));

      const baseTone = 148 + (macro - 0.5) * 34 + (micro - 0.5) * 14;
      const wheelDarken = 1 - wheelTrack * 0.13;
      const dampDarken = 1 - dampMask * 0.24 - puddleMask * 0.18;
      const rCol = Math.min(255, Math.max(24, Math.round((baseTone + 2) * wheelDarken * dampDarken)));
      const gCol = Math.min(255, Math.max(24, Math.round(baseTone * wheelDarken * dampDarken)));
      const bCol = Math.min(255, Math.max(24, Math.round((baseTone - 4) * wheelDarken * dampDarken)));

      // Smooth water-leveled height inside puddles so normal map becomes mirror-flat
      const dryHeight = 128 + (macro - 0.5) * 38 + (micro - 0.5) * 20;
      const finalHeight = Math.round(dryHeight * (1 - puddleMask * 0.92) + 124 * (puddleMask * 0.92));

      // Dry broom concrete ~218..236 (rough 0.85..0.92), wheel-track sheen ~155, wet puddles ~18..34 (0.07..0.13)
      const dryRough = 216 + (1 - macro) * 22 - wheelTrack * 42;
      const dampRough = dryRough * (1 - dampMask * 0.48);
      const finalRough = Math.max(16, Math.min(248, Math.round(dampRough * (1 - puddleMask) + (20 + micro * 14) * puddleMask)));

      const idx = (y * size + x) * 4;
      aImg.data[idx] = rCol;
      aImg.data[idx + 1] = gCol;
      aImg.data[idx + 2] = bCol;
      aImg.data[idx + 3] = 255;

      hImg.data[idx] = finalHeight;
      hImg.data[idx + 1] = finalHeight;
      hImg.data[idx + 2] = finalHeight;
      hImg.data[idx + 3] = 255;

      rImg.data[idx] = finalRough;
      rImg.data[idx + 1] = finalRough;
      rImg.data[idx + 2] = finalRough;
      rImg.data[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Fine horizontal broom-finish traction grooves (attenuated over wet puddle sheen)
  for (let y = 0; y < size; y += 2) {
    const ridge = (rand() - 0.5) * 0.5 + Math.sin(y * 0.9) * 0.25;
    const alpha = 0.06 + Math.abs(ridge) * 0.13;
    const isGroove = ridge < 0;
    aCtx.fillStyle = isGroove
      ? `rgba(68, 66, 62, ${alpha})`
      : `rgba(216, 214, 208, ${alpha * 0.62})`;
    aCtx.fillRect(0, y, size, 1.2);

    hCtx.fillStyle = isGroove
      ? `rgba(78, 78, 78, ${alpha * 1.65})`
      : `rgba(190, 190, 190, ${alpha * 1.4})`;
    hCtx.fillRect(0, y, size, 1.2);
  }

  // Mineral sand & fine crushed aggregate speckle
  for (let i = 0; i < 6500; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = rand() > 0.92 ? 2 : 1.1;
    const dark = rand() > 0.45;
    aCtx.fillStyle = dark
      ? `rgba(56, 55, 52, ${0.09 + rand() * 0.16})`
      : `rgba(222, 220, 214, ${0.07 + rand() * 0.14})`;
    aCtx.fillRect(px, py, s, s);

    hCtx.fillStyle = dark
      ? `rgba(64, 64, 64, ${0.15 + rand() * 0.22})`
      : `rgba(200, 200, 200, ${0.14 + rand() * 0.18})`;
    hCtx.fillRect(px, py, s, s);

    rCtx.fillStyle = dark
      ? `rgba(228, 228, 228, ${0.12 + rand() * 0.15})`
      : `rgba(148, 148, 148, ${0.08 + rand() * 0.12})`;
    rCtx.fillRect(px, py, s, s);
  }

  // Saw-cut PCCP expansion & control joints with dark elastomeric tar sealant
  const drawJointH = (jy: number, width: number) => {
    aCtx.fillStyle = "rgba(28, 28, 26, 0.84)";
    aCtx.fillRect(0, jy, size, width);
    aCtx.fillStyle = "rgba(224, 220, 212, 0.30)";
    aCtx.fillRect(0, jy + width, size, 1.6);

    hCtx.fillStyle = "rgba(14, 14, 14, 0.95)";
    hCtx.fillRect(0, jy, size, width);
    hCtx.fillStyle = "rgba(196, 196, 196, 0.48)";
    hCtx.fillRect(0, jy + width, size, 1.6);

    // Elastomeric tar bead catches slight specular glint vs recessed dusty edge
    rCtx.fillStyle = "rgba(96, 96, 96, 0.68)";
    rCtx.fillRect(0, jy, size, width);
    rCtx.fillStyle = "rgba(238, 238, 238, 0.55)";
    rCtx.fillRect(0, jy + width, size, 1.5);
  };

  drawJointH(0, 3);
  drawJointH(size * 0.5, 2.5);

  // Longitudinal construction joint
  aCtx.fillStyle = "rgba(34, 33, 30, 0.68)";
  aCtx.fillRect(size * 0.5, 0, 2.5, size);
  hCtx.fillStyle = "rgba(20, 20, 20, 0.90)";
  hCtx.fillRect(size * 0.5, 0, 2.5, size);
  rCtx.fillStyle = "rgba(110, 110, 110, 0.62)";
  rCtx.fillRect(size * 0.5, 0, 2.5, size);

  return {
    map: configureTexture(albedoCanvas, THREE.SRGBColorSpace, 8),
    normalMap: buildNormalMapFromHeightCanvas(heightCanvas, 2.6, 8),
    roughnessMap: configureTexture(roughCanvas, THREE.NoColorSpace, 8),
  };
}

/**
 * 512x512 compacted Philippine earth/laterite & crushed gravel aggregate PBR set.
 */
export function createSoilGravelTextures(): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(5591);

  const albedoCanvas = makeCanvas(size, size);
  const heightCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const aCtx = albedoCanvas.getContext("2d")!;
  const hCtx = heightCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  // Seamless tileable compacted laterite earth + damp drainage depressions via multi-octave FBM
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 4, 4, 17);
      const moisture = tileableFbm(u, v, 2, 3, 211);
      const micro = tileableValueNoise(u, v, 32, 71);
      const blend = macro * 0.68 + micro * 0.32;
      const dampTrough = smoothstep01(Math.max(0, Math.min(1, (0.44 - (macro * 0.6 + moisture * 0.4)) / 0.22)));

      // Warm Philippine laterite earth palette blended with compacted slate soil & damp clay basins
      const dampMul = 1 - dampTrough * 0.34;
      const r = Math.round((76 + blend * 46) * dampMul);
      const g = Math.round((62 + blend * 36) * dampMul);
      const b = Math.round((50 + blend * 28) * dampMul);

      const hVal = Math.round(70 + blend * 96 - dampTrough * 18);
      // Damp clay basins catch subtle grazing sheen vs dry matte soil (~0.92)
      const roughVal = Math.max(82, Math.min(246, Math.round(238 - (1 - macro) * 34 - dampTrough * 96)));

      const idx = (y * size + x) * 4;
      aImg.data[idx] = r;
      aImg.data[idx + 1] = g;
      aImg.data[idx + 2] = b;
      aImg.data[idx + 3] = 255;

      hImg.data[idx] = hVal;
      hImg.data[idx + 1] = hVal;
      hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;

      rImg.data[idx] = roughVal;
      rImg.data[idx + 1] = roughVal;
      rImg.data[idx + 2] = roughVal;
      rImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Scattered angular crushed gravel & basalt/limestone aggregate
  const stoneColors = [
    "#8e857a",
    "#736a60",
    "#a19788",
    "#5c554d",
    "#b0a594",
    "#695b4c",
  ];

  const drawWrappedStone = (
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    points: [number, number][],
    fill: string,
  ) => {
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = cx + ox;
        const py = cy + oy;
        if (px < -16 || px > size + 16 || py < -16 || py > size + 16) continue;
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let p = 0; p < points.length; p++) {
          const [dx, dy] = points[p];
          if (p === 0) ctx.moveTo(px + dx, py + dy);
          else ctx.lineTo(px + dx, py + dy);
        }
        ctx.closePath();
        ctx.fill();
      }
    }
  };

  for (let i = 0; i < 620; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 1.8 + rand() * 5.6;
    const sides = 5 + Math.floor(rand() * 3);
    const pts: [number, number][] = [];
    for (let s = 0; s < sides; s++) {
      const ang = (s / sides) * Math.PI * 2 + (rand() - 0.5) * 0.45;
      const dist = rad * (0.68 + rand() * 0.48);
      pts.push([Math.cos(ang) * dist, Math.sin(ang) * dist]);
    }
    const col = stoneColors[Math.floor(rand() * stoneColors.length)];
    drawWrappedStone(aCtx, cx, cy, pts, col);

    const hBright = Math.round(168 + rand() * 82);
    drawWrappedStone(
      hCtx,
      cx,
      cy,
      pts,
      `rgb(${hBright}, ${hBright}, ${hBright})`,
    );

    const rTone = Math.round(162 + rand() * 64);
    drawWrappedStone(rCtx, cx, cy, pts, `rgb(${rTone}, ${rTone}, ${rTone})`);
  }

  return {
    map: configureTexture(albedoCanvas, THREE.SRGBColorSpace, 8),
    normalMap: buildNormalMapFromHeightCanvas(heightCanvas, 3.6, 8),
    roughnessMap: configureTexture(roughCanvas, THREE.NoColorSpace, 8),
  };
}

/**
 * 512x512 anisotropic brushed steel & galvanized zinc spangle normal/roughness set.
 */
export function createBrushedSteelTextures(): {
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(7331);

  const heightCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const hCtx = heightCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  hCtx.fillStyle = "#808080";
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#6e6e6e";
  rCtx.fillRect(0, 0, size, size);

  // Subtle galvanized zinc crystal spangle facets
  for (let i = 0; i < 110; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 14 + rand() * 28;
    const sides = 5 + Math.floor(rand() * 3);
    const tone = Math.round(112 + rand() * 34);
    const rTone = Math.round(88 + rand() * 64);

    hCtx.fillStyle = `rgba(${tone}, ${tone}, ${tone}, 0.24)`;
    rCtx.fillStyle = `rgba(${rTone}, ${rTone}, ${rTone}, 0.28)`;
    hCtx.beginPath();
    rCtx.beginPath();
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2 + rand() * 0.25;
      const d = rad * (0.72 + rand() * 0.42);
      const px = cx + Math.cos(a) * d;
      const py = cy + Math.sin(a) * d;
      if (s === 0) {
        hCtx.moveTo(px, py);
        rCtx.moveTo(px, py);
      } else {
        hCtx.lineTo(px, py);
        rCtx.lineTo(px, py);
      }
    }
    hCtx.closePath();
    rCtx.closePath();
    hCtx.fill();
    rCtx.fill();
  }

  // Fine anisotropic brushed streaks along U
  for (let i = 0; i < 2200; i++) {
    const y = rand() * size;
    const x = rand() * size;
    const len = 72 + rand() * 320;
    const bright = rand() > 0.46;
    const alpha = 0.09 + rand() * 0.16;
    const hVal = bright ? 192 : 62;
    const rVal = bright ? 62 : 162;

    hCtx.fillStyle = `rgba(${hVal}, ${hVal}, ${hVal}, ${alpha})`;
    hCtx.fillRect(x, y, len, 1);
    if (x + len > size) hCtx.fillRect(0, y, x + len - size, 1);

    rCtx.fillStyle = `rgba(${rVal}, ${rVal}, ${rVal}, ${alpha})`;
    rCtx.fillRect(x, y, len, 1);
    if (x + len > size) rCtx.fillRect(0, y, x + len - size, 1);
  }

  // Subtle cross-pass rolling mill oil & micro-oxidation roughness variation
  for (let i = 0; i < 36; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 36 + rand() * 98;
    const rGrad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    rGrad.addColorStop(
      0,
      rand() > 0.48 ? "rgba(196, 196, 196, 0.19)" : "rgba(56, 56, 56, 0.20)",
    );
    rGrad.addColorStop(1, "rgba(110, 110, 110, 0)");
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Subtle architectural panel seam & chamfered bevel crease for razor-sharp edge catchlights
  hCtx.fillStyle = "rgba(40, 40, 40, 0.45)";
  hCtx.fillRect(0, 0, size, 2);
  hCtx.fillStyle = "rgba(218, 218, 218, 0.35)";
  hCtx.fillRect(0, 2, size, 1.5);
  rCtx.fillStyle = "rgba(178, 178, 178, 0.42)";
  rCtx.fillRect(0, 0, size, 3);

  return {
    normalMap: buildNormalMapFromHeightCanvas(heightCanvas, 2.25, 8),
    roughnessMap: configureTexture(roughCanvas, THREE.NoColorSpace, 8),
  };
}

/**
 * 1024x512 monocrystalline half-cut Solar PV PBR texture set with dark-sapphire
 * anti-reflective coating, diamond-chamfered cell corners, crisp silver multi-busbars,
 * fine finger grid, anodized aluminum perimeter frame, and matching bump/roughness maps.
 */
export function createSolarPanelPbrTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const width = 1024;
  const height = 512;
  const rand = createSeededRandom(9055);

  const albedoCanvas = makeCanvas(width, height);
  const bumpCanvas = makeCanvas(width, height);
  const roughCanvas = makeCanvas(width, height);

  const ctx = albedoCanvas.getContext("2d")!;
  const bCtx = bumpCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  // White/silver backsheet peeking through inter-cell channels (higher roughness than glass wafers)
  ctx.fillStyle = "#c8d2de";
  ctx.fillRect(0, 0, width, height);
  bCtx.fillStyle = "#9e9e9e";
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = "#888888";
  rCtx.fillRect(0, 0, width, height);

  const cols = 10;
  const rows = 6;
  const pad = 22;
  const gap = 4;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const cellW = (innerW - gap * (cols - 1)) / cols;
  const cellH = (innerH - gap * (rows - 1)) / rows;
  const cham = 7;

  const drawChamferCell = (
    c: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    c.beginPath();
    c.moveTo(x + cham, y);
    c.lineTo(x + w - cham, y);
    c.lineTo(x + w, y + cham);
    c.lineTo(x + w, y + h - cham);
    c.lineTo(x + w - cham, y + h);
    c.lineTo(x + cham, y + h);
    c.lineTo(x, y + h - cham);
    c.lineTo(x, y + cham);
    c.closePath();
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = pad + c * (cellW + gap);
      const y = pad + r * (cellH + gap);
      const hueShift = Math.floor((rand() - 0.5) * 14);
      const lumShift = Math.floor((rand() - 0.5) * 12);

      // Rich anti-reflective dark-sapphire silicon crystal gradient
      const g = ctx.createLinearGradient(x, y, x + cellW, y + cellH);
      g.addColorStop(
        0,
        `rgb(${Math.max(4, 10 + hueShift)}, ${Math.max(14, 28 + lumShift)}, ${Math.max(38, 66 + lumShift)})`,
      );
      g.addColorStop(
        0.52,
        `rgb(${Math.max(4, 14 + hueShift)}, ${Math.max(16, 36 + lumShift)}, ${Math.max(48, 84 + lumShift)})`,
      );
      g.addColorStop(
        1,
        `rgb(${Math.max(3, 8 + hueShift)}, ${Math.max(12, 22 + lumShift)}, ${Math.max(32, 54 + lumShift)})`,
      );

      drawChamferCell(ctx, x, y, cellW, cellH);
      ctx.fillStyle = g;
      ctx.fill();

      // Slight crystalline roughness shift per wafer (mirror-smooth AR glass ~0.06..0.11)
      const rVal = Math.round(16 + rand() * 13);
      drawChamferCell(rCtx, x, y, cellW, cellH);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fill();

      drawChamferCell(bCtx, x, y, cellW, cellH);
      bCtx.fillStyle = "#c8c8c8";
      bCtx.fill();

      // Subtle diagonal monocrystalline AR sheen per wafer
      const sheen = ctx.createLinearGradient(x, y, x + cellW, y + cellH * 0.65);
      sheen.addColorStop(0, "rgba(112, 168, 240, 0.08)");
      sheen.addColorStop(0.5, "rgba(180, 214, 255, 0.03)");
      sheen.addColorStop(1, "rgba(12, 24, 52, 0.06)");
      drawChamferCell(ctx, x, y, cellW, cellH);
      ctx.fillStyle = sheen;
      ctx.fill();

      // Fine horizontal collector fingers
      ctx.strokeStyle = "rgba(186, 214, 246, 0.19)";
      ctx.lineWidth = 0.8;
      for (let fy = y + 6; fy < y + cellH - 4; fy += 5.5) {
        ctx.beginPath();
        ctx.moveTo(x + 2, fy);
        ctx.lineTo(x + cellW - 2, fy);
        ctx.stroke();
      }

      // 5 crisp metallic silver vertical busbars per wafer (sharp specular glints)
      for (let b = 0; b < 5; b++) {
        const bx = x + cellW * (0.14 + b * 0.18);
        ctx.fillStyle = "rgba(232, 240, 250, 0.82)";
        ctx.fillRect(bx - 0.85, y, 1.7, cellH);

        bCtx.fillStyle = "#f4f4f4";
        bCtx.fillRect(bx - 1, y, 2, cellH);

        rCtx.fillStyle = "#222222";
        rCtx.fillRect(bx - 1, y, 2, cellH);
      }

      // Subtle wafer edge bezel highlight & recess AO
      drawChamferCell(ctx, x, y, cellW, cellH);
      ctx.strokeStyle = "rgba(156, 188, 226, 0.28)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Horizontal central half-cut busbar ribbon
  ctx.fillStyle = "rgba(218, 228, 242, 0.88)";
  ctx.fillRect(pad, height * 0.5 - 3, innerW, 6);
  bCtx.fillStyle = "#f6f6f6";
  bCtx.fillRect(pad, height * 0.5 - 3, innerW, 6);
  rCtx.fillStyle = "#262626";
  rCtx.fillRect(pad, height * 0.5 - 3, innerW, 6);

  // Subtle glass perimeter cavity shadow inside anodized aluminum bezel
  ctx.strokeStyle = "rgba(8, 12, 20, 0.42)";
  ctx.lineWidth = 4;
  ctx.strokeRect(23, 23, width - 46, height - 46);

  // Anodized brushed aluminum outer perimeter frame
  ctx.strokeStyle = "#bcc6d2";
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, width - 22, height - 22);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.36)";
  ctx.lineWidth = 2;
  ctx.strokeRect(21, 21, width - 42, height - 42);

  bCtx.strokeStyle = "#ffffff";
  bCtx.lineWidth = 22;
  bCtx.strokeRect(11, 11, width - 22, height - 22);

  rCtx.strokeStyle = "#484848";
  rCtx.lineWidth = 22;
  rCtx.strokeRect(11, 11, width - 22, height - 22);

  return {
    map: configureTexture(albedoCanvas, THREE.SRGBColorSpace, 8, THREE.ClampToEdgeWrapping),
    bumpMap: configureTexture(bumpCanvas, THREE.NoColorSpace, 4, THREE.ClampToEdgeWrapping),
    roughnessMap: configureTexture(roughCanvas, THREE.NoColorSpace, 4, THREE.ClampToEdgeWrapping),
  };
}

/**
 * Smooth 256x256 multi-stop radial soft AO contact shadow texture guaranteed
 * to fade cleanly to alpha 0 before the quad edge.
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;
  const half = size * 0.5;

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half * 0.96);
  grad.addColorStop(0.0, "rgba(8, 10, 14, 0.88)");
  grad.addColorStop(0.28, "rgba(8, 10, 14, 0.62)");
  grad.addColorStop(0.56, "rgba(8, 10, 14, 0.28)");
  grad.addColorStop(0.8, "rgba(8, 10, 14, 0.08)");
  grad.addColorStop(0.96, "rgba(8, 10, 14, 0.0)");
  grad.addColorStop(1.0, "rgba(8, 10, 14, 0.0)");

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return configureTexture(
    canvas,
    THREE.SRGBColorSpace,
    4,
    THREE.ClampToEdgeWrapping,
  );
}

/**
 * 1024x1024 architectural curtain-wall window atlas with recessed ceiling
 * light strips, interior floor slab depth, warm/cool Kelvin office variation,
 * lowered blinds, crisp dark spandrels, and reflective mullion edges.
 */
export function createWindowGlowTexture(): THREE.CanvasTexture {
  const size = 1024;
  const cols = 16;
  const rows = 16;
  const cellW = size / cols;
  const cellH = size / rows;
  const rand = createSeededRandom(2026);

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#0e141e";
  ctx.fillRect(0, 0, size, size);

  const kelvinPalettes = [
    { top: "#ffe6bd", mid: "#e8c488", low: "#6a4c28" }, // 2800K warm amber
    { top: "#fff1d6", mid: "#e2c89d", low: "#5e4c34" }, // 3200K warm neutral
    { top: "#f5f0e6", mid: "#c7d1db", low: "#3e4b5c" }, // 4200K crisp office
    { top: "#ffd9a8", mid: "#d89f5c", low: "#5c3b1e" }, // 2600K late-shift glow
  ];
  const coolGlass = [
    { top: "#283952", bot: "#0f1724" },
    { top: "#1e2e44", bot: "#0c131f" },
    { top: "#314763", bot: "#142030" },
    { top: "#1b283b", bot: "#0b111b" },
  ];

  for (let r = 0; r < rows; r++) {
    // Mechanical floors stay dim; executive & active floors glow warmly
    const rowActivity =
      r === 5 || r === 12 ? 0.14 : r % 3 === 0 ? 0.74 : 0.48;

    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      const padX = 5;
      const padTop = 5;
      const padBot = 12; // architectural spandrel band
      const paneW = cellW - padX * 2;
      const paneH = cellH - padTop - padBot;

      const isLit = rand() < rowActivity;
      if (isLit) {
        const pal =
          kelvinPalettes[Math.floor(rand() * kelvinPalettes.length)];
        const intensity = 0.58 + rand() * 0.42;

        ctx.save();
        ctx.beginPath();
        ctx.rect(x + padX, y + padTop, paneW, paneH);
        ctx.clip();

        // Interior room vertical depth gradient (bright soffit -> darker floor)
        const roomGrad = ctx.createLinearGradient(
          x,
          y + padTop,
          x,
          y + padTop + paneH,
        );
        roomGrad.addColorStop(0.0, pal.top);
        roomGrad.addColorStop(0.42, pal.mid);
        roomGrad.addColorStop(1.0, pal.low);
        ctx.globalAlpha = intensity;
        ctx.fillStyle = roomGrad;
        ctx.fillRect(x + padX, y + padTop, paneW, paneH);

        // Recessed linear ceiling LED fixture strip
        ctx.fillStyle = "rgba(255, 252, 240, 0.9)";
        ctx.fillRect(x + padX + paneW * 0.14, y + padTop + 3, paneW * 0.72, 3.5);
        if (rand() > 0.35) {
          ctx.fillStyle = "rgba(255, 248, 224, 0.55)";
          ctx.fillRect(
            x + padX + paneW * 0.22,
            y + padTop + 10,
            paneW * 0.56,
            2.5,
          );
        }

        // Subtle interior column/partition depth silhouettes
        ctx.globalAlpha = 0.32 + rand() * 0.22;
        ctx.fillStyle = "#1c1814";
        if (rand() > 0.4) {
          const deskH = paneH * (0.2 + rand() * 0.16);
          ctx.fillRect(x + padX, y + padTop + paneH - deskH, paneW, deskH);
        }
        if (rand() > 0.55) {
          const divX = x + padX + paneW * (0.25 + rand() * 0.5);
          ctx.fillRect(divX, y + padTop, 4, paneH);
        }

        // Architectural roller blind partially lowered
        if (rand() > 0.6) {
          const blindH = paneH * (0.24 + rand() * 0.34);
          ctx.globalAlpha = 0.38 + rand() * 0.28;
          ctx.fillStyle = "#26221c";
          ctx.fillRect(x + padX, y + padTop, paneW, blindH);
          ctx.fillStyle = "rgba(18, 16, 14, 0.65)";
          ctx.fillRect(x + padX, y + padTop + blindH - 1.5, paneW, 1.5);
        }

        ctx.restore();
        ctx.globalAlpha = 1;
      } else {
        const glass = coolGlass[Math.floor(rand() * coolGlass.length)];
        const gGrad = ctx.createLinearGradient(
          x,
          y + padTop,
          x,
          y + padTop + paneH,
        );
        gGrad.addColorStop(0, glass.top);
        gGrad.addColorStop(1, glass.bot);
        ctx.fillStyle = gGrad;
        ctx.fillRect(x + padX, y + padTop, paneW, paneH);

        // Subtle diagonal sky reflection sheen
        ctx.fillStyle = "rgba(160, 190, 224, 0.08)";
        ctx.beginPath();
        ctx.moveTo(x + padX, y + padTop + paneH * 0.65);
        ctx.lineTo(x + padX + paneW * 0.72, y + padTop);
        ctx.lineTo(x + padX + paneW, y + padTop);
        ctx.lineTo(x + padX + paneW * 0.25, y + padTop + paneH);
        ctx.closePath();
        ctx.fill();
      }

      // Crisp dark anodized spandrel band & structural mullions
      ctx.fillStyle = "#0a0e14";
      ctx.fillRect(x, y + cellH - padBot, cellW, padBot);
      ctx.fillRect(x, y, padX, cellH);
      ctx.fillRect(x + cellW - padX, y, padX, cellH);
      ctx.fillRect(x, y, cellW, padTop);

      // Subtle spandrel louver groove
      ctx.fillStyle = "rgba(140, 158, 182, 0.09)";
      ctx.fillRect(x + 2, y + cellH - padBot + 2, cellW - 4, 1.5);
      // Anodized mullion edge catchlight
      ctx.fillStyle = "rgba(186, 206, 232, 0.14)";
      ctx.fillRect(x + padX - 1.5, y, 1.5, cellH);
    }
  }

  return configureTexture(canvas, THREE.SRGBColorSpace, 4);
}

/**
 * Generates an HDR PMREM environment map combining a physical Rayleigh/Mie sky
 * or dark-basalt studio dome with programmatic multi-panel HDR Lightformer
 * softbox ribbons (adapted from StudioLights) so glass curtain walls, brushed
 * steel, anodized brass mullions, and monocrystalline PV panels catch crisp
 * razor-edged architectural specular reflections.
 */
export function createArchitecturalEnvMap(
  renderer: THREE.WebGLRenderer,
  mode: "dusk" | "studio" | "golden",
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(28, 64, 40);

  const duskFrag = /* glsl */ `
    varying vec3 vDir;

    float envHash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    float envNoise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(envHash(i), envHash(i + vec2(1.0, 0.0)), f.x),
        mix(envHash(i + vec2(0.0, 1.0)), envHash(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -1.0, 1.0);
      float up = max(h, 0.0);

      // Physical Rayleigh twilight gradient: deep cerulean zenith -> atmospheric slate -> warm horizon
      vec3 zenith = vec3(0.036, 0.082, 0.215);
      vec3 midSky = vec3(0.145, 0.245, 0.435);
      vec3 horizon = vec3(1.16, 0.50, 0.21);
      vec3 sky = mix(midSky, zenith, pow(up, 0.54));
      sky = mix(horizon, sky, smoothstep(-0.02, 0.34, h));

      // Exponential Mie horizon scatter band for warm dusk rim glow
      float horizonScatter = exp(-up * 7.2);
      sky += vec3(0.72, 0.34, 0.14) * horizonScatter * 0.55;

      // Golden-hour solar Mie aureole & razor-crisp HDR solar disc for AgX + selective Bloom
      vec3 sunDir = normalize(vec3(0.68, 0.19, -0.71));
      float sunDot = max(dot(d, sunDir), 0.0);
      sky += vec3(5.2, 2.35, 0.92) * pow(sunDot, 9.5) * 0.82;
      sky += vec3(14.5, 8.4, 4.2) * pow(sunDot, 96.0);

      // High-altitude sunlit cirrus ribbons so upward-facing glass & wet puddles show organic sky breakup
      if (h > 0.04) {
        vec2 cUv = d.xz / (h + 0.22);
        float c = envNoise(cUv * 1.4) * 0.65 + envNoise(cUv * 3.1 + vec2(4.2, 1.7)) * 0.35;
        float cloudBand = smoothstep(0.48, 0.82, c) * smoothstep(0.04, 0.26, h) * (1.0 - smoothstep(0.65, 0.98, h));
        vec3 cloudCol = mix(vec3(0.24, 0.34, 0.52), vec3(1.45, 0.78, 0.42), pow(sunDot, 2.4));
        sky = mix(sky, cloudCol, cloudBand * 0.42);
      }

      // Cool zenith sky fill opposite the sun for balanced architectural separation
      vec3 coolDir = normalize(vec3(-0.62, 0.46, 0.64));
      float coolDot = max(dot(d, coolDir), 0.0);
      sky += vec3(0.82, 1.24, 1.95) * pow(coolDot, 4.4) * 1.1;

      // Ground hemisphere: warm city horizon bounce strip fading into wet twilight obsidian
      float groundFade = smoothstep(-0.44, 0.0, h);
      vec3 ground = mix(vec3(0.042, 0.052, 0.082), vec3(0.42, 0.25, 0.15), groundFade);
      float bounceBand = smoothstep(-0.14, 0.0, h) * (1.0 - smoothstep(0.0, 0.06, h));
      vec3 col = h >= 0.0 ? sky : ground;
      col += vec3(0.55, 0.28, 0.14) * bounceBand * 0.45;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const studioFrag = /* glsl */ `
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -1.0, 1.0);

      // Dramatic dark-basalt architectural museum dome for maquette contrast
      vec3 ground = vec3(0.032, 0.038, 0.050);
      vec3 horizon = vec3(0.072, 0.086, 0.110);
      vec3 zenith = vec3(0.042, 0.056, 0.086);
      vec3 col = h >= 0.0
        ? mix(horizon, zenith, pow(h, 0.65))
        : mix(horizon, ground, 1.0 - smoothstep(-0.5, 0.0, h));

      // Secondary lower cool glass reflection kicker on front-left quadrant
      vec3 sideDir = normalize(vec3(-0.66, 0.18, 0.72));
      float sideDot = max(dot(d, sideDir), 0.0);
      col += vec3(1.15, 1.48, 2.0) * pow(sideDot, 10.0) * 0.85;

      // Subtle warm amber/copper bounce rim for rebar & anodized edge separation
      vec3 rimDir = normalize(vec3(0.46, -0.06, -0.88));
      float rimDot = max(dot(d, rimDir), 0.0);
      col += vec3(1.55, 0.78, 0.42) * pow(rimDot, 12.0) * 0.72;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: mode === "studio" ? studioFrag : duskFrag,
  });

  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  // Programmatic HDR Lightformer softbox strips (adapted from gsap_macbook_landing StudioLights)
  const lightformerVert = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const lightformerFrag = /* glsl */ `
    uniform vec3 uColor;
    uniform float uIntensity;
    uniform float uFeather;
    varying vec2 vUv;
    void main() {
      float fx = smoothstep(0.0, uFeather, vUv.x) * (1.0 - smoothstep(1.0 - uFeather, 1.0, vUv.x));
      float fy = smoothstep(0.0, uFeather, vUv.y) * (1.0 - smoothstep(1.0 - uFeather, 1.0, vUv.y));
      float mask = fx * fy;
      // Subtle softbox diffuser hotspot falloff toward corners
      vec2 centered = (vUv - 0.5) * 2.0;
      float core = 1.0 - 0.24 * dot(centered, centered);
      gl_FragColor = vec4(uColor * uIntensity * mask * max(core, 0.35), 1.0);
    }
  `;

  const lightformerResources: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material }> = [];

  const addLightformer = (cfg: {
    pos: [number, number, number];
    scale: [number, number];
    rotY?: number;
    rotX?: number;
    lookAtOrigin?: boolean;
    color: [number, number, number];
    intensity: number;
    feather?: number;
  }) => {
    const geo = new THREE.PlaneGeometry(cfg.scale[0], cfg.scale[1]);
    const mat = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      depthWrite: false,
      transparent: true,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
      uniforms: {
        uColor: { value: new THREE.Vector3(...cfg.color) },
        uIntensity: { value: cfg.intensity },
        uFeather: { value: cfg.feather ?? 0.12 },
      },
      vertexShader: lightformerVert,
      fragmentShader: lightformerFrag,
    });
    const panel = new THREE.Mesh(geo, mat);
    panel.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    if (cfg.lookAtOrigin) {
      panel.lookAt(0, 0, 0);
    } else {
      if (cfg.rotX !== undefined) panel.rotation.x = cfg.rotX;
      if (cfg.rotY !== undefined) panel.rotation.y = cfg.rotY;
    }
    envScene.add(panel);
    lightformerResources.push({ geo, mat });
  };

  if (mode === "dusk" || mode === "golden") {
    const isGolden = mode === "golden";
    // 1. Key warm architectural softbox ribbon (StudioLights [-10, 5, -5] rotY π/2, high HDR)
    addLightformer({
      pos: [-10, 5.2, -5],
      scale: [11, 5.5],
      rotY: Math.PI * 0.5,
      color: isGolden ? [1.0, 0.72, 0.36] : [1.0, 0.58, 0.28],
      intensity: isGolden ? 10.2 : 8.6,
      feather: 0.14,
    });
    // 2. Opposing cool skylight rim strip (StudioLights [10, 0, 1] rotY -π/2, high HDR)
    addLightformer({
      pos: [10, 2.2, 1.2],
      scale: [11, 6.2],
      rotY: -Math.PI * 0.5,
      color: isGolden ? [0.58, 0.76, 1.0] : [0.38, 0.64, 1.0],
      intensity: isGolden ? 6.4 : 7.4,
      feather: 0.15,
    });
    // 3. Rear/overhead crown fill ribbon (StudioLights [0, 5, -9], soft architectural lift)
    addLightformer({
      pos: [0, 6.4, -9.5],
      scale: [12, 4.2],
      lookAtOrigin: true,
      color: [0.68, 0.82, 1.0],
      intensity: 2.6,
      feather: 0.18,
    });
    // 4. Overhead cool-white zenith strip for crisp rooftop solar PV & clearcoat reflections
    addLightformer({
      pos: [0, 13.5, 1.5],
      scale: [14, 4.8],
      rotX: Math.PI * 0.5,
      color: [0.72, 0.85, 1.0],
      intensity: 3.2,
      feather: 0.16,
    });
    // 5. Warm horizon bounce strip for underside slab-edge & mullion separation
    addLightformer({
      pos: [4.5, -1.2, 11.5],
      scale: [16, 2.2],
      lookAtOrigin: true,
      color: [1.0, 0.52, 0.24],
      intensity: 1.9,
      feather: 0.2,
    });
  } else {
    // Studio museum multi-Lightformer rig (exact StudioLights proportions on dark basalt dome)
    addLightformer({
      pos: [-10, 5, -5],
      scale: [10, 6],
      rotY: Math.PI * 0.5,
      color: [1.0, 0.84, 0.66],
      intensity: 8.8,
      feather: 0.12,
    });
    addLightformer({
      pos: [10, 0.6, 1],
      scale: [10, 6],
      rotY: -Math.PI * 0.5,
      color: [0.58, 0.78, 1.0],
      intensity: 7.6,
      feather: 0.12,
    });
    addLightformer({
      pos: [0, 5.2, -9],
      scale: [10, 4.5],
      lookAtOrigin: true,
      color: [0.85, 0.90, 1.0],
      intensity: 2.4,
      feather: 0.16,
    });
    addLightformer({
      pos: [0, 12.5, 0],
      scale: [11, 5.5],
      rotX: Math.PI * 0.5,
      color: [1.0, 0.93, 0.84],
      intensity: 6.4,
      feather: 0.12,
    });
  }

  const renderTarget = pmrem.fromScene(envScene, mode === "dusk" ? 0.018 : 0.016);

  for (const item of lightformerResources) {
    item.geo.dispose();
    item.mat.dispose();
  }
  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

export interface ElevationScanUniforms {
  uScanY: { value: number };
  uScanHalfHeight: { value: number };
  uScanStrength: { value: number };
  uScanTime: { value: number };
}

export interface StructuralResponseUniforms {
  uModalDrift: { value: THREE.Vector2 };
  uWaveOriginY: { value: number };
  uWaveAge: { value: number };
  uWaveAmp: { value: number };
}

export interface ArchitecturalWeatheringOptions {
  groundY?: number;
  dampHeight?: number;
  rainStrength?: number;
  /** World-space reflective puddle intensity on upward-facing surfaces (0..1). */
  puddleStrength?: number;
  /** World-space macro tiling-breakup spatial frequency (default 0.16). */
  macroScale?: number;
  /** Subtle warm iron-oxide / mineral runoff tint along vertical faces (0..1). */
  rustStrength?: number;
  /** Subtle world-space under-slab/cavity darkening (0..1). */
  cavityStrength?: number;
  /** Enables animated capillary wind ripples in upward-facing puddles (driven via material.userData.awUniforms). */
  animatedRipples?: boolean;
  /** Adds crisp architectural board-formed concrete lift lines & tie-hole AO on vertical walls. */
  formworkRelief?: boolean;
  /** Optional shared elevation laser-datum highlight uniforms. */
  scanUniforms?: ElevationScanUniforms;
  /** Optional shared Euler-Bernoulli cantilever modal sway & structural shear-wave uniforms. */
  structuralUniforms?: StructuralResponseUniforms;
}

export interface ArchitecturalWeatheringUniforms {
  uAwTime: { value: number };
  uAwGust: { value: number };
}

/**
 * Injects world-space multi-octave macro albedo/roughness breakup (eliminating
 * CG tiling), vertical rain & mineral/rust runoff streaks, ground-level capillary
 * dampness, cavity/soffit darkening, concrete grazing backscatter sheen, porous
 * wet meniscus darkening, fine world-space mineral grain, and optional animated
 * capillary wind ripples inside puddles via onBeforeCompile.
 */
export function applyArchitecturalWeathering(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  opts?: ArchitecturalWeatheringOptions,
): void {
  const groundY = opts?.groundY ?? 0;
  const dampHeight = Math.max(0.05, opts?.dampHeight ?? 1.4);
  const rainStrength = Math.max(0, Math.min(1, opts?.rainStrength ?? 0.35));
  const puddleStrength = Math.max(0, Math.min(1, opts?.puddleStrength ?? 0));
  const macroScale = Math.max(0.02, opts?.macroScale ?? 0.16);
  const rustStrength = Math.max(0, Math.min(1, opts?.rustStrength ?? 0.24));
  const cavityStrength = Math.max(0, Math.min(1, opts?.cavityStrength ?? 0.22));
  const animatedRipples = Boolean(opts?.animatedRipples);
  const formworkRelief = Boolean(opts?.formworkRelief);
  const scanUniforms = opts?.scanUniforms;
  const structuralUniforms = opts?.structuralUniforms;

  const awUniforms: ArchitecturalWeatheringUniforms = {
    uAwTime: { value: 0 },
    uAwGust: { value: 0 },
  };
  material.userData.awUniforms = awUniforms;

  const cacheKey = [
    "aw-v5",
    groundY.toFixed(2),
    dampHeight.toFixed(2),
    rainStrength.toFixed(2),
    puddleStrength.toFixed(2),
    macroScale.toFixed(2),
    rustStrength.toFixed(2),
    cavityStrength.toFixed(2),
    animatedRipples ? "rip1" : "rip0",
    formworkRelief ? "fw1" : "fw0",
    scanUniforms ? "scan1" : "scan0",
    structuralUniforms ? "struct1" : "struct0",
  ].join("-");
  material.customProgramCacheKey = () => cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAwGroundY = { value: groundY };
    shader.uniforms.uAwDampHeight = { value: dampHeight };
    shader.uniforms.uAwRainStrength = { value: rainStrength };
    shader.uniforms.uAwPuddleStrength = { value: puddleStrength };
    shader.uniforms.uAwMacroScale = { value: macroScale };
    shader.uniforms.uAwRustStrength = { value: rustStrength };
    shader.uniforms.uAwCavityStrength = { value: cavityStrength };
    shader.uniforms.uAwRipples = { value: animatedRipples ? 1.0 : 0.0 };
    shader.uniforms.uAwFormwork = { value: formworkRelief ? 1.0 : 0.0 };
    shader.uniforms.uAwTime = awUniforms.uAwTime;
    shader.uniforms.uAwGust = awUniforms.uAwGust;
    if (scanUniforms) {
      shader.uniforms.uAwScanY = scanUniforms.uScanY;
      shader.uniforms.uAwScanHalf = scanUniforms.uScanHalfHeight;
      shader.uniforms.uAwScanStrength = scanUniforms.uScanStrength;
      shader.uniforms.uAwScanTime = scanUniforms.uScanTime;
    }
    if (structuralUniforms) {
      shader.uniforms.uAwModalDrift = structuralUniforms.uModalDrift;
      shader.uniforms.uAwWaveOriginY = structuralUniforms.uWaveOriginY;
      shader.uniforms.uAwWaveAge = structuralUniforms.uWaveAge;
      shader.uniforms.uAwWaveAmp = structuralUniforms.uWaveAmp;
    }

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
${structuralUniforms ? "uniform vec2 uAwModalDrift;" : ""}
varying vec3 vAwWorldPos;
varying vec3 vAwWorldNormal;`,
      );

    if (structuralUniforms) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `vec4 awModalWp = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  awModalWp = batchingMatrix * awModalWp;
#endif
#ifdef USE_INSTANCING
  awModalWp = instanceMatrix * awModalWp;
#endif
awModalWp = modelMatrix * awModalWp;
if (awModalWp.y > 0.05) {
  float awModeH = clamp(awModalWp.y / 35.0, 0.0, 1.25);
  float awPhi = awModeH * awModeH * (1.5 - 0.33 * awModeH);
  awModalWp.xz += uAwModalDrift * awPhi;
}
vec4 mvPosition = viewMatrix * awModalWp;
gl_Position = projectionMatrix * mvPosition;`,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      /* glsl */ `#include <worldpos_vertex>
vec4 awWorldPos = vec4( transformed, 1.0 );
vec3 awWorldN = objectNormal;
#ifdef USE_BATCHING
  awWorldPos = batchingMatrix * awWorldPos;
  awWorldN = mat3( batchingMatrix ) * awWorldN;
#endif
#ifdef USE_INSTANCING
  awWorldPos = instanceMatrix * awWorldPos;
  awWorldN = mat3( instanceMatrix ) * awWorldN;
#endif
awWorldPos = modelMatrix * awWorldPos;
${
  structuralUniforms
    ? `if (awWorldPos.y > 0.05) {
  float awModeH2 = clamp(awWorldPos.y / 35.0, 0.0, 1.25);
  awWorldPos.xz += uAwModalDrift * (awModeH2 * awModeH2 * (1.5 - 0.33 * awModeH2));
}`
    : ""
}
vAwWorldPos = awWorldPos.xyz;
vAwWorldNormal = normalize( mat3( modelMatrix ) * awWorldN );`,
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uAwGroundY;
uniform float uAwDampHeight;
uniform float uAwRainStrength;
uniform float uAwPuddleStrength;
uniform float uAwMacroScale;
uniform float uAwRustStrength;
uniform float uAwCavityStrength;
uniform float uAwRipples;
uniform float uAwFormwork;
uniform float uAwTime;
uniform float uAwGust;
${
  scanUniforms
    ? `uniform float uAwScanY;
uniform float uAwScanHalf;
uniform float uAwScanStrength;
uniform float uAwScanTime;`
    : ""
}
${
  structuralUniforms
    ? `uniform float uAwWaveOriginY;
uniform float uAwWaveAge;
uniform float uAwWaveAmp;`
    : ""
}
varying vec3 vAwWorldPos;
varying vec3 vAwWorldNormal;

float awHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float awNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = awHash(i);
  float b = awHash(i + vec2(1.0, 0.0));
  float c = awHash(i + vec2(0.0, 1.0));
  float d = awHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float awFbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += amp * awNoise(p);
    p = rot * p * 2.03 + vec2(13.7, 29.3);
    amp *= 0.5;
  }
  return v;
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
float awWallMask = 1.0 - smoothstep(0.45, 0.85, abs(vAwWorldNormal.y));
float awUpMask = smoothstep(0.58, 0.88, vAwWorldNormal.y);
float awSoffitMask = 1.0 - smoothstep(-0.25, 0.35, vAwWorldNormal.y);
float awGroundDist = max(0.0, vAwWorldPos.y - uAwGroundY);
float awDamp = 1.0 - smoothstep(0.0, uAwDampHeight, awGroundDist);

// Multi-octave world-space macro breakup (eliminates repetitive CG UV tiling)
vec2 awMacroCoord = vAwWorldPos.xz * uAwMacroScale + vec2(vAwWorldPos.y * (uAwMacroScale * 0.72), -vAwWorldPos.y * (uAwMacroScale * 0.44));
float awMacro = awFbm(awMacroCoord);
float awMidDetail = awNoise(vAwWorldPos.xz * (uAwMacroScale * 3.1) + vAwWorldPos.y * 0.42);
float awMicroGrain = awNoise(vAwWorldPos.xz * 7.8 + vec2(vAwWorldPos.y * 4.3, -vAwWorldPos.y * 3.1));

// Dual-frequency vertical rain streaks & mineral/iron-oxide runoff
float awStreak = awNoise(vec2((vAwWorldPos.x + vAwWorldPos.z) * 2.6, vAwWorldPos.y * 0.24));
float awFineStreak = awNoise(vec2((vAwWorldPos.x - vAwWorldPos.z) * 6.4, vAwWorldPos.y * 0.52));
float awRain = smoothstep(0.30, 0.86, awStreak * 0.62 + awFineStreak * 0.38) * awWallMask * uAwRainStrength;
float awRustMask = smoothstep(0.56, 0.88, awStreak * 0.55 + awMidDetail * 0.45) * awRain * uAwRustStrength;

// World-space porous wet meniscus rim + mirror-smooth reflective puddle darkening
float awPuddleNoise = awFbm(vAwWorldPos.xz * 0.14 + vec2(5.2, -3.7));
float awMeniscus = smoothstep(0.42, 0.54, awPuddleNoise) * (1.0 - smoothstep(0.54, 0.66, awPuddleNoise)) * awUpMask * uAwPuddleStrength;
float awPuddle = smoothstep(0.50, 0.70, awPuddleNoise) * awUpMask * uAwPuddleStrength;

// Subtle warm/cool mineral tone shift + cavity/under-slab darkening + fine grain
vec3 awToneShift = mix(vec3(0.95, 0.97, 1.02), vec3(1.04, 1.00, 0.95), awMidDetail);
float awGrime = mix(0.87, 1.08, awMacro) * (1.0 - awRain * 0.30) * mix(0.95, 1.05, awMicroGrain);
float awCavity = 1.0 - awSoffitMask * (0.14 + 0.14 * (1.0 - awMacro)) * uAwCavityStrength;
float awWetDarken = (1.0 - awDamp * (0.20 + 0.12 * awMacro)) * (1.0 - awMeniscus * 0.24) * (1.0 - awPuddle * 0.38);

diffuseColor.rgb *= awToneShift * awGrime * awCavity * awWetDarken;
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.76, 0.56, 0.42), awRustMask);

// Architectural board-formed concrete pour lift joints (every 1.24m) & recessed tie-rod cone AO
if (uAwFormwork > 0.5 && awWallMask > 0.1) {
  float liftFy = fract(vAwWorldPos.y / 1.24);
  float liftSeam = 1.0 - smoothstep(0.0, 0.032, min(liftFy, 1.0 - liftFy));
  float uTangent = abs(vAwWorldNormal.z) > 0.5 ? vAwWorldPos.x : vAwWorldPos.z;
  vec2 tieCell = vec2(fract(uTangent / 0.92) - 0.5, fract(vAwWorldPos.y / 0.62) - 0.5);
  float tieDist = length(tieCell * vec2(0.92, 0.62));
  float tieHole = 1.0 - smoothstep(0.018, 0.048, tieDist);
  diffuseColor.rgb *= 1.0 - (liftSeam * 0.24 + tieHole * 0.38) * awWallMask;
}

// Velvety grazing backscatter sheen on dry matte concrete/masonry (prevents plastic flatness)
vec3 awViewDir = normalize(cameraPosition - vAwWorldPos);
float awGrazing = pow(1.0 - max(dot(normalize(vAwWorldNormal), awViewDir), 0.0), 3.0);
diffuseColor.rgb *= 1.0 + awGrazing * 0.14 * (1.0 - awPuddle) * (0.7 + 0.3 * awMicroGrain);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
float awRDamp = 1.0 - smoothstep(0.0, uAwDampHeight, max(0.0, vAwWorldPos.y - uAwGroundY));
float awRUpMask = smoothstep(0.58, 0.88, vAwWorldNormal.y);
float awRMacro = awFbm(vAwWorldPos.xz * (uAwMacroScale * 1.15) + vec2(vAwWorldPos.y * 0.18, 2.7));
float awRMicro = awNoise(vAwWorldPos.xz * 7.8 + vec2(vAwWorldPos.y * 4.3, -vAwWorldPos.y * 3.1));
float awRPuddleNoise = awFbm(vAwWorldPos.xz * 0.14 + vec2(5.2, -3.7));
float awRMeniscus = smoothstep(0.42, 0.54, awRPuddleNoise) * (1.0 - smoothstep(0.54, 0.66, awRPuddleNoise)) * awRUpMask * uAwPuddleStrength;
float awRPuddle = smoothstep(0.50, 0.70, awRPuddleNoise) * awRUpMask * uAwPuddleStrength;

// Break up uniform CG roughness across large expanses + crystalline quartz micro-sparkle, drop smoothly in meniscus/puddles
float awQuartzGlint = step(0.965, awHash(floor(vAwWorldPos.xz * 48.0 + vAwWorldPos.y * 31.0)));
float awRoughMod = mix(0.84, 1.16, awRMacro) * mix(0.92, 1.08, awRMicro) * (1.0 - awRDamp * 0.36 * (0.55 + 0.45 * awRMacro)) * (1.0 - awQuartzGlint * 0.38);
float awBaseRough = clamp(roughnessFactor * awRoughMod * (1.0 - awRMeniscus * 0.42), 0.08, 1.0);
roughnessFactor = mix(awBaseRough, 0.032, awRPuddle);`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `#include <normal_fragment_maps>
if (uAwRipples > 0.5 && uAwTime > 0.0) {
  float awNRUp = smoothstep(0.58, 0.88, vAwWorldNormal.y);
  float awNPuddle = smoothstep(0.50, 0.70, awFbm(vAwWorldPos.xz * 0.14 + vec2(5.2, -3.7))) * awNRUp * uAwPuddleStrength;
  if (awNPuddle > 0.05) {
    vec2 awRipUv = vAwWorldPos.xz;
    float awGustBoost = 0.75 + uAwGust * 1.15;
    vec2 w1 = awRipUv * 2.8 + vec2(uAwTime * 1.9, uAwTime * 0.85);
    vec2 w2 = awRipUv * 5.7 - vec2(uAwTime * 2.6, -uAwTime * 1.45);
    float dhx = (cos(w1.x + sin(w1.y) * 0.8) * 0.014 + cos(w2.x - w2.y * 0.6) * 0.008) * awGustBoost * awNPuddle;
    float dhz = (cos(w1.y + sin(w1.x) * 0.7) * 0.014 + sin(w2.y + w2.x * 0.5) * 0.008) * awGustBoost * awNPuddle;
    vec3 awRipWorld = vec3(dhx, 0.0, dhz);
    normal = normalize(normal + mat3(viewMatrix) * awRipWorld);
  }
}`,
      );
    if (scanUniforms || structuralUniforms) {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
${
  scanUniforms
    ? `if (uAwScanStrength > 0.005) {
  float awScanDist = abs(vAwWorldPos.y - uAwScanY);
  float awScanBand = 1.0 - smoothstep(uAwScanHalf * 0.55, uAwScanHalf, awScanDist);
  float awScanLine = 1.0 - smoothstep(0.0, 0.09, awScanDist);
  float awScanFres = pow(1.0 - max(dot(normalize(vAwWorldNormal), normalize(cameraPosition - vAwWorldPos)), 0.0), 2.2);
  float awScanPulse = 0.82 + 0.18 * sin(uAwScanTime * 3.2 + (vAwWorldPos.x + vAwWorldPos.z) * 0.45);
  totalEmissiveRadiance += vec3(1.15, 0.46, 0.16) * (awScanBand * (0.12 + awScanFres * 0.34) + awScanLine * 0.78) * awScanPulse * uAwScanStrength;
}`
    : ""
}
${
  structuralUniforms
    ? `if (uAwWaveAmp > 0.005 && uAwWaveAge >= 0.0 && uAwWaveAge < 2.6) {
  float awWaveFront = abs(vAwWorldPos.y - uAwWaveOriginY) - uAwWaveAge * 28.0;
  float awWaveEnv = exp(-abs(awWaveFront) * 0.95) * exp(-uAwWaveAge * 1.35) * uAwWaveAmp;
  float awWaveFres = 0.35 + 0.65 * pow(1.0 - max(dot(normalize(vAwWorldNormal), normalize(cameraPosition - vAwWorldPos)), 0.0), 1.8);
  totalEmissiveRadiance += vec3(1.25, 0.56, 0.18) * awWaveEnv * awWaveFres * 0.85;
}`
    : ""
}`,
      );
    }
  };

  material.needsUpdate = true;
}

/**
 * Injects extruded directional brushed-metal anisotropy, bolted splice-plate
 * cavity darkening at structural intervals, cantilever modal drift, elevation
 * laser-datum scan glow, and propagating structural shear-wave stress glow.
 */
export function applyAnisotropicMetalShader(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  opts?: {
    spliceInterval?: number;
    brushScale?: number;
    scanUniforms?: ElevationScanUniforms;
    structuralUniforms?: StructuralResponseUniforms;
  },
): void {
  const spliceInterval = Math.max(0.5, opts?.spliceInterval ?? 4.96);
  const brushScale = Math.max(4.0, opts?.brushScale ?? 38.0);
  const scanUniforms = opts?.scanUniforms;
  const structuralUniforms = opts?.structuralUniforms;

  const cacheKey = [
    "aniso-metal-v1",
    spliceInterval.toFixed(2),
    brushScale.toFixed(1),
    scanUniforms ? "scan1" : "scan0",
    structuralUniforms ? "struct1" : "struct0",
  ].join("-");
  material.customProgramCacheKey = () => cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAmSplice = { value: spliceInterval };
    shader.uniforms.uAmBrushScale = { value: brushScale };
    if (scanUniforms) {
      shader.uniforms.uAmScanY = scanUniforms.uScanY;
      shader.uniforms.uAmScanHalf = scanUniforms.uScanHalfHeight;
      shader.uniforms.uAmScanStrength = scanUniforms.uScanStrength;
      shader.uniforms.uAmScanTime = scanUniforms.uScanTime;
    }
    if (structuralUniforms) {
      shader.uniforms.uAmModalDrift = structuralUniforms.uModalDrift;
      shader.uniforms.uAmWaveOriginY = structuralUniforms.uWaveOriginY;
      shader.uniforms.uAmWaveAge = structuralUniforms.uWaveAge;
      shader.uniforms.uAmWaveAmp = structuralUniforms.uWaveAmp;
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      /* glsl */ `#include <common>
${structuralUniforms ? "uniform vec2 uAmModalDrift;" : ""}
varying vec3 vAmWorldPos;
varying vec3 vAmWorldNormal;`,
    );

    if (structuralUniforms) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `vec4 amModalWp = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  amModalWp = batchingMatrix * amModalWp;
#endif
#ifdef USE_INSTANCING
  amModalWp = instanceMatrix * amModalWp;
#endif
amModalWp = modelMatrix * amModalWp;
if (amModalWp.y > 0.05) {
  float amModeH = clamp(amModalWp.y / 35.0, 0.0, 1.25);
  amModalWp.xz += uAmModalDrift * (amModeH * amModeH * (1.5 - 0.33 * amModeH));
}
vec4 mvPosition = viewMatrix * amModalWp;
gl_Position = projectionMatrix * mvPosition;`,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      /* glsl */ `#include <worldpos_vertex>
vec4 amWp = vec4( transformed, 1.0 );
vec3 amWn = objectNormal;
#ifdef USE_BATCHING
  amWp = batchingMatrix * amWp;
  amWn = mat3( batchingMatrix ) * amWn;
#endif
#ifdef USE_INSTANCING
  amWp = instanceMatrix * amWp;
  amWn = mat3( instanceMatrix ) * amWn;
#endif
amWp = modelMatrix * amWp;
${
  structuralUniforms
    ? `if (amWp.y > 0.05) {
  float amModeH2 = clamp(amWp.y / 35.0, 0.0, 1.25);
  amWp.xz += uAmModalDrift * (amModeH2 * amModeH2 * (1.5 - 0.33 * amModeH2));
}`
    : ""
}
vAmWorldPos = amWp.xyz;
vAmWorldNormal = normalize( mat3( modelMatrix ) * amWn );`,
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uAmSplice;
uniform float uAmBrushScale;
${
  scanUniforms
    ? `uniform float uAmScanY;
uniform float uAmScanHalf;
uniform float uAmScanStrength;
uniform float uAmScanTime;`
    : ""
}
${
  structuralUniforms
    ? `uniform float uAmWaveOriginY;
uniform float uAmWaveAge;
uniform float uAmWaveAmp;`
    : ""
}
varying vec3 vAmWorldPos;
varying vec3 vAmWorldNormal;

float amHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
// Extruded brushed grain & bolted structural splice-joint cavity AO
float amSpliceFy = fract(vAmWorldPos.y / uAmSplice);
float amSpliceBand = 1.0 - smoothstep(0.0, 0.028, min(amSpliceFy, 1.0 - amSpliceFy));
float amBrushCoord = (vAmWorldPos.x + vAmWorldPos.z) * uAmBrushScale + vAmWorldPos.y * 3.5;
float amBrush = 0.94 + 0.12 * fract(sin(floor(amBrushCoord) * 19.31) * 43758.5453);
diffuseColor.rgb *= amBrush * (1.0 - amSpliceBand * 0.28);`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
float amRBrush = fract(sin(floor(((vAmWorldPos.x - vAmWorldPos.z) * uAmBrushScale) + vAmWorldPos.y * 2.2) * 31.17) * 43758.5453);
float amRSplice = 1.0 - smoothstep(0.0, 0.028, min(fract(vAmWorldPos.y / uAmSplice), 1.0 - fract(vAmWorldPos.y / uAmSplice)));
roughnessFactor = clamp(roughnessFactor * mix(0.76, 1.24, amRBrush) + amRSplice * 0.18, 0.08, 0.95);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
vec3 amViewDir = normalize(cameraPosition - vAmWorldPos);
float amFres = pow(1.0 - max(dot(normalize(vAmWorldNormal), amViewDir), 0.0), 3.2);
${
  scanUniforms
    ? `if (uAmScanStrength > 0.005) {
  float amScanDist = abs(vAmWorldPos.y - uAmScanY);
  float amScanBand = 1.0 - smoothstep(uAmScanHalf * 0.55, uAmScanHalf, amScanDist);
  float amScanLine = 1.0 - smoothstep(0.0, 0.09, amScanDist);
  float amScanPulse = 0.82 + 0.18 * sin(uAmScanTime * 3.2 + (vAmWorldPos.x + vAmWorldPos.z) * 0.45);
  totalEmissiveRadiance += vec3(1.22, 0.54, 0.20) * (amScanBand * (0.16 + amFres * 0.45) + amScanLine * 0.95) * amScanPulse * uAmScanStrength;
}`
    : ""
}
${
  structuralUniforms
    ? `if (uAmWaveAmp > 0.005 && uAmWaveAge >= 0.0 && uAmWaveAge < 2.6) {
  float amWaveFront = abs(vAmWorldPos.y - uAmWaveOriginY) - uAmWaveAge * 28.0;
  float amWaveEnv = exp(-abs(amWaveFront) * 1.1) * exp(-uAmWaveAge * 1.25) * uAmWaveAmp;
  totalEmissiveRadiance += vec3(1.38, 0.64, 0.22) * amWaveEnv * (0.45 + amFres * 0.85);
}`
    : ""
}`,
      );
  };

  material.needsUpdate = true;
}

/**
 * Injects thin-film anti-reflective (AR) monocrystalline silicon wafer dichroic
 * Fresnel iridescence, silver busbar micro-glints, and drifting cloud-shadow
 * irradiance across rooftop & MSPV solar arrays.
 */
export function applySolarCellOpticalShader(
  material: THREE.MeshPhysicalMaterial,
  opts: {
    uTime: { value: number };
    structuralUniforms?: StructuralResponseUniforms;
  },
): void {
  const structuralUniforms = opts.structuralUniforms;
  material.customProgramCacheKey = () =>
    structuralUniforms ? "solar-optical-v1-struct1" : "solar-optical-v1-struct0";

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSolTime = opts.uTime;
    if (structuralUniforms) {
      shader.uniforms.uSolModalDrift = structuralUniforms.uModalDrift;
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      /* glsl */ `#include <common>
${structuralUniforms ? "uniform vec2 uSolModalDrift;" : ""}
varying vec3 vSolWorldPos;
varying vec3 vSolWorldNormal;`,
    );

    if (structuralUniforms) {
      shader.vertexShader = shader.vertexShader.replace(
        "#include <project_vertex>",
        /* glsl */ `vec4 solModalWp = vec4( transformed, 1.0 );
#ifdef USE_INSTANCING
  solModalWp = instanceMatrix * solModalWp;
#endif
solModalWp = modelMatrix * solModalWp;
if (solModalWp.y > 20.0) {
  float solModeH = clamp(solModalWp.y / 35.0, 0.0, 1.25);
  solModalWp.xz += uSolModalDrift * (solModeH * solModeH * (1.5 - 0.33 * solModeH));
}
vec4 mvPosition = viewMatrix * solModalWp;
gl_Position = projectionMatrix * mvPosition;`,
      );
    }

    shader.vertexShader = shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      /* glsl */ `#include <worldpos_vertex>
vec4 solWp = modelMatrix * vec4( transformed, 1.0 );
vSolWorldPos = solWp.xyz;
vSolWorldNormal = normalize( mat3( modelMatrix ) * objectNormal );`,
    );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
uniform float uSolTime;
varying vec3 vSolWorldPos;
varying vec3 vSolWorldNormal;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        /* glsl */ `#include <emissivemap_fragment>
vec3 solView = normalize(cameraPosition - vSolWorldPos);
float solNdotV = clamp(dot(normalize(vSolWorldNormal), solView), 0.0, 1.0);
float solFres = pow(1.0 - solNdotV, 2.8);
// Thin-film SiNx anti-reflective wafer spectral shift (deep sapphire -> cobalt -> violet-gold rim)
vec3 arSapphire = vec3(0.05, 0.16, 0.42);
vec3 arViolet = vec3(0.24, 0.14, 0.46);
vec3 arChampagne = vec3(0.62, 0.48, 0.28);
vec3 arTint = solFres < 0.45
  ? mix(arSapphire, arViolet, solFres / 0.45)
  : mix(arViolet, arChampagne, (solFres - 0.45) / 0.55);

// Subtle drifting cloud-irradiance wave + silver busbar micro-glint
float cloudSweep = 0.78 + 0.22 * sin(vSolWorldPos.x * 0.16 + vSolWorldPos.z * 0.12 - uSolTime * 0.35);
float busGrid = step(0.94, fract(vSolWorldPos.x * 4.8)) * pow(1.0 - solNdotV, 4.0);
totalEmissiveRadiance += (arTint * solFres * 0.34 + vec3(0.85, 0.92, 1.0) * busGrid * 0.28) * cloudSweep;`,
      );
  };

  material.needsUpdate = true;
}

/**
 * Optical solar lens flare textures (soft radial starburst glow + hexagonal
 * bokeh ghost) designed for AdditiveBlending with guaranteed alpha = 0 borders.
 */
export function createLensFlareTextures(): {
  glow: THREE.CanvasTexture;
  hex: THREE.CanvasTexture;
} {
  const size = 256;
  const half = size * 0.5;

  // 1. Soft starburst glow
  const glowCanvas = makeCanvas(size, size);
  const gCtx = glowCanvas.getContext("2d")!;
  gCtx.clearRect(0, 0, size, size);

  const coreGrad = gCtx.createRadialGradient(half, half, 0, half, half, half * 0.94);
  coreGrad.addColorStop(0.0, "rgba(255, 250, 236, 1.0)");
  coreGrad.addColorStop(0.1, "rgba(255, 224, 174, 0.85)");
  coreGrad.addColorStop(0.28, "rgba(255, 168, 96, 0.36)");
  coreGrad.addColorStop(0.6, "rgba(255, 122, 54, 0.08)");
  coreGrad.addColorStop(0.92, "rgba(255, 108, 42, 0.0)");
  coreGrad.addColorStop(1.0, "rgba(255, 108, 42, 0.0)");
  gCtx.fillStyle = coreGrad;
  gCtx.fillRect(0, 0, size, size);

  // Delicate horizontal anamorphic streak
  gCtx.save();
  gCtx.translate(half, half);
  gCtx.scale(1, 0.07);
  const streakGrad = gCtx.createRadialGradient(0, 0, 0, 0, 0, half * 0.92);
  streakGrad.addColorStop(0.0, "rgba(255, 240, 208, 0.92)");
  streakGrad.addColorStop(0.35, "rgba(255, 190, 118, 0.35)");
  streakGrad.addColorStop(0.9, "rgba(255, 140, 64, 0.0)");
  gCtx.fillStyle = streakGrad;
  gCtx.beginPath();
  gCtx.arc(0, 0, half * 0.92, 0, Math.PI * 2);
  gCtx.fill();
  gCtx.restore();

  // 2. Hexagonal aperture bokeh ghost
  const hexCanvas = makeCanvas(size, size);
  const hCtx = hexCanvas.getContext("2d")!;
  hCtx.clearRect(0, 0, size, size);

  const drawHex = (radius: number) => {
    hCtx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const x = half + Math.cos(a) * radius;
      const y = half + Math.sin(a) * radius;
      if (i === 0) hCtx.moveTo(x, y);
      else hCtx.lineTo(x, y);
    }
    hCtx.closePath();
  };

  hCtx.save();
  drawHex(half * 0.72);
  const hexFill = hCtx.createRadialGradient(half, half, 0, half, half, half * 0.74);
  hexFill.addColorStop(0.0, "rgba(255, 224, 178, 0.24)");
  hexFill.addColorStop(0.68, "rgba(255, 186, 128, 0.14)");
  hexFill.addColorStop(0.92, "rgba(255, 152, 92, 0.36)");
  hexFill.addColorStop(1.0, "rgba(255, 152, 92, 0.0)");
  hCtx.fillStyle = hexFill;
  hCtx.fill();

  // Soft outer rim feathering to alpha 0 before edge
  hCtx.strokeStyle = "rgba(255, 210, 162, 0.28)";
  hCtx.lineWidth = 4;
  hCtx.stroke();
  hCtx.restore();

  return {
    glow: configureTexture(
      glowCanvas,
      THREE.SRGBColorSpace,
      4,
      THREE.ClampToEdgeWrapping,
    ),
    hex: configureTexture(
      hexCanvas,
      THREE.SRGBColorSpace,
      4,
      THREE.ClampToEdgeWrapping,
    ),
  };
}

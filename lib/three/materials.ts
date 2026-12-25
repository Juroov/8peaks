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

  // Subtle slab moisture & curing variation
  for (let i = 0; i < 42; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 32 + rand() * 88;
    const damp = rand() > 0.58;

    const aGrad = aCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    aGrad.addColorStop(
      0,
      damp ? "rgba(86, 85, 80, 0.14)" : "rgba(196, 194, 186, 0.11)",
    );
    aGrad.addColorStop(1, "rgba(157, 156, 150, 0)");
    aCtx.fillStyle = aGrad;
    aCtx.beginPath();
    aCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    aCtx.fill();

    // Damp patches appear slightly lower roughness (subdued wet sheen)
    const rGrad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    rGrad.addColorStop(
      0,
      damp ? "rgba(116, 116, 116, 0.35)" : "rgba(228, 228, 228, 0.25)",
    );
    rGrad.addColorStop(1, "rgba(196, 196, 196, 0)");
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Fine horizontal broom-finish traction grooves
  for (let y = 0; y < size; y += 2) {
    const ridge = (rand() - 0.5) * 0.5 + Math.sin(y * 0.9) * 0.25;
    const alpha = 0.08 + Math.abs(ridge) * 0.16;
    const isGroove = ridge < 0;
    aCtx.fillStyle = isGroove
      ? `rgba(74, 72, 68, ${alpha})`
      : `rgba(218, 216, 210, ${alpha * 0.7})`;
    aCtx.fillRect(0, y, size, 1.2);

    hCtx.fillStyle = isGroove
      ? `rgba(76, 76, 76, ${alpha * 1.9})`
      : `rgba(194, 194, 194, ${alpha * 1.6})`;
    hCtx.fillRect(0, y, size, 1.2);
  }

  // Mineral sand & fine crushed aggregate speckle
  for (let i = 0; i < 6000; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = rand() > 0.92 ? 2 : 1.1;
    const dark = rand() > 0.45;
    aCtx.fillStyle = dark
      ? `rgba(60, 59, 56, ${0.1 + rand() * 0.18})`
      : `rgba(224, 222, 216, ${0.08 + rand() * 0.16})`;
    aCtx.fillRect(px, py, s, s);

    hCtx.fillStyle = dark
      ? `rgba(62, 62, 62, ${0.18 + rand() * 0.25})`
      : `rgba(202, 202, 202, ${0.16 + rand() * 0.2})`;
    hCtx.fillRect(px, py, s, s);

    rCtx.fillStyle = dark
      ? `rgba(230, 230, 230, ${0.18 + rand() * 0.2})`
      : `rgba(155, 155, 155, ${0.12 + rand() * 0.15})`;
    rCtx.fillRect(px, py, s, s);
  }

  // Saw-cut PCCP expansion & control joints
  const drawJointH = (jy: number, width: number) => {
    aCtx.fillStyle = "rgba(44, 43, 40, 0.72)";
    aCtx.fillRect(0, jy, size, width);
    aCtx.fillStyle = "rgba(218, 215, 208, 0.28)";
    aCtx.fillRect(0, jy + width, size, 1.5);

    hCtx.fillStyle = "rgba(18, 18, 18, 0.95)";
    hCtx.fillRect(0, jy, size, width);
    hCtx.fillStyle = "rgba(190, 190, 190, 0.4)";
    hCtx.fillRect(0, jy + width, size, 1.5);

    rCtx.fillStyle = "rgba(240, 240, 240, 0.7)";
    rCtx.fillRect(0, jy, size, width + 1);
  };

  drawJointH(0, 3);
  drawJointH(size * 0.5, 2.5);

  // Longitudinal construction joint
  aCtx.fillStyle = "rgba(48, 46, 42, 0.55)";
  aCtx.fillRect(size * 0.5, 0, 2.5, size);
  hCtx.fillStyle = "rgba(24, 24, 24, 0.88)";
  hCtx.fillRect(size * 0.5, 0, 2.5, size);
  rCtx.fillStyle = "rgba(238, 238, 238, 0.65)";
  rCtx.fillRect(size * 0.5, 0, 3, size);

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

  // Seamless tileable compacted laterite earth base via FBM
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const macro = tileableFbm(u, v, 4, 4, 17);
      const micro = tileableValueNoise(u, v, 32, 71);
      const blend = macro * 0.72 + micro * 0.28;

      // Warm Philippine laterite earth palette blended with compacted slate soil
      const r = Math.round(78 + blend * 44);
      const g = Math.round(64 + blend * 36);
      const b = Math.round(52 + blend * 28);

      const hVal = Math.round(72 + blend * 92);
      // Slight moisture darkening in low troughs -> slightly lower roughness
      const roughVal = Math.round(232 - (1 - macro) * 44);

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

  // Subtle cross-pass rolling mill oil variation for authentic galvanized steel
  for (let i = 0; i < 28; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 42 + rand() * 96;
    const rGrad = rCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
    rGrad.addColorStop(
      0,
      rand() > 0.5 ? "rgba(182, 182, 182, 0.16)" : "rgba(74, 74, 74, 0.16)",
    );
    rGrad.addColorStop(1, "rgba(110, 110, 110, 0)");
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  return {
    normalMap: buildNormalMapFromHeightCanvas(heightCanvas, 2.05, 8),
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

  // White/silver backsheet peeking through inter-cell channels
  ctx.fillStyle = "#c8d2de";
  ctx.fillRect(0, 0, width, height);
  bCtx.fillStyle = "#a8a8a8";
  bCtx.fillRect(0, 0, width, height);
  rCtx.fillStyle = "#262626";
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

      // Slight crystalline roughness shift per wafer
      const rVal = Math.round(28 + rand() * 14);
      drawChamferCell(rCtx, x, y, cellW, cellH);
      rCtx.fillStyle = `rgb(${rVal}, ${rVal}, ${rVal})`;
      rCtx.fill();

      drawChamferCell(bCtx, x, y, cellW, cellH);
      bCtx.fillStyle = "#c4c4c4";
      bCtx.fill();

      // Fine horizontal collector fingers
      ctx.strokeStyle = "rgba(182, 208, 238, 0.16)";
      ctx.lineWidth = 0.8;
      for (let fy = y + 6; fy < y + cellH - 4; fy += 5.5) {
        ctx.beginPath();
        ctx.moveTo(x + 2, fy);
        ctx.lineTo(x + cellW - 2, fy);
        ctx.stroke();
      }

      // 5 crisp metallic silver vertical busbars per wafer
      for (let b = 0; b < 5; b++) {
        const bx = x + cellW * (0.14 + b * 0.18);
        ctx.fillStyle = "rgba(218, 228, 240, 0.72)";
        ctx.fillRect(bx - 0.8, y, 1.6, cellH);

        bCtx.fillStyle = "#efefef";
        bCtx.fillRect(bx - 1, y, 2, cellH);

        rCtx.fillStyle = "#4c4c4c";
        rCtx.fillRect(bx - 1, y, 2, cellH);
      }

      // Subtle wafer edge bezel highlight
      drawChamferCell(ctx, x, y, cellW, cellH);
      ctx.strokeStyle = "rgba(148, 178, 214, 0.24)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Horizontal central half-cut busbar ribbon
  ctx.fillStyle = "rgba(206, 218, 232, 0.82)";
  ctx.fillRect(pad, height * 0.5 - 3, innerW, 6);
  bCtx.fillStyle = "#f2f2f2";
  bCtx.fillRect(pad, height * 0.5 - 3, innerW, 6);

  // Anodized brushed aluminum outer perimeter frame
  ctx.strokeStyle = "#b8c2ce";
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, width - 22, height - 22);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(21, 21, width - 42, height - 42);

  bCtx.strokeStyle = "#ffffff";
  bCtx.lineWidth = 22;
  bCtx.strokeRect(11, 11, width - 22, height - 22);

  rCtx.strokeStyle = "#5a5a5a";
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
 * Generates an HDR PMREM environment map from a custom GLSL sky/studio dome
 * shader so clearcoat glass, PV modules, and brushed metals pick up natural
 * softbox or golden-hour dusk specular lobes.
 */
export function createArchitecturalEnvMap(
  renderer: THREE.WebGLRenderer,
  mode: "dusk" | "studio",
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const domeGeo = new THREE.SphereGeometry(24, 48, 32);

  const duskFrag = /* glsl */ `
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -1.0, 1.0);
      float up = max(h, 0.0);

      // Deep twilight blue-hour zenith fading into dusty warm horizon
      vec3 zenith = vec3(0.05, 0.095, 0.22);
      vec3 midSky = vec3(0.16, 0.24, 0.40);
      vec3 horizon = vec3(1.02, 0.46, 0.21);
      vec3 sky = mix(midSky, zenith, pow(up, 0.56));
      sky = mix(horizon, sky, smoothstep(-0.02, 0.34, h));

      // Golden-hour solar Mie lobe & crisp HDR disc highlight for AgX + Bloom
      vec3 sunDir = normalize(vec3(0.68, 0.18, -0.71));
      float sunDot = max(dot(d, sunDir), 0.0);
      sky += vec3(4.6, 2.15, 0.88) * pow(sunDot, 8.5) * 0.78;
      sky += vec3(10.5, 6.2, 3.2) * pow(sunDot, 76.0);

      // Opposite cool twilight fill softbox for balanced architectural rims
      vec3 coolDir = normalize(vec3(-0.62, 0.42, 0.66));
      float coolDot = max(dot(d, coolDir), 0.0);
      sky += vec3(0.75, 1.12, 1.72) * pow(coolDot, 4.8) * 1.05;

      // Ground hemisphere with subtle warm city bounce fading into obsidian
      vec3 ground = mix(vec3(0.06, 0.07, 0.10), vec3(0.30, 0.20, 0.14), smoothstep(-0.42, 0.0, h));
      vec3 col = h >= 0.0 ? sky : ground;

      gl_FragColor = vec4(col, 1.0);
    }
  `;

  const studioFrag = /* glsl */ `
    varying vec3 vDir;
    void main() {
      vec3 d = normalize(vDir);
      float h = clamp(d.y, -1.0, 1.0);

      // Dramatic dark-basalt architectural museum dome for maquette contrast
      vec3 ground = vec3(0.035, 0.04, 0.052);
      vec3 horizon = vec3(0.075, 0.088, 0.112);
      vec3 zenith = vec3(0.045, 0.058, 0.088);
      vec3 col = h >= 0.0
        ? mix(horizon, zenith, pow(h, 0.65))
        : mix(horizon, ground, 1.0 - smoothstep(-0.5, 0.0, h));

      // Overhead crisp HDR rectangular museum track softbox (peaks > 6 for AgX glints)
      vec3 boxTop = abs(d / max(d.y, 0.14));
      float topMask = step(0.0, d.y) * (1.0 - smoothstep(0.62, 0.92, max(boxTop.x, boxTop.z)));
      col += vec3(6.2, 5.75, 5.1) * topMask * 0.85;

      // Warm architectural tungsten key softbox strip
      vec3 keyDir = normalize(vec3(0.72, 0.44, 0.54));
      float keyDot = max(dot(d, keyDir), 0.0);
      col += vec3(5.6, 4.65, 3.65) * smoothstep(0.8, 0.94, keyDot);

      // Cool steel daylight rim strip for crisp sapphire PV & glass ribbons
      vec3 fillDir = normalize(vec3(-0.78, 0.34, -0.52));
      float fillDot = max(dot(d, fillDir), 0.0);
      col += vec3(2.15, 2.75, 3.65) * smoothstep(0.74, 0.93, fillDot);

      // Secondary lower cool glass reflection kicker on front-left quadrant
      vec3 sideDir = normalize(vec3(-0.66, 0.18, 0.72));
      float sideDot = max(dot(d, sideDir), 0.0);
      col += vec3(1.15, 1.48, 2.0) * pow(sideDot, 10.0) * 0.9;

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
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: mode === "dusk" ? duskFrag : studioFrag,
  });

  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  const renderTarget = pmrem.fromScene(envScene, mode === "dusk" ? 0.025 : 0.02);

  domeGeo.dispose();
  domeMat.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

export interface ArchitecturalWeatheringOptions {
  groundY?: number;
  dampHeight?: number;
  rainStrength?: number;
}

/**
 * Injects subtle world-space grime, vertical rain-streak darkening, and
 * ground-level capillary dampness (darker albedo + lower roughness) onto a
 * MeshStandardMaterial or MeshPhysicalMaterial via onBeforeCompile.
 */
export function applyArchitecturalWeathering(
  material: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial,
  opts?: ArchitecturalWeatheringOptions,
): void {
  const groundY = opts?.groundY ?? 0;
  const dampHeight = Math.max(0.05, opts?.dampHeight ?? 1.4);
  const rainStrength = Math.max(0, Math.min(1, opts?.rainStrength ?? 0.35));

  const cacheKey = `aw-v1-${groundY.toFixed(2)}-${dampHeight.toFixed(2)}-${rainStrength.toFixed(2)}`;
  material.customProgramCacheKey = () => cacheKey;

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAwGroundY = { value: groundY };
    shader.uniforms.uAwDampHeight = { value: dampHeight };
    shader.uniforms.uAwRainStrength = { value: rainStrength };

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
varying vec3 vAwWorldPos;
varying vec3 vAwWorldNormal;`,
      )
      .replace(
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
}`,
      )
      .replace(
        "#include <color_fragment>",
        /* glsl */ `#include <color_fragment>
float awWallMask = 1.0 - smoothstep(0.45, 0.85, abs(vAwWorldNormal.y));
float awGroundDist = max(0.0, vAwWorldPos.y - uAwGroundY);
float awDamp = (1.0 - smoothstep(0.0, uAwDampHeight, awGroundDist));
float awMacro = awNoise(vAwWorldPos.xz * 0.45 + vAwWorldPos.y * 0.18);
float awStreak = awNoise(vec2((vAwWorldPos.x + vAwWorldPos.z) * 2.8, vAwWorldPos.y * 0.28));
float awFineStreak = awNoise(vec2((vAwWorldPos.x - vAwWorldPos.z) * 6.5, vAwWorldPos.y * 0.55));
float awRain = smoothstep(0.32, 0.86, awStreak * 0.65 + awFineStreak * 0.35) * awWallMask * uAwRainStrength;
float awGrime = mix(0.92, 1.05, awMacro) * (1.0 - awRain * 0.32);
float awWetDarken = 1.0 - awDamp * (0.18 + 0.12 * awMacro);
diffuseColor.rgb *= awGrime * awWetDarken;`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        /* glsl */ `#include <roughnessmap_fragment>
float awRDamp = 1.0 - smoothstep(0.0, uAwDampHeight, max(0.0, vAwWorldPos.y - uAwGroundY));
float awRMacro = awNoise(vAwWorldPos.xz * 0.55 + vAwWorldPos.y * 0.15);
roughnessFactor = clamp(roughnessFactor * (1.0 - awRDamp * 0.34 * (0.55 + 0.45 * awRMacro)), 0.08, 1.0);`,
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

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

export function createConcreteTextures(): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
} {
  const size = 512;
  const rand = createSeededRandom(8421);

  const albedoCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const roughCanvas = makeCanvas(size, size);

  const aCtx = albedoCanvas.getContext("2d")!;
  const bCtx = bumpCanvas.getContext("2d")!;
  const rCtx = roughCanvas.getContext("2d")!;

  // Base neutral architectural concrete tone
  aCtx.fillStyle = "#b8b6b0";
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = "#808080";
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = "#c9c9c9";
  rCtx.fillRect(0, 0, size, size);

  // Horizontal board-formed planks
  const boardCount = 8;
  const boardH = size / boardCount;
  for (let i = 0; i < boardCount; i++) {
    const y = i * boardH;
    const toneShift = (rand() - 0.5) * 20;
    const base = Math.round(180 + toneShift);
    const warm = Math.round(base + 2);
    const cool = Math.round(base - 5);

    aCtx.fillStyle = `rgb(${warm}, ${base}, ${cool})`;
    aCtx.fillRect(0, y, size, boardH);

    const bBase = Math.round(128 + (rand() - 0.5) * 28);
    bCtx.fillStyle = `rgb(${bBase}, ${bBase}, ${bBase})`;
    bCtx.fillRect(0, y, size, boardH);

    const rBase = Math.round(198 + (rand() - 0.5) * 34);
    rCtx.fillStyle = `rgb(${rBase}, ${rBase}, ${rBase})`;
    rCtx.fillRect(0, y, size, boardH);

    // Subtle timber grain streaks transferred to cast concrete
    for (let g = 0; g < 18; g++) {
      const gy = y + rand() * boardH;
      const gh = 0.8 + rand() * 2.2;
      const alpha = 0.04 + rand() * 0.06;
      const dark = rand() > 0.4;
      aCtx.fillStyle = dark
        ? `rgba(74, 72, 68, ${alpha})`
        : `rgba(228, 226, 220, ${alpha})`;
      aCtx.fillRect(0, gy, size, gh);

      bCtx.fillStyle = dark
        ? `rgba(70, 70, 70, ${alpha * 1.4})`
        : `rgba(195, 195, 195, ${alpha * 1.2})`;
      bCtx.fillRect(0, gy, size, gh);
    }

    // Formwork horizontal seam
    aCtx.fillStyle = "rgba(62, 60, 56, 0.34)";
    aCtx.fillRect(0, y, size, 2);
    aCtx.fillStyle = "rgba(232, 230, 224, 0.16)";
    aCtx.fillRect(0, y + 2, size, 1.5);

    bCtx.fillStyle = "rgba(28, 28, 28, 0.7)";
    bCtx.fillRect(0, y, size, 2);
    bCtx.fillStyle = "rgba(182, 182, 182, 0.35)";
    bCtx.fillRect(0, y + 2, size, 1.5);

    rCtx.fillStyle = "rgba(238, 238, 238, 0.55)";
    rCtx.fillRect(0, y, size, 2);

    // Subtle staggered vertical board joint
    const jointX = Math.floor(((i % 2 === 0 ? 0.34 : 0.68) + (rand() - 0.5) * 0.08) * size);
    aCtx.fillStyle = "rgba(66, 64, 60, 0.24)";
    aCtx.fillRect(jointX, y, 1.5, boardH);
    bCtx.fillStyle = "rgba(42, 42, 42, 0.55)";
    bCtx.fillRect(jointX, y, 1.5, boardH);
  }

  // Soft cloudy aggregate & moisture variation
  for (let i = 0; i < 42; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const radius = 26 + rand() * 68;
    const gradient = aCtx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    const isDark = rand() > 0.45;
    gradient.addColorStop(
      0,
      isDark ? "rgba(88, 86, 82, 0.08)" : "rgba(235, 233, 228, 0.07)",
    );
    gradient.addColorStop(1, "rgba(180, 178, 172, 0)");
    aCtx.fillStyle = gradient;
    aCtx.beginPath();
    aCtx.arc(cx, cy, radius, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Fine mineral speckle & air-void bugholes
  for (let i = 0; i < 4500; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const s = rand() > 0.94 ? 1.8 : 1;
    const isDark = rand() > 0.45;
    aCtx.fillStyle = isDark
      ? `rgba(60, 58, 54, ${0.06 + rand() * 0.14})`
      : `rgba(238, 236, 230, ${0.05 + rand() * 0.1})`;
    aCtx.fillRect(px, py, s, s);

    bCtx.fillStyle = isDark
      ? `rgba(48, 48, 48, ${0.12 + rand() * 0.2})`
      : `rgba(198, 198, 198, ${0.08 + rand() * 0.14})`;
    bCtx.fillRect(px, py, s, s);

    rCtx.fillStyle = isDark
      ? `rgba(230, 230, 230, ${0.14 + rand() * 0.18})`
      : `rgba(150, 150, 150, ${0.08 + rand() * 0.14})`;
    rCtx.fillRect(px, py, s, s);
  }

  // Architectural form tie-rod cone holes (2x2 repeating grid)
  const tieCols = [size * 0.25, size * 0.75];
  const tieRows = [size * 0.25, size * 0.75];
  for (const tx of tieCols) {
    for (const ty of tieRows) {
      // Halo recess
      const holeGrad = aCtx.createRadialGradient(tx, ty, 1, tx, ty, 9);
      holeGrad.addColorStop(0, "rgba(44, 42, 40, 0.75)");
      holeGrad.addColorStop(0.55, "rgba(74, 72, 68, 0.35)");
      holeGrad.addColorStop(1, "rgba(180, 178, 172, 0)");
      aCtx.fillStyle = holeGrad;
      aCtx.beginPath();
      aCtx.arc(tx, ty, 9, 0, Math.PI * 2);
      aCtx.fill();

      const bumpGrad = bCtx.createRadialGradient(tx, ty, 1, tx, ty, 9);
      bumpGrad.addColorStop(0, "rgba(14, 14, 14, 0.95)");
      bumpGrad.addColorStop(0.6, "rgba(65, 65, 65, 0.5)");
      bumpGrad.addColorStop(1, "rgba(128, 128, 128, 0)");
      bCtx.fillStyle = bumpGrad;
      bCtx.beginPath();
      bCtx.arc(tx, ty, 9, 0, Math.PI * 2);
      bCtx.fill();
    }
  }

  const configure = (
    canvas: HTMLCanvasElement,
    colorSpace: THREE.ColorSpace,
  ): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = colorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    map: configure(albedoCanvas, THREE.SRGBColorSpace),
    bumpMap: configure(bumpCanvas, THREE.NoColorSpace),
    roughnessMap: configure(roughCanvas, THREE.NoColorSpace),
  };
}

export function createWindowGlowTexture(): THREE.CanvasTexture {
  const size = 512;
  const cols = 16;
  const rows = 16;
  const cellW = size / cols;
  const cellH = size / rows;
  const rand = createSeededRandom(2026);

  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext("2d")!;

  // Dark anodized curtain-wall backdrop
  ctx.fillStyle = "#101620";
  ctx.fillRect(0, 0, size, size);

  const warmPalette = [
    "#f2d8a0",
    "#e8c988",
    "#ffd9a8",
    "#d9b26f",
    "#fff1cf",
  ];
  const coolPalette = ["#1b2636", "#233245", "#16202e", "#2b3d54"];

  for (let r = 0; r < rows; r++) {
    // Occasional mechanical or bright occupied office band
    const rowActivity =
      r === 5 || r === 12 ? 0.14 : r % 3 === 0 ? 0.72 : 0.48;

    for (let c = 0; c < cols; c++) {
      const x = c * cellW;
      const y = r * cellH;
      const padX = 2.5;
      const padTop = 3;
      const padBottom = 6; // spandrel band

      const isLit = rand() < rowActivity;
      if (isLit) {
        const tint = warmPalette[Math.floor(rand() * warmPalette.length)];
        const intensity = 0.55 + rand() * 0.45;
        const grad = ctx.createLinearGradient(x, y + padTop, x, y + cellH - padBottom);
        grad.addColorStop(0, tint);
        grad.addColorStop(1, "#a67d43");

        ctx.globalAlpha = intensity;
        ctx.fillStyle = grad;
        ctx.fillRect(x + padX, y + padTop, cellW - padX * 2, cellH - padTop - padBottom);

        // Occasional partially lowered blind
        if (rand() > 0.62) {
          ctx.globalAlpha = 0.35 + rand() * 0.25;
          ctx.fillStyle = "#2b251c";
          ctx.fillRect(
            x + padX,
            y + padTop,
            cellW - padX * 2,
            (cellH - padTop - padBottom) * (0.28 + rand() * 0.26),
          );
        }
        ctx.globalAlpha = 1;
      } else {
        const tint = coolPalette[Math.floor(rand() * coolPalette.length)];
        const grad = ctx.createLinearGradient(x, y + padTop, x, y + cellH - padBottom);
        grad.addColorStop(0, tint);
        grad.addColorStop(1, "#0d131c");
        ctx.fillStyle = grad;
        ctx.fillRect(x + padX, y + padTop, cellW - padX * 2, cellH - padTop - padBottom);
      }

      // Thin horizontal spandrel & vertical mullion lines
      ctx.fillStyle = "#0b0e14";
      ctx.fillRect(x, y + cellH - padBottom, cellW, padBottom);
      ctx.fillRect(x, y, padX, cellH);
      ctx.fillRect(x + cellW - padX, y, padX, cellH);

      // Subtle reflective highlight line on mullion
      ctx.fillStyle = "rgba(180, 198, 220, 0.08)";
      ctx.fillRect(x + cellW - padX, y, 1, cellH);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export function createArchitecturalEnvMap(
  renderer: THREE.WebGLRenderer,
  mode: "dusk" | "studio",
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const addPanel = (
    color: string,
    intensity: number,
    scale: [number, number, number],
    position: [number, number, number],
    lookAt: [number, number, number] = [0, 0, 0],
  ) => {
    const geom = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(color).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.scale.set(scale[0], scale[1], scale[2]);
    mesh.position.set(position[0], position[1], position[2]);
    mesh.lookAt(lookAt[0], lookAt[1], lookAt[2]);
    envScene.add(mesh);
    geometries.push(geom);
    materials.push(mat);
  };

  if (mode === "dusk") {
    envScene.background = new THREE.Color("#111726");
    // Cool twilight sky dome panel
    addPanel("#39527a", 1.8, [26, 26, 1], [0, 14, 0]);
    // Warm golden/amber low horizon band
    addPanel("#ff9a52", 3.6, [30, 5, 1], [12, 2.5, -10]);
    // Soft brass side fill
    addPanel("#e8c988", 2.2, [16, 8, 1], [-12, 5, 8]);
    // Cool steel rim highlight
    addPanel("#8ab4e8", 2.4, [14, 10, 1], [-8, 8, -12]);
    // Deep asphalt ground bounce
    addPanel("#1b1f27", 0.9, [30, 30, 1], [0, -10, 0]);
  } else {
    envScene.background = new THREE.Color("#e8e6e1");
    // Overhead architectural skylight softbox
    addPanel("#ffffff", 2.8, [24, 24, 1], [0, 14, 0]);
    // Warm gallery key card
    addPanel("#fff2dd", 2.2, [18, 10, 1], [12, 6, 8]);
    // Cool daylight fill card
    addPanel("#d6e4f2", 2.0, [18, 10, 1], [-12, 5, -6]);
    // Subtle safety-accent rim catchlight
    addPanel("#ff9a6b", 1.3, [8, 4, 1], [-10, 3, 12]);
    // Ground concrete bounce
    addPanel("#b9b6af", 1.0, [30, 30, 1], [0, -10, 0]);
  }

  const renderTarget = pmrem.fromScene(envScene, mode === "dusk" ? 0.04 : 0.03);

  for (const geom of geometries) geom.dispose();
  for (const mat of materials) mat.dispose();
  pmrem.dispose();

  return renderTarget.texture;
}

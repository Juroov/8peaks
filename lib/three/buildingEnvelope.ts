import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { StructuralResponseUniforms } from "@/lib/three/materials";

export interface BuildingEnvelopeOptions {
  towerW: number;
  towerD: number;
  floorHeight: number;
  totalFloors: number;
  facadeMat: THREE.MeshPhysicalMaterial;
  roofCapMat: THREE.MeshStandardMaterial;
  concreteMat: THREE.MeshStandardMaterial;
  steelMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  orangeMat: THREE.MeshStandardMaterial;
  structuralUniforms: StructuralResponseUniforms;
}

export interface BuildingEnvelopeController {
  group: THREE.Group;
  lobbyLight: THREE.PointLight;
  update: (duskGlow: number, toGolden: number) => void;
  dispose: () => void;
}

/**
 * Constructs tectonic architectural realism for the 28-storey 8PEAKS building:
 * 1. Double-height recessed colonnade & transparent glazed atrium lobby (Floors 0-1)
 *    with sculpted V-strut pilasters, illuminated shear-core elevator portals & soffit coves.
 * 2. Stepped executive setback curtain wall & anodized mullions (Floors 25-27, y = 31.0..34.72m).
 * 3. Wrap-around EL +31.0M Sky-Terrace laminated glass balustrade, warm LED coping & planters.
 * 4. Physical 3D Outrigger Mechanical Refuge Belt Floors (Floor 12 & Floor 24) with angled acoustic louvers.
 * 5. Exposed 4-corner composite box-megacolumns, 5-tier exterior seismic steel chevron/diagrid
 *    exoskeleton frames with bolted gusset nodes, and vertical anodized-brass brise-soleil fins.
 */
export function buildTectonicEnvelope(
  opts: BuildingEnvelopeOptions,
): BuildingEnvelopeController {
  const {
    towerW,
    towerD,
    floorHeight,
    totalFloors,
    facadeMat,
    roofCapMat,
    concreteMat,
    steelMat,
    brassMat,
    orangeMat,
    structuralUniforms,
  } = opts;

  const group = new THREE.Group();
  const tmpObj = new THREE.Object3D();
  const tmpDir = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const upAxis = new THREE.Vector3(0, 1, 0);
  const ownedMaterials: THREE.Material[] = [];

  const podiumTopY = 2 * floorHeight; // 2.48m
  const setbackStartY = (totalFloors - 3) * floorHeight; // 31.00m
  const towerTopY = totalFloors * floorHeight; // 34.72m

  // -------------------------------------------------------------------------
  // 1. Double-Height Recessed Colonnade & Transparent Glazed Lobby Atrium (y = 0..2.48m)
  // -------------------------------------------------------------------------
  const lobbyW = towerW - 1.32;
  const lobbyD = towerD - 1.12;
  const lobbyH = podiumTopY - 0.14;

  // Transparent architectural structural glass allowing clear view into illuminated lobby
  const lobbyGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x192a3d,
    roughness: 0.04,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 0.98,
    envMapIntensity: 2.15,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  ownedMaterials.push(lobbyGlassMat);

  const lobbyGlass = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW, lobbyH, lobbyD),
    lobbyGlassMat,
  );
  lobbyGlass.position.y = lobbyH * 0.5;
  group.add(lobbyGlass);

  // Recessed lobby vertical glass structural fins & brass mullions
  const lobbyMullionGeo = new THREE.BoxGeometry(0.065, lobbyH, 0.18);
  const lobbyMullionCoords: [number, number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const lx = -lobbyW * 0.5 + (lobbyW * i) / 6;
    lobbyMullionCoords.push([lx, lobbyD * 0.5, 0], [lx, -lobbyD * 0.5, 0]);
  }
  for (let i = 1; i < 4; i++) {
    const lz = -lobbyD * 0.5 + (lobbyD * i) / 4;
    lobbyMullionCoords.push(
      [lobbyW * 0.5, lz, Math.PI * 0.5],
      [-lobbyW * 0.5, lz, Math.PI * 0.5],
    );
  }
  const lobbyMullions = new THREE.InstancedMesh(
    lobbyMullionGeo,
    brassMat,
    lobbyMullionCoords.length,
  );
  lobbyMullionCoords.forEach(([mx, mz, ry], idx) => {
    tmpObj.position.set(mx, lobbyH * 0.5, mz);
    tmpObj.rotation.set(0, ry, 0);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    lobbyMullions.setMatrixAt(idx, tmpObj.matrix);
  });
  lobbyMullions.instanceMatrix.needsUpdate = true;
  group.add(lobbyMullions);

  // Interior illuminated lobby reception & elevator portal bays on south face of shear core
  const lobbyPortalMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.38, 0.96, 0.54),
    toneMapped: false,
    transparent: true,
    opacity: 0.9,
  });
  ownedMaterials.push(lobbyPortalMat);

  for (const px of [-0.92, 0, 0.92]) {
    const portalFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 1.82, 0.12),
      brassMat,
    );
    portalFrame.position.set(px, 0.91, 1.42);
    const portalGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.48, 1.68, 0.14),
      lobbyPortalMat,
    );
    portalGlow.position.set(px, 0.86, 1.43);
    group.add(portalFrame, portalGlow);
  }

  // Recessed ceiling linear light coves illuminating the double-height colonnade soffit
  const soffitCoveGeo = new THREE.BoxGeometry(lobbyW + 1.4, 0.04, 0.11);
  for (const cz of [-lobbyD * 0.5 - 0.42, lobbyD * 0.5 + 0.42]) {
    const cove = new THREE.Mesh(soffitCoveGeo, lobbyPortalMat);
    cove.position.set(0, podiumTopY - 0.19, cz);
    group.add(cove);
  }

  const lobbyLight = new THREE.PointLight(0xffcf92, 14, 16, 1.65);
  lobbyLight.position.set(0, 1.85, 2.35);
  group.add(lobbyLight);

  // Sculpted Exterior Architectural V-Strut Colonnade Megapilasters around podium perimeter
  const vAnchors: Array<{
    topA: [number, number];
    base: [number, number];
    topB: [number, number];
  }> = [
    // South colonnade facade (3 monumental V-bays framing the main entrance)
    { topA: [-5.1, 4.45], base: [-3.9, 4.52], topB: [-2.7, 4.45] },
    { topA: [2.7, 4.45], base: [3.9, 4.52], topB: [5.1, 4.45] },
    // North colonnade facade
    { topA: [-5.1, -4.45], base: [-3.9, -4.52], topB: [-2.7, -4.45] },
    { topA: [-1.2, -4.45], base: [0.0, -4.52], topB: [1.2, -4.45] },
    { topA: [2.7, -4.45], base: [3.9, -4.52], topB: [5.1, -4.45] },
    // West & East colonnade flanks
    { topA: [-5.85, -3.4], base: [-5.92, -1.8], topB: [-5.85, -0.2] },
    { topA: [-5.85, 0.2], base: [-5.92, 1.8], topB: [-5.85, 3.4] },
    { topA: [5.85, -3.4], base: [5.92, -1.8], topB: [5.85, -0.2] },
    { topA: [5.85, 0.2], base: [5.92, 1.8], topB: [5.85, 3.4] },
  ];

  const strutGeo = new THREE.BoxGeometry(0.24, 1.0, 0.26);
  const plinthGeo = new RoundedBoxGeometry(0.76, 0.32, 0.76, 2, 0.05);
  const vStrutsMesh = new THREE.InstancedMesh(
    strutGeo,
    steelMat,
    vAnchors.length * 2,
  );
  const vPlinthsMesh = new THREE.InstancedMesh(
    plinthGeo,
    concreteMat,
    vAnchors.length,
  );
  vStrutsMesh.castShadow = true;
  vStrutsMesh.receiveShadow = true;
  vPlinthsMesh.castShadow = true;
  vPlinthsMesh.receiveShadow = true;

  let vIdx = 0;
  vAnchors.forEach((v, pIdx) => {
    const baseVec = new THREE.Vector3(v.base[0], 0.28, v.base[1]);
    tmpObj.position.set(v.base[0], 0.16, v.base[1]);
    tmpObj.rotation.set(0, 0, 0);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    vPlinthsMesh.setMatrixAt(pIdx, tmpObj.matrix);

    for (const topXZ of [v.topA, v.topB]) {
      const topVec = new THREE.Vector3(topXZ[0], podiumTopY - 0.16, topXZ[1]);
      tmpDir.subVectors(topVec, baseVec);
      const len = tmpDir.length();
      tmpMid.addVectors(baseVec, topVec).multiplyScalar(0.5);
      tmpQuat.setFromUnitVectors(upAxis, tmpDir.normalize());
      tmpObj.position.copy(tmpMid);
      tmpObj.quaternion.copy(tmpQuat);
      tmpObj.scale.set(1, len, 1);
      tmpObj.updateMatrix();
      vStrutsMesh.setMatrixAt(vIdx++, tmpObj.matrix);
    }
  });
  vStrutsMesh.instanceMatrix.needsUpdate = true;
  vPlinthsMesh.instanceMatrix.needsUpdate = true;
  group.add(vStrutsMesh, vPlinthsMesh);

  // -------------------------------------------------------------------------
  // 2. Stepped Upper Executive Setback Curtain Wall & Mullions (Floors 25-27, y = 31.0..34.72m)
  // -------------------------------------------------------------------------
  const sbW = towerW - 1.3 + 0.12;
  const sbD = towerD - 1.0 + 0.12;
  const sbH = towerTopY - setbackStartY;

  const setbackFacadeGeo = new THREE.BoxGeometry(sbW, sbH, sbD);
  const setbackFacade = new THREE.Mesh(setbackFacadeGeo, [
    facadeMat,
    facadeMat,
    roofCapMat,
    roofCapMat,
    facadeMat,
    facadeMat,
  ]);
  setbackFacade.position.y = setbackStartY + sbH * 0.5;
  setbackFacade.castShadow = true;
  setbackFacade.receiveShadow = true;
  group.add(setbackFacade);

  // Setback anodized-brass vertical mullions & horizontal transoms (Floors 25-27)
  const sbFhx = (sbW + 0.08) * 0.5;
  const sbFhz = (sbD + 0.08) * 0.5;
  const sbMullionMatrices: THREE.Matrix4[] = [];
  for (let f = totalFloors - 3; f < totalFloors; f++) {
    const fyMid = f * floorHeight + floorHeight * 0.5;
    const fyTop = (f + 1) * floorHeight;
    for (let i = 0; i < 6; i++) {
      const mx = -sbFhx + (sbFhx * 2 * i) / 5;
      for (const mz of [-sbFhz, sbFhz]) {
        tmpObj.position.set(mx, fyMid, mz);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(0.085, floorHeight, 0.15);
        tmpObj.updateMatrix();
        sbMullionMatrices.push(tmpObj.matrix.clone());
      }
    }
    for (let i = 1; i < 4; i++) {
      const mz = -sbFhz + (sbFhz * 2 * i) / 4;
      for (const mx of [-sbFhx, sbFhx]) {
        tmpObj.position.set(mx, fyMid, mz);
        tmpObj.rotation.set(0, Math.PI * 0.5, 0);
        tmpObj.scale.set(0.085, floorHeight, 0.15);
        tmpObj.updateMatrix();
        sbMullionMatrices.push(tmpObj.matrix.clone());
      }
    }
    // Horizontal transoms
    for (const mz of [-sbFhz, sbFhz]) {
      tmpObj.position.set(0, fyTop, mz);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(sbW + 0.12, 0.09, 0.14);
      tmpObj.updateMatrix();
      sbMullionMatrices.push(tmpObj.matrix.clone());
    }
    for (const mx of [-sbFhx, sbFhx]) {
      tmpObj.position.set(mx, fyTop, 0);
      tmpObj.rotation.set(0, Math.PI * 0.5, 0);
      tmpObj.scale.set(sbD + 0.12, 0.09, 0.14);
      tmpObj.updateMatrix();
      sbMullionMatrices.push(tmpObj.matrix.clone());
    }
  }
  const sbMullionsMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    brassMat,
    sbMullionMatrices.length,
  );
  sbMullionMatrices.forEach((m, idx) => sbMullionsMesh.setMatrixAt(idx, m));
  sbMullionsMesh.instanceMatrix.needsUpdate = true;
  group.add(sbMullionsMesh);

  // -------------------------------------------------------------------------
  // 3. Wrap-Around EL +31.0M Sky-Terrace Balustrade, Warm Grazing Strip & Planters
  // -------------------------------------------------------------------------
  const terHx = towerW * 0.5 + 0.08;
  const terHz = towerD * 0.5 + 0.08;
  const railH = 0.42;

  const terraceGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x8fb5d8,
    roughness: 0.05,
    metalness: 0.1,
    clearcoat: 1.0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  // Apply subtle cantilever sway to terrace glass so it moves seamlessly with Floor 25 slab
  terraceGlassMat.customProgramCacheKey = () => "8peaks-terrace-glass-v1";
  terraceGlassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTgDrift = structuralUniforms.uModalDrift;
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        "#include <common>\nuniform vec2 uTgDrift;",
      )
      .replace(
        "#include <project_vertex>",
        /* glsl */ `vec4 tgWp = modelMatrix * vec4( transformed, 1.0 );
float tgH = clamp(tgWp.y / 35.0, 0.0, 1.25);
tgWp.xz += uTgDrift * (tgH * tgH * (1.5 - 0.33 * tgH));
vec4 mvPosition = viewMatrix * tgWp;
gl_Position = projectionMatrix * mvPosition;`,
      );
  };
  ownedMaterials.push(terraceGlassMat);

  const railNS = new THREE.Mesh(
    new THREE.BoxGeometry(terHx * 2, railH, 0.04),
    terraceGlassMat,
  );
  railNS.position.set(0, setbackStartY + railH * 0.5, terHz);
  const railN = railNS.clone();
  railN.position.z = -terHz;
  const railEW = new THREE.Mesh(
    new THREE.BoxGeometry(0.04, railH, terHz * 2),
    terraceGlassMat,
  );
  railEW.position.set(terHx, setbackStartY + railH * 0.5, 0);
  const railW = railEW.clone();
  railW.position.x = -terHx;
  group.add(railNS, railN, railEW, railW);

  // Brushed brass top handrail cap around sky-terrace
  const capNS = new THREE.Mesh(
    new THREE.BoxGeometry(terHx * 2 + 0.06, 0.045, 0.075),
    brassMat,
  );
  capNS.position.set(0, setbackStartY + railH + 0.02, terHz);
  const capN = capNS.clone();
  capN.position.z = -terHz;
  const capEW = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.045, terHz * 2 + 0.06),
    brassMat,
  );
  capEW.position.set(terHx, setbackStartY + railH + 0.02, 0);
  const capW = capEW.clone();
  capW.position.x = -terHx;
  group.add(capNS, capN, capEW, capW);

  // Warm linear LED terrace grazing ribbon
  const terraceGlowMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.32, 0.92, 0.52),
    toneMapped: false,
    transparent: true,
    opacity: 0.75,
  });
  ownedMaterials.push(terraceGlowMat);
  const ledTerraceS = new THREE.Mesh(
    new THREE.BoxGeometry(sbW + 0.4, 0.04, 0.06),
    terraceGlowMat,
  );
  ledTerraceS.position.set(0, setbackStartY + 0.08, sbD * 0.5 + 0.14);
  const ledTerraceN = ledTerraceS.clone();
  ledTerraceN.position.z = -(sbD * 0.5 + 0.14);
  group.add(ledTerraceS, ledTerraceN);

  // -------------------------------------------------------------------------
  // 4. Physical 3D Outrigger Mechanical Refuge Belt Floors (Floor 12 & Floor 24)
  // -------------------------------------------------------------------------
  const mechFloors = [12, 24];
  const mechLouverMatrices: THREE.Matrix4[] = [];
  const slatRows = 4;

  for (const mf of mechFloors) {
    const baseY = mf * floorHeight;
    // Recessed dark acoustic louver plenum collar
    const plenum = new THREE.Mesh(
      new THREE.BoxGeometry(towerW + 0.22, floorHeight - 0.14, towerD + 0.22),
      steelMat,
    );
    plenum.position.y = baseY + floorHeight * 0.5;
    group.add(plenum);

    // Projecting outrigger steel belt-truss chords framing top & bottom of refuge level
    for (const cy of [baseY + 0.08, baseY + floorHeight - 0.08]) {
      const chord = new THREE.Mesh(
        new RoundedBoxGeometry(towerW + 0.62, 0.14, towerD + 0.62, 2, 0.03),
        steelMat,
      );
      chord.position.y = cy;
      chord.castShadow = true;
      group.add(chord);
    }

    // Angled 3D acoustic louver slats on all 4 elevations
    for (let r = 0; r < slatRows; r++) {
      const ly = baseY + 0.24 + (r / (slatRows - 1)) * (floorHeight - 0.48);
      for (const sz of [-(towerD * 0.5 + 0.16), towerD * 0.5 + 0.16]) {
        tmpObj.position.set(0, ly, sz);
        tmpObj.rotation.set(sz > 0 ? 0.34 : -0.34, 0, 0);
        tmpObj.scale.set(towerW + 0.28, 0.045, 0.16);
        tmpObj.updateMatrix();
        mechLouverMatrices.push(tmpObj.matrix.clone());
      }
      for (const sx of [-(towerW * 0.5 + 0.16), towerW * 0.5 + 0.16]) {
        tmpObj.position.set(sx, ly, 0);
        tmpObj.rotation.set(0, 0, sx > 0 ? -0.34 : 0.34);
        tmpObj.scale.set(0.16, 0.045, towerD + 0.28);
        tmpObj.updateMatrix();
        mechLouverMatrices.push(tmpObj.matrix.clone());
      }
    }
  }
  const mechLouversMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    brassMat,
    mechLouverMatrices.length,
  );
  mechLouverMatrices.forEach((m, idx) => mechLouversMesh.setMatrixAt(idx, m));
  mechLouversMesh.instanceMatrix.needsUpdate = true;
  group.add(mechLouversMesh);

  // -------------------------------------------------------------------------
  // 5. Exposed 4-Corner Composite Megacolumns, Seismic Diagrid Exoskeleton & Brise-Soleil Fins
  // -------------------------------------------------------------------------
  const cornerSigns: [number, number][] = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ];
  const mainCornerX = towerW * 0.5 + 0.14;
  const mainCornerZ = towerD * 0.5 + 0.14;
  const sbCornerX = (towerW - 1.3) * 0.5 + 0.12;
  const sbCornerZ = (towerD - 1.0) * 0.5 + 0.12;

  const spliceMatrices: THREE.Matrix4[] = [];

  for (const [sx, sz] of cornerSigns) {
    // Lower-to-setback monumental composite box megacolumn (y = 0..31.0m)
    const lowerCol = new THREE.Mesh(
      new RoundedBoxGeometry(0.56, setbackStartY, 0.56, 2, 0.04),
      steelMat,
    );
    lowerCol.position.set(sx * mainCornerX, setbackStartY * 0.5, sz * mainCornerZ);
    lowerCol.castShadow = true;
    lowerCol.receiveShadow = true;
    group.add(lowerCol);

    // Concrete infill reveal strip along megacolumn face
    const concreteCoreStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, setbackStartY - 0.4, 0.6),
      concreteMat,
    );
    concreteCoreStrip.position.set(
      sx * mainCornerX,
      setbackStartY * 0.5,
      sz * mainCornerZ,
    );
    group.add(concreteCoreStrip);

    // Inclined structural transfer knuckle across Floor 25 setback (y = 29.76..31.2m)
    const kFrom = new THREE.Vector3(
      sx * mainCornerX,
      setbackStartY - floorHeight * 0.6,
      sz * mainCornerZ,
    );
    const kTo = new THREE.Vector3(
      sx * sbCornerX,
      setbackStartY + 0.35,
      sz * sbCornerZ,
    );
    tmpDir.subVectors(kTo, kFrom);
    const kLen = tmpDir.length();
    const knuckle = new THREE.Mesh(
      new RoundedBoxGeometry(0.52, kLen + 0.2, 0.52, 2, 0.04),
      steelMat,
    );
    knuckle.position.addVectors(kFrom, kTo).multiplyScalar(0.5);
    knuckle.quaternion.setFromUnitVectors(upAxis, tmpDir.normalize());
    knuckle.castShadow = true;
    group.add(knuckle);

    // Upper setback corner column (y = 31.0..34.72m)
    const upperCol = new THREE.Mesh(
      new RoundedBoxGeometry(0.46, sbH, 0.46, 2, 0.04),
      steelMat,
    );
    upperCol.position.set(
      sx * sbCornerX,
      setbackStartY + sbH * 0.5,
      sz * sbCornerZ,
    );
    upperCol.castShadow = true;
    group.add(upperCol);

    // Bolted structural splice collars every 4 floors
    for (let f = 4; f <= 24; f += 4) {
      tmpObj.position.set(sx * mainCornerX, f * floorHeight, sz * mainCornerZ);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(0.66, 0.22, 0.66);
      tmpObj.updateMatrix();
      spliceMatrices.push(tmpObj.matrix.clone());
    }
  }

  // 5b. Exterior Seismic Steel Mega-Diagrid / Chevron Bracing Tiers (5 tiers x 4 faces)
  const diagTiers: [number, number][] = [
    [2, 6],
    [6, 10],
    [13, 17],
    [17, 21],
    [21, 24],
  ];
  const braceMatrices: THREE.Matrix4[] = [];
  const damperMatrices: THREE.Matrix4[] = [];
  const faceZ = towerD * 0.5 + 0.24;
  const faceX = towerW * 0.5 + 0.24;

  const pushBrace = (a: THREE.Vector3, b: THREE.Vector3) => {
    tmpDir.subVectors(b, a);
    const len = tmpDir.length();
    tmpMid.addVectors(a, b).multiplyScalar(0.5);
    tmpQuat.setFromUnitVectors(upAxis, tmpDir.normalize());
    tmpObj.position.copy(tmpMid);
    tmpObj.quaternion.copy(tmpQuat);
    tmpObj.scale.set(0.17, len, 0.17);
    tmpObj.updateMatrix();
    braceMatrices.push(tmpObj.matrix.clone());

    // Hydraulic viscous seismic damper sleeve at mid-brace
    tmpObj.scale.set(0.25, Math.min(1.15, len * 0.22), 0.25);
    tmpObj.updateMatrix();
    damperMatrices.push(tmpObj.matrix.clone());
  };

  for (const [f0, f1] of diagTiers) {
    const y0 = f0 * floorHeight;
    const y1 = f1 * floorHeight;

    // South & North faces: crisp structural mega-chevron meeting at central apex gusset node
    for (const sz of [-faceZ, faceZ]) {
      const leftBot = new THREE.Vector3(-mainCornerX + 0.15, y0, sz);
      const rightBot = new THREE.Vector3(mainCornerX - 0.15, y0, sz);
      const apex = new THREE.Vector3(0, y1, sz);
      pushBrace(leftBot, apex);
      pushBrace(rightBot, apex);

      // Apex gusset node plate
      tmpObj.position.copy(apex);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(0.68, 0.36, 0.28);
      tmpObj.updateMatrix();
      spliceMatrices.push(tmpObj.matrix.clone());
    }

    // West & East flanks: full X-diagrid cross-bracing module
    for (const sx of [-faceX, faceX]) {
      const nBot = new THREE.Vector3(sx, y0, -mainCornerZ + 0.15);
      const sBot = new THREE.Vector3(sx, y0, mainCornerZ - 0.15);
      const nTop = new THREE.Vector3(sx, y1, -mainCornerZ + 0.15);
      const sTop = new THREE.Vector3(sx, y1, mainCornerZ - 0.15);
      pushBrace(nBot, sTop);
      pushBrace(sBot, nTop);

      // Center X-intersection gusset node
      tmpObj.position.set(sx, (y0 + y1) * 0.5, 0);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(0.28, 0.48, 0.48);
      tmpObj.updateMatrix();
      spliceMatrices.push(tmpObj.matrix.clone());
    }
  }

  const bracesMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    steelMat,
    braceMatrices.length,
  );
  bracesMesh.castShadow = true;
  bracesMesh.receiveShadow = true;
  braceMatrices.forEach((m, idx) => bracesMesh.setMatrixAt(idx, m));
  bracesMesh.instanceMatrix.needsUpdate = true;

  const dampersMesh = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
    orangeMat,
    damperMatrices.length,
  );
  dampersMesh.castShadow = true;
  damperMatrices.forEach((m, idx) => dampersMesh.setMatrixAt(idx, m));
  dampersMesh.instanceMatrix.needsUpdate = true;

  const gussetsMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    brassMat,
    spliceMatrices.length,
  );
  gussetsMesh.castShadow = true;
  spliceMatrices.forEach((m, idx) => gussetsMesh.setMatrixAt(idx, m));
  gussetsMesh.instanceMatrix.needsUpdate = true;

  group.add(bracesMesh, dampersMesh, gussetsMesh);

  // 5c. Deep Anodized-Brass Vertical Brise-Soleil Solar Fin Blades (casting real sun shadows)
  const finMatrices: THREE.Matrix4[] = [];
  const finSpans: [number, number][] = [
    [2 * floorHeight, 12 * floorHeight],
    [13 * floorHeight, 24 * floorHeight],
  ];
  for (const [fy0, fy1] of finSpans) {
    const fLen = fy1 - fy0;
    const fMid = (fy0 + fy1) * 0.5;
    // Intermediate solar fins subdividing each curtain-wall bay
    for (let b = 0; b < 6; b++) {
      const fx = -towerW * 0.5 + ((b + 0.5) * towerW) / 6;
      for (const fz of [-(towerD * 0.5 + 0.24), towerD * 0.5 + 0.24]) {
        tmpObj.position.set(fx, fMid, fz);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(0.042, fLen, 0.30);
        tmpObj.updateMatrix();
        finMatrices.push(tmpObj.matrix.clone());
      }
    }
    for (let b = 0; b < 4; b++) {
      const fz = -towerD * 0.5 + ((b + 0.5) * towerD) / 4;
      for (const fx of [-(towerW * 0.5 + 0.24), towerW * 0.5 + 0.24]) {
        tmpObj.position.set(fx, fMid, fz);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(0.30, fLen, 0.042);
        tmpObj.updateMatrix();
        finMatrices.push(tmpObj.matrix.clone());
      }
    }
  }
  const finsMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(1, 1, 1),
    brassMat,
    finMatrices.length,
  );
  finsMesh.castShadow = true;
  finMatrices.forEach((m, idx) => finsMesh.setMatrixAt(idx, m));
  finsMesh.instanceMatrix.needsUpdate = true;
  group.add(finsMesh);

  const update = (duskGlow: number, toGolden: number) => {
    const warmPresence = Math.max(toGolden * 0.45, duskGlow);
    lobbyLight.intensity = 10 + warmPresence * 20;
    const pGain = 0.65 + warmPresence * 0.85;
    lobbyPortalMat.color.setRGB(1.38 * pGain, 0.96 * pGain, 0.54 * pGain);
    terraceGlowMat.opacity = 0.32 + duskGlow * 0.66;
  };

  const dispose = () => {
    for (const m of ownedMaterials) {
      m.dispose();
    }
  };

  return {
    group,
    lobbyLight,
    update,
    dispose,
  };
}

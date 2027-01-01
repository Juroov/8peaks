import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { StructuralResponseUniforms } from "@/lib/three/materials";

export interface BuildingPhysicsOptions {
  towerW: number;
  towerD: number;
  towerHeight: number;
  floorHeight: number;
  steelMat: THREE.MeshStandardMaterial;
  brassMat: THREE.MeshStandardMaterial;
  orangeMat: THREE.MeshStandardMaterial;
  galvMat: THREE.MeshStandardMaterial;
  structuralUniforms: StructuralResponseUniforms;
  onFoundationWaveImpact?: (worldX: number, worldZ: number, strength: number) => void;
}

const ELEVATOR_STOPS = [1.24, 15.5, 24.8, 31.6, 33.8, 19.8, 7.44] as const;

/**
 * Simulates and renders live structural & electro-mechanical physics of the 28-storey building:
 * 1. Coupled 2-DOF Euler-Bernoulli Cantilever Modal Sway + Glazed Crown Tuned Mass Damper (TMD)
 *    38-ton pendulum sphere with 4 telescoping hydraulic viscous dashpot pistons (Den Hartog optimal tuning).
 * 2. Jerk-smoothed S-curve Scenic Glass Exterior Atrium Elevator + opposing steel counterweight & moving light.
 * 3. Rooftop BMU (Building Maintenance Unit) telescopic davit boom + dual-cable pendulum facade gondola.
 * 4. Rotational-inertia rooftop HVAC cooling-tower axial fans responding to turbulent wind gusts.
 * 5. Direct 3D building raycast load-impulse solver & vertical elastic shear-wave propagation (28 m/s).
 */
export class BuildingPhysicsSystem {
  public readonly group = new THREE.Group();
  public readonly cabLight: THREE.PointLight;

  private readonly towerHeight: number;
  private readonly structuralUniforms: StructuralResponseUniforms;
  private readonly onFoundationWaveImpact?: (
    worldX: number,
    worldZ: number,
    strength: number,
  ) => void;
  private readonly ownedMaterials: THREE.Material[] = [];

  // 1. Coupled 2-Mass Tower + Crown TMD Physics State
  private qX = 0;
  private qVX = 0;
  private qZ = 0;
  private qVZ = 0;
  private tmdRelX = 0;
  private tmdRelVX = 0;
  private tmdRelZ = 0;
  private tmdRelVZ = 0;

  private readonly tmdChamberBaseY: number;
  private readonly tmdPivotLocal = new THREE.Vector3(0, 2.35, 0);
  private readonly tmdRestLen = 1.32;
  private readonly tmdChamberGroup = new THREE.Group();
  private readonly tmdSphereGroup = new THREE.Group();
  private readonly tmdRingMat: THREE.MeshBasicMaterial;
  private readonly tmdHangers: THREE.Mesh[] = [];
  private readonly tmdHangerAnchors: THREE.Vector3[] = [];
  private readonly tmdPistons: THREE.Mesh[] = [];
  private readonly tmdPistonAnchors: THREE.Vector3[] = [];

  // 2. Scenic Glass Elevator + Counterweight State
  private readonly elevatorCabGroup = new THREE.Group();
  private readonly counterweightMesh: THREE.Mesh;
  private readonly cabGlowMat: THREE.MeshBasicMaterial;
  private elevY: number = ELEVATOR_STOPS[0];
  private elevVel = 0;
  private elevStopIdx = 1;
  private elevDwellTimer = 0.6;

  // 3. Rooftop BMU Davit Gondola Pendulum State
  private readonly bmuBaseGroup = new THREE.Group();
  private readonly bmuBaseHome = new THREE.Vector3();
  private readonly bmuPivotGroup = new THREE.Group();
  private readonly bmuCradleGroup = new THREE.Group();
  private readonly bmuCableLeft: THREE.Mesh;
  private readonly bmuCableRight: THREE.Mesh;
  private readonly bmuCableLen = 7.4;
  private bmuSwingX = 0;
  private bmuSwingVX = 0;
  private bmuSwingZ = 0;
  private bmuSwingVZ = 0;
  private bmuYaw = 0;
  private bmuYawV = 0;

  // 4. Rotational-Inertia HVAC Axial Fans
  private readonly fanAssyGroup = new THREE.Group();
  private readonly fanRotors: THREE.Group[] = [];
  private fanOmega = 3.2;

  // 5. Structural Elastic Shear-Wave & Raycast Bounding Volume
  private readonly towerBounds: THREE.Box3;
  private foundationImpactPending = false;
  private foundationImpactDelay = 0;
  private foundationImpactStrength = 0;

  // Pre-allocated scratch math (zero GC allocations per frame)
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly downAxis = new THREE.Vector3(0, -1, 0);
  private readonly tmpA = new THREE.Vector3();
  private readonly tmpB = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpHit = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();

  constructor(opts: BuildingPhysicsOptions) {
    this.towerHeight = opts.towerHeight;
    this.structuralUniforms = opts.structuralUniforms;
    this.onFoundationWaveImpact = opts.onFoundationWaveImpact;
    this.tmdChamberBaseY = opts.towerHeight + 2.42;

    this.towerBounds = new THREE.Box3(
      new THREE.Vector3(-opts.towerW * 0.54, 0.1, -opts.towerD * 0.54),
      new THREE.Vector3(opts.towerW * 0.54, opts.towerHeight + 5.0, opts.towerD * 0.54),
    );

    // -----------------------------------------------------------------------
    // A. Glazed Crown Tuned Mass Damper (TMD) Observatory & 38-Ton Damper Sphere
    // -----------------------------------------------------------------------
    this.tmdChamberGroup.position.set(0, this.tmdChamberBaseY, 0);

    const cageW = 3.3;
    const cageH = 2.55;
    const cageD = 2.9;

    // 4 Corner steel observatory columns + top structural ring frame
    const postGeo = new RoundedBoxGeometry(0.18, cageH, 0.18, 2, 0.03);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, opts.steelMat);
        post.position.set(sx * cageW * 0.5, cageH * 0.5, sz * cageD * 0.5);
        post.castShadow = true;
        this.tmdChamberGroup.add(post);
      }
    }
    const roofCap = new THREE.Mesh(
      new RoundedBoxGeometry(cageW + 0.32, 0.18, cageD + 0.32, 2, 0.04),
      opts.steelMat,
    );
    roofCap.position.y = cageH + 0.06;
    roofCap.castShadow = true;
    this.tmdChamberGroup.add(roofCap);

    // Clear structural observatory glass enclosure so the swinging golden TMD sphere shines clearly
    const tmdGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x9ac0e6,
      roughness: 0.04,
      metalness: 0.1,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });
    this.ownedMaterials.push(tmdGlassMat);
    const tmdGlass = new THREE.Mesh(
      new THREE.BoxGeometry(cageW - 0.12, cageH - 0.12, cageD - 0.12),
      tmdGlassMat,
    );
    tmdGlass.position.y = cageH * 0.5;
    this.tmdChamberGroup.add(tmdGlass);

    // Glowing diagnostic TMD telemetry ring on chamber floor
    this.tmdRingMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 0.85, 0.38),
      toneMapped: false,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
    });
    this.ownedMaterials.push(this.tmdRingMat);
    const ringMesh = new THREE.Mesh(
      new THREE.RingGeometry(0.76, 0.9, 28),
      this.tmdRingMat,
    );
    ringMesh.rotation.x = -Math.PI * 0.5;
    ringMesh.position.y = 0.06;
    this.tmdChamberGroup.add(ringMesh);

    // 38-ton Anodized-Brass / Safety-Amber Segmented Steel TMD Sphere
    const tmdMassMat = new THREE.MeshStandardMaterial({
      color: 0xe6a84c,
      emissive: new THREE.Color(0xff6b2b),
      emissiveIntensity: 0.22,
      roughness: 0.2,
      metalness: 0.88,
      envMapIntensity: 2.0,
    });
    this.ownedMaterials.push(tmdMassMat);
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.66, 24, 18),
      tmdMassMat,
    );
    sphere.castShadow = true;
    const eqBelt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.71, 0.71, 0.14, 24),
      opts.orangeMat,
    );
    this.tmdSphereGroup.add(sphere, eqBelt);
    this.tmdSphereGroup.position.set(0, this.tmdPivotLocal.y - this.tmdRestLen, 0);
    this.tmdChamberGroup.add(this.tmdSphereGroup);

    // 4 High-tensile suspension cables & 4 Articulated Hydraulic Viscous Damper Pistons
    const unitCylGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, 6);
    const pistonGeo = new THREE.CylinderGeometry(0.055, 0.072, 1, 8);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const hAnchor = new THREE.Vector3(sx * 0.42, cageH - 0.08, sz * 0.42);
        this.tmdHangerAnchors.push(hAnchor);
        const hanger = new THREE.Mesh(unitCylGeo, opts.galvMat);
        this.tmdHangers.push(hanger);
        this.tmdChamberGroup.add(hanger);

        const pAnchor = new THREE.Vector3(
          sx * (cageW * 0.5 - 0.12),
          0.52,
          sz * (cageD * 0.5 - 0.12),
        );
        this.tmdPistonAnchors.push(pAnchor);
        const piston = new THREE.Mesh(pistonGeo, opts.orangeMat);
        this.tmdPistons.push(piston);
        this.tmdChamberGroup.add(piston);
      }
    }

    this.group.add(this.tmdChamberGroup);

    // -----------------------------------------------------------------------
    // B. Scenic Glass Exterior Atrium Elevator + Guide Mast + Opposing Counterweight
    // -----------------------------------------------------------------------
    const elevX = opts.towerW * 0.5 + 0.44;
    const elevZ = 1.95;
    const mastH = opts.towerHeight - 0.4;

    // Dual vertical guide rails along south-east architectural recess
    for (const dz of [-0.46, 0.46]) {
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(0.09, mastH, 0.09),
        opts.steelMat,
      );
      rail.position.set(elevX - 0.34, mastH * 0.5, elevZ + dz);
      this.group.add(rail);
    }

    // Opposing steel counterweight travelling smoothly in parallel guide slot
    this.counterweightMesh = new THREE.Mesh(
      new RoundedBoxGeometry(0.14, 1.35, 0.62, 2, 0.02),
      opts.galvMat,
    );
    this.counterweightMesh.position.set(
      elevX - 0.4,
      opts.towerHeight - this.elevY,
      elevZ,
    );
    this.group.add(this.counterweightMesh);

    // Scenic illuminated glass elevator cab
    this.elevatorCabGroup.position.set(elevX, this.elevY, elevZ);
    const cabFrame = new THREE.Mesh(
      new RoundedBoxGeometry(0.84, 1.78, 1.04, 2, 0.04),
      opts.steelMat,
    );
    // Cutaway glass body + warm glowing passenger interior core
    this.cabGlowMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.42, 0.98, 0.56),
      toneMapped: false,
      transparent: true,
      opacity: 0.92,
    });
    this.ownedMaterials.push(this.cabGlowMat);
    const cabCore = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.46, 0.88),
      this.cabGlowMat,
    );
    const cabTopBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.12, 1.08),
      opts.orangeMat,
    );
    cabTopBeacon.position.y = 0.88;
    const cabBotShoe = cabTopBeacon.clone();
    cabBotShoe.position.y = -0.88;
    cabFrame.scale.set(1, 0.12, 1);
    this.elevatorCabGroup.add(cabCore, cabTopBeacon, cabBotShoe);

    this.cabLight = new THREE.PointLight(0xffcb88, 9, 11, 1.7);
    this.cabLight.position.set(0.3, 0, 0);
    this.elevatorCabGroup.add(this.cabLight);
    this.group.add(this.elevatorCabGroup);

    // -----------------------------------------------------------------------
    // C. Rooftop BMU Telescopic Davit Boom & Dual-Cable Suspended Facade Gondola
    // -----------------------------------------------------------------------
    const bmuDeckY = opts.towerHeight - 3 * opts.floorHeight; // EL +31.0M setback terrace
    this.bmuBaseHome.set(-(opts.towerW * 0.5 - 0.85), bmuDeckY, -1.6);
    this.bmuBaseGroup.position.copy(this.bmuBaseHome);

    const turret = new THREE.Mesh(
      new RoundedBoxGeometry(0.72, 1.05, 0.72, 2, 0.04),
      opts.steelMat,
    );
    turret.position.y = 0.52;
    this.bmuBaseGroup.add(turret);

    const boom = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 0.18, 0.22),
      opts.orangeMat,
    );
    boom.position.set(-0.88, 1.18, 0);
    boom.rotation.z = 0.12;
    this.bmuBaseGroup.add(boom);

    this.bmuPivotGroup.position.set(-1.82, 1.04, 0);
    this.bmuBaseGroup.add(this.bmuPivotGroup);

    const bmuRopeGeo = new THREE.CylinderGeometry(0.016, 0.016, 1, 5);
    bmuRopeGeo.translate(0, -0.5, 0);
    this.bmuCableLeft = new THREE.Mesh(bmuRopeGeo, opts.galvMat);
    this.bmuCableLeft.position.z = -0.55;
    this.bmuCableLeft.scale.y = this.bmuCableLen;
    this.bmuCableRight = new THREE.Mesh(bmuRopeGeo, opts.galvMat);
    this.bmuCableRight.position.z = 0.55;
    this.bmuCableRight.scale.y = this.bmuCableLen;
    this.bmuPivotGroup.add(this.bmuCableLeft, this.bmuCableRight);

    // Facade maintenance gondola cradle
    const cradleFloor = new THREE.Mesh(
      new RoundedBoxGeometry(0.68, 0.12, 1.55, 2, 0.02),
      opts.galvMat,
    );
    const cradleRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.58, 1.58),
      opts.orangeMat,
    );
    cradleRail.position.y = 0.34;
    cradleRail.scale.set(1, 0.22, 1);
    const cradlePostL = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.72, 0.06),
      opts.steelMat,
    );
    cradlePostL.position.set(0, 0.36, -0.55);
    const cradlePostR = cradlePostL.clone();
    cradlePostR.position.z = 0.55;
    this.bmuCradleGroup.add(cradleFloor, cradleRail, cradlePostL, cradlePostR);
    this.bmuCradleGroup.position.set(0, -this.bmuCableLen, 0);
    this.bmuPivotGroup.add(this.bmuCradleGroup);
    this.group.add(this.bmuBaseGroup);

    // -----------------------------------------------------------------------
    // D. Rotational-Inertia Rooftop HVAC Cooling-Tower Axial Fans
    // -----------------------------------------------------------------------
    const chillerY = opts.towerHeight + 2.4 + 0.74;
    this.fanAssyGroup.position.set(0, chillerY, 0);
    for (const cx of [-1.6, 1.6]) {
      const shroud = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.46, 0.22, 16, 1, true),
        opts.steelMat,
      );
      shroud.position.set(cx, 0, -0.6);
      this.fanAssyGroup.add(shroud);

      const rotor = new THREE.Group();
      rotor.position.set(cx, 0.03, -0.6);
      const hub = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.09, 0.08, 10),
        opts.orangeMat,
      );
      rotor.add(hub);
      const bladeGeo = new THREE.BoxGeometry(0.72, 0.02, 0.11);
      for (let b = 0; b < 3; b++) {
        const blade = new THREE.Mesh(bladeGeo, opts.galvMat);
        blade.rotation.y = (b * Math.PI) / 3;
        blade.rotation.x = 0.28;
        rotor.add(blade);
      }
      this.fanRotors.push(rotor);
      this.fanAssyGroup.add(rotor);
    }
    this.group.add(this.fanAssyGroup);

    this.syncTmdGeometry();
  }

  private syncTmdGeometry(): void {
    const spherePos = this.tmdSphereGroup.position;

    for (let i = 0; i < 4; i++) {
      // Hanger cable from roof anchor to top of TMD sphere
      const hAnchor = this.tmdHangerAnchors[i];
      this.tmpB.set(
        spherePos.x + Math.sign(hAnchor.x) * 0.26,
        spherePos.y + 0.56,
        spherePos.z + Math.sign(hAnchor.z) * 0.26,
      );
      this.tmpDir.subVectors(this.tmpB, hAnchor);
      const hLen = Math.max(0.05, this.tmpDir.length());
      const hanger = this.tmdHangers[i];
      hanger.position.copy(hAnchor).addScaledVector(this.tmpDir, 0.5);
      hanger.quaternion.setFromUnitVectors(
        this.upAxis,
        this.tmpDir.multiplyScalar(1 / hLen),
      );
      hanger.scale.set(1, hLen, 1);

      // Telescoping hydraulic damper piston from corner steel column to TMD equatorial belt
      const pAnchor = this.tmdPistonAnchors[i];
      this.tmpB.set(
        spherePos.x + Math.sign(pAnchor.x) * 0.52,
        spherePos.y,
        spherePos.z + Math.sign(pAnchor.z) * 0.52,
      );
      this.tmpDir.subVectors(this.tmpB, pAnchor);
      const pLen = Math.max(0.05, this.tmpDir.length());
      const piston = this.tmdPistons[i];
      piston.position.copy(pAnchor).addScaledVector(this.tmpDir, 0.5);
      piston.quaternion.setFromUnitVectors(
        this.upAxis,
        this.tmpDir.multiplyScalar(1 / pLen),
      );
      piston.scale.set(1, pLen, 1);
    }
  }

  /**
   * Raycasts a user click against the 3D building volume. If hit, injects a
   * physical lateral seismic/wind impulse into the coupled Tower + Crown TMD
   * solver and launches a 28 m/s elastic structural shear wave from `hitY`.
   */
  public tryTriggerBuildingHit(ray: THREE.Ray): boolean {
    if (!ray.intersectBox(this.towerBounds, this.tmpHit)) {
      return false;
    }

    const hitY = Math.max(0.2, Math.min(this.towerHeight + 4.0, this.tmpHit.y));
    const leverage = 0.32 + 0.68 * Math.min(1, hitY / this.towerHeight);

    // Push along ray horizontal direction into the structure
    const dirXZLen = Math.hypot(ray.direction.x, ray.direction.z) || 1;
    const impX = (ray.direction.x / dirXZLen) * 0.52 * leverage;
    const impZ = (ray.direction.z / dirXZLen) * 0.52 * leverage;

    this.qVX += impX;
    this.qVZ += impZ;
    // Sympathetic jostle on suspended BMU facade cradle
    this.bmuSwingVX -= impX * 1.35;
    this.bmuSwingVZ -= impZ * 1.35;

    // Launch visible 28 m/s vertical structural elastic shear wave
    this.structuralUniforms.uWaveOriginY.value = hitY;
    this.structuralUniforms.uWaveAge.value = 0.0;
    this.structuralUniforms.uWaveAmp.value = 1.0;

    // Schedule foundation-to-wet-forecourt shockwave transfer when wave reaches y = 0
    this.foundationImpactPending = true;
    this.foundationImpactDelay = hitY / 28.0;
    this.foundationImpactStrength = 0.72 + 0.28 * leverage;

    return true;
  }

  public update(
    dt: number,
    elapsed: number,
    windGust: number,
    scrollVel: number,
    duskGlow: number,
    reducedMotion: boolean,
  ): void {
    const warmPresence = 0.35 + duskGlow * 0.65;
    this.cabLight.intensity = 6 + duskGlow * 10;
    this.cabGlowMat.opacity = 0.65 + warmPresence * 0.32;

    if (reducedMotion || dt <= 1e-5) {
      this.qX = this.qVX = this.qZ = this.qVZ = 0;
      this.tmdRelX = this.tmdRelVX = this.tmdRelZ = this.tmdRelVZ = 0;
      this.structuralUniforms.uModalDrift.value.set(0, 0);
      this.structuralUniforms.uWaveAmp.value = 0;
      this.tmdChamberGroup.position.set(0, this.tmdChamberBaseY, 0);
      this.bmuBaseGroup.position.copy(this.bmuBaseHome);
      this.fanAssyGroup.position.x = 0;
      this.fanAssyGroup.position.z = 0;
      this.tmdSphereGroup.position.set(0, this.tmdPivotLocal.y - this.tmdRestLen, 0);
      this.syncTmdGeometry();
      this.bmuCableLeft.rotation.set(0, 0, 0);
      this.bmuCableRight.rotation.set(0, 0, 0);
      this.bmuCradleGroup.position.set(0, -this.bmuCableLen, 0);
      this.bmuCradleGroup.rotation.set(0, 0, 0);
      return;
    }

    const safeDt = Math.min(dt, 0.05);

    // -----------------------------------------------------------------------
    // 1. Advance Elastic Structural Shear-Wave & Foundation Transfer
    // -----------------------------------------------------------------------
    if (this.structuralUniforms.uWaveAmp.value > 0.002) {
      this.structuralUniforms.uWaveAge.value += safeDt;
      if (this.foundationImpactPending) {
        this.foundationImpactDelay -= safeDt;
        if (this.foundationImpactDelay <= 0) {
          this.foundationImpactPending = false;
          this.onFoundationWaveImpact?.(0.0, 3.2, this.foundationImpactStrength);
        }
      }
      if (this.structuralUniforms.uWaveAge.value > 2.6) {
        this.structuralUniforms.uWaveAmp.value = 0;
        this.foundationImpactPending = false;
      }
    }

    // -----------------------------------------------------------------------
    // 2. Coupled 2-DOF Structural Modal Sway & Den Hartog Crown TMD Solver
    // -----------------------------------------------------------------------
    // Building 1st cantilever mode: omega_b = 2.35 rad/s (T ≈ 2.67s), light structural damping
    // TMD mass ratio mu = 0.045, omega_d = omega_b / (1 + mu), optimal dashpot zeta_d = 0.13
    const omegaB = 2.35;
    const zetaB = 0.026;
    const mu = 0.045;
    const omegaD = omegaB / (1 + mu);
    const zetaD = 0.135;

    // Along-wind gust + cross-wind Karman vortex-shedding excitation + scroll airwake
    const windForceX =
      windGust * 0.16 + Math.sin(elapsed * 1.45) * windGust * 0.065;
    const windForceZ =
      windGust * 0.075 +
      Math.cos(elapsed * 2.18) * (0.02 + windGust * 0.085) +
      scrollVel * 0.09;

    const sub = Math.max(1, Math.ceil(safeDt / 0.006));
    const h = safeDt / sub;
    let towerAccX = 0;
    let towerAccZ = 0;

    for (let s = 0; s < sub; s++) {
      // TMD restoring + hydraulic dashpot interaction force per unit tower modal mass
      const fTmdX =
        mu * (omegaD * omegaD * this.tmdRelX + 2 * zetaD * omegaD * this.tmdRelVX);
      const fTmdZ =
        mu * (omegaD * omegaD * this.tmdRelZ + 2 * zetaD * omegaD * this.tmdRelVZ);

      towerAccX =
        -omegaB * omegaB * this.qX - 2 * zetaB * omegaB * this.qVX + fTmdX + windForceX;
      towerAccZ =
        -omegaB * omegaB * this.qZ - 2 * zetaB * omegaB * this.qVZ + fTmdZ + windForceZ;

      const relAccX =
        -towerAccX * 2.6 -
        omegaD * omegaD * this.tmdRelX -
        2 * zetaD * omegaD * this.tmdRelVX;
      const relAccZ =
        -towerAccZ * 2.6 -
        omegaD * omegaD * this.tmdRelZ -
        2 * zetaD * omegaD * this.tmdRelVZ;

      this.qVX += towerAccX * h;
      this.qVZ += towerAccZ * h;
      this.qX += this.qVX * h;
      this.qZ += this.qVZ * h;

      this.tmdRelVX += relAccX * h;
      this.tmdRelVZ += relAccZ * h;
      this.tmdRelX += this.tmdRelVX * h;
      this.tmdRelZ += this.tmdRelVZ * h;
    }

    // Clamp physical safety travel stops (hydraulic buffer bumpers at ±0.24m tower, ±0.62m TMD)
    this.qX = Math.max(-0.24, Math.min(0.24, this.qX));
    this.qZ = Math.max(-0.24, Math.min(0.24, this.qZ));
    this.tmdRelX = Math.max(-0.62, Math.min(0.62, this.tmdRelX));
    this.tmdRelZ = Math.max(-0.62, Math.min(0.62, this.tmdRelZ));

    // Write world-space modal cantilever drift to all building vertex shaders
    this.structuralUniforms.uModalDrift.value.set(this.qX, this.qZ);

    // Offset TMD chamber, BMU base & HVAC fans to match exact modal deflection phi(y)
    const crownModeH = Math.min(1.25, this.tmdChamberBaseY / 35.0);
    const crownPhi = crownModeH * crownModeH * (1.5 - 0.33 * crownModeH);
    this.tmdChamberGroup.position.set(
      this.qX * crownPhi,
      this.tmdChamberBaseY,
      this.qZ * crownPhi,
    );
    this.fanAssyGroup.position.x = this.qX * crownPhi;
    this.fanAssyGroup.position.z = this.qZ * crownPhi;

    const bmuModeH = Math.min(1.25, this.bmuBaseHome.y / 35.0);
    const bmuPhi = bmuModeH * bmuModeH * (1.5 - 0.33 * bmuModeH);
    this.bmuBaseGroup.position.set(
      this.bmuBaseHome.x + this.qX * bmuPhi,
      this.bmuBaseHome.y,
      this.bmuBaseHome.z + this.qZ * bmuPhi,
    );

    // Position 38-ton pendulum sphere along spherical arc of radius tmdRestLen
    const horizSq = Math.min(
      this.tmdRestLen * this.tmdRestLen * 0.78,
      this.tmdRelX * this.tmdRelX + this.tmdRelZ * this.tmdRelZ,
    );
    const dropY = Math.sqrt(this.tmdRestLen * this.tmdRestLen - horizSq);
    this.tmdSphereGroup.position.set(
      this.tmdRelX,
      this.tmdPivotLocal.y - dropY,
      this.tmdRelZ,
    );
    this.syncTmdGeometry();

    // Brighten TMD telemetry ring whenever hydraulic dampers are actively dissipating energy
    const tmdPower = Math.min(
      1,
      Math.hypot(this.tmdRelVX, this.tmdRelVZ) * 1.4,
    );
    this.tmdRingMat.opacity = 0.52 + tmdPower * 0.48;

    // -----------------------------------------------------------------------
    // 3. Jerk-Smoothed S-Curve Scenic Glass Elevator + Counterweight Kinematics
    // -----------------------------------------------------------------------
    if (this.elevDwellTimer > 0) {
      this.elevDwellTimer -= safeDt;
      this.elevVel = 0;
    } else {
      const targetY = ELEVATOR_STOPS[this.elevStopIdx];
      const dist = targetY - this.elevY;
      const absDist = Math.abs(dist);
      if (absDist < 0.03 && Math.abs(this.elevVel) < 0.08) {
        this.elevY = targetY;
        this.elevVel = 0;
        this.elevDwellTimer = 1.65;
        this.elevStopIdx = (this.elevStopIdx + 1) % ELEVATOR_STOPS.length;
      } else {
        const dir = Math.sign(dist);
        // Regenerative braking envelope v_brake = sqrt(2 * a_dec * dist)
        const vMax = 3.8;
        const aDec = 2.4;
        const desiredSpeed = Math.min(vMax, Math.sqrt(2 * aDec * absDist));
        const desiredVel = dir * desiredSpeed;
        const maxDeltaV = 3.2 * safeDt;
        const dv = Math.max(
          -maxDeltaV,
          Math.min(maxDeltaV, desiredVel - this.elevVel),
        );
        this.elevVel += dv;
        this.elevY += this.elevVel * safeDt;
      }
    }

    const elevModeH = Math.min(1.25, this.elevY / 35.0);
    const elevPhi = elevModeH * elevModeH * (1.5 - 0.33 * elevModeH);
    this.elevatorCabGroup.position.y = this.elevY;
    this.elevatorCabGroup.position.x = 10.6 * 0.5 + 0.44 + this.qX * elevPhi;
    this.elevatorCabGroup.position.z = 1.95 + this.qZ * elevPhi;

    const cwY = Math.max(1.2, this.towerHeight - this.elevY);
    const cwModeH = Math.min(1.25, cwY / 35.0);
    const cwPhi = cwModeH * cwModeH * (1.5 - 0.33 * cwModeH);
    this.counterweightMesh.position.y = cwY;
    this.counterweightMesh.position.x = 10.6 * 0.5 + 0.04 + this.qX * cwPhi;
    this.counterweightMesh.position.z = 1.95 + this.qZ * cwPhi;

    // -----------------------------------------------------------------------
    // 4. Rooftop BMU Gondola Dual-Cable Spherical Pendulum & Wind-Vane Yaw
    // -----------------------------------------------------------------------
    const g = 9.81;
    const L = this.bmuCableLen;
    const bmuDamp = 0.72;
    const bmuWindX = windGust * 0.55 * (0.8 + 0.4 * Math.sin(elapsed * 1.1));
    const bmuWindZ = windGust * 0.42 * Math.cos(elapsed * 0.85 + 0.8);

    for (let s = 0; s < sub; s++) {
      const aX =
        -(g / L) * Math.sin(this.bmuSwingX) -
        bmuDamp * this.bmuSwingVX -
        (towerAccX / L) * 1.4 +
        bmuWindX / L;
      const aZ =
        -(g / L) * Math.sin(this.bmuSwingZ) -
        bmuDamp * this.bmuSwingVZ -
        (towerAccZ / L) * 1.4 +
        bmuWindZ / L;
      this.bmuSwingVX += aX * h;
      this.bmuSwingVZ += aZ * h;
      this.bmuSwingX += this.bmuSwingVX * h;
      this.bmuSwingZ += this.bmuSwingVZ * h;
    }
    this.bmuSwingX = Math.max(-0.28, Math.min(0.28, this.bmuSwingX));
    this.bmuSwingZ = Math.max(-0.28, Math.min(0.28, this.bmuSwingZ));

    const targetYaw = Math.sin(elapsed * 0.62) * 0.08 * (0.4 + windGust);
    this.bmuYawV += (12 * (targetYaw - this.bmuYaw) - 4.5 * this.bmuYawV) * safeDt;
    this.bmuYaw += this.bmuYawV * safeDt;

    this.tmpA
      .set(
        Math.sin(this.bmuSwingX),
        -Math.cos(this.bmuSwingX) * Math.cos(this.bmuSwingZ),
        Math.sin(this.bmuSwingZ),
      )
      .normalize();
    this.tmpQuat.setFromUnitVectors(this.downAxis, this.tmpA);
    this.bmuCableLeft.quaternion.copy(this.tmpQuat);
    this.bmuCableRight.quaternion.copy(this.tmpQuat);
    this.bmuCradleGroup.position.copy(this.tmpA).multiplyScalar(L);
    this.bmuCradleGroup.quaternion.copy(this.tmpQuat);
    this.bmuCradleGroup.rotateY(this.bmuYaw);

    // -----------------------------------------------------------------------
    // 5. Rotational-Inertia Rooftop HVAC Cooling-Tower Axial Fans
    // -----------------------------------------------------------------------
    const targetOmega = 4.5 + windGust * 9.5;
    this.fanOmega += (targetOmega - this.fanOmega) * (1 - Math.exp(-1.8 * safeDt));
    for (let i = 0; i < this.fanRotors.length; i++) {
      const dir = i % 2 === 0 ? 1 : -1;
      this.fanRotors[i].rotation.y += this.fanOmega * safeDt * dir;
    }
  }

  public dispose(): void {
    for (const mat of this.ownedMaterials) {
      mat.dispose();
    }
  }
}

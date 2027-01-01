import * as THREE from "three";
import {
  VANTAGE_STATIONS,
  type ProjectedVantagePin,
  type VantageHudFrame,
  type VantageStation,
} from "@/lib/scrollContinuum";

// ---------------------------------------------------------------------------
// 1. Multi-Node Verlet Catenary Cable Physics (Single InstancedMesh)
// ---------------------------------------------------------------------------

interface CableSpec {
  start: readonly [number, number, number];
  end: readonly [number, number, number];
  slack: number;
}

const CABLE_SPECS: readonly CableSpec[] = [
  {
    start: [-13.4, 5.3, -5.6],
    end: [-12.4, 2.55, 5.2],
    slack: 1.07,
  },
  {
    start: [-12.2, 2.45, 6.3],
    end: [-3.1, 3.7, 7.4],
    slack: 1.06,
  },
  {
    start: [3.1, 3.7, 7.4],
    end: [12.2, 5.3, 6.2],
    slack: 1.06,
  },
  {
    start: [-7.7, 11.5, -4.8],
    end: [-5.3, 12.2, -1.8],
    slack: 1.08,
  },
];

const NODES_PER_CABLE = 14;
const SEGS_PER_CABLE = NODES_PER_CABLE - 1;
const TOTAL_CABLE_SEGS = CABLE_SPECS.length * SEGS_PER_CABLE;
const GRAVITY_Y = -9.81;

interface CableRuntime {
  cur: Float32Array;
  prev: Float32Array;
  restLen: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  phase: number;
}

export class VerletCableSystem {
  public readonly mesh: THREE.InstancedMesh;
  private readonly mat: THREE.MeshStandardMaterial;
  private readonly cables: CableRuntime[] = [];

  // Pre-allocated scratch math (zero allocations in update loop)
  private readonly segA = new THREE.Vector3();
  private readonly segB = new THREE.Vector3();
  private readonly segDir = new THREE.Vector3();
  private readonly segMid = new THREE.Vector3();
  private readonly segQuat = new THREE.Quaternion();
  private readonly segScale = new THREE.Vector3(1, 1, 1);
  private readonly segMatrix = new THREE.Matrix4();
  private readonly upAxis = new THREE.Vector3(0, 1, 0);
  private readonly nodePos = new THREE.Vector3();
  private readonly rayDiff = new THREE.Vector3();
  private readonly rayCross = new THREE.Vector3();

  constructor() {
    const geo = new THREE.CylinderGeometry(0.026, 0.026, 1, 6);
    this.mat = new THREE.MeshStandardMaterial({
      color: 0x1e242e,
      roughness: 0.62,
      metalness: 0.45,
    });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, TOTAL_CABLE_SEGS);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;

    for (let c = 0; c < CABLE_SPECS.length; c++) {
      const spec = CABLE_SPECS[c];
      const start = new THREE.Vector3(...spec.start);
      const end = new THREE.Vector3(...spec.end);
      const cur = new Float32Array(NODES_PER_CABLE * 3);
      const prev = new Float32Array(NODES_PER_CABLE * 3);

      const totalDist = start.distanceTo(end);
      const restLen = (totalDist * spec.slack) / SEGS_PER_CABLE;

      for (let i = 0; i < NODES_PER_CABLE; i++) {
        const t = i / SEGS_PER_CABLE;
        const x = start.x + (end.x - start.x) * t;
        const z = start.z + (end.z - start.z) * t;
        // Parabolic initial sag seed before static settle pass
        const sag = Math.sin(t * Math.PI) * totalDist * 0.14;
        const y = start.y + (end.y - start.y) * t - sag;
        const idx = i * 3;
        cur[idx] = prev[idx] = x;
        cur[idx + 1] = prev[idx + 1] = y;
        cur[idx + 2] = prev[idx + 2] = z;
      }

      this.cables.push({
        cur,
        prev,
        restLen,
        start,
        end,
        phase: c * 1.37 + 0.4,
      });
    }

    // Settle all cables into natural catenary equilibrium on frame 0
    for (let step = 0; step < 40; step++) {
      this.integrateStep(1 / 60, 0, 0, null, null, 0, 0);
    }
    this.syncMatrices();
  }

  public pluckNearRay(
    rayOrigin: THREE.Vector3,
    rayDir: THREE.Vector3,
    impulseStrength: number,
  ): void {
    for (let c = 0; c < this.cables.length; c++) {
      const cable = this.cables[c];
      for (let i = 1; i < NODES_PER_CABLE - 1; i++) {
        const idx = i * 3;
        this.nodePos.set(cable.cur[idx], cable.cur[idx + 1], cable.cur[idx + 2]);
        this.rayDiff.subVectors(this.nodePos, rayOrigin);
        const proj = this.rayDiff.dot(rayDir);
        if (proj < 0) continue;
        this.rayCross.crossVectors(this.rayDiff, rayDir);
        const dist = this.rayCross.length();
        if (dist < 2.2) {
          const weight = (1 - dist / 2.2) * impulseStrength;
          cable.prev[idx] -= weight * 0.14;
          cable.prev[idx + 1] -= weight * 0.08;
          cable.prev[idx + 2] -= weight * 0.14;
        }
      }
    }
  }

  private integrateStep(
    dt: number,
    windGust: number,
    scrollVel: number,
    rayOrigin: THREE.Vector3 | null,
    rayDir: THREE.Vector3 | null,
    pointerVelX: number,
    pointerVelY: number,
  ): void {
    const dt2 = dt * dt;
    const damping = 0.986;
    const pointerSpeed = Math.hypot(pointerVelX, pointerVelY);

    for (let c = 0; c < this.cables.length; c++) {
      const cable = this.cables[c];
      const cur = cable.cur;
      const prev = cable.prev;

      for (let i = 1; i < NODES_PER_CABLE - 1; i++) {
        const idx = i * 3;
        const cx = cur[idx];
        const cy = cur[idx + 1];
        const cz = cur[idx + 2];

        const vx = (cx - prev[idx]) * damping;
        const vy = (cy - prev[idx + 1]) * damping;
        const vz = (cz - prev[idx + 2]) * damping;

        prev[idx] = cx;
        prev[idx + 1] = cy;
        prev[idx + 2] = cz;

        // Lateral wind gust + scroll-velocity vertical airwake slipstream
        const swayFactor = Math.sin((i / SEGS_PER_CABLE) * Math.PI);
        const windFx = windGust * (1.8 + 0.9 * Math.sin(cable.phase + i * 0.7)) * swayFactor;
        const windFz = windGust * 0.95 * Math.cos(cable.phase * 1.4 + i * 0.5) * swayFactor;
        const slipFy = -scrollVel * 2.2 * swayFactor;

        let impX = 0;
        let impY = 0;
        let impZ = 0;

        if (rayOrigin && rayDir && pointerSpeed > 0.04) {
          this.nodePos.set(cx, cy, cz);
          this.rayDiff.subVectors(this.nodePos, rayOrigin);
          const tProj = this.rayDiff.dot(rayDir);
          if (tProj > 0.5 && tProj < 42) {
            this.rayCross.crossVectors(this.rayDiff, rayDir);
            const dist = this.rayCross.length();
            if (dist < 1.35) {
              const force = (1 - dist / 1.35) * Math.min(pointerSpeed * 3.5, 4.5);
              impX = pointerVelX * force * 0.06;
              impY = -pointerVelY * force * 0.04;
              impZ = pointerVelX * force * 0.03;
            }
          }
        }

        cur[idx] = cx + vx + windFx * dt2 + impX;
        cur[idx + 1] = cy + vy + (GRAVITY_Y + slipFy) * dt2 + impY;
        cur[idx + 2] = cz + vz + windFz * dt2 + impZ;
      }

      // 6-iteration Jakobsen distance constraint solve with pinned endpoints
      const restLen = cable.restLen;
      for (let iter = 0; iter < 6; iter++) {
        cur[0] = cable.start.x;
        cur[1] = cable.start.y;
        cur[2] = cable.start.z;
        const lastIdx = SEGS_PER_CABLE * 3;
        cur[lastIdx] = cable.end.x;
        cur[lastIdx + 1] = cable.end.y;
        cur[lastIdx + 2] = cable.end.z;

        for (let i = 0; i < SEGS_PER_CABLE; i++) {
          const i0 = i * 3;
          const i1 = i0 + 3;
          const dx = cur[i1] - cur[i0];
          const dy = cur[i1 + 1] - cur[i0 + 1];
          const dz = cur[i1 + 2] - cur[i0 + 2];
          const dist = Math.hypot(dx, dy, dz);
          if (dist < 1e-5) continue;
          const diff = (dist - restLen) / dist;

          const pin0 = i === 0;
          const pin1 = i === SEGS_PER_CABLE - 1;
          if (pin0) {
            cur[i1] -= dx * diff;
            cur[i1 + 1] -= dy * diff;
            cur[i1 + 2] -= dz * diff;
          } else if (pin1) {
            cur[i0] += dx * diff;
            cur[i0 + 1] += dy * diff;
            cur[i0 + 2] += dz * diff;
          } else {
            const half = diff * 0.5;
            cur[i0] += dx * half;
            cur[i0 + 1] += dy * half;
            cur[i0 + 2] += dz * half;
            cur[i1] -= dx * half;
            cur[i1 + 1] -= dy * half;
            cur[i1 + 2] -= dz * half;
          }
        }
      }
    }
  }

  private syncMatrices(): void {
    let instanceIdx = 0;
    for (let c = 0; c < this.cables.length; c++) {
      const cur = this.cables[c].cur;
      for (let i = 0; i < SEGS_PER_CABLE; i++) {
        const i0 = i * 3;
        const i1 = i0 + 3;
        this.segA.set(cur[i0], cur[i0 + 1], cur[i0 + 2]);
        this.segB.set(cur[i1], cur[i1 + 1], cur[i1 + 2]);
        this.segDir.subVectors(this.segB, this.segA);
        const len = Math.max(0.001, this.segDir.length());
        this.segMid.addVectors(this.segA, this.segB).multiplyScalar(0.5);
        this.segDir.multiplyScalar(1 / len);
        this.segQuat.setFromUnitVectors(this.upAxis, this.segDir);
        this.segScale.set(1, len, 1);
        this.segMatrix.compose(this.segMid, this.segQuat, this.segScale);
        this.mesh.setMatrixAt(instanceIdx++, this.segMatrix);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public update(
    dt: number,
    windGust: number,
    scrollVel: number,
    rayOrigin: THREE.Vector3 | null,
    rayDir: THREE.Vector3 | null,
    pointerVelX: number,
    pointerVelY: number,
    reducedMotion: boolean,
  ): void {
    if (reducedMotion || dt <= 1e-5) return;
    const clampedDt = Math.min(dt, 0.04);
    const sub = 2;
    const h = clampedDt / sub;
    for (let s = 0; s < sub; s++) {
      this.integrateStep(
        h,
        windGust,
        scrollVel,
        s === 0 ? rayOrigin : null,
        s === 0 ? rayDir : null,
        pointerVelX,
        pointerVelY,
      );
    }
    this.syncMatrices();
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

// ---------------------------------------------------------------------------
// 2. 6-DOF Camera Gimbal Rig & 1st-Person Vantage POV Controller
// ---------------------------------------------------------------------------

const COMPASS_LABELS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

export interface GimbalPoseOutput {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  rollAngle: number;
  exposureGain: number;
  motionOptics: number;
  blend: number;
  azimuthDeg: number;
  compassLabel: string;
  pitchDeg: number;
}

export class CameraGimbalRig {
  public activeVantage: VantageStation | null = null;
  private lastVantageRef: VantageStation | null = null;

  public blend = 0;
  private blendVel = 0;

  private lookYaw = 0;
  private lookPitch = 0;
  private yawVel = 0;
  private pitchVel = 0;
  private isDragging = false;

  private bankRoll = 0;
  private bankRollVel = 0;
  private pitchLag = 0;
  private pitchLagVel = 0;

  private autoExposure = 0.26;
  private warmupElapsed = 0;

  // Scratch vectors (zero GC allocations)
  private readonly basePos = new THREE.Vector3();
  private readonly baseLook = new THREE.Vector3();
  private readonly baseDir = new THREE.Vector3();
  private readonly lookDir = new THREE.Vector3();
  private readonly crossTurn = new THREE.Vector3();
  private readonly camRight = new THREE.Vector3();
  private readonly camForward = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly euler = new THREE.Euler(0, 0, 0, "YXZ");
  private readonly vantageTarget = new THREE.Vector3();

  public readonly output: GimbalPoseOutput = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
    fov: 38,
    rollAngle: 0,
    exposureGain: 1.0,
    motionOptics: 0,
    blend: 0,
    azimuthDeg: 0,
    compassLabel: "N",
    pitchDeg: 0,
  };

  public setVantage(
    station: VantageStation | null,
    reducedMotion: boolean,
  ): void {
    if (station) {
      this.activeVantage = station;
      this.lastVantageRef = station;
    } else {
      this.activeVantage = null;
    }
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.yawVel = 0;
    this.pitchVel = 0;
    this.isDragging = false;

    if (reducedMotion) {
      this.blend = station ? 1 : 0;
      this.blendVel = 0;
    }
  }

  public isSettling(): boolean {
    const targetBlend = this.activeVantage ? 1 : 0;
    return (
      Math.abs(targetBlend - this.blend) > 0.001 ||
      Math.abs(this.blendVel) > 0.002 ||
      Math.abs(this.yawVel) > 0.002 ||
      Math.abs(this.pitchVel) > 0.002 ||
      this.warmupElapsed < 0.72
    );
  }

  public onLookDragDelta(
    dxPx: number,
    dyPx: number,
    viewportW: number,
    viewportH: number,
  ): void {
    this.isDragging = true;
    const scaleX = 2.6 / Math.max(320, viewportW);
    const scaleY = 1.65 / Math.max(320, viewportH);

    // Progressive rubber-band boundary friction past |yaw| > 2.1 and |pitch| > 0.58
    let rawDx = -dxPx * scaleX;
    const yawAbs = Math.abs(this.lookYaw);
    if (yawAbs > 2.1 && Math.sign(rawDx) === Math.sign(this.lookYaw)) {
      const over = Math.min(1, (yawAbs - 2.1) / 0.75);
      rawDx *= Math.max(0.12, 1 - over * 0.88);
    }

    let rawDy = -dyPx * scaleY;
    const pitchAbs = Math.abs(this.lookPitch);
    if (pitchAbs > 0.58 && Math.sign(rawDy) === Math.sign(this.lookPitch)) {
      const over = Math.min(1, (pitchAbs - 0.58) / 0.3);
      rawDy *= Math.max(0.12, 1 - over * 0.88);
    }

    this.lookYaw = Math.max(-2.85, Math.min(2.85, this.lookYaw + rawDx));
    this.lookPitch = Math.max(-0.88, Math.min(0.88, this.lookPitch + rawDy));

    // Track instantaneous angular velocity for release coasting
    this.yawVel = rawDx * 36;
    this.pitchVel = rawDy * 36;
  }

  public onLookDragEnd(): void {
    this.isDragging = false;
  }

  public computePose(
    dt: number,
    splinePos: THREE.Vector3,
    splineTarget: THREE.Vector3,
    splineTanPrev: THREE.Vector3,
    splineTanNext: THREE.Vector3,
    splineFov: number,
    progressVel: number,
    pointerX: number,
    pointerY: number,
    elapsed: number,
    reducedMotion: boolean,
  ): GimbalPoseOutput {
    const safeDt = Math.min(Math.max(dt, 0), 0.05);
    this.warmupElapsed += reducedMotion ? 1.0 : safeDt;

    // 1. Critically-damped spring blending spline (0) <-> 1st-person Vantage POV (1)
    const targetBlend = this.activeVantage ? 1 : 0;
    if (reducedMotion || safeDt <= 1e-5) {
      this.blend = targetBlend;
      this.blendVel = 0;
    } else {
      const stiffness = 26;
      const damping = 9.8;
      const acc = stiffness * (targetBlend - this.blend) - damping * this.blendVel;
      this.blendVel += acc * safeDt;
      this.blend = Math.max(0, Math.min(1, this.blend + this.blendVel * safeDt));
      if (
        Math.abs(targetBlend - this.blend) < 0.0005 &&
        Math.abs(this.blendVel) < 0.001
      ) {
        this.blend = targetBlend;
        this.blendVel = 0;
      }
    }

    // 2. Drag-to-look coasting & rubber-band over-travel spring return
    if (!this.isDragging && safeDt > 1e-5) {
      const coast = Math.exp(-5.5 * safeDt);
      this.lookYaw += this.yawVel * safeDt;
      this.lookPitch += this.pitchVel * safeDt;
      this.yawVel *= coast;
      this.pitchVel *= coast;

      // Soft return back into comfortable zone if released inside rubber-band range
      if (this.lookYaw > 2.1) {
        this.lookYaw += (2.1 - this.lookYaw) * (1 - Math.exp(-8 * safeDt));
      } else if (this.lookYaw < -2.1) {
        this.lookYaw += (-2.1 - this.lookYaw) * (1 - Math.exp(-8 * safeDt));
      }
      if (this.lookPitch > 0.58) {
        this.lookPitch += (0.58 - this.lookPitch) * (1 - Math.exp(-8 * safeDt));
      } else if (this.lookPitch < -0.58) {
        this.lookPitch += (-0.58 - this.lookPitch) * (1 - Math.exp(-8 * safeDt));
      }
    }

    // 3. Spline-turn centripetal bank roll (±2.8°) & vertical pitch inertia lag
    this.crossTurn.crossVectors(splineTanPrev, splineTanNext);
    const turnRate = this.crossTurn.y * progressVel * 18.0;
    const targetBank = reducedMotion
      ? 0
      : Math.max(-0.049, Math.min(0.049, turnRate)) * (1 - this.blend);
    const targetPitchLag = reducedMotion
      ? 0
      : Math.max(-0.85, Math.min(0.85, progressVel * 2.1)) * (1 - this.blend);

    if (reducedMotion || safeDt <= 1e-5) {
      this.bankRoll = 0;
      this.bankRollVel = 0;
      this.pitchLag = 0;
      this.pitchLagVel = 0;
    } else {
      const rbAcc = 32 * (targetBank - this.bankRoll) - 8.5 * this.bankRollVel;
      this.bankRollVel += rbAcc * safeDt;
      this.bankRoll += this.bankRollVel * safeDt;

      const plAcc = 28 * (targetPitchLag - this.pitchLag) - 8.0 * this.pitchLagVel;
      this.pitchLagVel += plAcc * safeDt;
      this.pitchLag += this.pitchLagVel * safeDt;
    }

    // Apply pointer parallax & subtle drone micro-breathing to spline pose
    this.output.position.copy(splinePos);
    this.output.target.copy(splineTarget);
    this.output.target.y += this.pitchLag * (1 - this.blend);

    let microRoll = 0;
    if (!reducedMotion) {
      this.camForward.subVectors(this.output.target, this.output.position).normalize();
      this.camRight.crossVectors(this.camForward, this.worldUp).normalize();
      const splineFactor = 1 - this.blend;

      this.output.position.addScaledVector(this.camRight, pointerX * 1.45 * splineFactor);
      this.output.position.y += -pointerY * 0.72 * splineFactor;

      const sway =
        (Math.sin(elapsed * 0.37) * 0.11 + Math.sin(elapsed * 0.21 + 1.3) * 0.06) *
        splineFactor;
      const hover =
        (Math.sin(elapsed * 0.43 + 0.7) * 0.07 + Math.cos(elapsed * 0.19) * 0.04) *
        splineFactor;
      this.output.position.addScaledVector(this.camRight, sway);
      this.output.position.y += hover;

      const tYaw = Math.cos(elapsed * 0.27 + 0.4) * 0.055 * splineFactor;
      const tPitch = Math.sin(elapsed * 0.31 + 2.1) * 0.065 * splineFactor;
      this.output.target.addScaledVector(this.camRight, tYaw);
      this.output.target.y += tPitch;

      microRoll =
        (Math.sin(elapsed * 0.29 + 1.1) * 0.0032 +
          Math.cos(elapsed * 0.17) * 0.0014) *
        splineFactor;
    }

    let finalFov = splineFov;

    // 4. Blend smoothly toward active 1st-person Vantage station
    const refStation = this.activeVantage ?? this.lastVantageRef;
    if (refStation && this.blend > 0.001) {
      this.basePos.set(...refStation.position);
      this.baseLook.set(...refStation.lookAt);
      this.baseDir.subVectors(this.baseLook, this.basePos).normalize();

      // Convert base look vector to yaw/pitch then add user drag offsets
      const baseYaw = Math.atan2(this.baseDir.x, this.baseDir.z);
      const basePitch = Math.asin(Math.max(-0.95, Math.min(0.95, this.baseDir.y)));
      const totalYaw = baseYaw + this.lookYaw;
      const totalPitch = Math.max(-1.15, Math.min(1.15, basePitch + this.lookPitch));

      this.lookDir.set(
        Math.sin(totalYaw) * Math.cos(totalPitch),
        Math.sin(totalPitch),
        Math.cos(totalYaw) * Math.cos(totalPitch),
      );
      this.vantageTarget.copy(this.basePos).addScaledVector(this.lookDir, 12);

      // Subtle living breath sway when standing inside a 1st-person vantage
      if (!reducedMotion) {
        this.basePos.y += Math.sin(elapsed * 1.15) * 0.025;
      }

      this.output.position.lerp(this.basePos, this.blend);
      this.output.target.lerp(this.vantageTarget, this.blend);
      finalFov = splineFov + (refStation.fov - splineFov) * this.blend;
    }

    // 5. Physical asymmetric auto-exposure adaptation (tunnel iris bloom + initial warmup)
    const targetExp =
      refStation?.enclosedExposureBoost && this.blend > 0.35
        ? 1.0 + (refStation.enclosedExposureBoost - 1.0) * this.blend
        : 1.0;

    if (reducedMotion || safeDt <= 1e-5) {
      this.autoExposure = targetExp;
    } else {
      // Smooth opening iris during first 0.65s after mount
      const tau =
        targetExp > this.autoExposure ? 0.65 : 0.38;
      const expFactor = 1 - Math.exp(-safeDt / tau);
      this.autoExposure += (targetExp - this.autoExposure) * expFactor;
    }

    // 6. Compute compass heading from current view forward vector
    this.euler.set(0, 0, 0);
    this.camForward.subVectors(this.output.target, this.output.position).normalize();
    const rawAz =
      ((Math.atan2(this.camForward.x, -this.camForward.z) * 180) / Math.PI + 360) %
      360;
    const azDeg = Math.round(rawAz) % 360;
    const compassIdx = Math.round(azDeg / 45) % 8;
    const pitchDeg = Math.round(
      (Math.asin(Math.max(-1, Math.min(1, this.camForward.y))) * 180) / Math.PI,
    );

    // 7. Velocity-coupled peripheral cinema motion optics
    const motionRaw =
      Math.abs(progressVel) * 0.55 + Math.abs(this.blendVel) * 0.42;
    const motionOptics = reducedMotion ? 0 : Math.min(1, motionRaw);

    this.output.fov = finalFov;
    this.output.rollAngle = this.bankRoll + microRoll;
    this.output.exposureGain = this.autoExposure;
    this.output.motionOptics = motionOptics;
    this.output.blend = this.blend;
    this.output.azimuthDeg = azDeg;
    this.output.compassLabel = COMPASS_LABELS[compassIdx];
    this.output.pitchDeg = pitchDeg;

    return this.output;
  }
}

// ---------------------------------------------------------------------------
// 3. Zero-Allocation 3D Pin Projector for HUD Overlay
// ---------------------------------------------------------------------------

export class VantagePinProjector {
  private readonly ndcVec = new THREE.Vector3();
  private readonly pins: ProjectedVantagePin[];

  public readonly hudFrame: VantageHudFrame;

  constructor() {
    this.pins = VANTAGE_STATIONS.map((s) => ({
      id: s.id,
      x: 0,
      y: 0,
      visible: false,
    }));
    this.hudFrame = {
      activeId: null,
      blend: 0,
      azimuthDeg: 0,
      compassLabel: "N",
      pitchDeg: 0,
      pins: this.pins,
    };
  }

  public projectAll(
    camera: THREE.PerspectiveCamera,
    viewportW: number,
    viewportH: number,
    rig: CameraGimbalRig,
  ): VantageHudFrame {
    const out = rig.output;
    this.hudFrame.activeId = rig.activeVantage?.id ?? null;
    this.hudFrame.blend = out.blend;
    this.hudFrame.azimuthDeg = out.azimuthDeg;
    this.hudFrame.compassLabel = out.compassLabel;
    this.hudFrame.pitchDeg = out.pitchDeg;

    const halfW = viewportW * 0.5;
    const halfH = viewportH * 0.5;

    for (let i = 0; i < VANTAGE_STATIONS.length; i++) {
      const st = VANTAGE_STATIONS[i];
      const pin = this.pins[i];
      this.ndcVec.set(st.pinWorldPos[0], st.pinWorldPos[1], st.pinWorldPos[2]);
      this.ndcVec.project(camera);

      const inFront = this.ndcVec.z > -1 && this.ndcVec.z < 1;
      const sx = (this.ndcVec.x + 1) * halfW;
      const sy = (-this.ndcVec.y + 1) * halfH;
      const inBounds =
        sx > 24 && sx < viewportW - 24 && sy > 72 && sy < viewportH - 64;

      pin.x = sx;
      pin.y = sy;
      pin.visible = inFront && inBounds;
    }

    return this.hudFrame;
  }
}

import * as THREE from 'three';
import type { CarSpec, InputState } from './types';
import type { CircuitBuildResult, TrackProjection, TrackSample } from './track';

export interface VehicleState {
  id: string;
  spec: CarSpec;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  forwardSpeed: number;
  lateralSpeed: number;
  steerAngle: number;
  wheelSpinAngle: number;
  pitch: number;
  roll: number;
  rpm: number;
  gear: number; // 0 = R, 1..6 = forward
  nitro: number; // 0..100
  nitroActive: boolean;
  braking: boolean;
  slipIntensity: number; // 0..1
  surface: 'asphalt' | 'curb' | 'offtrack';

  // Race progress
  trackIndex: number;
  trackT: number;
  lastPassedQuarter: number; // Anti-cheat sector 0..3
  lap: number;
  totalProgress: number; // lap + trackT
  finished: boolean;
  finishTimeMs: number;

  // AI parameters
  aiLaneOffset: number;
  aiTargetLaneOffset: number;
  aiSkill: number;
  aiLaneTimer: number;
}

const GEAR_MAX_SPEEDS = [0, 17, 29, 43, 58, 74, 96]; // m/s approx upshift points
const _proj: TrackProjection = {
  t: 0,
  index: 0,
  lateralOffset: 0,
  closestX: 0,
  closestZ: 0,
  tx: 0,
  tz: -1,
  rx: 1,
  rz: 0,
  curvature: 0,
  surface: 'asphalt',
};
const _sampleAhead: TrackSample = {
  t: 0,
  x: 0,
  z: 0,
  tx: 0,
  tz: -1,
  rx: 1,
  rz: 0,
  curvature: 0,
  hasCurbLeft: false,
  hasCurbRight: false,
};

export function createVehicleState(
  id: string,
  spec: CarSpec,
  isPlayer: boolean,
  gridSlot: number,
  circuit: CircuitBuildResult,
): VehicleState {
  // Place cars in staggered 2-by-2 F1/GT starting grid behind start line (t slightly < 1)
  const row = Math.floor(gridSlot / 2);
  const col = gridSlot % 2 === 0 ? -1 : 1;
  const startT = (1 - (0.008 + row * 0.0055) + 1) % 1;
  const s: TrackSample = {
    t: 0,
    x: 0,
    z: 0,
    tx: 0,
    tz: -1,
    rx: 1,
    rz: 0,
    curvature: 0,
    hasCurbLeft: false,
    hasCurbRight: false,
  };
  circuit.sampleAtT(startT, s);

  const lateral = col * 2.85;
  const x = s.x + s.rx * lateral;
  const z = s.z + s.rz * lateral;
  const yaw = Math.atan2(-s.tx, -s.tz);

  circuit.projectPoint(x, z, -1, _proj);

  return {
    id,
    spec,
    isPlayer,
    x,
    y: 0,
    z,
    yaw,
    vx: 0,
    vz: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    steerAngle: 0,
    wheelSpinAngle: 0,
    pitch: 0,
    roll: 0,
    rpm: 1100,
    gear: 1,
    nitro: 100,
    nitroActive: false,
    braking: false,
    slipIntensity: 0,
    surface: 'asphalt',
    trackIndex: _proj.index,
    trackT: _proj.t,
    lastPassedQuarter: 3, // Starting just before t=0
    lap: 0, // Crosses start line into Lap 1 immediately
    totalProgress: _proj.t - 1,
    finished: false,
    finishTimeMs: 0,
    aiLaneOffset: lateral,
    aiTargetLaneOffset: lateral * 0.75,
    aiSkill: 0.87 + (gridSlot % 4) * 0.042,
    aiLaneTimer: 1.5 + gridSlot * 0.7,
  };
}

export interface StepVehicleResult {
  wallHitStrength: number;
  wrongWay: boolean;
}

export function stepVehiclePhysics(
  v: VehicleState,
  input: InputState,
  dt: number,
  circuit: CircuitBuildResult,
  wetness: number,
  canDrive: boolean,
  totalLaps: number,
  raceTimeMs: number,
): StepVehicleResult {
  // Project onto circuit
  circuit.projectPoint(v.x, v.z, v.trackIndex, _proj);
  v.trackIndex = _proj.index;
  v.surface = _proj.surface;

  const fwdX = -Math.sin(v.yaw);
  const fwdZ = -Math.cos(v.yaw);
  const rightX = Math.cos(v.yaw);
  const rightZ = -Math.sin(v.yaw);

  // Decompose current velocity into car local frame
  let fwdVel = v.vx * fwdX + v.vz * fwdZ;
  let latVel = v.vx * rightX + v.vz * rightZ;

  // Rain & surface grip modifiers
  const rainGrip = 1 - wetness * 0.38; // Wet road reduces grip up to 38%!
  const surfaceGrip =
    v.surface === 'offtrack' ? 0.54 : v.surface === 'curb' ? 0.88 : 1.0;
  const handbrakeMult = input.handbrake ? 0.36 : 1.0;
  const effectiveGrip =
    v.spec.gripFactor * rainGrip * surfaceGrip * handbrakeMult;

  // Steering input (speed-sensitive for stability at 280+ km/h)
  const steerTarget =
    (input.left ? 1 : 0) - (input.right ? 1 : 0);
  const speedNorm = Math.min(1, Math.abs(fwdVel) / 65);
  const maxSteerAngle = THREE.MathUtils.lerp(0.52, 0.24, speedNorm);
  const steerRate = steerTarget !== 0 ? 7.5 : 11.0;
  v.steerAngle = THREE.MathUtils.damp(
    v.steerAngle,
    steerTarget * maxSteerAngle,
    steerRate,
    dt,
  );

  // Nitrous oxide boost
  const wantsNitro = canDrive && input.nitro && v.nitro > 1.5 && fwdVel > 4;
  if (wantsNitro) {
    v.nitroActive = true;
    v.nitro = Math.max(0, v.nitro - 28 * dt);
  } else {
    v.nitroActive = false;
    // Slowly recharge nitro during clean high-speed driving or drifting
    const rechargeRate = Math.abs(fwdVel) > 25 ? 4.8 : 2.0;
    v.nitro = Math.min(100, v.nitro + rechargeRate * dt);
  }

  // Acceleration, braking, reverse
  let longAccel = 0;
  v.braking = false;

  if (!canDrive) {
    // Allow revving engine on grid before GO
    const targetRpm = input.throttle ? 6400 : 1150;
    v.rpm = THREE.MathUtils.damp(v.rpm, targetRpm, 9, dt);
    fwdVel *= Math.exp(-5 * dt);
    latVel *= Math.exp(-8 * dt);
  } else {
    const tractionFactor =
      (v.surface === 'offtrack' ? 0.72 : 1.0) * (1 - wetness * 0.22);

    if (input.throttle) {
      if (fwdVel < -1.5) {
        // Braking from reverse
        longAccel = 36 * tractionFactor;
        v.braking = true;
      } else {
        // Forward torque curve
        const speedRatio = Math.max(0, fwdVel / v.spec.maxSpeedMs);
        const torqueCurve = Math.max(0.28, 1.15 - speedRatio * 0.72);
        longAccel = v.spec.engineForce * torqueCurve * tractionFactor;
        if (v.nitroActive) {
          longAccel += 17.5;
        }
      }
    }

    if (input.brake) {
      if (fwdVel > 1.2) {
        // Real brake force reduced on wet road!
        longAccel = -42 * tractionFactor;
        v.braking = true;
      } else {
        // Reverse gear
        longAccel = -15.5 * tractionFactor;
      }
    }

    if (input.handbrake && Math.abs(fwdVel) > 4) {
      longAccel -= Math.sign(fwdVel) * 14 * tractionFactor;
      v.braking = true;
    }

    // Aerodynamic drag + rolling resistance + offtrack gravel drag
    const aeroDrag = 0.0031 * fwdVel * Math.abs(fwdVel);
    const rollingDrag = 0.48 * fwdVel;
    const offtrackDrag = v.surface === 'offtrack' ? 2.6 * fwdVel : 0;
    longAccel -= aeroDrag + rollingDrag + offtrackDrag;

    fwdVel += longAccel * dt;

    // Max speed clamp (higher with Nitro)
    const maxSpd = v.spec.maxSpeedMs * (v.nitroActive ? 1.16 : 1.0);
    fwdVel = THREE.MathUtils.clamp(fwdVel, -24, maxSpd);

    // Turning angular velocity (bicycle-style yaw rate proportional to speed & steer)
    const speedForTurn = Math.min(Math.abs(fwdVel), 30) / 14;
    const dirSign = fwdVel >= -0.2 ? 1 : -1;
    // Slight slip understeer/oversteer modulation in rain
    const yawAuthority =
      v.steerAngle * 3.15 * speedForTurn * dirSign * (0.75 + 0.25 * effectiveGrip);
    v.yaw += yawAuthority * dt;

    // Lateral grip damping (smaller grip -> more drift slide!)
    const lateralDamping = 10.8 * effectiveGrip;
    latVel *= Math.exp(-lateralDamping * dt);
  }

  // Reconstruct world velocity using updated yaw
  const newFwdX = -Math.sin(v.yaw);
  const newFwdZ = -Math.cos(v.yaw);
  const newRightX = Math.cos(v.yaw);
  const newRightZ = -Math.sin(v.yaw);

  v.vx = newFwdX * fwdVel + newRightX * latVel;
  v.vz = newFwdZ * fwdVel + newRightZ * latVel;
  v.forwardSpeed = fwdVel;
  v.lateralSpeed = latVel;

  // Integrate position
  v.x += v.vx * dt;
  v.z += v.vz * dt;

  // Wheel rotation
  v.wheelSpinAngle += (fwdVel / 0.36) * dt;

  // Slip intensity for tire smoke/spray & audio
  const absLat = Math.abs(latVel);
  const rawSlip =
    Math.abs(fwdVel) > 6
      ? THREE.MathUtils.clamp((absLat - 2.4) / 9.5, 0, 1)
      : 0;
  v.slipIntensity = THREE.MathUtils.damp(v.slipIntensity, rawSlip, 12, dt);

  // Suspension kinematics (pitch, roll, curb rumble bounce)
  const targetPitch = THREE.MathUtils.clamp(-longAccel * 0.0022, -0.055, 0.055);
  const targetRoll = THREE.MathUtils.clamp(
    (latVel * 0.012 + v.steerAngle * fwdVel * 0.0032),
    -0.075,
    0.075,
  );
  v.pitch = THREE.MathUtils.damp(v.pitch, targetPitch, 10, dt);
  v.roll = THREE.MathUtils.damp(v.roll, targetRoll, 10, dt);

  const curbBounce =
    v.surface === 'curb' && Math.abs(fwdVel) > 6
      ? Math.sin(v.wheelSpinAngle * 1.4) * 0.025
      : v.surface === 'offtrack' && Math.abs(fwdVel) > 6
        ? Math.sin(v.wheelSpinAngle * 0.9) * 0.035
        : 0;
  v.y = curbBounce;

  // Realistic 6-speed gearbox & RPM calculation
  if (canDrive) {
    if (fwdVel < -1.0) {
      v.gear = 0; // Reverse
      v.rpm = THREE.MathUtils.clamp(
        1400 + Math.abs(fwdVel) * 260,
        1100,
        7200,
      );
    } else {
      let g = 1;
      for (let i = 1; i <= 6; i++) {
        if (fwdVel > GEAR_MAX_SPEEDS[i] * 0.92 && i < 6) {
          g = i + 1;
        }
      }
      v.gear = g;
      const gMin = g === 1 ? 0 : GEAR_MAX_SPEEDS[g - 1] * 0.56;
      const gMax = GEAR_MAX_SPEEDS[g];
      const gearProgress = THREE.MathUtils.clamp(
        (fwdVel - gMin) / Math.max(1, gMax - gMin),
        0,
        1,
      );
      const targetRpm = 1250 + gearProgress * 6950 + (v.nitroActive ? 450 : 0);
      v.rpm = THREE.MathUtils.damp(v.rpm, Math.min(8450, targetRpm), 14, dt);
    }
  }

  // Barrier collision containment (re-project after integration)
  circuit.projectPoint(v.x, v.z, v.trackIndex, _proj);
  v.trackIndex = _proj.index;

  let wallHitStrength = 0;
  const maxLat = circuit.barrierHalfWidth - 1.15;
  if (Math.abs(_proj.lateralOffset) > maxLat) {
    const sign = Math.sign(_proj.lateralOffset);
    v.x = _proj.closestX + _proj.rx * sign * maxLat;
    v.z = _proj.closestZ + _proj.rz * sign * maxLat;

    // Velocity component into wall normal
    const normalX = _proj.rx * sign;
    const normalZ = _proj.rz * sign;
    const intoWall = v.vx * normalX + v.vz * normalZ;
    if (intoWall > 0) {
      wallHitStrength = Math.min(1, intoWall / 24);
      // Glancing bounce + friction
      v.vx -= normalX * intoWall * 1.38;
      v.vz -= normalZ * intoWall * 1.38;
      v.vx *= 0.84;
      v.vz *= 0.84;
    }
  }

  // Lap & Checkpoint tracking (anti-cheat quarters: 0, 1, 2, 3)
  const newT = _proj.t;
  const quarter = Math.min(3, Math.floor(newT * 4));
  if (quarter === (v.lastPassedQuarter + 1) % 4) {
    if (quarter === 0 && v.lastPassedQuarter === 3) {
      v.lap += 1;
      if (v.lap > totalLaps && !v.finished) {
        v.finished = true;
        v.finishTimeMs = raceTimeMs;
      }
    }
    v.lastPassedQuarter = quarter;
  }
  v.trackT = newT;
  // Smooth totalProgress accounting for lap wrap around t=0
  const adjustedT =
    v.lap === 0 && newT > 0.75 ? newT - 1 : newT;
  v.totalProgress = Math.max(0, v.lap - 1) + adjustedT;
  if (v.lap === 0) {
    v.totalProgress = newT - 1;
  }

  // Wrong-way check
  const dotForward = newFwdX * _proj.tx + newFwdZ * _proj.tz;
  const wrongWay = canDrive && fwdVel > 4.5 && dotForward < -0.35;

  return { wallHitStrength, wrongWay };
}

export function computeAiInput(
  ai: VehicleState,
  circuit: CircuitBuildResult,
  wetness: number,
  dt: number,
): InputState {
  ai.aiLaneTimer -= dt;
  if (ai.aiLaneTimer <= 0) {
    ai.aiLaneTimer = 2.2 + Math.random() * 2.5;
    ai.aiTargetLaneOffset = (Math.random() - 0.5) * (circuit.roadHalfWidth * 1.15);
  }
  ai.aiLaneOffset = THREE.MathUtils.damp(
    ai.aiLaneOffset,
    ai.aiTargetLaneOffset,
    1.8,
    dt,
  );

  // Look ahead along the circuit for steering target
  const lookAheadDist = THREE.MathUtils.clamp(
    18 + ai.forwardSpeed * 0.55,
    18,
    54,
  );
  const lookT = (ai.trackT + lookAheadDist / circuit.totalLength) % 1;
  circuit.sampleAtT(lookT, _sampleAhead);

  const targetX = _sampleAhead.x + _sampleAhead.rx * ai.aiLaneOffset;
  const targetZ = _sampleAhead.z + _sampleAhead.rz * ai.aiLaneOffset;

  const dx = targetX - ai.x;
  const dz = targetZ - ai.z;
  const desiredYaw = Math.atan2(-dx, -dz);

  let yawErr = desiredYaw - ai.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;

  // Check corner curvature further ahead for realistic braking
  const brakeLookT = (ai.trackT + 55 / circuit.totalLength) % 1;
  circuit.sampleAtT(brakeLookT, _sampleAhead);
  const curveSeverity = Math.max(
    Math.abs(_sampleAhead.curvature),
    Math.abs(_proj.curvature),
  );

  const rainFactor = 1 - wetness * 0.24;
  const targetCornerSpeed =
    curveSeverity > 0.008
      ? Math.max(24, (0.36 / curveSeverity) * ai.aiSkill * rainFactor)
      : ai.spec.maxSpeedMs * ai.aiSkill * rainFactor;

  const needBrake = ai.forwardSpeed > targetCornerSpeed + 5;
  const needThrottle = ai.forwardSpeed < targetCornerSpeed;

  return {
    throttle: needThrottle && !needBrake,
    brake: needBrake,
    left: yawErr > 0.045,
    right: yawErr < -0.045,
    nitro: curveSeverity < 0.003 && ai.forwardSpeed > 45 && ai.nitro > 60 && Math.random() < 0.03,
    handbrake: false,
  };
}

export function resolveCarCollisions(
  vehicles: VehicleState[],
): Array<{ x: number; z: number; strength: number }> {
  const hits: Array<{ x: number; z: number; strength: number }> = [];
  const minSepX = 2.05;
  const minSepZ = 4.2;
  const radius = 2.15;

  for (let i = 0; i < vehicles.length; i++) {
    for (let j = i + 1; j < vehicles.length; j++) {
      const a = vehicles[i];
      const b = vehicles[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const distSq = dx * dx + dz * dz;
      const minDist = radius * 1.45; // ~3.1m sphere check for oval car body
      if (distSq < minDist * minDist && distSq > 0.0001) {
        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const nz = dz / dist;
        const overlap = minDist - dist;

        // Separate cars
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        b.x += nx * overlap * 0.5;
        b.z += nz * overlap * 0.5;

        // Relative velocity along collision normal
        const rvx = b.vx - a.vx;
        const rvz = b.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;

        if (velAlongNormal < 0) {
          const restitution = 0.45;
          const jImpulse = -(1 + restitution) * velAlongNormal * 0.5;
          a.vx -= jImpulse * nx;
          a.vz -= jImpulse * nz;
          b.vx += jImpulse * nx;
          b.vz += jImpulse * nz;

          const strength = Math.min(1, Math.abs(velAlongNormal) / 18);
          if (strength > 0.12 && (a.isPlayer || b.isPlayer)) {
            hits.push({
              x: (a.x + b.x) * 0.5,
              z: (a.z + b.z) * 0.5,
              strength,
            });
          }
        }
      }
    }
  }
  void minSepX;
  void minSepZ;
  return hits;
}

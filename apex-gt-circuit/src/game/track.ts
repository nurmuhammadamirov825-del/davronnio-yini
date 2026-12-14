import * as THREE from 'three';
import type { ProceduralTextureSet } from './textures';

export interface TrackSample {
  t: number;
  x: number;
  z: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  curvature: number;
  hasCurbLeft: boolean;
  hasCurbRight: boolean;
}

export interface TrackProjection {
  t: number;
  index: number;
  lateralOffset: number;
  closestX: number;
  closestZ: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  curvature: number;
  surface: 'asphalt' | 'curb' | 'offtrack';
}

export interface CircuitBuildResult {
  group: THREE.Group;
  samples: TrackSample[];
  totalLength: number;
  roadHalfWidth: number;
  barrierHalfWidth: number;
  roadMaterial: THREE.MeshPhysicalMaterial;
  gantryLights: THREE.MeshStandardMaterial[];
  floodLightMats: THREE.MeshStandardMaterial[];
  minimapPath: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  projectPoint: (x: number, z: number, hintIndex: number, out: TrackProjection) => void;
  sampleAtT: (t: number, out: TrackSample) => void;
  setEnvironmentState: (wetness: number, nightFactor: number) => void;
  setStartLights: (stage: 'off' | 'red1' | 'red2' | 'red3' | 'green') => void;
  dispose: () => void;
}

const CONTROL_POINTS = [
  new THREE.Vector3(0, 0, 120),
  new THREE.Vector3(0, 0, -140),
  new THREE.Vector3(38, 0, -255),
  new THREE.Vector3(165, 0, -280),
  new THREE.Vector3(270, 0, -195),
  new THREE.Vector3(225, 0, -75),
  new THREE.Vector3(320, 0, 35),
  new THREE.Vector3(350, 0, 175),
  new THREE.Vector3(220, 0, 270),
  new THREE.Vector3(85, 0, 210),
  new THREE.Vector3(-45, 0, 285),
  new THREE.Vector3(-125, 0, 215),
  new THREE.Vector3(-32, 0, 165),
];

export function buildCircuit(
  textures: ProceduralTextureSet,
  isSoftwareGl: boolean,
): CircuitBuildResult {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const roadHalfWidth = 8.2;
  const curbWidth = 1.35;
  const barrierHalfWidth = 13.0;

  const curve = new THREE.CatmullRomCurve3(CONTROL_POINTS, true, 'catmullrom', 0.45);
  const totalLength = curve.getLength();
  const SAMPLE_COUNT = 1200;

  const rawPoints = curve.getSpacedPoints(SAMPLE_COUNT);
  const samples: TrackSample[] = [];

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const pPrev = rawPoints[(i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT];
    const pCurr = rawPoints[i];
    const pNext = rawPoints[(i + 1) % SAMPLE_COUNT];

    const dx = pNext.x - pPrev.x;
    const dz = pNext.z - pPrev.z;
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    const rx = -tz;
    const rz = tx;

    const v1x = pCurr.x - pPrev.x;
    const v1z = pCurr.z - pPrev.z;
    const v2x = pNext.x - pCurr.x;
    const v2z = pNext.z - pCurr.z;
    const cross = v1x * v2z - v1z * v2x;
    const d1 = Math.hypot(v1x, v1z) || 1;
    const d2 = Math.hypot(v2x, v2z) || 1;
    const curvature = cross / (d1 * d2 * 0.5 * (d1 + d2));

    samples.push({
      t: i / SAMPLE_COUNT,
      x: pCurr.x,
      z: pCurr.z,
      tx,
      tz,
      rx,
      rz,
      curvature,
      hasCurbLeft: curvature < -0.0045,
      hasCurbRight: curvature > 0.0045,
    });
  }

  for (let pass = 0; pass < 2; pass++) {
    const prevL = samples.map((s) => s.hasCurbLeft);
    const prevR = samples.map((s) => s.hasCurbRight);
    for (let i = 0; i < SAMPLE_COUNT; i++) {
      const p = (i - 1 + SAMPLE_COUNT) % SAMPLE_COUNT;
      const n = (i + 1) % SAMPLE_COUNT;
      samples[i].hasCurbLeft = prevL[i] || (prevL[p] && prevL[n]);
      samples[i].hasCurbRight = prevR[i] || (prevR[p] && prevR[n]);
    }
  }

  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const s of samples) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.z < minZ) minZ = s.z;
    if (s.z > maxZ) maxZ = s.z;
  }
  const pad = 35;
  minX -= pad;
  maxX += pad;
  minZ -= pad;
  maxZ += pad;

  const spanX = maxX - minX;
  const spanZ = maxZ - minZ;
  const minimapPts: string[] = [];
  for (let i = 0; i < SAMPLE_COUNT; i += 10) {
    const s = samples[i];
    const mx = ((s.x - minX) / spanX) * 100;
    const mz = ((s.z - minZ) / spanZ) * 100;
    minimapPts.push(`${i === 0 ? 'M' : 'L'}${mx.toFixed(1)},${mz.toFixed(1)}`);
  }
  minimapPts.push('Z');
  const minimapPath = minimapPts.join(' ');

  // 1. Textured Turf Ground & Rolling Perimeter Hills
  const groundGeo = new THREE.PlaneGeometry(2400, 2400, 48, 48);
  groundGeo.rotateX(-Math.PI / 2);
  const gPos = groundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const gx = gPos.getX(i);
    const gz = gPos.getZ(i);
    const distFromTrackCenter = Math.hypot(gx - 110, gz - 0);
    if (distFromTrackCenter > 430) {
      const hillFactor = Math.min(1, (distFromTrackCenter - 430) / 360);
      const h =
        (Math.sin(gx * 0.012) * Math.cos(gz * 0.011) * 20 +
          Math.sin(gx * 0.025 + gz * 0.02) * 9 +
          18) *
        hillFactor;
      gPos.setY(i, Math.max(-1.0, h));
    } else {
      gPos.setY(i, -0.04);
    }
  }
  groundGeo.computeVertexNormals();
  geometries.push(groundGeo);

  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.terrainGrassMap,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
  });
  materials.push(groundMat);

  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.receiveShadow = true;
  group.add(groundMesh);

  // Runoff Shoulder Ribbon (subtle gravel/turf transition under guardrails)
  const runoffVerts: number[] = [];
  const runoffIndices: number[] = [];
  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const lx = s.x - s.rx * (barrierHalfWidth + 0.5);
    const lz = s.z - s.rz * (barrierHalfWidth + 0.5);
    const rx = s.x + s.rx * (barrierHalfWidth + 0.5);
    const rz = s.z + s.rz * (barrierHalfWidth + 0.5);
    runoffVerts.push(lx, 0.0, lz, rx, 0.0, rz);
    if (i < SAMPLE_COUNT) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      runoffIndices.push(a, c, b, b, c, d);
    }
  }
  const runoffGeo = new THREE.BufferGeometry();
  runoffGeo.setAttribute('position', new THREE.Float32BufferAttribute(runoffVerts, 3));
  runoffGeo.setIndex(runoffIndices);
  runoffGeo.computeVertexNormals();
  geometries.push(runoffGeo);

  const runoffMat = new THREE.MeshStandardMaterial({
    color: 0x5c5346,
    roughness: 0.96,
    metalness: 0.0,
  });
  materials.push(runoffMat);
  const runoffMesh = new THREE.Mesh(runoffGeo, runoffMat);
  runoffMesh.receiveShadow = true;
  group.add(runoffMesh);

  // 2. Asphalt Road Ribbon Mesh
  const roadVerts: number[] = [];
  const roadUvs: number[] = [];
  const roadIndices: number[] = [];
  const segLen = totalLength / SAMPLE_COUNT;

  for (let i = 0; i <= SAMPLE_COUNT; i++) {
    const s = samples[i % SAMPLE_COUNT];
    const lx = s.x - s.rx * roadHalfWidth;
    const lz = s.z - s.rz * roadHalfWidth;
    const rx = s.x + s.rx * roadHalfWidth;
    const rz = s.z + s.rz * roadHalfWidth;

    roadVerts.push(lx, 0.025, lz, rx, 0.025, rz);
    const vCoord = (i * segLen) / 14;
    roadUvs.push(0, vCoord, 1, vCoord);

    if (i < SAMPLE_COUNT) {
      const a = i * 2;
      const b = i * 2 + 1;
      const c = (i + 1) * 2;
      const d = (i + 1) * 2 + 1;
      roadIndices.push(a, c, b, b, c, d);
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
  roadGeo.setIndex(roadIndices);
  roadGeo.computeVertexNormals();
  geometries.push(roadGeo);

  const roadMaterial = new THREE.MeshPhysicalMaterial({
    map: textures.asphaltMap,
    roughnessMap: textures.asphaltRoughnessMap,
    roughness: 0.82,
    metalness: 0.06,
    clearcoat: 0.0,
    clearcoatRoughness: 0.12,
    envMapIntensity: 0.9,
  });
  materials.push(roadMaterial);

  const roadMesh = new THREE.Mesh(roadGeo, roadMaterial);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  // 3. FIA Curbs / Rumble Strips on Corners
  const curbVerts: number[] = [];
  const curbUvs: number[] = [];
  const curbIndices: number[] = [];
  let curbQuadCount = 0;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % SAMPLE_COUNT];

    const addCurbSide = (side: -1 | 1) => {
      const innerDist = roadHalfWidth - 0.1;
      const outerDist = roadHalfWidth + curbWidth;
      const x0i = s0.x + s0.rx * side * innerDist;
      const z0i = s0.z + s0.rz * side * innerDist;
      const x0o = s0.x + s0.rx * side * outerDist;
      const z0o = s0.z + s0.rz * side * outerDist;

      const x1i = s1.x + s1.rx * side * innerDist;
      const z1i = s1.z + s1.rz * side * innerDist;
      const x1o = s1.x + s1.rx * side * outerDist;
      const z1o = s1.z + s1.rz * side * outerDist;

      const base = curbQuadCount * 4;
      if (side === 1) {
        curbVerts.push(x0i, 0.04, z0i, x0o, 0.065, z0o, x1i, 0.04, z1i, x1o, 0.065, z1o);
      } else {
        curbVerts.push(x0o, 0.065, z0o, x0i, 0.04, z0i, x1o, 0.065, z1o, x1i, 0.04, z1i);
      }
      const v0 = (i * segLen) / 2.2;
      const v1 = ((i + 1) * segLen) / 2.2;
      curbUvs.push(0, v0, 1, v0, 0, v1, 1, v1);
      curbIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      curbQuadCount++;
    };

    if (s0.hasCurbLeft) addCurbSide(-1);
    if (s0.hasCurbRight) addCurbSide(1);
  }

  if (curbQuadCount > 0) {
    const curbGeo = new THREE.BufferGeometry();
    curbGeo.setAttribute('position', new THREE.Float32BufferAttribute(curbVerts, 3));
    curbGeo.setAttribute('uv', new THREE.Float32BufferAttribute(curbUvs, 2));
    curbGeo.setIndex(curbIndices);
    curbGeo.computeVertexNormals();
    geometries.push(curbGeo);

    const curbMat = new THREE.MeshStandardMaterial({
      map: textures.curbMap,
      roughness: 0.72,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    materials.push(curbMat);

    const curbMesh = new THREE.Mesh(curbGeo, curbMat);
    curbMesh.receiveShadow = true;
    group.add(curbMesh);
  }

  // 4. Armco Steel Guardrails + Top Accent Stripe
  const railVerts: number[] = [];
  const railIndices: number[] = [];
  let railQuad = 0;

  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const s0 = samples[i];
    const s1 = samples[(i + 1) % SAMPLE_COUNT];
    for (const side of [-1, 1] as const) {
      const x0 = s0.x + s0.rx * side * barrierHalfWidth;
      const z0 = s0.z + s0.rz * side * barrierHalfWidth;
      const x1 = s1.x + s1.rx * side * barrierHalfWidth;
      const z1 = s1.z + s1.rz * side * barrierHalfWidth;

      const base = railQuad * 4;
      if (side === 1) {
        railVerts.push(x0, 0.22, z0, x0, 0.94, z0, x1, 0.22, z1, x1, 0.94, z1);
      } else {
        railVerts.push(x1, 0.22, z1, x1, 0.94, z1, x0, 0.22, z0, x0, 0.94, z0);
      }
      railIndices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
      railQuad++;
    }
  }

  const railGeo = new THREE.BufferGeometry();
  railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVerts, 3));
  railGeo.setIndex(railIndices);
  railGeo.computeVertexNormals();
  geometries.push(railGeo);

  const railMat = new THREE.MeshStandardMaterial({
    color: 0xa1a9b8,
    metalness: 0.76,
    roughness: 0.32,
    side: THREE.DoubleSide,
  });
  materials.push(railMat);
  const railMesh = new THREE.Mesh(railGeo, railMat);
  railMesh.castShadow = !isSoftwareGl;
  railMesh.receiveShadow = true;
  group.add(railMesh);

  // Guardrail posts
  const postStep = 6;
  const postCount = Math.floor(SAMPLE_COUNT / postStep) * 2;
  const postGeo = new THREE.BoxGeometry(0.18, 0.98, 0.18);
  geometries.push(postGeo);
  const postMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    metalness: 0.65,
    roughness: 0.45,
  });
  materials.push(postMat);
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
  const dummy = new THREE.Object3D();
  let pIdx = 0;
  for (let i = 0; i < SAMPLE_COUNT; i += postStep) {
    const s = samples[i];
    for (const side of [-1, 1]) {
      if (pIdx >= postCount) break;
      dummy.position.set(
        s.x + s.rx * side * (barrierHalfWidth + 0.15),
        0.48,
        s.z + s.rz * side * (barrierHalfWidth + 0.15),
      );
      dummy.rotation.set(0, Math.atan2(s.tx, s.tz), 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postInst.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  postInst.instanceMatrix.needsUpdate = true;
  postInst.computeBoundingSphere();
  group.add(postInst);

  // 5. Checkered Start/Finish Line & Modern Sleek Starting Gantry
  const startSample = samples[0];
  const startYaw = Math.atan2(-startSample.tx, -startSample.tz);

  const finishGeo = new THREE.PlaneGeometry(roadHalfWidth * 2, 3.8);
  finishGeo.rotateX(-Math.PI / 2);
  geometries.push(finishGeo);
  const finishMat = new THREE.MeshStandardMaterial({
    map: textures.finishLineMap,
    roughness: 0.6,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  materials.push(finishMat);
  const finishLine = new THREE.Mesh(finishGeo, finishMat);
  finishLine.position.set(startSample.x, 0.04, startSample.z);
  finishLine.rotation.y = startYaw;
  finishLine.receiveShadow = true;
  group.add(finishLine);

  const gantryGroup = new THREE.Group();
  gantryGroup.position.set(startSample.x, 0, startSample.z);
  gantryGroup.rotation.y = startYaw;
  group.add(gantryGroup);

  const gantrySteelMat = new THREE.MeshStandardMaterial({
    color: 0x161d29,
    metalness: 0.82,
    roughness: 0.28,
  });
  const gantryAccentMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xdc2626,
    emissiveIntensity: 0.35,
    roughness: 0.3,
    metalness: 0.25,
  });
  const sectorLedMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.5,
    roughness: 0.2,
  });
  materials.push(gantrySteelMat, gantryAccentMat, sectorLedMat);

  const pillarGeo = new THREE.BoxGeometry(0.95, 8.4, 1.0);
  const crossBeamGeo = new THREE.BoxGeometry((roadHalfWidth + 2.4) * 2, 1.45, 1.2);
  const bannerGeo = new THREE.BoxGeometry((roadHalfWidth + 2.0) * 2, 0.25, 1.28);
  geometries.push(pillarGeo, crossBeamGeo, bannerGeo);

  for (const side of [-1, 1]) {
    const pillar = new THREE.Mesh(pillarGeo, gantrySteelMat);
    pillar.position.set(side * (roadHalfWidth + 2.0), 4.2, 0);
    pillar.castShadow = !isSoftwareGl;
    gantryGroup.add(pillar);
  }
  const crossBeam = new THREE.Mesh(crossBeamGeo, gantrySteelMat);
  crossBeam.position.set(0, 7.75, 0);
  crossBeam.castShadow = !isSoftwareGl;
  gantryGroup.add(crossBeam);

  const banner = new THREE.Mesh(bannerGeo, gantryAccentMat);
  banner.position.set(0, 8.35, 0);
  gantryGroup.add(banner);

  // 3 Start Light Pods
  const gantryLights: THREE.MeshStandardMaterial[] = [];
  const lightBoxGeo = new THREE.BoxGeometry(0.9, 0.9, 0.28);
  const lightLensGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.08, 16);
  lightLensGeo.rotateX(Math.PI / 2);
  geometries.push(lightBoxGeo, lightLensGeo);

  for (let i = 0; i < 3; i++) {
    const podMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      emissive: 0x000000,
      emissiveIntensity: 0,
      roughness: 0.2,
    });
    materials.push(podMat);
    gantryLights.push(podMat);

    const lx = (i - 1) * 1.7;
    const box = new THREE.Mesh(lightBoxGeo, gantrySteelMat);
    box.position.set(lx, 6.65, 0.58);
    gantryGroup.add(box);

    const lens = new THREE.Mesh(lightLensGeo, podMat);
    lens.position.set(lx, 6.65, 0.72);
    gantryGroup.add(lens);
  }

  // Modern Sector Timing Arches (at 33% and 66% of track)
  const archCrossGeo = new THREE.BoxGeometry((roadHalfWidth + 2.2) * 2, 0.55, 0.65);
  const archStripGeo = new THREE.BoxGeometry((roadHalfWidth + 2.0) * 2, 0.14, 0.72);
  const archLegGeo = new THREE.BoxGeometry(0.55, 7.2, 0.65);
  geometries.push(archCrossGeo, archStripGeo, archLegGeo);

  for (const frac of [0.33, 0.66]) {
    const s = samples[Math.floor(frac * SAMPLE_COUNT)];
    const yaw = Math.atan2(-s.tx, -s.tz);
    const arch = new THREE.Group();
    arch.position.set(s.x, 0, s.z);
    arch.rotation.y = yaw;
    group.add(arch);

    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(archLegGeo, gantrySteelMat);
      leg.position.set(side * (roadHalfWidth + 1.8), 3.6, 0);
      arch.add(leg);
    }
    const top = new THREE.Mesh(archCrossGeo, gantrySteelMat);
    top.position.set(0, 7.1, 0);
    arch.add(top);

    const led = new THREE.Mesh(archStripGeo, sectorLedMat);
    led.position.set(0, 6.85, 0);
    arch.add(led);
  }

  // 6. Grandstand & Pit-Lane Garages on Main Straight
  const standGroup = new THREE.Group();
  standGroup.position.set(startSample.x - 23, 0, startSample.z - 42);
  standGroup.rotation.y = startYaw;
  group.add(standGroup);

  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85,
    metalness: 0.08,
  });
  const roofWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.38,
    metalness: 0.3,
  });
  materials.push(concreteMat, roofWhiteMat);

  const standBaseGeo = new THREE.BoxGeometry(10, 5.5, 62);
  const standTierGeo = new THREE.BoxGeometry(8, 2.4, 60);
  const standRoofGeo = new THREE.BoxGeometry(13, 0.45, 64);
  geometries.push(standBaseGeo, standTierGeo, standRoofGeo);

  const standBase = new THREE.Mesh(standBaseGeo, concreteMat);
  standBase.position.set(0, 2.75, 0);
  standBase.castShadow = !isSoftwareGl;
  standBase.receiveShadow = true;
  standGroup.add(standBase);

  const standTier = new THREE.Mesh(standTierGeo, gantryAccentMat);
  standTier.position.set(1.2, 6.3, 0);
  standGroup.add(standTier);

  const standRoof = new THREE.Mesh(standRoofGeo, roofWhiteMat);
  standRoof.position.set(1.6, 10.4, 0);
  standRoof.rotation.z = -0.14;
  standGroup.add(standRoof);

  // Pit-lane Garage Building opposite grandstand
  const pitGeo = new THREE.BoxGeometry(8, 4.4, 52);
  const pitRoofGeo = new THREE.BoxGeometry(9.2, 0.4, 54);
  geometries.push(pitGeo, pitRoofGeo);
  const pitBuilding = new THREE.Mesh(pitGeo, gantrySteelMat);
  pitBuilding.position.set(startSample.x + 21, 2.2, startSample.z - 42);
  pitBuilding.rotation.y = startYaw;
  pitBuilding.castShadow = !isSoftwareGl;
  pitBuilding.receiveShadow = true;
  group.add(pitBuilding);

  const pitRoof = new THREE.Mesh(pitRoofGeo, roofWhiteMat);
  pitRoof.position.set(startSample.x + 21, 4.6, startSample.z - 42);
  pitRoof.rotation.y = startYaw;
  group.add(pitRoof);

  // 7. Corner Directional Chevron Boards (reflective at night)
  const chevronGeo = new THREE.PlaneGeometry(3.4, 1.7);
  geometries.push(chevronGeo);
  const chevronMat = new THREE.MeshStandardMaterial({
    map: textures.chevronSignMap,
    emissiveMap: textures.chevronSignMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.2,
    roughness: 0.35,
    side: THREE.DoubleSide,
  });
  materials.push(chevronMat);

  for (let i = 0; i < SAMPLE_COUNT; i += 28) {
    const s = samples[i];
    if (Math.abs(s.curvature) > 0.0085) {
      // Place sign on outside of turn
      const outsideSide = s.curvature > 0 ? -1 : 1;
      const sx = s.x + s.rx * outsideSide * (barrierHalfWidth + 1.2);
      const sz = s.z + s.rz * outsideSide * (barrierHalfWidth + 1.2);
      const sign = new THREE.Mesh(chevronGeo, chevronMat);
      sign.position.set(sx, 1.65, sz);
      sign.lookAt(s.x - s.tx * 18, 1.4, s.z - s.tz * 18);
      if (outsideSide === -1) sign.rotateZ(Math.PI);
      group.add(sign);
    }
  }

  // 8. Trackside Floodlight Towers
  const floodLightMats: THREE.MeshStandardMaterial[] = [];
  const towerPoleGeo = new THREE.CylinderGeometry(0.18, 0.28, 13.5, 8);
  const towerHeadGeo = new THREE.BoxGeometry(3.0, 0.95, 0.55);
  geometries.push(towerPoleGeo, towerHeadGeo);

  const towerBulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff7ed,
    emissive: 0xffedd5,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });
  materials.push(towerBulbMat);
  floodLightMats.push(towerBulbMat);

  for (let i = 0; i < SAMPLE_COUNT; i += 78) {
    const s = samples[i];
    const side = (i / 78) % 2 === 0 ? 1 : -1;
    const tx = s.x + s.rx * side * (barrierHalfWidth + 4.8);
    const tz = s.z + s.rz * side * (barrierHalfWidth + 4.8);

    const pole = new THREE.Mesh(towerPoleGeo, gantrySteelMat);
    pole.position.set(tx, 6.75, tz);
    group.add(pole);

    const head = new THREE.Mesh(towerHeadGeo, towerBulbMat);
    head.position.set(tx, 13.5, tz);
    head.lookAt(s.x, 0, s.z);
    group.add(head);
  }

  // 9. Distant Horizon Architectural Skyline (gives modern depth on sunset & night)
  const skylineCount = 52;
  const towerGeo = new THREE.BoxGeometry(1, 1, 1);
  geometries.push(towerGeo);
  const skylineMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    emissive: 0x38bdf8,
    emissiveIntensity: 0.05,
    roughness: 0.55,
    metalness: 0.4,
  });
  materials.push(skylineMat);
  const skylineInst = new THREE.InstancedMesh(towerGeo, skylineMat, skylineCount);
  for (let i = 0; i < skylineCount; i++) {
    const ang = (i / skylineCount) * Math.PI * 2;
    const dist = 540 + ((i * 37) % 120);
    const h = 38 + ((i * 53) % 95);
    const w = 18 + ((i * 29) % 22);
    dummy.position.set(110 + Math.cos(ang) * dist, h * 0.5 - 2, Math.sin(ang) * dist);
    dummy.rotation.set(0, -ang, 0);
    dummy.scale.set(w, h, w);
    dummy.updateMatrix();
    skylineInst.setMatrixAt(i, dummy.matrix);
  }
  skylineInst.instanceMatrix.needsUpdate = true;
  skylineInst.computeBoundingSphere();
  group.add(skylineInst);

  // 10. Instanced Cypress / Pine Trees
  const treeCount = 260;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.42, 3.2, 7);
  trunkGeo.translate(0, 1.6, 0);
  const foliageGeo = new THREE.ConeGeometry(2.4, 7.2, 7);
  foliageGeo.translate(0, 6.2, 0);
  geometries.push(trunkGeo, foliageGeo);

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3621,
    roughness: 0.92,
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
  });
  materials.push(trunkMat, foliageMat);

  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, treeCount);
  foliageInst.castShadow = !isSoftwareGl;

  const treeColor = new THREE.Color();
  let placedTrees = 0;
  let attempt = 0;
  while (placedTrees < treeCount && attempt < 2600) {
    attempt++;
    const sIdx = Math.floor((attempt * 37) % SAMPLE_COUNT);
    const s = samples[sIdx];
    const side = attempt % 2 === 0 ? 1 : -1;
    const dist = barrierHalfWidth + 13 + ((attempt * 19) % 62);
    const px = s.x + s.rx * side * dist;
    const pz = s.z + s.rz * side * dist;

    let tooClose = false;
    for (let k = 0; k < SAMPLE_COUNT; k += 12) {
      const sk = samples[k];
      const dSq = (px - sk.x) * (px - sk.x) + (pz - sk.z) * (pz - sk.z);
      if (dSq < (barrierHalfWidth + 6) * (barrierHalfWidth + 6)) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    const scale = 0.85 + (((attempt * 53) % 100) / 100) * 0.35;
    dummy.position.set(px, -0.05, pz);
    dummy.rotation.set(0, ((attempt * 71) % 360) * (Math.PI / 180), 0);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();

    trunkInst.setMatrixAt(placedTrees, dummy.matrix);
    foliageInst.setMatrixAt(placedTrees, dummy.matrix);

    const hueShift = 0.28 + (((attempt * 29) % 100) / 100) * 0.08;
    const lightShift = 0.24 + (((attempt * 43) % 100) / 100) * 0.12;
    treeColor.setHSL(hueShift, 0.45, lightShift);
    foliageInst.setColorAt(placedTrees, treeColor);

    placedTrees++;
  }
  trunkInst.count = placedTrees;
  foliageInst.count = placedTrees;
  trunkInst.instanceMatrix.needsUpdate = true;
  foliageInst.instanceMatrix.needsUpdate = true;
  if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
  trunkInst.computeBoundingSphere();
  foliageInst.computeBoundingSphere();
  group.add(trunkInst, foliageInst);

  // Spatial Projection
  const projectPoint = (
    x: number,
    z: number,
    hintIndex: number,
    out: TrackProjection,
  ) => {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    if (hintIndex >= 0 && hintIndex < SAMPLE_COUNT) {
      for (let offset = -45; offset <= 45; offset++) {
        const idx = (hintIndex + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const s = samples[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    if (bestDistSq > 900) {
      bestDistSq = Infinity;
      for (let i = 0; i < SAMPLE_COUNT; i += 6) {
        const s = samples[i];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = i;
        }
      }
      const center = bestIdx;
      for (let offset = -6; offset <= 6; offset++) {
        const idx = (center + offset + SAMPLE_COUNT) % SAMPLE_COUNT;
        const s = samples[idx];
        const dx = x - s.x;
        const dz = z - s.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestIdx = idx;
        }
      }
    }

    const s = samples[bestIdx];
    const sNext = samples[(bestIdx + 1) % SAMPLE_COUNT];

    const segDx = sNext.x - s.x;
    const segDz = sNext.z - s.z;
    const segLenSq = segDx * segDx + segDz * segDz || 1;
    const proj = THREE.MathUtils.clamp(
      ((x - s.x) * segDx + (z - s.z) * segDz) / segLenSq,
      0,
      1,
    );

    const cx = s.x + segDx * proj;
    const cz = s.z + segDz * proj;
    const lateralOffset = (x - cx) * s.rx + (z - cz) * s.rz;

    const absLat = Math.abs(lateralOffset);
    let surface: 'asphalt' | 'curb' | 'offtrack' = 'asphalt';
    if (absLat > roadHalfWidth + curbWidth) {
      surface = 'offtrack';
    } else if (absLat > roadHalfWidth - 0.15) {
      const hasCurb = lateralOffset < 0 ? s.hasCurbLeft : s.hasCurbRight;
      surface = hasCurb ? 'curb' : absLat > roadHalfWidth ? 'offtrack' : 'asphalt';
    }

    out.index = bestIdx;
    out.t = ((bestIdx + proj) % SAMPLE_COUNT) / SAMPLE_COUNT;
    out.lateralOffset = lateralOffset;
    out.closestX = cx;
    out.closestZ = cz;
    out.tx = s.tx;
    out.tz = s.tz;
    out.rx = s.rx;
    out.rz = s.rz;
    out.curvature = s.curvature;
    out.surface = surface;
  };

  const sampleAtT = (t: number, out: TrackSample) => {
    const wrapped = ((t % 1) + 1) % 1;
    const fIdx = wrapped * SAMPLE_COUNT;
    const i0 = Math.floor(fIdx) % SAMPLE_COUNT;
    const i1 = (i0 + 1) % SAMPLE_COUNT;
    const alpha = fIdx - Math.floor(fIdx);
    const a = samples[i0];
    const b = samples[i1];

    out.t = wrapped;
    out.x = a.x + (b.x - a.x) * alpha;
    out.z = a.z + (b.z - a.z) * alpha;
    out.tx = a.tx + (b.tx - a.tx) * alpha;
    out.tz = a.tz + (b.tz - a.tz) * alpha;
    const tLen = Math.hypot(out.tx, out.tz) || 1;
    out.tx /= tLen;
    out.tz /= tLen;
    out.rx = -out.tz;
    out.rz = out.tx;
    out.curvature = a.curvature + (b.curvature - a.curvature) * alpha;
    out.hasCurbLeft = a.hasCurbLeft;
    out.hasCurbRight = a.hasCurbRight;
  };

  const setEnvironmentState = (wetness: number, nightFactor: number) => {
    roadMaterial.roughness = THREE.MathUtils.lerp(0.82, 0.22, wetness);
    roadMaterial.clearcoat = THREE.MathUtils.lerp(0.0, 0.78, wetness);
    roadMaterial.envMapIntensity = THREE.MathUtils.lerp(0.9, 1.65, wetness);
    towerBulbMat.emissiveIntensity = 0.15 + nightFactor * 2.9;
    chevronMat.emissiveIntensity = 0.15 + nightFactor * 0.85;
    skylineMat.emissiveIntensity = 0.04 + nightFactor * 0.48;
    sectorLedMat.emissiveIntensity = 0.45 + nightFactor * 1.4;
  };

  const setStartLights = (stage: 'off' | 'red1' | 'red2' | 'red3' | 'green') => {
    for (let i = 0; i < 3; i++) {
      const m = gantryLights[i];
      if (stage === 'off') {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      } else if (stage === 'green') {
        m.emissive.setHex(0x22c55e);
        m.emissiveIntensity = 3.2;
      } else {
        const count = stage === 'red1' ? 1 : stage === 'red2' ? 2 : 3;
        if (i < count) {
          m.emissive.setHex(0xef4444);
          m.emissiveIntensity = 3.2;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    }
  };

  const dispose = () => {
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return {
    group,
    samples,
    totalLength,
    roadHalfWidth,
    barrierHalfWidth,
    roadMaterial,
    gantryLights,
    floodLightMats,
    minimapPath,
    bounds: { minX, maxX, minZ, maxZ },
    projectPoint,
    sampleAtT,
    setEnvironmentState,
    setStartLights,
    dispose,
  };
}

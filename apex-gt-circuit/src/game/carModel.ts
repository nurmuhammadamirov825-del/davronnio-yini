import * as THREE from 'three';
import type { CarSpec } from './types';
import type { ProceduralTextureSet } from './textures';

export const PLAYABLE_CARS: CarSpec[] = [
  {
    id: 'apex-crimson',
    name: 'Apex GT-R Crimson',
    subtitle: 'Muvozanatli poyga',
    paintColor: 0xc91d2b,
    accentColor: 0xf59e0b,
    caliperColor: 0xef4444,
    paintHex: '#c91d2b',
    topSpeedKmh: 312,
    accelRating: 88,
    handlingRating: 92,
    engineForce: 28.5,
    gripFactor: 1.0,
    maxSpeedMs: 86.6,
  },
  {
    id: 'cobalt-interceptor',
    name: 'Cobalt V8 RS',
    subtitle: 'Yuqori tezlik',
    paintColor: 0x1652c7,
    accentColor: 0x38bdf8,
    caliperColor: 0xfbbf24,
    paintHex: '#1652c7',
    topSpeedKmh: 326,
    accelRating: 84,
    handlingRating: 86,
    engineForce: 27.6,
    gripFactor: 0.96,
    maxSpeedMs: 90.5,
  },
  {
    id: 'emerald-track',
    name: 'Emerald Corsa',
    subtitle: 'Ajoyib burilish',
    paintColor: 0x0d7a52,
    accentColor: 0xa3e635,
    caliperColor: 0x84cc16,
    paintHex: '#0d7a52',
    topSpeedKmh: 304,
    accelRating: 92,
    handlingRating: 97,
    engineForce: 29.6,
    gripFactor: 1.08,
    maxSpeedMs: 84.4,
  },
  {
    id: 'obsidian-carbon',
    name: 'Obsidian Evo',
    subtitle: 'Tezkor start',
    paintColor: 0x1d222c,
    accentColor: 0xf97316,
    caliperColor: 0xf97316,
    paintHex: '#2c3442',
    topSpeedKmh: 318,
    accelRating: 95,
    handlingRating: 89,
    engineForce: 30.8,
    gripFactor: 0.99,
    maxSpeedMs: 88.3,
  },
];

export interface CarMeshRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  wheelSteerFL: THREE.Group;
  wheelSteerFR: THREE.Group;
  wheelsSpin: THREE.Group[];
  brakeLightsMat: THREE.MeshStandardMaterial;
  headLightLensMat: THREE.MeshStandardMaterial;
  rotorMat: THREE.MeshStandardMaterial;
  headLightBeams: THREE.Mesh[];
  headSpotLight?: THREE.SpotLight;
  nitroFlames: THREE.Mesh[];
  paintMat: THREE.MeshPhysicalMaterial;
  setHeadlights: (on: boolean, nightFactor: number) => void;
  setBraking: (braking: boolean, speedKmh?: number) => void;
  setNitro: (active: boolean, time: number) => void;
  dispose: () => void;
}

export function buildGTCarMesh(
  spec: CarSpec,
  textures: ProceduralTextureSet,
  options: { isPlayer?: boolean; isSoftwareGl?: boolean } = {},
): CarMeshRig {
  const { isPlayer = false, isSoftwareGl = false } = options;

  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const geometriesToDispose: THREE.BufferGeometry[] = [];
  const materialsToDispose: THREE.Material[] = [];

  const paintMat = new THREE.MeshPhysicalMaterial({
    color: spec.paintColor,
    metalness: 0.82,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    envMapIntensity: 1.45,
  });
  materialsToDispose.push(paintMat);

  const carbonMat = new THREE.MeshStandardMaterial({
    map: textures.carbonMap,
    color: 0xffffff,
    metalness: 0.28,
    roughness: 0.42,
  });
  materialsToDispose.push(carbonMat);

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x09101d,
    metalness: 0.12,
    roughness: 0.05,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    transparent: true,
    opacity: 0.88,
  });
  materialsToDispose.push(glassMat);

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    metalness: 0.94,
    roughness: 0.16,
  });
  materialsToDispose.push(alloyMat);

  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x202530,
    metalness: 0.85,
    roughness: 0.36,
  });
  materialsToDispose.push(darkMetalMat);

  const rotorMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    emissive: 0xff4500,
    emissiveIntensity: 0,
    metalness: 0.9,
    roughness: 0.28,
  });
  materialsToDispose.push(rotorMat);

  const rubberMat = new THREE.MeshStandardMaterial({
    map: textures.tireTreadMap,
    color: 0x202228,
    metalness: 0.0,
    roughness: 0.88,
  });
  materialsToDispose.push(rubberMat);

  const caliperMat = new THREE.MeshStandardMaterial({
    color: spec.caliperColor,
    metalness: 0.4,
    roughness: 0.32,
  });
  materialsToDispose.push(caliperMat);

  const accentMat = new THREE.MeshStandardMaterial({
    color: spec.accentColor,
    metalness: 0.55,
    roughness: 0.25,
  });
  materialsToDispose.push(accentMat);

  const headLightLensMat = new THREE.MeshStandardMaterial({
    color: 0xf0f9ff,
    emissive: 0xe0f2fe,
    emissiveIntensity: 0.55,
    roughness: 0.08,
    metalness: 0.1,
  });
  materialsToDispose.push(headLightLensMat);

  const brakeLightsMat = new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff2424,
    emissiveIntensity: 0.75,
    roughness: 0.15,
    metalness: 0.1,
  });
  materialsToDispose.push(brakeLightsMat);

  // 1. Primary Silhouette: Sculpted Lower GT Chassis (facing -Z)
  const chassisShape = new THREE.Shape();
  chassisShape.moveTo(-2.26, 0.22);
  chassisShape.lineTo(-2.16, 0.50);
  chassisShape.lineTo(-1.46, 0.71);
  chassisShape.lineTo(-0.55, 0.78);
  chassisShape.lineTo(1.94, 0.85);
  chassisShape.lineTo(2.26, 0.78);
  chassisShape.lineTo(2.28, 0.32);
  chassisShape.lineTo(1.96, 0.21);
  chassisShape.lineTo(-2.26, 0.21);

  const chassisGeo = new THREE.ExtrudeGeometry(chassisShape, {
    depth: 1.90,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 3,
    curveSegments: 8,
  });
  chassisGeo.translate(0, 0, -0.95);
  chassisGeo.rotateY(-Math.PI / 2);
  chassisGeo.computeVertexNormals();
  geometriesToDispose.push(chassisGeo);

  const chassisMesh = new THREE.Mesh(chassisGeo, paintMat);
  chassisMesh.castShadow = !isSoftwareGl;
  chassisMesh.receiveShadow = true;
  bodyGroup.add(chassisMesh);

  // 2. Sculpted Wheel Fender Flares & Side Aero Vents
  const fenderGeo = new THREE.BoxGeometry(0.18, 0.36, 0.98);
  const sideVentGeo = new THREE.BoxGeometry(0.06, 0.22, 0.66);
  geometriesToDispose.push(fenderGeo, sideVentGeo);

  const fenderPositions: Array<[number, number, number]> = [
    [-0.96, 0.48, -1.36],
    [0.96, 0.48, -1.36],
    [-0.97, 0.50, 1.34],
    [0.97, 0.50, 1.34],
  ];
  for (const [fx, fy, fz] of fenderPositions) {
    const fender = new THREE.Mesh(fenderGeo, paintMat);
    fender.position.set(fx, fy, fz);
    fender.castShadow = !isSoftwareGl;
    bodyGroup.add(fender);
  }
  for (const side of [-1, 1]) {
    const vent = new THREE.Mesh(sideVentGeo, darkMetalMat);
    vent.position.set(side * 1.0, 0.52, 0.32);
    bodyGroup.add(vent);
  }

  // 3. Teardrop Cockpit Canopy & Glasshouse + Carbon Roof Scoop
  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.92, 0.74);
  cabinShape.lineTo(-0.18, 1.18);
  cabinShape.lineTo(0.86, 1.16);
  cabinShape.lineTo(1.78, 0.82);
  cabinShape.lineTo(-0.92, 0.74);

  const cabinGeo = new THREE.ExtrudeGeometry(cabinShape, {
    depth: 1.36,
    bevelEnabled: true,
    bevelThickness: 0.09,
    bevelSize: 0.06,
    bevelSegments: 3,
  });
  cabinGeo.translate(0, 0, -0.68);
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.computeVertexNormals();
  geometriesToDispose.push(cabinGeo);

  const cabinMesh = new THREE.Mesh(cabinGeo, glassMat);
  cabinMesh.castShadow = !isSoftwareGl;
  bodyGroup.add(cabinMesh);

  const roofGeo = new THREE.BoxGeometry(1.18, 0.07, 1.02);
  const scoopGeo = new THREE.BoxGeometry(0.32, 0.09, 0.58);
  geometriesToDispose.push(roofGeo, scoopGeo);
  const roofMesh = new THREE.Mesh(roofGeo, paintMat);
  roofMesh.position.set(0, 1.21, 0.32);
  bodyGroup.add(roofMesh);

  const roofScoop = new THREE.Mesh(scoopGeo, carbonMat);
  roofScoop.position.set(0, 1.27, 0.48);
  bodyGroup.add(roofScoop);

  // 4. Front Carbon Aero Splitter, Side Skirts & Racing Stripe
  const splitterGeo = new THREE.BoxGeometry(2.08, 0.06, 0.46);
  geometriesToDispose.push(splitterGeo);
  const splitter = new THREE.Mesh(splitterGeo, carbonMat);
  splitter.position.set(0, 0.21, -2.18);
  bodyGroup.add(splitter);

  const grilleGeo = new THREE.BoxGeometry(1.42, 0.19, 0.08);
  geometriesToDispose.push(grilleGeo);
  const grille = new THREE.Mesh(grilleGeo, darkMetalMat);
  grille.position.set(0, 0.36, -2.27);
  bodyGroup.add(grille);

  const skirtGeo = new THREE.BoxGeometry(0.14, 0.09, 2.04);
  geometriesToDispose.push(skirtGeo);
  for (const side of [-1, 1]) {
    const skirt = new THREE.Mesh(skirtGeo, carbonMat);
    skirt.position.set(side * 1.01, 0.23, 0);
    bodyGroup.add(skirt);
  }

  const stripeGeo = new THREE.BoxGeometry(0.22, 0.015, 3.65);
  geometriesToDispose.push(stripeGeo);
  const stripe = new THREE.Mesh(stripeGeo, accentMat);
  stripe.position.set(0, 0.855, -0.15);
  bodyGroup.add(stripe);

  // Rear engine louvers
  const louverGeo = new THREE.BoxGeometry(0.86, 0.025, 0.12);
  geometriesToDispose.push(louverGeo);
  for (let l = 0; l < 4; l++) {
    const louver = new THREE.Mesh(louverGeo, carbonMat);
    louver.position.set(0, 0.89 - l * 0.012, 1.25 + l * 0.18);
    louver.rotation.x = 0.16;
    bodyGroup.add(louver);
  }

  // 5. Aerodynamic Wing Mirrors
  const mirrorGeo = new THREE.BoxGeometry(0.22, 0.085, 0.14);
  geometriesToDispose.push(mirrorGeo);
  for (const side of [-1, 1]) {
    const mirror = new THREE.Mesh(mirrorGeo, carbonMat);
    mirror.position.set(side * 0.98, 0.86, -0.58);
    mirror.rotation.y = side * -0.18;
    bodyGroup.add(mirror);
  }

  // 6. Carbon GT Rear Wing on Dual Swan-Neck Pylons
  const wingGeo = new THREE.BoxGeometry(2.1, 0.055, 0.36);
  geometriesToDispose.push(wingGeo);
  const rearWing = new THREE.Mesh(wingGeo, carbonMat);
  rearWing.position.set(0, 1.24, 2.08);
  rearWing.rotation.x = 0.1;
  rearWing.castShadow = !isSoftwareGl;
  bodyGroup.add(rearWing);

  const endplateGeo = new THREE.BoxGeometry(0.04, 0.24, 0.44);
  const pylonGeo = new THREE.BoxGeometry(0.05, 0.36, 0.16);
  geometriesToDispose.push(endplateGeo, pylonGeo);
  for (const side of [-1, 1]) {
    const endplate = new THREE.Mesh(endplateGeo, paintMat);
    endplate.position.set(side * 1.05, 1.22, 2.08);
    bodyGroup.add(endplate);

    const pylon = new THREE.Mesh(pylonGeo, darkMetalMat);
    pylon.position.set(side * 0.52, 1.04, 2.04);
    pylon.rotation.x = -0.22;
    bodyGroup.add(pylon);
  }

  // 7. Rear Diffuser + Twin Exhaust Pipes + Nitro Flames
  const diffuserGeo = new THREE.BoxGeometry(1.66, 0.18, 0.22);
  geometriesToDispose.push(diffuserGeo);
  const diffuser = new THREE.Mesh(diffuserGeo, carbonMat);
  diffuser.position.set(0, 0.28, 2.22);
  bodyGroup.add(diffuser);

  const exhaustGeo = new THREE.CylinderGeometry(0.068, 0.074, 0.24, 16);
  exhaustGeo.rotateX(Math.PI / 2);
  const flameGeo = new THREE.ConeGeometry(0.085, 0.78, 12);
  flameGeo.rotateX(Math.PI / 2);
  geometriesToDispose.push(exhaustGeo, flameGeo);

  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  materialsToDispose.push(flameMat);

  const nitroFlames: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(exhaustGeo, alloyMat);
    pipe.position.set(side * 0.46, 0.28, 2.3);
    bodyGroup.add(pipe);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(side * 0.46, 0.28, 2.72);
    flame.visible = false;
    bodyGroup.add(flame);
    nitroFlames.push(flame);
  }

  // 8. Modern LED Headlights (DRL blades) & Full-Width Rear LED Lightbar
  const hlGeo = new THREE.BoxGeometry(0.42, 0.075, 0.1);
  geometriesToDispose.push(hlGeo);
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(hlGeo, headLightLensMat);
    hl.position.set(side * 0.68, 0.55, -2.21);
    hl.rotation.y = side * -0.2;
    bodyGroup.add(hl);
  }

  // Full-width modern glowing taillight strip + outer blades
  const tlBarGeo = new THREE.BoxGeometry(1.74, 0.045, 0.07);
  const tlPodGeo = new THREE.BoxGeometry(0.48, 0.085, 0.08);
  geometriesToDispose.push(tlBarGeo, tlPodGeo);

  const tlBar = new THREE.Mesh(tlBarGeo, brakeLightsMat);
  tlBar.position.set(0, 0.69, 2.28);
  bodyGroup.add(tlBar);

  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(tlPodGeo, brakeLightsMat);
    tl.position.set(side * 0.66, 0.69, 2.275);
    bodyGroup.add(tl);
  }

  // Volumetric headlight beam cones
  const beamGeo = new THREE.ConeGeometry(2.9, 19, 20, 1, true);
  beamGeo.translate(0, -9.5, 0);
  beamGeo.rotateX(-Math.PI / 2);
  geometriesToDispose.push(beamGeo);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xe6f2ff,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materialsToDispose.push(beamMat);

  const headLightBeams: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * 0.68, 0.54, -2.26);
    beam.rotation.x = 0.05;
    beam.visible = false;
    bodyGroup.add(beam);
    headLightBeams.push(beam);
  }

  let headSpotLight: THREE.SpotLight | undefined;
  if (isPlayer) {
    headSpotLight = new THREE.SpotLight(0xf0f7ff, 0, 105, Math.PI / 5.0, 0.55, 1.3);
    headSpotLight.position.set(0, 0.85, -2.08);
    headSpotLight.target.position.set(0, 0.1, -28);
    headSpotLight.castShadow = false;
    bodyGroup.add(headSpotLight);
    bodyGroup.add(headSpotLight.target);
  }

  // 9. Four Detailed Wheel Assemblies
  const wheelSteerFL = new THREE.Group();
  const wheelSteerFR = new THREE.Group();
  const wheelRL = new THREE.Group();
  const wheelRR = new THREE.Group();

  const wheelRadius = 0.36;
  const wheelWidth = 0.28;

  wheelSteerFL.position.set(-0.93, wheelRadius, -1.36);
  wheelSteerFR.position.set(0.93, wheelRadius, -1.36);
  wheelRL.position.set(-0.95, wheelRadius, 1.34);
  wheelRR.position.set(0.95, wheelRadius, 1.34);

  root.add(wheelSteerFL, wheelSteerFR, wheelRL, wheelRR);

  const tireGeo = new THREE.CylinderGeometry(wheelRadius, wheelRadius, wheelWidth, 24);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.24, 0.24, wheelWidth + 0.012, 16);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new THREE.BoxGeometry(wheelWidth + 0.02, 0.42, 0.042);
  const rotorGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.04, 16);
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = new THREE.BoxGeometry(0.08, 0.14, 0.1);
  geometriesToDispose.push(tireGeo, rimGeo, spokeGeo, rotorGeo, caliperGeo);

  const wheelsSpin: THREE.Group[] = [];
  const wheelMounts = [
    { group: wheelSteerFL, side: -1 },
    { group: wheelSteerFR, side: 1 },
    { group: wheelRL, side: -1 },
    { group: wheelRR, side: 1 },
  ];

  for (const { group, side } of wheelMounts) {
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(-side * 0.03, 0.04, 0.14);
    group.add(caliper);

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(tireGeo, rubberMat);
    tire.castShadow = !isSoftwareGl;
    spinGroup.add(tire);

    const rim = new THREE.Mesh(rimGeo, darkMetalMat);
    spinGroup.add(rim);

    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    spinGroup.add(rotor);

    for (let s = 0; s < 5; s++) {
      const spoke = new THREE.Mesh(spokeGeo, alloyMat);
      spoke.rotation.x = (s * Math.PI) / 5;
      spinGroup.add(spoke);
    }

    group.add(spinGroup);
    wheelsSpin.push(spinGroup);
  }

  // 10. Soft Radial Contact Shadow Plane
  const contactGeo = new THREE.PlaneGeometry(2.7, 5.25);
  contactGeo.rotateX(-Math.PI / 2);
  geometriesToDispose.push(contactGeo);

  const contactMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadowMap,
    transparent: true,
    depthWrite: false,
    opacity: 0.68,
  });
  materialsToDispose.push(contactMat);

  const contactPlane = new THREE.Mesh(contactGeo, contactMat);
  contactPlane.position.y = 0.025;
  contactPlane.renderOrder = 1;
  root.add(contactPlane);

  const setHeadlights = (on: boolean, nightFactor: number) => {
    headLightLensMat.emissiveIntensity = on ? 2.8 : 0.3;
    const beamStrength = on ? 0.08 + nightFactor * 0.18 : 0;
    beamMat.opacity = beamStrength;
    for (const b of headLightBeams) {
      b.visible = on && nightFactor > 0.06;
    }
    if (headSpotLight) {
      headSpotLight.intensity = on ? 16 + nightFactor * 52 : 0;
    }
  };

  const setBraking = (braking: boolean, speedKmh = 0) => {
    brakeLightsMat.emissiveIntensity = braking ? 3.5 : 0.72;
    const heat = braking && speedKmh > 60 ? Math.min(2.0, (speedKmh - 60) / 90) : 0;
    rotorMat.emissiveIntensity = heat;
  };

  const setNitro = (active: boolean, time: number) => {
    for (let i = 0; i < nitroFlames.length; i++) {
      const f = nitroFlames[i];
      f.visible = active;
      if (active) {
        const flicker = 0.85 + Math.sin(time * 48 + i * 2) * 0.3;
        f.scale.set(1, 1, flicker);
      }
    }
  };

  const dispose = () => {
    geometriesToDispose.forEach((g) => g.dispose());
    materialsToDispose.forEach((m) => m.dispose());
  };

  return {
    root,
    bodyGroup,
    wheelSteerFL,
    wheelSteerFR,
    wheelsSpin,
    brakeLightsMat,
    headLightLensMat,
    rotorMat,
    headLightBeams,
    headSpotLight,
    nitroFlames,
    paintMat,
    setHeadlights,
    setBraking,
    setNitro,
    dispose,
  };
}

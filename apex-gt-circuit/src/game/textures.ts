import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  curbMap: THREE.CanvasTexture;
  finishLineMap: THREE.CanvasTexture;
  carbonMap: THREE.CanvasTexture;
  tireTreadMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  terrainGrassMap: THREE.CanvasTexture;
  chevronSignMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const aniso = Math.min(Math.max(maxAnisotropy, 1), 16);

  // 1. Weathered Asphalt Road Albedo + Roughness
  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = 512;
  roadCanvas.height = 512;
  const rctx = roadCanvas.getContext('2d')!;

  rctx.fillStyle = '#24272e';
  rctx.fillRect(0, 0, 512, 512);

  const imgData = rctx.getImageData(0, 0, 512, 512);
  const data = imgData.data;
  for (let y = 0; y < 512; y++) {
    for (let x = 0; x < 512; x++) {
      const idx = (y * 512 + x) * 4;
      const nx = x / 512;
      const groove =
        Math.exp(-Math.pow((nx - 0.34) * 9, 2)) +
        Math.exp(-Math.pow((nx - 0.66) * 9, 2));
      const grain = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const noise = (Math.abs(grain) - 0.5) * 20;
      const base = 36 - groove * 9 + noise;
      data[idx] = Math.max(12, Math.min(70, base));
      data[idx + 1] = Math.max(13, Math.min(72, base + 1));
      data[idx + 2] = Math.max(16, Math.min(78, base + 4));
      data[idx + 3] = 255;
    }
  }
  rctx.putImageData(imgData, 0, 0);

  // Crisp white track boundary lines + subtle red inner edge accent
  rctx.fillStyle = '#f1f5f9';
  rctx.fillRect(14, 0, 12, 512);
  rctx.fillRect(486, 0, 12, 512);

  // Subtle dashed center divider line
  rctx.fillStyle = 'rgba(241, 245, 249, 0.28)';
  for (let y = 16; y < 512; y += 64) {
    rctx.fillRect(253, y, 6, 28);
  }

  const asphaltMap = new THREE.CanvasTexture(roadCanvas);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = aniso;

  // Asphalt roughness map (linear NoColorSpace)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 256;
  const rgCtx = roughCanvas.getContext('2d')!;
  const rgImg = rgCtx.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const x = i % 256;
    const nx = x / 256;
    const groove =
      Math.exp(-Math.pow((nx - 0.34) * 9, 2)) +
      Math.exp(-Math.pow((nx - 0.66) * 9, 2));
    const v = Math.floor(205 - groove * 48 + (Math.random() - 0.5) * 35);
    const clamped = Math.max(85, Math.min(245, v));
    rgImg.data[i * 4] = clamped;
    rgImg.data[i * 4 + 1] = clamped;
    rgImg.data[i * 4 + 2] = clamped;
    rgImg.data[i * 4 + 3] = 255;
  }
  rgCtx.putImageData(rgImg, 0, 0);
  const asphaltRoughnessMap = new THREE.CanvasTexture(roughCanvas);
  asphaltRoughnessMap.wrapS = THREE.RepeatWrapping;
  asphaltRoughnessMap.wrapT = THREE.RepeatWrapping;
  asphaltRoughnessMap.anisotropy = aniso;

  // 2. FIA Red-and-White Curb Rumble Strip
  const curbCanvas = document.createElement('canvas');
  curbCanvas.width = 128;
  curbCanvas.height = 256;
  const cctx = curbCanvas.getContext('2d')!;
  cctx.fillStyle = '#dc2626';
  cctx.fillRect(0, 0, 128, 128);
  cctx.fillStyle = '#f8fafc';
  cctx.fillRect(0, 128, 128, 128);
  cctx.fillStyle = 'rgba(0,0,0,0.16)';
  cctx.fillRect(0, 0, 14, 256);
  cctx.fillRect(114, 0, 14, 256);

  const curbMap = new THREE.CanvasTexture(curbCanvas);
  curbMap.colorSpace = THREE.SRGBColorSpace;
  curbMap.wrapS = THREE.RepeatWrapping;
  curbMap.wrapT = THREE.RepeatWrapping;
  curbMap.anisotropy = aniso;

  // 3. Checkered Start/Finish Line
  const finCanvas = document.createElement('canvas');
  finCanvas.width = 512;
  finCanvas.height = 128;
  const fctx = finCanvas.getContext('2d')!;
  const sq = 32;
  for (let y = 0; y < 128; y += sq) {
    for (let x = 0; x < 512; x += sq) {
      const dark = ((x / sq) + (y / sq)) % 2 === 0;
      fctx.fillStyle = dark ? '#0f172a' : '#f8fafc';
      fctx.fillRect(x, y, sq, sq);
    }
  }
  const finishLineMap = new THREE.CanvasTexture(finCanvas);
  finishLineMap.colorSpace = THREE.SRGBColorSpace;
  finishLineMap.anisotropy = aniso;

  // 4. Carbon Fiber Weave Texture
  const carbCanvas = document.createElement('canvas');
  carbCanvas.width = 64;
  carbCanvas.height = 64;
  const cbCtx = carbCanvas.getContext('2d')!;
  cbCtx.fillStyle = '#12151c';
  cbCtx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 8) {
    for (let x = 0; x < 64; x += 8) {
      cbCtx.fillStyle = (x + y) % 16 === 0 ? '#202634' : '#0d1016';
      cbCtx.fillRect(x, y, 7, 7);
    }
  }
  const carbonMap = new THREE.CanvasTexture(carbCanvas);
  carbonMap.colorSpace = THREE.SRGBColorSpace;
  carbonMap.wrapS = THREE.RepeatWrapping;
  carbonMap.wrapT = THREE.RepeatWrapping;
  carbonMap.repeat.set(6, 6);

  // 5. Tire Tread Texture
  const tireCanvas = document.createElement('canvas');
  tireCanvas.width = 128;
  tireCanvas.height = 256;
  const tctx = tireCanvas.getContext('2d')!;
  tctx.fillStyle = '#181a20';
  tctx.fillRect(0, 0, 128, 256);
  tctx.fillStyle = '#0c0e12';
  tctx.fillRect(28, 0, 8, 256);
  tctx.fillRect(60, 0, 8, 256);
  tctx.fillRect(92, 0, 8, 256);
  for (let y = 0; y < 256; y += 24) {
    tctx.fillRect(8, y, 20, 6);
    tctx.fillRect(100, y + 12, 20, 6);
  }
  const tireTreadMap = new THREE.CanvasTexture(tireCanvas);
  tireTreadMap.colorSpace = THREE.SRGBColorSpace;
  tireTreadMap.wrapS = THREE.RepeatWrapping;
  tireTreadMap.wrapT = THREE.RepeatWrapping;

  // 6. Soft Radial Contact Shadow
  const shadCanvas = document.createElement('canvas');
  shadCanvas.width = 256;
  shadCanvas.height = 256;
  const sctx = shadCanvas.getContext('2d')!;
  const grad = sctx.createRadialGradient(128, 128, 24, 128, 128, 124);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.86)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.5)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 256, 256);
  const contactShadowMap = new THREE.CanvasTexture(shadCanvas);

  // 7. Textured Motorsport Turf / Grass Terrain
  const grassCanvas = document.createElement('canvas');
  grassCanvas.width = 256;
  grassCanvas.height = 256;
  const gctx = grassCanvas.getContext('2d')!;
  gctx.fillStyle = '#2d4227';
  gctx.fillRect(0, 0, 256, 256);
  // Subtle mowed turf stripes + organic blades
  gctx.fillStyle = 'rgba(255,255,255,0.035)';
  for (let y = 0; y < 256; y += 32) {
    gctx.fillRect(0, y, 256, 16);
  }
  for (let i = 0; i < 2400; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    gctx.fillStyle =
      i % 2 === 0 ? 'rgba(18, 30, 16, 0.28)' : 'rgba(92, 128, 68, 0.22)';
    gctx.fillRect(gx, gy, 2, 2);
  }
  const terrainGrassMap = new THREE.CanvasTexture(grassCanvas);
  terrainGrassMap.colorSpace = THREE.SRGBColorSpace;
  terrainGrassMap.wrapS = THREE.RepeatWrapping;
  terrainGrassMap.wrapT = THREE.RepeatWrapping;
  terrainGrassMap.repeat.set(160, 160);
  terrainGrassMap.anisotropy = aniso;

  // 8. Corner Directional Chevron Sign Texture
  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 256;
  chevCanvas.height = 128;
  const chCtx = chevCanvas.getContext('2d')!;
  chCtx.fillStyle = '#111827';
  chCtx.fillRect(0, 0, 256, 128);
  chCtx.fillStyle = '#f59e0b';
  chCtx.beginPath();
  chCtx.moveTo(45, 16);
  chCtx.lineTo(115, 16);
  chCtx.lineTo(175, 64);
  chCtx.lineTo(115, 112);
  chCtx.lineTo(45, 112);
  chCtx.lineTo(105, 64);
  chCtx.closePath();
  chCtx.fill();

  chCtx.fillStyle = '#f8fafc';
  chCtx.beginPath();
  chCtx.moveTo(145, 16);
  chCtx.lineTo(195, 16);
  chCtx.lineTo(240, 64);
  chCtx.lineTo(195, 112);
  chCtx.lineTo(145, 112);
  chCtx.lineTo(190, 64);
  chCtx.closePath();
  chCtx.fill();

  const chevronSignMap = new THREE.CanvasTexture(chevCanvas);
  chevronSignMap.colorSpace = THREE.SRGBColorSpace;
  chevronSignMap.anisotropy = aniso;

  return {
    asphaltMap,
    asphaltRoughnessMap,
    curbMap,
    finishLineMap,
    carbonMap,
    tireTreadMap,
    contactShadowMap,
    terrainGrassMap,
    chevronSignMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltRoughnessMap.dispose();
      curbMap.dispose();
      finishLineMap.dispose();
      carbonMap.dispose();
      tireTreadMap.dispose();
      contactShadowMap.dispose();
      terrainGrassMap.dispose();
      chevronSignMap.dispose();
    },
  };
}

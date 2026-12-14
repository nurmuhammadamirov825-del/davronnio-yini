import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  kind: 'smoke' | 'spray' | 'spark';
}

export class ParticleSystem {
  public readonly group = new THREE.Group();

  private readonly maxSmoke = 160;
  private readonly smokePool: ParticleSlot[] = [];
  private readonly smokeMesh: THREE.InstancedMesh;
  private readonly smokeMat: THREE.MeshBasicMaterial;
  private smokeCursor = 0;

  private readonly maxSparks = 80;
  private readonly sparkPool: ParticleSlot[] = [];
  private readonly sparkMesh: THREE.InstancedMesh;
  private readonly sparkMat: THREE.MeshBasicMaterial;
  private sparkCursor = 0;

  // Rain streaks
  private readonly rainCount = 750;
  private readonly rainPositions: Float32Array;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.PointsMaterial;
  private readonly rainPoints: THREE.Points;

  // High-speed aerodynamic wind streaks
  private readonly streakCount = 48;
  private readonly streakMesh: THREE.InstancedMesh;
  private readonly streakMat: THREE.MeshBasicMaterial;
  private readonly streakOffsets: Array<{ rx: number; ry: number; z: number; speed: number }> = [];

  private readonly dummy = new THREE.Object3D();
  private readonly tempColor = new THREE.Color();

  constructor() {
    const smokeGeo = new THREE.DodecahedronGeometry(0.32, 0);
    this.smokeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, this.smokeMat, this.maxSmoke);
    this.smokeMesh.frustumCulled = false;
    this.group.add(this.smokeMesh);

    for (let i = 0; i < this.maxSmoke; i++) {
      this.smokePool.push({
        active: false,
        life: 0,
        maxLife: 0.6,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        kind: 'smoke',
      });
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
      this.smokeMesh.setColorAt(i, this.tempColor.setHex(0xd1d5db));
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
    this.smokeMesh.computeBoundingSphere();

    // Sparks
    const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.28);
    this.sparkMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.sparkMesh = new THREE.InstancedMesh(sparkGeo, this.sparkMat, this.maxSparks);
    this.sparkMesh.frustumCulled = false;
    this.group.add(this.sparkMesh);

    for (let i = 0; i < this.maxSparks; i++) {
      this.sparkPool.push({
        active: false,
        life: 0,
        maxLife: 0.35,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        size: 1,
        kind: 'spark',
      });
      this.dummy.position.set(0, -50, 0);
      this.dummy.scale.setScalar(0.001);
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;
    this.sparkMesh.computeBoundingSphere();

    // Rain
    this.rainPositions = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 68;
      this.rainPositions[i * 3 + 1] = Math.random() * 24;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 68;
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.rainPositions, 3),
    );
    this.rainMat = new THREE.PointsMaterial({
      color: 0xcbd5e1,
      size: 0.22,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(this.rainGeo, this.rainMat);
    this.rainPoints.frustumCulled = false;
    this.group.add(this.rainPoints);

    // Speed Wind Streaks
    const streakGeo = new THREE.BoxGeometry(0.025, 0.025, 2.8);
    this.streakMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.streakMesh = new THREE.InstancedMesh(streakGeo, this.streakMat, this.streakCount);
    this.streakMesh.frustumCulled = false;
    this.group.add(this.streakMesh);

    for (let i = 0; i < this.streakCount; i++) {
      const angle = (i / this.streakCount) * Math.PI * 2;
      const rad = 3.6 + (i % 4) * 1.4;
      this.streakOffsets.push({
        rx: Math.cos(angle) * rad,
        ry: 0.7 + Math.abs(Math.sin(angle)) * 2.5,
        z: (Math.random() - 0.5) * 32,
        speed: 26 + (i % 5) * 6,
      });
    }
    this.streakMesh.computeBoundingSphere();
  }

  public emitSmoke(
    x: number,
    y: number,
    z: number,
    vx: number,
    vz: number,
    isWetSpray: boolean,
  ) {
    const slot = this.smokePool[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.maxSmoke;

    slot.active = true;
    slot.life = 0;
    slot.maxLife = isWetSpray ? 0.42 : 0.65;
    slot.x = x + (Math.random() - 0.5) * 0.25;
    slot.y = y;
    slot.z = z + (Math.random() - 0.5) * 0.25;
    slot.vx = vx + (Math.random() - 0.5) * 1.6;
    slot.vy = isWetSpray ? 1.8 + Math.random() * 1.4 : 0.9 + Math.random() * 0.8;
    slot.vz = vz + (Math.random() - 0.5) * 1.6;
    slot.size = isWetSpray ? 0.65 : 0.9;
    slot.kind = isWetSpray ? 'spray' : 'smoke';

    this.tempColor.setHex(isWetSpray ? 0xdbeafe : 0xd1d5db);
    this.smokeMesh.setColorAt(
      (this.smokeCursor - 1 + this.maxSmoke) % this.maxSmoke,
      this.tempColor,
    );
    if (this.smokeMesh.instanceColor) this.smokeMesh.instanceColor.needsUpdate = true;
  }

  public emitSparks(x: number, y: number, z: number, count = 14) {
    for (let i = 0; i < count; i++) {
      const slot = this.sparkPool[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.maxSparks;

      slot.active = true;
      slot.life = 0;
      slot.maxLife = 0.25 + Math.random() * 0.22;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = (Math.random() - 0.5) * 18;
      slot.vy = 3 + Math.random() * 8;
      slot.vz = (Math.random() - 0.5) * 18;
      slot.size = 0.8 + Math.random() * 0.7;
    }
  }

  public update(
    dt: number,
    focusX: number,
    focusZ: number,
    focusYaw: number,
    speedKmh: number,
    nitroActive: boolean,
    rainIntensity: number,
  ) {
    // Update smoke/spray
    for (let i = 0; i < this.maxSmoke; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const prog = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.kind === 'spray') p.vy -= 4.5 * dt;

      const s = p.size * (0.6 + prog * 1.9) * (1 - prog * 0.35);
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(prog * 2, prog * 3, 0);
      this.dummy.scale.setScalar(Math.max(0.01, s));
      this.dummy.updateMatrix();
      this.smokeMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.smokeMesh.instanceMatrix.needsUpdate = true;

    // Update sparks
    for (let i = 0; i < this.maxSparks; i++) {
      const p = this.sparkPool[i];
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        this.dummy.position.set(0, -50, 0);
        this.dummy.scale.setScalar(0.001);
        this.dummy.updateMatrix();
        this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      const prog = p.life / p.maxLife;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy -= 19.6 * dt;
      if (p.y < 0.05) {
        p.y = 0.05;
        p.vy *= -0.4;
      }
      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.lookAt(p.x + p.vx, p.y + p.vy, p.z + p.vz);
      this.dummy.scale.setScalar(p.size * (1 - prog));
      this.dummy.updateMatrix();
      this.sparkMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.sparkMesh.instanceMatrix.needsUpdate = true;

    // Update rain streaks
    this.rainMat.opacity = rainIntensity * 0.68;
    this.rainPoints.visible = rainIntensity > 0.03;
    if (this.rainPoints.visible) {
      const fallSpeed = 32;
      const windX = -5;
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 3;
        let rx = this.rainPositions[idx] + windX * dt;
        let ry = this.rainPositions[idx + 1] - fallSpeed * dt;
        let rz = this.rainPositions[idx + 2];

        if (ry < 0) {
          ry = 22 + Math.random() * 4;
          rx = focusX + (Math.random() - 0.5) * 68;
          rz = focusZ + (Math.random() - 0.5) * 68;
        }
        if (rx - focusX > 36) rx -= 72;
        if (rx - focusX < -36) rx += 72;
        if (rz - focusZ > 36) rz -= 72;
        if (rz - focusZ < -36) rz += 72;

        this.rainPositions[idx] = rx;
        this.rainPositions[idx + 1] = ry;
        this.rainPositions[idx + 2] = rz;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    }

    // High-speed wind streaks
    const speedFactor = Math.max(0, Math.min(1, (speedKmh - 165) / 130));
    const streakAlpha = nitroActive ? Math.max(0.32, speedFactor * 0.36) : speedFactor * 0.25;
    this.streakMat.opacity = streakAlpha;
    this.streakMesh.visible = streakAlpha > 0.02;

    if (this.streakMesh.visible) {
      const fwdX = -Math.sin(focusYaw);
      const fwdZ = -Math.cos(focusYaw);
      const rightX = Math.cos(focusYaw);
      const rightZ = -Math.sin(focusYaw);

      for (let i = 0; i < this.streakCount; i++) {
        const st = this.streakOffsets[i];
        st.z += st.speed * (1 + speedFactor) * dt;
        if (st.z > 12) st.z = -24;

        this.dummy.position.set(
          focusX + rightX * st.rx - fwdX * st.z,
          st.ry,
          focusZ + rightZ * st.rx - fwdZ * st.z,
        );
        this.dummy.rotation.set(0, focusYaw, 0);
        this.dummy.scale.set(1, 1, 0.8 + speedFactor * 1.4);
        this.dummy.updateMatrix();
        this.streakMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.streakMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose() {
    this.smokeMesh.geometry.dispose();
    this.smokeMat.dispose();
    this.sparkMesh.geometry.dispose();
    this.sparkMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
    this.streakMesh.geometry.dispose();
    this.streakMat.dispose();
  }
}

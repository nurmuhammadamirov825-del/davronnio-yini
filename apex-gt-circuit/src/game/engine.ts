import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type {
  CameraMode,
  CarSpec,
  GamePhase,
  HudTelemetry,
  InputState,
  RaceFinishResult,
  TimeMode,
  WeatherMode,
} from './types';
import { createProceduralTextures, type ProceduralTextureSet } from './textures';
import { createProceduralSkyDome, type ProceduralSkyDome } from './sky';
import { buildGTCarMesh, PLAYABLE_CARS, type CarMeshRig } from './carModel';
import { buildCircuit, type CircuitBuildResult } from './track';
import {
  computeAiInput,
  createVehicleState,
  resolveCarCollisions,
  stepVehiclePhysics,
  type VehicleState,
} from './physics';
import { ParticleSystem } from './particles';
import { RaceAudioEngine } from './audio';

export interface EngineCallbacks {
  onTelemetry: (t: HudTelemetry) => void;
  onPhaseChange: (p: GamePhase) => void;
  onFinish: (r: RaceFinishResult) => void;
  onWebGLContextError: (lost: boolean) => void;
}

const TOTAL_LAPS = 3;
const AI_COUNT = 5;
const RECORD_STORAGE_KEY = 'apex_gt_best_lap_ms_v1';

// Pre-allocated math helpers for zero-GC render loop
const _camDesiredPos = new THREE.Vector3();
const _camLookAt = new THREE.Vector3();
const _skyDay = new THREE.Color(0x9ec9f2);
const _skyDusk = new THREE.Color(0xd97d54);
const _skyNight = new THREE.Color(0x070b16);
const _skyRainTint = new THREE.Color(0x475569);
const _skyColor = new THREE.Color();

const _sunDay = new THREE.Color(0xfff1d6);
const _sunDusk = new THREE.Color(0xff9e5e);
const _sunNight = new THREE.Color(0x4a6fa5);
const _sunColor = new THREE.Color();

const _hemiSkyDay = new THREE.Color(0x93c5fd);
const _hemiSkyNight = new THREE.Color(0x1e293b);
const _hemiGroundDay = new THREE.Color(0x3b4d32);
const _hemiGroundNight = new THREE.Color(0x0b0f19);

export class RacingEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private textures: ProceduralTextureSet;
  private skyDome: ProceduralSkyDome;
  private circuit: CircuitBuildResult;
  private particles: ParticleSystem;
  public readonly audio = new RaceAudioEngine();

  private vehicles: VehicleState[] = [];
  private carRigs: CarMeshRig[] = [];

  private phase: GamePhase = 'title';
  private selectedCar: CarSpec = PLAYABLE_CARS[0];
  private cameraMode: CameraMode = 'chase';
  private timeMode: TimeMode = 'auto';
  private weatherMode: WeatherMode = 'auto';

  private headlightsOn = false;
  private userOverrodeHeadlights = false;

  // Dynamic environment values
  private envCycleTime = 8; // Start near late afternoon/golden hour
  private weatherCycleTime = 0;
  private nightFactor = 0.08;
  private wetness = 0.0;

  // Race timing
  private countdownTimer = 3.4;
  private lastCountdownBeep = 4;
  private raceTimeMs = 0;
  private lapStartMs = 0;
  private prevLap = 0;
  private currentLapMs = 0;
  private bestLapMs: number | null = null;
  private hitstopTimer = 0;
  private shakeIntensity = 0;

  // Input state
  private keyInput: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    nitro: false,
    handbrake: false,
  };
  private touchInput: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    nitro: false,
    handbrake: false,
  };
  private mergedInput: InputState = {
    throttle: false,
    brake: false,
    left: false,
    right: false,
    nitro: false,
    handbrake: false,
  };

  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private hudEmitAccum = 0;
  private titleOrbitAngle = 0.4;
  private contextLost = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    // Load saved best lap from localStorage
    try {
      const saved = localStorage.getItem(RECORD_STORAGE_KEY);
      if (saved) {
        const num = Number(saved);
        if (Number.isFinite(num) && num > 1000) this.bestLapMs = num;
      }
    } catch {
      // Ignore storage errors
    }

    // 1. Software-WebGL probe
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer Setup
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );

    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestored);

    // 3. Scene, Camera, Fog, Studio Environment Map
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9ec9f2);
    this.fog = new THREE.FogExp2(0x9ec9f2, 0.0022);
    this.scene.fog = this.fog;

    const aspect =
      (container.clientWidth || window.innerWidth) /
      (container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(64, aspect, 0.2, 1200);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmremGenerator.fromScene(
      new RoomEnvironment(),
      0.04,
    ).texture;
    pmremGenerator.dispose();

    // 4. Balanced 3-Point Warm/Cool Lighting Rig
    this.hemiLight = new THREE.HemisphereLight(0x93c5fd, 0x3b4d32, 0.85);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d6, 2.1);
    this.sunLight.position.set(60, 85, 45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 2048;
    this.sunLight.shadow.mapSize.height = 2048;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 260;
    const d = 62;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.rimLight = new THREE.DirectionalLight(0x60a5fa, 0.45);
    this.rimLight.position.set(-50, 35, -60);
    this.scene.add(this.rimLight);

    // 5. Procedural Textures, SkyDome, Circuit & Particles
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.skyDome = createProceduralSkyDome();
    this.scene.add(this.skyDome.mesh);
    this.circuit = buildCircuit(this.textures, this.isSoftwareGl);
    this.scene.add(this.circuit.group);

    this.particles = new ParticleSystem();
    this.scene.add(this.particles.group);

    // 6. Initialize Vehicles on Grid
    this.spawnGrid();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 7. Listeners & Start Loop
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);

    this.lastTime = performance.now();
    this.tick();
  }

  private spawnGrid() {
    // Clean up existing car meshes
    for (const rig of this.carRigs) {
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.carRigs = [];
    this.vehicles = [];

    // AI pool (other cars excluding player's exact spec, plus variations)
    const aiPalette = [
      { ...PLAYABLE_CARS[1], id: 'ai-1', name: 'Cobalt AI' },
      { ...PLAYABLE_CARS[2], id: 'ai-2', name: 'Emerald AI' },
      { ...PLAYABLE_CARS[3], id: 'ai-3', name: 'Obsidian AI' },
      {
        ...PLAYABLE_CARS[0],
        id: 'ai-4',
        name: 'Solaris GT',
        paintColor: 0xeab308,
        paintHex: '#eab308',
        accentColor: 0x111827,
      },
      {
        ...PLAYABLE_CARS[1],
        id: 'ai-5',
        name: 'Silver Arrow',
        paintColor: 0xcbd5e1,
        paintHex: '#cbd5e1',
        accentColor: 0xdc2626,
      },
    ].filter((c) => c.paintColor !== this.selectedCar.paintColor || c.id !== 'ai-1');

    // Place 5 AI cars in slots 0..4, player in slot 5 (back row, exciting overtakes!)
    for (let i = 0; i < AI_COUNT; i++) {
      const spec = aiPalette[i % aiPalette.length];
      const v = createVehicleState(`ai-${i}`, spec, false, i, this.circuit);
      const rig = buildGTCarMesh(spec, this.textures, {
        isPlayer: false,
        isSoftwareGl: this.isSoftwareGl,
      });
      this.vehicles.push(v);
      this.carRigs.push(rig);
      this.scene.add(rig.root);
    }

    const playerState = createVehicleState(
      'player',
      this.selectedCar,
      true,
      AI_COUNT,
      this.circuit,
    );
    const playerRig = buildGTCarMesh(this.selectedCar, this.textures, {
      isPlayer: true,
      isSoftwareGl: this.isSoftwareGl,
    });
    this.vehicles.push(playerState);
    this.carRigs.push(playerRig);
    this.scene.add(playerRig.root);

    this.syncVehicleMeshes(0);
  }

  public setSelectedCar(spec: CarSpec) {
    this.selectedCar = spec;
    if (this.phase === 'title') {
      this.spawnGrid();
      this.emitTelemetryNow();
    }
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public setTimeMode(mode: TimeMode) {
    this.timeMode = mode;
    if (mode === 'day') this.nightFactor = 0.05;
    if (mode === 'night') this.nightFactor = 1.0;
  }

  public setWeatherMode(mode: WeatherMode) {
    this.weatherMode = mode;
    if (mode === 'clear') this.wetness = 0.0;
    if (mode === 'rain') this.wetness = 1.0;
  }

  public toggleHeadlights() {
    this.headlightsOn = !this.headlightsOn;
    this.userOverrodeHeadlights = true;
    this.emitTelemetryNow();
  }

  public setTouchControl(key: keyof InputState, active: boolean) {
    this.touchInput[key] = active;
  }

  public startRace() {
    this.audio.init();
    this.spawnGrid();
    this.raceTimeMs = 0;
    this.lapStartMs = 0;
    this.currentLapMs = 0;
    this.prevLap = 0;
    this.countdownTimer = 3.2;
    this.lastCountdownBeep = 4;
    this.hitstopTimer = 0;
    this.shakeIntensity = 0;
    this.userOverrodeHeadlights = false;
    this.circuit.setStartLights('red1');
    this.setPhase('countdown');
  }

  public pauseRace() {
    if (this.phase === 'racing' || this.phase === 'countdown') {
      this.setPhase('paused');
    }
  }

  public resumeRace() {
    if (this.phase === 'paused') {
      this.audio.init();
      this.lastTime = performance.now();
      this.setPhase(this.countdownTimer > 0 ? 'countdown' : 'racing');
    }
  }

  public returnToTitle() {
    this.circuit.setStartLights('off');
    this.spawnGrid();
    this.setPhase('title');
  }

  private setPhase(p: GamePhase) {
    this.phase = p;
    this.callbacks.onPhaseChange(p);
    this.emitTelemetryNow();
  }

  private onContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onWebGLContextError(true);
  };

  private onContextRestored = () => {
    this.contextLost = false;
    this.callbacks.onWebGLContextError(false);
  };

  private onResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
  };

  private onWindowBlur = () => {
    this.keyInput.throttle = false;
    this.keyInput.brake = false;
    this.keyInput.left = false;
    this.keyInput.right = false;
    this.keyInput.nitro = false;
    this.keyInput.handbrake = false;
  };

  private onKeyDown = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keyInput.throttle = true;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keyInput.brake = true;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keyInput.left = true;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keyInput.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keyInput.nitro = true;
        break;
      case 'Space':
        if (this.phase === 'racing' || this.phase === 'countdown') {
          e.preventDefault();
          this.keyInput.handbrake = true;
        }
        break;
      case 'KeyL':
        if (!e.repeat) this.toggleHeadlights();
        break;
      case 'KeyC':
        if (!e.repeat) {
          const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
          const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
          this.cameraMode = next;
        }
        break;
      case 'Escape':
      case 'KeyP':
        if (!e.repeat) {
          if (this.phase === 'racing' || this.phase === 'countdown') {
            this.pauseRace();
          } else if (this.phase === 'paused') {
            this.resumeRace();
          }
        }
        break;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    switch (e.code) {
      case 'KeyW':
      case 'ArrowUp':
        this.keyInput.throttle = false;
        break;
      case 'KeyS':
      case 'ArrowDown':
        this.keyInput.brake = false;
        break;
      case 'KeyA':
      case 'ArrowLeft':
        this.keyInput.left = false;
        break;
      case 'KeyD':
      case 'ArrowRight':
        this.keyInput.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        this.keyInput.nitro = false;
        break;
      case 'Space':
        this.keyInput.handbrake = false;
        break;
    }
  };

  private updateEnvironment(dt: number) {
    // 1. Time of Day interpolation
    let targetNight = 0.08;
    if (this.timeMode === 'auto') {
      this.envCycleTime += dt;
      // Full day->dusk->night->dawn cycle in ~90s
      const phase = (Math.sin(this.envCycleTime * 0.07 - 0.8) + 1) * 0.5;
      targetNight = THREE.MathUtils.smoothstep(phase, 0.15, 0.85);
    } else if (this.timeMode === 'day') {
      targetNight = 0.02;
    } else {
      targetNight = 1.0;
    }
    this.nightFactor = THREE.MathUtils.damp(this.nightFactor, targetNight, 1.4, dt);

    // 2. Weather interpolation
    let targetWet = 0.0;
    if (this.weatherMode === 'auto') {
      this.weatherCycleTime += dt;
      // Alternates smoothly between clear and rain
      const wWave = Math.sin(this.weatherCycleTime * 0.095 - 1.1);
      targetWet = THREE.MathUtils.clamp((wWave - 0.05) * 1.8, 0, 1);
    } else if (this.weatherMode === 'clear') {
      targetWet = 0.0;
    } else {
      targetWet = 1.0;
    }
    this.wetness = THREE.MathUtils.damp(this.wetness, targetWet, 0.9, dt);

    // Auto-enable headlights at dusk/night or heavy rain unless player manually toggled
    if (!this.userOverrodeHeadlights) {
      this.headlightsOn = this.nightFactor > 0.36 || this.wetness > 0.55;
    }

    // 3. Sky, Fog & Three-point Light Temperature Interpolation
    if (this.nightFactor < 0.5) {
      const t = this.nightFactor * 2;
      _skyColor.copy(_skyDay).lerp(_skyDusk, t);
      _sunColor.copy(_sunDay).lerp(_sunDusk, t);
    } else {
      const t = (this.nightFactor - 0.5) * 2;
      _skyColor.copy(_skyDusk).lerp(_skyNight, t);
      _sunColor.copy(_sunDusk).lerp(_sunNight, t);
    }
    // Overcast rain darkening
    _skyColor.lerp(_skyRainTint, this.wetness * (1 - this.nightFactor * 0.65) * 0.55);

    const player = this.vehicles[this.vehicles.length - 1];
    this.skyDome.update(
      player ? player.x : 0,
      player ? player.z : 0,
      this.nightFactor,
      this.wetness,
      performance.now() * 0.001,
    );
    this.skyDome.getHorizonColor(_skyColor);
    (this.scene.background as THREE.Color).copy(_skyColor);
    this.fog.color.copy(_skyColor);
    this.fog.density = 0.0016 + this.wetness * 0.002 + this.nightFactor * 0.001;

    this.sunLight.color.copy(_sunColor);
    this.sunLight.intensity = THREE.MathUtils.lerp(2.25, 0.4, this.nightFactor) * (1 - this.wetness * 0.32);

    this.hemiLight.color.copy(_hemiSkyDay).lerp(_hemiSkyNight, this.nightFactor);
    this.hemiLight.groundColor.copy(_hemiGroundDay).lerp(_hemiGroundNight, this.nightFactor);
    this.hemiLight.intensity = THREE.MathUtils.lerp(0.88, 0.36, this.nightFactor);

    this.scene.environmentIntensity = THREE.MathUtils.lerp(1.05, 0.4, this.nightFactor);
    this.circuit.setEnvironmentState(this.wetness, this.nightFactor);
  }

  private syncVehicleMeshes(timeSec: number) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      const rig = this.carRigs[i];

      rig.root.position.set(v.x, v.y, v.z);
      rig.root.rotation.y = v.yaw;

      rig.bodyGroup.rotation.x = v.pitch;
      rig.bodyGroup.rotation.z = v.roll;

      rig.wheelSteerFL.rotation.y = v.steerAngle;
      rig.wheelSteerFR.rotation.y = v.steerAngle;

      for (const w of rig.wheelsSpin) {
        w.rotation.x = -v.wheelSpinAngle;
      }

      const lightsActive = v.isPlayer
        ? this.headlightsOn
        : this.nightFactor > 0.3 || this.wetness > 0.45;
      rig.setHeadlights(lightsActive, this.nightFactor);
      rig.setBraking(v.braking, Math.abs(v.forwardSpeed) * 3.6);
      rig.setNitro(v.nitroActive, timeSec);
    }
  }

  private updateCamera(dt: number, timeSec: number) {
    const player = this.vehicles[this.vehicles.length - 1];
    if (!player) return;

    if (this.phase === 'title') {
      this.titleOrbitAngle += dt * 0.22;
      const radius = 8.4;
      const cx = player.x + Math.sin(this.titleOrbitAngle) * radius;
      const cz = player.z + Math.cos(this.titleOrbitAngle) * radius;
      this.camera.position.set(cx, 2.75 + Math.sin(timeSec * 0.6) * 0.28, cz);
      this.camera.lookAt(player.x, 0.85, player.z);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 48, 6, dt);
      this.camera.updateProjectionMatrix();
      return;
    }

    const fwdX = -Math.sin(player.yaw);
    const fwdZ = -Math.cos(player.yaw);
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);

    const speedRatio = Math.min(1.2, Math.abs(player.forwardSpeed) / 78);

    // Camera shake decay
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.002) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 12, dt);
    }

    if (this.cameraMode === 'chase') {
      const dist = 6.9 + speedRatio * 1.15;
      const height = 2.65 + speedRatio * 0.25;
      _camDesiredPos.set(
        player.x - fwdX * dist + rightX * (player.lateralSpeed * 0.04) + shakeX,
        player.y + height + shakeY,
        player.z - fwdZ * dist + rightZ * (player.lateralSpeed * 0.04),
      );
      _camLookAt.set(
        player.x + fwdX * 7.5,
        player.y + 1.05,
        player.z + fwdZ * 7.5,
      );
      // Smooth spring-damped chase cam
      const dampLambda = 11.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, _camDesiredPos.x, dampLambda, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, _camDesiredPos.y, dampLambda, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, _camDesiredPos.z, dampLambda, dt);
      this.camera.lookAt(_camLookAt);

      const targetFov = 62 + speedRatio * 14 + (player.nitroActive ? 5 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    } else if (this.cameraMode === 'hood') {
      this.camera.position.set(
        player.x + fwdX * 0.85 + shakeX * 0.4,
        player.y + 1.12 + shakeY * 0.4,
        player.z + fwdZ * 0.85,
      );
      _camLookAt.set(
        player.x + fwdX * 22,
        player.y + 0.95,
        player.z + fwdZ * 22,
      );
      this.camera.lookAt(_camLookAt);

      const targetFov = 68 + speedRatio * 14 + (player.nitroActive ? 6 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    } else {
      // Cockpit / Roof cam
      this.camera.position.set(
        player.x + fwdX * 0.15 + shakeX * 0.35,
        player.y + 1.38 + shakeY * 0.35,
        player.z + fwdZ * 0.15,
      );
      _camLookAt.set(
        player.x + fwdX * 20,
        player.y + 1.08,
        player.z + fwdZ * 20,
      );
      this.camera.lookAt(_camLookAt);

      const targetFov = 65 + speedRatio * 12 + (player.nitroActive ? 5 : 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 8, dt);
      this.camera.updateProjectionMatrix();
    }

    // Keep Directional sun shadow frustum centered on player car
    this.sunLight.position.set(player.x + 55, 85, player.z + 45);
    this.sunLight.target.position.set(player.x, 0, player.z);
    this.sunLight.target.updateMatrixWorld();
  }

  private getRankings(): VehicleState[] {
    return [...this.vehicles].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });
  }

  private emitTelemetryNow(wrongWay = false) {
    const player = this.vehicles[this.vehicles.length - 1];
    if (!player) return;

    const ranked = this.getRankings();
    const position = ranked.findIndex((v) => v.isPlayer) + 1;

    const { minX, maxX, minZ, maxZ } = this.circuit.bounds;
    const spanX = maxX - minX;
    const spanZ = maxZ - minZ;

    const aiNormPos = this.vehicles
      .filter((v) => !v.isPlayer)
      .map((v) => ({
        x: ((v.x - minX) / spanX) * 100,
        z: ((v.z - minZ) / spanZ) * 100,
        color: v.spec.paintHex,
      }));

    const weatherLabel =
      this.wetness > 0.58
        ? "Yomg'ir (Sirpanchiq)"
        : this.wetness > 0.2
          ? 'Nam asfalt'
          : 'Quruq yo‘l';
    const timeLabel =
      this.nightFactor > 0.65
        ? 'Tun'
        : this.nightFactor > 0.28
          ? 'Shom'
          : 'Kunduz';

    this.callbacks.onTelemetry({
      speedKmh: Math.round(Math.abs(player.forwardSpeed) * 3.6),
      rpm: Math.round(player.rpm),
      maxRpm: 8500,
      gear: player.gear,
      nitro: Math.round(player.nitro),
      nitroActive: player.nitroActive,
      headlightsOn: this.headlightsOn,
      cameraMode: this.cameraMode,
      lap: Math.min(TOTAL_LAPS, Math.max(1, player.lap)),
      totalLaps: TOTAL_LAPS,
      position,
      totalCars: this.vehicles.length,
      raceTimeMs: this.raceTimeMs,
      currentLapMs: this.currentLapMs,
      bestLapMs: this.bestLapMs,
      countdownValue: Math.ceil(Math.max(0, this.countdownTimer)),
      surface: player.surface,
      slipIntensity: player.slipIntensity,
      wetness: this.wetness,
      nightFactor: this.nightFactor,
      weatherLabel,
      timeLabel,
      wrongWay,
      playerNormPos: {
        x: ((player.x - minX) / spanX) * 100,
        z: ((player.z - minZ) / spanZ) * 100,
        yaw: player.yaw,
      },
      aiNormPos,
    });
  }

  private scheduleNextFrame() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick() {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);
    const timeSec = now * 0.001;

    if (!this.contextLost) {
      // Merge keyboard + touch inputs
      this.mergedInput.throttle = this.keyInput.throttle || this.touchInput.throttle;
      this.mergedInput.brake = this.keyInput.brake || this.touchInput.brake;
      this.mergedInput.left = this.keyInput.left || this.touchInput.left;
      this.mergedInput.right = this.keyInput.right || this.touchInput.right;
      this.mergedInput.nitro = this.keyInput.nitro || this.touchInput.nitro;
      this.mergedInput.handbrake = this.keyInput.handbrake || this.touchInput.handbrake;

      if (this.phase !== 'paused') {
        this.updateEnvironment(dt);
      }

      let wrongWay = false;
      const player = this.vehicles[this.vehicles.length - 1];

      if (this.phase === 'countdown') {
        this.countdownTimer -= dt;
        const secLeft = Math.ceil(this.countdownTimer);
        if (secLeft < this.lastCountdownBeep && secLeft >= 1) {
          this.lastCountdownBeep = secLeft;
          this.audio.playCountdownTone(false);
          if (secLeft === 3) this.circuit.setStartLights('red1');
          if (secLeft === 2) this.circuit.setStartLights('red2');
          if (secLeft === 1) this.circuit.setStartLights('red3');
        }
        if (this.countdownTimer <= 0) {
          this.countdownTimer = 0;
          this.circuit.setStartLights('green');
          this.audio.playCountdownTone(true);
          this.setPhase('racing');
        }

        // Allow revving engine on start line
        for (let i = 0; i < this.vehicles.length; i++) {
          const v = this.vehicles[i];
          const inp = v.isPlayer
            ? this.mergedInput
            : { throttle: false, brake: false, left: false, right: false, nitro: false, handbrake: false };
          stepVehiclePhysics(v, inp, dt, this.circuit, this.wetness, false, TOTAL_LAPS, 0);
        }
      } else if (this.phase === 'racing') {
        if (this.hitstopTimer > 0) {
          this.hitstopTimer -= dt;
        } else {
          this.raceTimeMs += dt * 1000;
          if (this.raceTimeMs > 2800) {
            this.circuit.setStartLights('off');
          }

          for (let i = 0; i < this.vehicles.length; i++) {
            const v = this.vehicles[i];
            const inp = v.isPlayer
              ? this.mergedInput
              : computeAiInput(v, this.circuit, this.wetness, dt);
            const res = stepVehiclePhysics(
              v,
              inp,
              dt,
              this.circuit,
              this.wetness,
              true,
              TOTAL_LAPS,
              this.raceTimeMs,
            );

            if (v.isPlayer) {
              wrongWay = res.wrongWay;
              if (res.wallHitStrength > 0.14) {
                this.shakeIntensity = Math.min(0.65, res.wallHitStrength * 0.75);
                this.audio.playCollision(res.wallHitStrength);
                this.particles.emitSparks(v.x, 0.55, v.z, 12);
                if (res.wallHitStrength > 0.45) this.hitstopTimer = 0.042;
              }
            }

            // Tire smoke / wet spray particles
            if ((v.slipIntensity > 0.18 || (this.wetness > 0.35 && Math.abs(v.forwardSpeed) > 22)) && Math.random() < 0.65) {
              const rx = Math.cos(v.yaw);
              const rz = -Math.sin(v.yaw);
              const fx = -Math.sin(v.yaw);
              const fz = -Math.cos(v.yaw);
              for (const side of [-0.9, 0.9]) {
                this.particles.emitSmoke(
                  v.x + rx * side - fx * 1.35,
                  0.18,
                  v.z + rz * side - fz * 1.35,
                  -v.vx * 0.12,
                  -v.vz * 0.12,
                  this.wetness > 0.35,
                );
              }
            }
          }

          // Car-to-car collision resolution
          const carHits = resolveCarCollisions(this.vehicles);
          for (const h of carHits) {
            this.particles.emitSparks(h.x, 0.55, h.z, 10);
            this.shakeIntensity = Math.max(this.shakeIntensity, h.strength * 0.55);
            this.audio.playCollision(h.strength);
            if (h.strength > 0.48) this.hitstopTimer = 0.042;
          }

          // Check player lap completion & finish
          if (player) {
            if (player.lap >= 1) {
              if (this.prevLap === 0) {
                this.prevLap = 1;
                this.lapStartMs = this.raceTimeMs;
              } else if (player.lap > this.prevLap && !player.finished) {
                const completedLap = this.raceTimeMs - this.lapStartMs;
                this.lapStartMs = this.raceTimeMs;
                this.prevLap = player.lap;
                if (
                  completedLap > 4000 &&
                  (this.bestLapMs === null || completedLap < this.bestLapMs)
                ) {
                  this.bestLapMs = completedLap;
                  try {
                    localStorage.setItem(RECORD_STORAGE_KEY, String(Math.round(completedLap)));
                  } catch {
                    // ignore
                  }
                }
                this.audio.playLapChime(false);
              }
              this.currentLapMs = this.raceTimeMs - this.lapStartMs;
            }

            if (player.finished) {
              const finalLap = this.raceTimeMs - this.lapStartMs;
              let isNewRecord = false;
              if (
                finalLap > 4000 &&
                (this.bestLapMs === null || finalLap < this.bestLapMs)
              ) {
                this.bestLapMs = finalLap;
                isNewRecord = true;
                try {
                  localStorage.setItem(RECORD_STORAGE_KEY, String(Math.round(finalLap)));
                } catch {
                  // ignore
                }
              }
              this.audio.playLapChime(true);
              const ranked = this.getRankings();
              const pos = ranked.findIndex((v) => v.isPlayer) + 1;
              this.setPhase('finished');
              this.callbacks.onFinish({
                position: pos,
                totalCars: this.vehicles.length,
                totalTimeMs: this.raceTimeMs,
                bestLapMs: this.bestLapMs,
                isNewRecord,
                carName: player.spec.name,
              });
            }
          }
        }
      }

      if (this.phase !== 'paused') {
        this.syncVehicleMeshes(timeSec);
        if (player) {
          this.particles.update(
            dt,
            player.x,
            player.z,
            player.yaw,
            Math.abs(player.forwardSpeed) * 3.6,
            player.nitroActive,
            this.wetness,
          );
          this.audio.update({
            active: this.phase === 'racing' || this.phase === 'countdown',
            rpm: player.rpm,
            throttle: this.mergedInput.throttle,
            slipIntensity: player.slipIntensity,
            wetness: this.wetness,
            nitroActive: player.nitroActive,
            speedKmh: Math.abs(player.forwardSpeed) * 3.6,
          });
        }
        this.updateCamera(dt, timeSec);
      } else {
        this.audio.update({
          active: false,
          rpm: 1100,
          throttle: false,
          slipIntensity: 0,
          wetness: this.wetness,
          nitroActive: false,
          speedKmh: 0,
        });
      }

      this.renderer.render(this.scene, this.camera);

      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.05) {
        this.hudEmitAccum = 0;
        this.emitTelemetryNow(wrongWay);
      }
    }

    this.scheduleNextFrame();
  }

  public getMinimapPath(): string {
    return this.circuit.minimapPath;
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);

    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestored);

    for (const rig of this.carRigs) rig.dispose();
    this.skyDome.dispose();
    this.circuit.dispose();
    this.particles.dispose();
    this.textures.dispose();
    this.audio.dispose();

    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

export type GamePhase = 'title' | 'countdown' | 'racing' | 'paused' | 'finished';

export type CameraMode = 'chase' | 'hood' | 'cockpit';

export type TimeMode = 'auto' | 'day' | 'night';

export type WeatherMode = 'auto' | 'clear' | 'rain';

export interface CarSpec {
  id: string;
  name: string;
  subtitle: string;
  paintColor: number;
  accentColor: number;
  caliperColor: number;
  paintHex: string;
  topSpeedKmh: number;
  accelRating: number; // 1-100 display
  handlingRating: number; // 1-100 display
  engineForce: number;
  gripFactor: number;
  maxSpeedMs: number;
}

export interface HudTelemetry {
  speedKmh: number;
  rpm: number;
  maxRpm: number;
  gear: number; // 0 = R, 1..6 = forward
  nitro: number; // 0..100
  nitroActive: boolean;
  headlightsOn: boolean;
  cameraMode: CameraMode;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  raceTimeMs: number;
  currentLapMs: number;
  bestLapMs: number | null;
  countdownValue: number; // 3, 2, 1, 0 (GO)
  surface: 'asphalt' | 'curb' | 'offtrack';
  slipIntensity: number; // 0..1
  wetness: number; // 0..1
  nightFactor: number; // 0..1
  weatherLabel: string;
  timeLabel: string;
  wrongWay: boolean;
  playerNormPos: { x: number; z: number; yaw: number };
  aiNormPos: Array<{ x: number; z: number; color: string }>;
}

export interface RaceFinishResult {
  position: number;
  totalCars: number;
  totalTimeMs: number;
  bestLapMs: number | null;
  isNewRecord: boolean;
  carName: string;
}

export interface InputState {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
  nitro: boolean;
  handbrake: boolean;
}

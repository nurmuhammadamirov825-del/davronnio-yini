import { useCallback, useEffect, useRef, useState } from 'react';
import { PLAYABLE_CARS } from './game/carModel';
import { RacingEngine } from './game/engine';
import type {
  CameraMode,
  CarSpec,
  GamePhase,
  HudTelemetry,
  InputState,
  RaceFinishResult,
  TimeMode,
  WeatherMode,
} from './game/types';
import { HudOverlay } from './components/HudOverlay';

const INITIAL_TELEMETRY: HudTelemetry = {
  speedKmh: 0,
  rpm: 1100,
  maxRpm: 8500,
  gear: 1,
  nitro: 100,
  nitroActive: false,
  headlightsOn: false,
  cameraMode: 'chase',
  lap: 1,
  totalLaps: 3,
  position: 6,
  totalCars: 6,
  raceTimeMs: 0,
  currentLapMs: 0,
  bestLapMs: null,
  countdownValue: 3,
  surface: 'asphalt',
  slipIntensity: 0,
  wetness: 0,
  nightFactor: 0,
  weatherLabel: 'Quruq yo‘l',
  timeLabel: 'Kunduz',
  wrongWay: false,
  playerNormPos: { x: 50, z: 50, yaw: 0 },
  aiNormPos: [],
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RacingEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [telemetry, setTelemetry] = useState<HudTelemetry>(INITIAL_TELEMETRY);
  const [selectedCar, setSelectedCar] = useState<CarSpec>(PLAYABLE_CARS[0]);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [timeMode, setTimeMode] = useState<TimeMode>('auto');
  const [weatherMode, setWeatherMode] = useState<WeatherMode>('auto');
  const [muted, setMuted] = useState(false);
  const [minimapPath, setMinimapPath] = useState('');
  const [finishResult, setFinishResult] = useState<RaceFinishResult | null>(null);
  const [contextLost, setContextLost] = useState(false);

  const [touchEnabled, setTouchEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return (
      window.matchMedia?.('(pointer: coarse)').matches ||
      navigator.maxTouchPoints > 0
    );
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new RacingEngine(container, {
      onTelemetry: (t) => setTelemetry(t),
      onPhaseChange: (p) => setPhase(p),
      onFinish: (r) => setFinishResult(r),
      onWebGLContextError: (lost) => setContextLost(lost),
    });

    engineRef.current = engine;
    setMinimapPath(engine.getMinimapPath());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Enter / Space shortcut on Title Screen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        engineRef.current?.startRace();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase]);

  const handleSelectCar = useCallback((car: CarSpec) => {
    setSelectedCar(car);
    engineRef.current?.setSelectedCar(car);
  }, []);

  const handleStartRace = useCallback(() => {
    setFinishResult(null);
    engineRef.current?.startRace();
  }, []);

  const handlePauseRace = useCallback(() => {
    engineRef.current?.pauseRace();
  }, []);

  const handleResumeRace = useCallback(() => {
    engineRef.current?.resumeRace();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    setFinishResult(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleCycleCamera = useCallback(() => {
    const order: CameraMode[] = ['chase', 'hood', 'cockpit'];
    const next = order[(order.indexOf(cameraMode) + 1) % order.length];
    setCameraMode(next);
    engineRef.current?.setCameraMode(next);
  }, [cameraMode]);

  const handleToggleHeadlights = useCallback(() => {
    engineRef.current?.toggleHeadlights();
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    setMuted(next);
    engineRef.current?.audio.setMuted(next);
  }, [muted]);

  const handleTimeModeChange = useCallback((m: TimeMode) => {
    setTimeMode(m);
    engineRef.current?.setTimeMode(m);
  }, []);

  const handleWeatherModeChange = useCallback((w: WeatherMode) => {
    setWeatherMode(w);
    engineRef.current?.setWeatherMode(w);
  }, []);

  const handleTouchControl = useCallback(
    (key: keyof InputState, active: boolean) => {
      engineRef.current?.setTouchControl(key, active);
    },
    [],
  );

  return (
    <main className="relative w-screen h-[100dvh] overflow-hidden bg-[#0b0e14]">
      {/* Isolated WebGL mount container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="3D Car Racing Viewport"
      />

      {/* WebGL Context Lost Fallback */}
      {contextLost && (
        <div className="fixed inset-0 z-30 bg-[#0b0e14]/95 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm border border-white/15 rounded-2xl p-6 bg-[#111622]">
            <h2 className="font-display text-xl font-bold text-white">
              3D Grafik konteksti tiklanmoqda
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              Brauzer WebGL tasvirini qayta yuklamoqda. Iltimos, biroz kuting yoki sahifani yangilang.
            </p>
          </div>
        </div>
      )}

      <HudOverlay
        phase={phase}
        telemetry={telemetry}
        selectedCar={selectedCar}
        cameraMode={cameraMode}
        timeMode={timeMode}
        weatherMode={weatherMode}
        muted={muted}
        touchEnabled={touchEnabled}
        minimapPath={minimapPath}
        finishResult={finishResult}
        onSelectCar={handleSelectCar}
        onStartRace={handleStartRace}
        onPauseRace={handlePauseRace}
        onResumeRace={handleResumeRace}
        onReturnToTitle={handleReturnToTitle}
        onCycleCamera={handleCycleCamera}
        onToggleHeadlights={handleToggleHeadlights}
        onToggleMute={handleToggleMute}
        onToggleTouch={() => setTouchEnabled((prev) => !prev)}
        onTimeModeChange={handleTimeModeChange}
        onWeatherModeChange={handleWeatherModeChange}
        onTouchControl={handleTouchControl}
      />
    </main>
  );
}

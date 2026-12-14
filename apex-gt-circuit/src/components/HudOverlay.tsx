import React from 'react';
import {
  Camera,
  CloudRain,
  Gamepad2,
  Lightbulb,
  Moon,
  Pause,
  Play,
  RotateCcw,
  Sun,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type {
  CameraMode,
  CarSpec,
  GamePhase,
  HudTelemetry,
  InputState,
  RaceFinishResult,
  TimeMode,
  WeatherMode,
} from '../game/types';
import { PLAYABLE_CARS } from '../game/carModel';

interface HudOverlayProps {
  phase: GamePhase;
  telemetry: HudTelemetry;
  selectedCar: CarSpec;
  cameraMode: CameraMode;
  timeMode: TimeMode;
  weatherMode: WeatherMode;
  muted: boolean;
  touchEnabled: boolean;
  minimapPath: string;
  finishResult: RaceFinishResult | null;
  onSelectCar: (c: CarSpec) => void;
  onStartRace: () => void;
  onPauseRace: () => void;
  onResumeRace: () => void;
  onReturnToTitle: () => void;
  onCycleCamera: () => void;
  onToggleHeadlights: () => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onTimeModeChange: (m: TimeMode) => void;
  onWeatherModeChange: (m: WeatherMode) => void;
  onTouchControl: (key: keyof InputState, active: boolean) => void;
}

function formatMs(ms: number | null): string {
  if (ms === null || ms <= 0) return '--:--.--';
  const totalSec = ms / 1000;
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const hundredths = Math.floor((ms % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  phase,
  telemetry,
  selectedCar,
  cameraMode,
  timeMode,
  weatherMode,
  muted,
  touchEnabled,
  minimapPath,
  finishResult,
  onSelectCar,
  onStartRace,
  onPauseRace,
  onResumeRace,
  onReturnToTitle,
  onCycleCamera,
  onToggleHeadlights,
  onToggleMute,
  onToggleTouch,
  onTimeModeChange,
  onWeatherModeChange,
  onTouchControl,
}) => {
  const rpmRatio = Math.min(1, Math.max(0, telemetry.rpm / telemetry.maxRpm));
  // 240-deg tachometer arc (radius = 44, circumference * 240/360 = 184.3)
  const arcTotal = 184.3;
  const arcFilled = arcTotal * rpmRatio;
  const gripPercent = Math.round(
    (telemetry.surface === 'offtrack'
      ? 0.54
      : telemetry.surface === 'curb'
        ? 0.88
        : 1.0) *
      (1 - telemetry.wetness * 0.38) *
      100,
  );

  const activeCam = telemetry.cameraMode || cameraMode;
  const cameraLabel =
    activeCam === 'chase'
      ? 'Orqa'
      : activeCam === 'hood'
        ? 'Kapot'
        : 'Salon';

  const makePedalHandlers = (key: keyof InputState) => ({
    onPointerDown: (e: React.PointerEvent) => {
      e.preventDefault();
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      onTouchControl(key, true);
    },
    onPointerUp: (e: React.PointerEvent) => {
      e.preventDefault();
      onTouchControl(key, false);
    },
    onPointerCancel: () => onTouchControl(key, false),
    onLostPointerCapture: () => onTouchControl(key, false),
  });

  // MODERN GARAGE TITLE SCREEN
  if (phase === 'title') {
    const speedBar = Math.min(100, Math.round(((selectedCar.topSpeedKmh - 280) / 55) * 100));

    return (
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-7">
        {/* Top Row: Architectural Title Lockup + Environment Quick Actions */}
        <div className="flex items-start justify-between gap-4">
          <div className="pointer-events-auto bg-[#080b11]/88 border border-white/12 rounded-xl px-5 py-4 shadow-2xl max-w-md">
            <div className="flex items-center gap-3.5">
              <svg
                width="40"
                height="40"
                viewBox="0 0 40 40"
                fill="none"
                aria-hidden="true"
                className="shrink-0"
              >
                <rect x="2" y="2" width="36" height="36" rx="8" fill="#111827" stroke="rgba(255,255,255,0.16)" />
                <path d="M8 28L15 11H24L17 28H8Z" fill="#ef4444" />
                <path d="M20 28L27 11H33L26 28H20Z" fill="#f8fafc" />
                <path d="M8 31H32" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />
              </svg>
              <div>
                <h1 className="font-display italic text-2xl sm:text-3xl font-bold tracking-tight text-white leading-none">
                  APEX GT CIRCUIT
                </h1>
                <p className="mt-1.5 text-xs text-slate-300">
                  3 Aylana · 6 Poygachi · Real Fizika va Ob-havo
                </p>
              </div>
            </div>

            {telemetry.bestLapMs !== null && (
              <div className="mt-3 pt-2.5 border-t border-white/10 flex items-center justify-between text-xs">
                <span className="text-slate-400">Shaxsiy rekord</span>
                <span className="font-mono-num font-bold text-amber-400">
                  {formatMs(telemetry.bestLapMs)}
                </span>
              </div>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleHeadlights}
              title="Faralar (L)"
              className={`min-h-[42px] px-3.5 rounded-xl border text-xs font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                telemetry.headlightsOn
                  ? 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                  : 'bg-[#080b11]/88 border-white/12 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Lightbulb className="w-4 h-4" />
              <span className="hidden sm:inline">
                {telemetry.headlightsOn ? 'Fara yoniq' : 'Fara'}
              </span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Ovozni yoqish' : "Ovozni o'chirish"}
              className="min-h-[42px] min-w-[42px] px-3 rounded-xl bg-[#080b11]/88 border border-white/12 text-slate-200 hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Bottom Modern Garage Control Dock */}
        <div className="pointer-events-auto mx-auto w-full max-w-[1020px] bg-[#080b11]/90 border border-white/14 rounded-2xl p-4 sm:p-5 shadow-2xl">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            {/* Car Livery Selector */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-2">
              {PLAYABLE_CARS.map((car) => {
                const active = car.id === selectedCar.id;
                return (
                  <button
                    key={car.id}
                    type="button"
                    onClick={() => onSelectCar(car)}
                    className={`group relative text-left px-3 py-2.5 rounded-xl border transition-colors cursor-pointer overflow-hidden ${
                      active
                        ? 'bg-white/[0.10] border-amber-400/80 text-white'
                        : 'bg-white/[0.025] border-white/10 text-slate-300 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-5 rounded-sm shrink-0 border border-white/25"
                          style={{ backgroundColor: car.paintHex }}
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate text-white">
                            {car.name}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {car.subtitle}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-[11px] text-slate-300 shrink-0">
                        {car.topSpeedKmh}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Car Spec Telemetry Bars + Time & Weather */}
            <div className="lg:col-span-4 flex flex-col gap-2.5 lg:px-2 lg:border-x lg:border-white/10">
              {/* 3 Performance Spec Bars */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="w-20 text-slate-400 shrink-0">Tezlik</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-200"
                      style={{ width: `${Math.max(45, speedBar)}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono-num text-slate-200">
                    {selectedCar.topSpeedKmh}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="w-20 text-slate-400 shrink-0">Tezlanish</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-red-500 transition-all duration-200"
                      style={{ width: `${selectedCar.accelRating}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono-num text-slate-200">
                    {selectedCar.accelRating}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px]">
                  <span className="w-20 text-slate-400 shrink-0">Boshqaruv</span>
                  <div className="flex-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-sky-400 transition-all duration-200"
                      style={{ width: `${selectedCar.handlingRating}%` }}
                    />
                  </div>
                  <span className="w-12 text-right font-mono-num text-slate-200">
                    {selectedCar.handlingRating}
                  </span>
                </div>
              </div>

              {/* Environment Switchers */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-lg border border-white/10">
                  {(['auto', 'day', 'night'] as TimeMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onTimeModeChange(m)}
                      className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        timeMode === m
                          ? 'bg-amber-400 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {m === 'auto' ? 'Avto' : m === 'day' ? 'Kun' : 'Tun'}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-lg border border-white/10">
                  {(['auto', 'clear', 'rain'] as WeatherMode[]).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => onWeatherModeChange(w)}
                      className={`flex-1 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        weatherMode === w
                          ? 'bg-sky-400 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {w === 'auto' ? 'Avto' : w === 'clear' ? 'Ochiq' : "Yomg'ir"}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Start CTA */}
            <div className="lg:col-span-3 flex flex-col gap-2">
              <button
                type="button"
                onClick={onStartRace}
                className="w-full min-h-[54px] px-5 py-3 rounded-xl bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 active:scale-[0.99] text-white font-display italic text-lg font-bold tracking-wide flex items-center justify-center gap-2.5 transition-all whitespace-nowrap cursor-pointer shadow-lg border border-white/15"
              >
                <Play className="w-5 h-5 fill-current" />
                POYGANI BOSHLASH
              </button>
              <div className="text-[11px] text-center text-slate-400">
                Enter tugmasi yoki bosing
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-white/10 text-center text-[11px] text-slate-400">
            WASD / Strelka: Boshqaruv · Shift: Nitro · Space: Drift · L: Fara · C: Kamera · Esc: Pauza
          </div>
        </div>
      </div>
    );
  }

  // ACTIVE RACING / COUNTDOWN / PAUSED / FINISHED HUD
  const playerYawDeg = (-telemetry.playerNormPos.yaw * 180) / Math.PI;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
      {/* Top Row: Modern Timing Tower + Interactive Minimap (Left) & Quick Strip (Right) */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          {/* Timing Tower */}
          <div className="bg-[#080b11]/88 border border-white/12 rounded-xl overflow-hidden shadow-xl">
            <div className="h-1 w-full bg-gradient-to-r from-red-500 via-amber-400 to-sky-400" />
            <div className="px-3.5 py-2.5">
              <div className="flex items-center gap-3.5">
                <div>
                  <span className="text-[10px] text-slate-400 block leading-none">
                    O&apos;rin
                  </span>
                  <div className="font-display italic text-2xl sm:text-3xl font-bold text-white font-mono-num leading-tight">
                    {telemetry.position}
                    <span className="text-sm text-slate-400 font-normal not-italic">
                      /{telemetry.totalCars}
                    </span>
                  </div>
                </div>

                <div className="h-8 w-px bg-white/12" />

                <div>
                  <span className="text-[10px] text-slate-400 block leading-none">
                    Aylana
                  </span>
                  <div className="font-display italic text-xl sm:text-2xl font-bold text-amber-400 font-mono-num leading-tight">
                    {telemetry.lap}
                    <span className="text-sm text-slate-400 font-normal not-italic">
                      /{telemetry.totalLaps}
                    </span>
                  </div>
                </div>

                <div className="h-8 w-px bg-white/12 hidden sm:block" />

                <div className="hidden sm:block">
                  <span className="text-[10px] text-slate-400 block leading-none">
                    Vaqt
                  </span>
                  <div className="font-mono-num text-base font-bold text-white leading-tight">
                    {formatMs(telemetry.raceTimeMs)}
                  </div>
                </div>
              </div>

              <div className="mt-1.5 pt-1.5 border-t border-white/10 flex items-center gap-2 text-[11px] text-slate-300">
                <span>{telemetry.timeLabel}</span>
                <span aria-hidden="true">·</span>
                <span className={telemetry.wetness > 0.35 ? 'text-sky-300 font-medium' : ''}>
                  {telemetry.weatherLabel}
                </span>
                {telemetry.bestLapMs !== null && (
                  <>
                    <span aria-hidden="true" className="hidden sm:inline">·</span>
                    <span className="hidden sm:inline font-mono-num text-amber-300">
                      {formatMs(telemetry.bestLapMs)}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Vector Minimap with Directional Player Arrow */}
          <div className="hidden md:flex bg-[#080b11]/88 border border-white/12 rounded-xl p-2.5 w-[104px] h-[104px] items-center justify-center shadow-xl">
            <svg viewBox="-8 -8 116 116" className="w-full h-full overflow-visible">
              <path
                d={minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="9"
                strokeLinejoin="round"
              />
              <path
                d={minimapPath}
                fill="none"
                stroke="rgba(255,255,255,0.45)"
                strokeWidth="3.5"
                strokeLinejoin="round"
              />
              {telemetry.aiNormPos.map((ai, idx) => (
                <circle
                  key={idx}
                  cx={ai.x}
                  cy={ai.z}
                  r="4.2"
                  fill={ai.color}
                  stroke="#080b11"
                  strokeWidth="1.2"
                />
              ))}
              <g
                transform={`translate(${telemetry.playerNormPos.x}, ${telemetry.playerNormPos.z}) rotate(${playerYawDeg})`}
              >
                <polygon
                  points="0,-7 5.2,5.5 0,3 -5.2,5.5"
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth="1.3"
                />
              </g>
            </svg>
          </div>
        </div>

        {/* Top-right Action Bar */}
        <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onToggleHeadlights}
            title="Faralar (L)"
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              telemetry.headlightsOn
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-[#080b11]/88 border-white/12 text-slate-200 hover:bg-white/10'
            }`}
          >
            <Lightbulb className="w-4 h-4" />
            <span className="hidden sm:inline">
              {telemetry.headlightsOn ? 'Fara: ON' : 'Fara: OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const order: WeatherMode[] = ['auto', 'clear', 'rain'];
              const next = order[(order.indexOf(weatherMode) + 1) % order.length];
              onWeatherModeChange(next);
            }}
            title="Ob-havoni almashtirish"
            className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl border text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              weatherMode === 'rain'
                ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                : 'bg-[#080b11]/88 border-white/12 text-slate-200 hover:bg-white/10'
            }`}
          >
            <CloudRain className="w-4 h-4" />
            <span className="hidden sm:inline">
              {weatherMode === 'auto'
                ? 'Havo: Avto'
                : weatherMode === 'rain'
                  ? "Yomg'ir"
                  : 'Ochiq'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              const order: TimeMode[] = ['auto', 'day', 'night'];
              const next = order[(order.indexOf(timeMode) + 1) % order.length];
              onTimeModeChange(next);
            }}
            title="Kunduz / Tun"
            className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#080b11]/88 border border-white/12 text-slate-200 hover:bg-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {telemetry.nightFactor > 0.5 ? (
              <Moon className="w-4 h-4 text-indigo-300" />
            ) : (
              <Sun className="w-4 h-4 text-amber-300" />
            )}
            <span className="hidden sm:inline">
              {timeMode === 'auto' ? 'Vaqt: Avto' : timeMode === 'day' ? 'Kun' : 'Tun'}
            </span>
          </button>

          <button
            type="button"
            onClick={onCycleCamera}
            title="Kamerani almashtirish (C)"
            className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-[#080b11]/88 border border-white/12 text-slate-200 hover:bg-white/10 text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Camera className="w-4 h-4" />
            <span className="hidden md:inline">{cameraLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleTouch}
            title="Sensorli tugmalar"
            className={`min-h-[40px] min-w-[40px] px-2.5 rounded-xl border flex items-center justify-center transition-colors cursor-pointer ${
              touchEnabled
                ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                : 'bg-[#080b11]/88 border-white/12 text-slate-300 hover:bg-white/10'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Ovozni yoqish' : "Ovozni o'chirish"}
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#080b11]/88 border border-white/12 text-slate-200 hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onPauseRace}
            aria-label="Pauza"
            className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#080b11]/88 border border-white/12 text-slate-200 hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Center Alerts */}
      <div className="flex flex-col items-center justify-center">
        {phase === 'countdown' && (
          <div className="bg-[#080b11]/90 border border-white/16 rounded-2xl px-9 py-5 text-center shadow-2xl">
            <div className="flex items-center justify-center gap-2.5 mb-2">
              {[3, 2, 1].map((n) => (
                <span
                  key={n}
                  className={`w-3.5 h-3.5 rounded-full border ${
                    telemetry.countdownValue <= n && telemetry.countdownValue > 0
                      ? 'bg-red-500 border-red-300'
                      : telemetry.countdownValue === 0
                        ? 'bg-emerald-400 border-emerald-200'
                        : 'bg-white/10 border-white/20'
                  }`}
                />
              ))}
            </div>
            <div className="font-display italic text-6xl sm:text-7xl font-bold text-white font-mono-num leading-none">
              {telemetry.countdownValue > 0 ? telemetry.countdownValue : 'KETDIK!'}
            </div>
          </div>
        )}

        {phase === 'racing' && telemetry.wrongWay && (
          <div className="bg-red-950/92 border border-red-500 rounded-xl px-5 py-2.5 text-center shadow-lg">
            <span className="font-display text-lg font-bold text-red-200 tracking-wide">
              TESKARI YO&apos;NALISH! ORQAGA BURILING
            </span>
          </div>
        )}
      </div>

      {/* Bottom Row: Touch Controls + Modern Calibrated Tachometer / Speedometer */}
      <div className="flex items-end justify-between gap-2 sm:gap-3">
        {/* Left: Touch Steering Pads OR Surface & Grip Strip */}
        <div className="flex items-end gap-2">
          {touchEnabled && (phase === 'racing' || phase === 'countdown') && (
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                {...makePedalHandlers('left')}
                className="w-[62px] h-[60px] sm:w-[76px] sm:h-[70px] rounded-2xl bg-[#080b11]/88 border border-white/20 active:bg-amber-500/35 active:border-amber-400 text-white font-display text-2xl font-bold flex items-center justify-center touch-none shadow-lg"
                aria-label="Chapga burilish"
              >
                ←
              </button>
              <button
                type="button"
                {...makePedalHandlers('right')}
                className="w-[62px] h-[60px] sm:w-[76px] sm:h-[70px] rounded-2xl bg-[#080b11]/88 border border-white/20 active:bg-amber-500/35 active:border-amber-400 text-white font-display text-2xl font-bold flex items-center justify-center touch-none shadow-lg"
                aria-label="O'ngga burilish"
              >
                →
              </button>
            </div>
          )}

          {!touchEnabled && (
            <div className="hidden sm:flex items-center gap-2.5 bg-[#080b11]/84 border border-white/12 rounded-xl px-3.5 py-2 text-xs text-slate-300 shadow-lg">
              <span>
                {telemetry.surface === 'offtrack'
                  ? 'Chetki grunt'
                  : telemetry.surface === 'curb'
                    ? 'Bordyur'
                    : telemetry.wetness > 0.4
                      ? "Ho'l asfalt"
                      : 'Quruq asfalt'}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">
                Tutum{' '}
                <strong
                  className={
                    gripPercent < 70 ? 'text-sky-300' : 'text-emerald-400'
                  }
                >
                  {gripPercent}%
                </strong>
              </span>
              {telemetry.slipIntensity > 0.28 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400 font-semibold">Drift</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* Right: Touch Pedals + Calibrated Motorsport Gauge */}
        <div className="flex flex-col-reverse sm:flex-row items-end gap-2 sm:gap-3">
          {touchEnabled && (phase === 'racing' || phase === 'countdown') && (
            <div className="pointer-events-auto flex items-end gap-1.5 sm:gap-2">
              <button
                type="button"
                {...makePedalHandlers('nitro')}
                className="w-[50px] h-[54px] sm:w-[56px] sm:h-[58px] rounded-2xl bg-sky-950/88 border border-sky-400/55 active:bg-sky-500/40 text-sky-200 text-[11px] font-bold flex flex-col items-center justify-center touch-none shadow-lg"
              >
                <Zap className="w-4 h-4" />
                <span>NOS</span>
              </button>
              <button
                type="button"
                {...makePedalHandlers('brake')}
                className="w-[58px] h-[60px] sm:w-[64px] sm:h-[66px] rounded-2xl bg-red-950/85 border border-red-400/50 active:bg-red-500/40 text-red-100 text-[11px] font-bold flex items-center justify-center touch-none shadow-lg"
              >
                TORMOZ
              </button>
              <button
                type="button"
                {...makePedalHandlers('throttle')}
                className="w-[62px] h-[70px] sm:w-[70px] sm:h-[78px] rounded-2xl bg-emerald-950/88 border border-emerald-400/60 active:bg-emerald-500/45 text-emerald-100 text-xs font-bold flex items-center justify-center touch-none shadow-lg"
              >
                GAZ
              </button>
            </div>
          )}

          {/* Modern Calibrated Speedometer & Tachometer Gauge */}
          <div className="bg-[#080b11]/90 border border-white/14 rounded-2xl px-3.5 py-2.5 sm:px-4 sm:py-3 min-w-[164px] sm:min-w-[218px] shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              {/* Gear + Digital Speed */}
              <div className="flex flex-col">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-display italic text-3xl sm:text-4xl font-bold text-white font-mono-num leading-none">
                    {telemetry.speedKmh}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-400">
                    KM/H
                  </span>
                </div>

                <div className="mt-2 flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-white/8 border border-white/14 flex items-center justify-center font-display text-base font-bold text-amber-400 font-mono-num">
                    {telemetry.gear === 0 ? 'R' : telemetry.gear}
                  </div>
                  <div className="text-[10px] leading-tight text-slate-400">
                    <div>Uzatma</div>
                    <div className="font-mono-num text-slate-200">
                      {telemetry.rpm} RPM
                    </div>
                  </div>
                </div>
              </div>

              {/* 240-deg Calibrated SVG Tachometer */}
              <svg width="78" height="68" viewBox="0 0 110 96" className="shrink-0 hidden sm:block">
                <path
                  d="M 22 80 A 44 44 0 1 1 88 80"
                  fill="none"
                  stroke="rgba(255,255,255,0.10)"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                {/* Redline zone highlight */}
                <path
                  d="M 88 28 A 44 44 0 0 1 88 80"
                  fill="none"
                  stroke="rgba(239,68,68,0.28)"
                  strokeWidth="8"
                  strokeLinecap="round"
                />
                <path
                  d="M 22 80 A 44 44 0 1 1 88 80"
                  fill="none"
                  stroke={rpmRatio > 0.85 ? '#ef4444' : '#f59e0b'}
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={`${arcFilled} ${arcTotal}`}
                />
                <text
                  x="55"
                  y="56"
                  textAnchor="middle"
                  className="fill-white font-mono-num text-[15px] font-bold"
                >
                  {(telemetry.rpm / 1000).toFixed(1)}
                </text>
                <text
                  x="55"
                  y="70"
                  textAnchor="middle"
                  className="fill-slate-400 text-[9px]"
                >
                  x1000
                </text>
              </svg>
            </div>

            {/* Nitro Energy Bar */}
            <div className="mt-2.5">
              <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                <span className="font-medium">NITRO</span>
                <span className="font-mono-num text-sky-300 font-semibold">
                  {telemetry.nitro}%
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-75 ${
                    telemetry.nitroActive
                      ? 'bg-gradient-to-r from-amber-400 to-orange-500'
                      : 'bg-gradient-to-r from-sky-500 to-cyan-300'
                  }`}
                  style={{ width: `${telemetry.nitro}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-20 bg-[#05070b]/82 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-[#0c1018] border border-white/15 rounded-2xl overflow-hidden shadow-2xl">
            <div className="h-1 w-full bg-gradient-to-r from-red-500 via-amber-400 to-sky-400" />
            <div className="p-6 text-center">
              <h2 className="font-display italic text-2xl font-bold text-white">
                Poyga to&apos;xtatildi
              </h2>
              <p className="mt-1.5 text-sm text-slate-400">
                Aylana {telemetry.lap}/{telemetry.totalLaps} · {telemetry.position}-o&apos;rin
              </p>
              <div className="mt-6 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={onResumeRace}
                  className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Davom etish
                </button>
                <button
                  type="button"
                  onClick={onStartRace}
                  className="w-full min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-slate-100 font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Qayta boshlash
                </button>
                <button
                  type="button"
                  onClick={onReturnToTitle}
                  className="w-full min-h-[44px] rounded-xl bg-transparent hover:bg-white/8 border border-white/10 text-slate-300 font-medium text-sm transition-colors cursor-pointer"
                >
                  Bosh menyuga qaytish
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FINISH / VICTORY MODAL */}
      {phase === 'finished' && finishResult && (
        <div className="pointer-events-auto fixed inset-0 z-20 bg-[#05070b]/84 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#0c1018] border border-white/15 rounded-2xl overflow-hidden shadow-2xl">
            <div className="h-1.5 w-full bg-gradient-to-r from-amber-400 via-red-500 to-sky-400" />
            <div className="p-6">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-400 shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display italic text-2xl font-bold text-white leading-tight">
                    {finishResult.position === 1
                      ? "G'alaba! 1-o'rin!"
                      : `Finish! ${finishResult.position}-o'rin`}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {finishResult.carName} · {finishResult.totalCars} poygachi
                  </p>
                </div>
              </div>

              <div className="mt-5 space-y-2.5 border-y border-white/10 py-4 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Umumiy vaqt</span>
                  <span className="font-mono-num font-bold text-white">
                    {formatMs(finishResult.totalTimeMs)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Eng tez aylana</span>
                  <span className="font-mono-num font-bold text-amber-400">
                    {formatMs(finishResult.bestLapMs)}
                    {finishResult.isNewRecord ? ' (Yangi rekord)' : ''}
                  </span>
                </div>
              </div>

              <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={onStartRace}
                  className="flex-1 min-h-[44px] rounded-xl bg-gradient-to-r from-red-600 to-orange-500 hover:from-red-500 hover:to-orange-400 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  Yana poyga
                </button>
                <button
                  type="button"
                  onClick={onReturnToTitle}
                  className="flex-1 min-h-[44px] rounded-xl bg-white/8 hover:bg-white/14 border border-white/12 text-slate-200 font-semibold text-sm transition-colors cursor-pointer"
                >
                  Avtomobil tanlash
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

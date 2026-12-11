import React, { useRef, useState } from 'react';
import { Camera, Pause, Play, RotateCcw, Home, Volume2, VolumeX } from 'lucide-react';
import { FORMATIONS } from '../game/teams';
import {
  CameraMode,
  FormationId,
  GameSettings,
  MatchHudSnapshot,
  TeamConfig,
} from '../game/types';

interface MatchHudProps {
  hud: MatchHudSnapshot;
  homeTeam: TeamConfig;
  awayTeam: TeamConfig;
  homeFormation: FormationId;
  paused: boolean;
  settings: GameSettings;
  onTogglePause: () => void;
  onRestart: () => void;
  onResumeSecondHalf: () => void;
  onReturnToMenu: () => void;
  onChangeFormation: (f: FormationId) => void;
  onUpdateSettings: (s: GameSettings) => void;
  onVirtualMove: (x: number, y: number) => void;
  onVirtualAction: (
    a:
      | 'shoot-start'
      | 'shoot-end'
      | 'pass-start'
      | 'pass-end'
      | 'switch'
      | 'sprint-start'
      | 'sprint-end',
  ) => void;
}

export const MatchHud: React.FC<MatchHudProps> = ({
  hud,
  homeTeam,
  awayTeam,
  homeFormation,
  paused,
  settings,
  onTogglePause,
  onRestart,
  onResumeSecondHalf,
  onReturnToMenu,
  onChangeFormation,
  onUpdateSettings,
  onVirtualMove,
  onVirtualAction,
}) => {
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const joyActiveRef = useRef(false);
  const joyCenterRef = useRef({ x: 0, y: 0 });

  const formatClock = () => {
    if (hud.matchMinute >= 120) return 'PEN';
    const m = String(hud.matchMinute).padStart(2, '0');
    const s = String(hud.matchSecond).padStart(2, '0');
    return `${m}:${s}`;
  };

  const totalPoss = hud.stats.homePossessionSeconds + hud.stats.awayPossessionSeconds;
  const homePossPct = totalPoss > 1 ? Math.round((hud.stats.homePossessionSeconds / totalPoss) * 100) : 50;
  const awayPossPct = 100 - homePossPct;

  const cycleCamera = () => {
    const order: CameraMode[] = ['broadcast', 'third-person', 'dynamic-wide'];
    const idx = order.indexOf(settings.cameraMode);
    onUpdateSettings({ ...settings, cameraMode: order[(idx + 1) % order.length] });
  };

  const handleJoyStart = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    joyCenterRef.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    joyActiveRef.current = true;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!joyActiveRef.current) return;
    updateJoy(e.clientX, e.clientY);
  };

  const handleJoyEnd = () => {
    joyActiveRef.current = false;
    setJoyOffset({ x: 0, y: 0 });
    onVirtualMove(0, 0);
  };

  const updateJoy = (cx: number, cy: number) => {
    const maxR = 34;
    let dx = cx - joyCenterRef.current.x;
    let dy = cy - joyCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    setJoyOffset({ x: dx, y: dy });
    onVirtualMove(dx / maxR, dy / maxR);
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* Top Broadcast Row */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Broadcast Scorebug */}
        <div className="pointer-events-auto flex items-stretch bg-slate-950/92 border border-white/15 rounded-lg overflow-hidden shadow-lg">
          <div className="flex items-center gap-2 px-3 py-1.5 border-r border-white/10">
            <span
              className="w-2 h-5 rounded-xs"
              style={{ backgroundColor: homeTeam.kit.primary }}
            />
            <span className="font-display font-extrabold text-lg tracking-wide text-white">
              {homeTeam.shortName}
            </span>
          </div>

          <div className="px-3.5 py-1.5 bg-slate-900 flex items-center gap-2 font-display font-extrabold text-xl text-white tabular-nums">
            <span>{hud.stats.homeGoals}</span>
            <span className="text-slate-500 text-base">-</span>
            <span>{hud.stats.awayGoals}</span>
          </div>

          <div className="flex items-center gap-2 px-3 py-1.5 border-l border-white/10">
            <span className="font-display font-extrabold text-lg tracking-wide text-white">
              {awayTeam.shortName}
            </span>
            <span
              className="w-2 h-5 rounded-xs"
              style={{ backgroundColor: awayTeam.kit.primary }}
            />
          </div>

          <div className="px-3 py-1.5 bg-emerald-600 text-slate-950 font-mono-tabular font-bold text-sm flex items-center gap-1.5">
            <span>{formatClock()}</span>
            {hud.matchMinute < 120 && (
              <span className="text-[10px] font-sans font-extrabold opacity-80">
                {hud.half === 1 ? '1H' : '2H'}
              </span>
            )}
          </div>
        </div>

        {/* Top-Center Live Commentary & Set-Piece Strip */}
        <div className="hidden md:flex flex-col items-center gap-1.5 max-w-lg">
          {hud.setPieceLabel &&
            (hud.phase === 'corner-kick' ||
              hud.phase === 'free-kick' ||
              hud.phase === 'penalty-kick' ||
              hud.phase === 'goal-kick' ||
              hud.phase === 'throw-in') && (
              <div className="px-4 py-1 bg-amber-400 text-slate-950 font-display font-extrabold text-sm tracking-wider rounded">
                {hud.setPieceLabel}
                {hud.setPieceTeam === 'home' &&
                  (hud.phase === 'penalty-kick'
                    ? ' · AIM WITH WASD · HOLD SPACE TO SHOOT'
                    : hud.phase === 'free-kick' || hud.phase === 'corner-kick'
                      ? ' · AIM WITH A/D · SPACE TO STRIKE / E TO PASS'
                      : '')}
              </div>
            )}
          <div
            className={`px-4 py-1.5 rounded-md text-xs font-medium border transition-colors ${
              hud.commentaryUrgent
                ? 'bg-slate-950/92 border-emerald-400/50 text-white'
                : 'bg-slate-950/85 border-white/10 text-slate-200'
            }`}
          >
            {hud.commentaryText}
          </div>
        </div>

        {/* Top-Right Quick Actions */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={cycleCamera}
            title="Switch Camera"
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-sky-400" />
            <span className="hidden sm:inline capitalize">{settings.cameraMode}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ ...settings, soundEnabled: !settings.soundEnabled })
            }
            title="Toggle Audio"
            className="p-2 bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg text-slate-200 cursor-pointer"
          >
            {settings.soundEnabled ? (
              <Volume2 className="w-4 h-4 text-emerald-400" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-400" />
            )}
          </button>
          <button
            type="button"
            onClick={onTogglePause}
            title="Pause Match (Esc)"
            className="flex items-center gap-1.5 px-3 py-2 bg-slate-950/90 hover:bg-slate-900 border border-white/15 rounded-lg text-xs font-semibold text-white cursor-pointer"
          >
            <Pause className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Pause</span>
          </button>
        </div>
      </div>

      {/* Goal Banner Overlay (Non-blocking during celebration) */}
      {hud.phase === 'goal-celebration' && hud.lastGoalScorer && (
        <div className="mx-auto my-auto bg-slate-950/95 border-2 border-emerald-400 rounded-xl px-8 py-5 text-center shadow-2xl">
          <div className="font-display text-5xl font-extrabold tracking-tight text-emerald-400">
            GOAL!
          </div>
          <div className="font-display text-2xl font-bold text-white mt-1">
            #{hud.lastGoalScorer.number} {hud.lastGoalScorer.name} · {hud.lastGoalScorer.minute}&apos;
          </div>
          <div className="text-xs text-slate-300 mt-1">
            {hud.lastGoalScorer.side === 'home' ? homeTeam.name : awayTeam.name}
          </div>
        </div>
      )}

      {/* Bottom HUD Row: Player Plate + Tactical Radar + Controls / Virtual Pad */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left: Virtual Joystick (on touch / small screens) + Active Player Bar */}
        <div className="flex items-end gap-3">
          {settings.showVirtualControls !== 'off' && (
            <div
              onPointerDown={handleJoyStart}
              onPointerMove={handleJoyMove}
              onPointerUp={handleJoyEnd}
              onPointerCancel={handleJoyEnd}
              className="pointer-events-auto lg:hidden relative w-24 h-24 rounded-full bg-slate-950/75 border border-white/20 flex items-center justify-center touch-none"
            >
              <div
                style={{ transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)` }}
                className="w-10 h-10 rounded-full bg-emerald-400/90 border-2 border-white shadow"
              />
            </div>
          )}

          <div className="bg-slate-950/92 border border-white/15 rounded-lg px-3.5 py-2.5 min-w-[190px]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="font-display font-bold text-base text-emerald-400 tabular-nums">
                  #{hud.activePlayerNumber}
                </span>
                <span className="font-semibold text-sm text-white truncate max-w-[115px]">
                  {hud.activePlayerName}
                </span>
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-400">
                {hud.activePlayerRole}
              </span>
            </div>

            {/* Stamina Bar */}
            <div className="mt-2">
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-400 transition-all duration-75"
                  style={{ width: `${hud.activePlayerStamina}%` }}
                />
              </div>
            </div>

            {/* Shot Power Bar */}
            {hud.shotCharge > 0.02 && (
              <div className="mt-1.5">
                <div className="flex items-center justify-between text-[10px] text-amber-300 font-semibold mb-0.5">
                  <span>SHOT POWER</span>
                  <span className="tabular-nums">{Math.round(hud.shotCharge * 100)}%</span>
                </div>
                <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full ${
                      hud.shotCharge > 0.78
                        ? 'bg-red-500'
                        : hud.shotCharge > 0.45
                          ? 'bg-amber-400'
                          : 'bg-emerald-400'
                    }`}
                    style={{ width: `${Math.round(hud.shotCharge * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Bottom-Center Tactical 2D Pitch Radar */}
        <div className="hidden sm:block relative w-52 h-32 bg-[#164a22]/90 border border-white/25 rounded-md overflow-hidden shadow-lg">
          <div className="absolute inset-y-0 left-1/2 w-px bg-white/30" />
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border border-white/30" />
          <div className="absolute left-0 top-1/2 -translate-y-1/2 w-4 h-14 border-y border-r border-white/30" />
          <div className="absolute right-0 top-1/2 -translate-y-1/2 w-4 h-14 border-y border-l border-white/30" />

          {hud.radar.map((dot, idx) => {
            const left = ((dot.x + 52.5) / 105) * 100;
            const top = ((dot.z + 34) / 68) * 100;
            if (dot.side === 'ball') {
              return (
                <div
                  key={`ball-${idx}`}
                  style={{ left: `${left}%`, top: `${top}%` }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-amber-300 border border-slate-950 z-10"
                />
              );
            }
            return (
              <div
                key={`p-${idx}`}
                style={{
                  left: `${left}%`,
                  top: `${top}%`,
                  backgroundColor:
                    dot.side === 'home' ? homeTeam.kit.primary : awayTeam.kit.primary,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                  dot.isActive
                    ? 'w-2.5 h-2.5 border-emerald-300 ring-1 ring-emerald-300'
                    : 'w-2 h-2 border-slate-950/80'
                }`}
              />
            );
          })}
        </div>

        {/* Bottom-Right Controls Hint & Touch Buttons */}
        <div className="flex items-end gap-2">
          <div className="hidden lg:flex items-center gap-3 bg-slate-950/90 border border-white/15 rounded-lg px-3.5 py-2 text-[11px] text-slate-300">
            <span><strong className="text-white">WASD</strong> Move</span>
            <span><strong className="text-white">Shift</strong> Sprint</span>
            <span><strong className="text-white">E</strong> Pass</span>
            <span><strong className="text-white">Space</strong> Shoot / Tackle</span>
            <span><strong className="text-white">Q</strong> Switch</span>
          </div>

          {settings.showVirtualControls !== 'off' && (
            <div className="pointer-events-auto lg:hidden flex items-center gap-2">
              <button
                type="button"
                onClick={() => onVirtualAction('switch')}
                className="w-11 h-11 rounded-full bg-slate-900/90 border border-white/25 text-xs font-bold text-white"
              >
                Q
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualAction('sprint-start')}
                onPointerUp={() => onVirtualAction('sprint-end')}
                className="w-11 h-11 rounded-full bg-slate-900/90 border border-white/25 text-[10px] font-bold text-sky-300"
              >
                RUN
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualAction('pass-start')}
                onPointerUp={() => onVirtualAction('pass-end')}
                className="w-12 h-12 rounded-full bg-sky-500 text-xs font-extrabold text-slate-950"
              >
                PASS
              </button>
              <button
                type="button"
                onPointerDown={() => onVirtualAction('shoot-start')}
                onPointerUp={() => onVirtualAction('shoot-end')}
                className="w-14 h-14 rounded-full bg-emerald-500 text-xs font-extrabold text-slate-950"
              >
                SHOOT
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Pause Overlay Modal */}
      {paused && (
        <div className="fixed inset-0 z-30 pointer-events-auto bg-slate-950/85 flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-slate-900 border border-white/15 rounded-xl p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-3xl font-extrabold text-white">Match Paused</h2>
              <span className="font-mono-tabular text-sm text-emerald-400">
                {formatClock()}
              </span>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-400 mb-2">
                Quick Formation ({homeTeam.shortName})
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(Object.keys(FORMATIONS) as FormationId[]).map((fid) => (
                  <button
                    key={fid}
                    type="button"
                    onClick={() => onChangeFormation(fid)}
                    className={`py-2 rounded-md text-xs font-bold border cursor-pointer ${
                      homeFormation === fid
                        ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                        : 'bg-slate-800 text-slate-300 border-white/10'
                    }`}
                  >
                    {fid}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Resume Match
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg border border-white/10 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Restart Match
              </button>
              <button
                type="button"
                onClick={onReturnToMenu}
                className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-950 hover:bg-slate-800 text-slate-300 font-medium rounded-lg border border-white/10 cursor-pointer"
              >
                <Home className="w-4 h-4" />
                Exit to Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Half-Time / Full-Time Broadcast Stats Modal */}
      {(hud.phase === 'halftime' || hud.phase === 'fulltime') && (
        <div className="fixed inset-0 z-30 pointer-events-auto bg-slate-950/88 flex items-center justify-center p-6">
          <div className="w-full max-w-lg bg-slate-900 border border-white/15 rounded-xl p-7 shadow-2xl">
            <div className="text-center mb-6">
              <div className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
                {hud.phase === 'halftime' ? 'Half-Time Report' : 'Full-Time Result'}
              </div>
              <div className="mt-2 flex items-center justify-center gap-6 font-display text-4xl font-extrabold text-white tabular-nums">
                <span>{homeTeam.shortName}</span>
                <span className="px-4 py-1 bg-slate-950 rounded-lg border border-white/10">
                  {hud.stats.homeGoals} - {hud.stats.awayGoals}
                </span>
                <span>{awayTeam.shortName}</span>
              </div>
            </div>

            <div className="space-y-3 text-sm mb-7">
              {[
                ['Possession', `${homePossPct}%`, `${awayPossPct}%`],
                ['Shots', hud.stats.homeShots, hud.stats.awayShots],
                ['Shots on Target', hud.stats.homeShotsOnTarget, hud.stats.awayShotsOnTarget],
                ['Passes Completed', hud.stats.homePasses, hud.stats.awayPasses],
                ['Tackles Won', hud.stats.homeTackles, hud.stats.awayTackles],
                ['Corners', hud.stats.homeCorners, hud.stats.awayCorners],
              ].map(([label, hVal, aVal]) => (
                <div
                  key={String(label)}
                  className="grid grid-cols-3 items-center py-1.5 border-b border-white/5"
                >
                  <span className="font-mono-tabular font-bold text-white text-left">{hVal}</span>
                  <span className="text-xs text-slate-400 text-center">{label}</span>
                  <span className="font-mono-tabular font-bold text-white text-right">{aVal}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {hud.phase === 'halftime' ? (
                <button
                  type="button"
                  onClick={onResumeSecondHalf}
                  className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
                >
                  Kick Off Second Half
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onRestart}
                  className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg cursor-pointer"
                >
                  Play Rematch
                </button>
              )}
              <button
                type="button"
                onClick={onReturnToMenu}
                className="px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg border border-white/10 cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

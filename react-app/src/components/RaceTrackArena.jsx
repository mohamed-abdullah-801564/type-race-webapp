import React from 'react';
import { Flag, Ghost } from 'lucide-react';

const CAR_PALETTES = [
    { body: '#00f5d4', accent: '#0f766e', window: '#0f172a', glow: 'rgba(0,245,212,0.55)' }, // You / Neon Cyan
    { body: '#3b82f6', accent: '#1d4ed8', window: '#0f172a', glow: 'rgba(59,130,246,0.45)' }, // Cobalt Blue
    { body: '#f97316', accent: '#c2410c', window: '#0f172a', glow: 'rgba(249,115,22,0.45)' }, // Sunset Orange
    { body: '#a855f7', accent: '#7e22ce', window: '#0f172a', glow: 'rgba(168,85,247,0.45)' }, // Cyber Violet
];

/**
 * Sleek side-profile SVG race car with animated wheels and exhaust boost when moving fast.
 */
function RaceCarSvg({ palette, isMovingFast, isGhost = false }) {
    return (
        <svg
            viewBox="0 0 110 42"
            className={`w-20 h-8 md:w-24 md:h-9 drop-shadow-lg transition-transform duration-150 ${isMovingFast ? 'scale-[1.03]' : ''}`}
            style={{
                filter: isGhost ? 'drop-shadow(0 0 8px rgba(250,204,21,0.5))' : `drop-shadow(0 0 8px ${palette.glow})`,
                opacity: isGhost ? 0.78 : 1
            }}
        >
            {/* Exhaust / Nitro flame when typing fast */}
            {isMovingFast && !isGhost && (
                <g className="animate-pulse">
                    <polygon points="2,24 14,20 14,28" fill="#f59e0b" opacity="0.9" />
                    <polygon points="-4,24 10,22 10,26" fill="#fef08a" />
                </g>
            )}

            {/* Rear Spoiler */}
            <path d="M12 16 L20 16 L18 22 L10 22 Z" fill={palette.accent} />
            <rect x="8" y="13" width="12" height="3.5" rx="1.5" fill={palette.body} />

            {/* Car Body */}
            <path
                d="M14 29 L14 21 Q16 17 24 16 L38 14 L54 7 Q66 6 76 13 L95 17 Q104 19 105 25 L105 29 Q104 32 98 32 L18 32 Q14 32 14 29 Z"
                fill={palette.body}
                stroke={isGhost ? '#fde047' : '#ffffff'}
                strokeOpacity="0.35"
                strokeWidth="1.2"
            />

            {/* Racing Stripe */}
            <path d="M20 23 L99 23 L98 26 L18 26 Z" fill={palette.accent} opacity="0.85" />

            {/* Cabin / Windshield */}
            <path
                d="M41 15 L54 9 Q64 8.5 72 14 L76 17 L40 17 Z"
                fill={palette.window}
            />
            <path d="M56 10 L68 14 L56 14 Z" fill="#ffffff" opacity="0.2" />

            {/* Headlight */}
            <ellipse cx="101" cy="22" rx="2.8" ry="1.8" fill="#fef9c3" />

            {/* Rear Wheel */}
            <g>
                <circle cx="30" cy="31" r="7.5" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
                <circle cx="30" cy="31" r="3.5" fill="#94a3b8" />
                <circle cx="30" cy="31" r="1.4" fill="#0f172a" />
            </g>

            {/* Front Wheel */}
            <g>
                <circle cx="84" cy="31" r="7.5" fill="#0f172a" stroke="#334155" strokeWidth="1.5" />
                <circle cx="84" cy="31" r="3.5" fill="#94a3b8" />
                <circle cx="84" cy="31" r="1.4" fill="#0f172a" />
            </g>
        </svg>
    );
}

/**
 * Functional analog-style WPM Speedometer Gauge (0 - 160 WPM).
 */
export function SpeedometerGauge({ wpm = 0 }) {
    const maxWpm = 160;
    const clampedWpm = Math.min(maxWpm, Math.max(0, wpm));
    // Sweep from -125 deg to +125 deg
    const angle = -125 + (clampedWpm / maxWpm) * 250;

    const ticks = [0, 20, 40, 60, 80, 100, 120, 140, 160];

    return (
        <div className="relative w-32 h-32 md:w-36 md:h-36 rounded-full bg-slate-900/95 border-2 border-slate-700/80 shadow-[0_0_25px_rgba(0,0,0,0.45)] flex items-center justify-center select-none shrink-0">
            <svg viewBox="0 0 140 140" className="w-full h-full">
                {/* Outer Ring Arc */}
                <circle cx="70" cy="70" r="62" fill="none" stroke="#1e293b" strokeWidth="6" />
                {/* Active Speed Arc */}
                <circle
                    cx="70"
                    cy="70"
                    r="56"
                    fill="none"
                    stroke={clampedWpm >= 80 ? '#00f5d4' : clampedWpm >= 45 ? '#38bdf8' : '#94a3b8'}
                    strokeWidth="4"
                    strokeDasharray={`${(clampedWpm / maxWpm) * 245} 360`}
                    strokeLinecap="round"
                    transform="rotate(145 70 70)"
                    className="transition-all duration-300"
                />

                {/* Tick Marks & Labels */}
                {ticks.map((val) => {
                    const tickAngleDeg = -125 + (val / maxWpm) * 250;
                    const rad = ((tickAngleDeg - 90) * Math.PI) / 180;
                    const x1 = 70 + Math.cos(rad) * 48;
                    const y1 = 70 + Math.sin(rad) * 48;
                    const x2 = 70 + Math.cos(rad) * 55;
                    const y2 = 70 + Math.sin(rad) * 55;
                    const lx = 70 + Math.cos(rad) * 38;
                    const ly = 70 + Math.sin(rad) * 38;
                    return (
                        <g key={val}>
                            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#cbd5e1" strokeWidth="1.5" />
                            <text
                                x={lx}
                                y={ly + 3}
                                textAnchor="middle"
                                fontSize="7.5"
                                fontWeight="700"
                                fill="#94a3b8"
                                fontFamily="monospace"
                            >
                                {val / 10}
                            </text>
                        </g>
                    );
                })}

                {/* Needle */}
                <g
                    transform={`rotate(${angle} 70 70)`}
                    className="transition-transform duration-300 ease-out"
                >
                    <polygon points="68,74 72,74 70.6,24 69.4,24" fill="#ef4444" />
                    <circle cx="70" cy="70" r="6" fill="#e2e8f0" stroke="#0f172a" strokeWidth="2" />
                </g>
            </svg>

            {/* Digital Readout */}
            <div className="absolute bottom-3.5 text-center leading-tight">
                <div className="text-sm font-black font-mono text-primary">{Math.round(wpm)}</div>
                <div className="text-[8px] font-bold uppercase tracking-widest text-slate-400">WPM (x10)</div>
            </div>
        </div>
    );
}

/**
 * Full-width multi-lane Car Racing Track for Multiplayer.
 */
export default function RaceTrackArena({
    players = [],
    currentUserId,
    currentWpm = 0,
    raceMode = 'time',
    timeLeft = 30,
    elapsedTime = 0,
    gameState = 'racing',
    championGhost = null,
    ghostProgress = 0
}) {
    // Compute live ranking order by progress desc, then wpm desc
    const rankedIds = [...players]
        .sort((a, b) => {
            if ((b.progress || 0) !== (a.progress || 0)) return (b.progress || 0) - (a.progress || 0);
            return (b.wpm || 0) - (a.wpm || 0);
        })
        .map((p) => p.id);

    const formattedTime = raceMode === 'length'
        ? `${Math.floor(elapsedTime / 60)}:${String(elapsedTime % 60).padStart(2, '0')}`
        : `0:${String(gameState === 'finished' ? 0 : timeLeft).padStart(2, '0')}`;

    // Road animation duration scales inversely with WPM (faster typing = faster road)
    const roadAnimDuration = currentWpm > 10 ? Math.max(0.22, 1.4 - Math.min(currentWpm, 130) * 0.009) : 0;

    return (
        <div className="w-full rounded-2xl overflow-hidden border border-slate-300 dark:border-slate-700/80 shadow-xl bg-slate-900 select-none">
            <style>{`
                @keyframes roadScroll {
                    0% { background-position: 0 0; }
                    100% { background-position: -64px 0; }
                }
            `}</style>

            {/* Top Stadium & HUD Bar */}
            <div className="relative bg-gradient-to-b from-slate-950 via-slate-900 to-slate-800 px-4 py-2.5 flex items-center justify-between border-b-4 border-amber-500/70">
                <div className="flex items-center gap-2 bg-slate-950/90 border border-primary/30 px-3.5 py-1.5 rounded-xl shadow-inner">
                    <span className="text-xl md:text-2xl font-black font-mono text-primary leading-none">
                        {Math.round(currentWpm)}
                    </span>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">WPM</span>
                </div>

                <div className="hidden sm:flex items-center gap-2 text-xs font-bold uppercase tracking-[0.25em] text-slate-400">
                    <Flag className="w-3.5 h-3.5 text-primary" />
                    <span>{raceMode === 'length' ? 'Sprint to Finish' : 'Timed Circuit'}</span>
                </div>

                <div className="flex items-center gap-2 bg-slate-950/90 border border-slate-700 px-3.5 py-1.5 rounded-xl shadow-inner">
                    <span className={`text-lg md:text-xl font-black font-mono leading-none ${raceMode === 'time' && timeLeft <= 10 ? 'text-red-400 animate-pulse' : 'text-white'}`}>
                        {formattedTime}
                    </span>
                </div>
            </div>

            {/* Asphalt Multi-Lane Track */}
            <div className="relative bg-[#1e242d] py-2 px-3 md:px-5 overflow-hidden">
                {/* Checkered Finish Line on the right (90% track mark) */}
                <div
                    className="absolute top-0 bottom-0 right-[6%] md:right-[5%] w-5 md:w-6 z-0 opacity-90"
                    style={{
                        backgroundImage: 'conic-gradient(#ffffff 90deg, #0f172a 90deg 180deg, #ffffff 180deg 270deg, #0f172a 270deg)',
                        backgroundSize: '12px 12px'
                    }}
                />

                {/* Player Lanes */}
                <div className="relative z-10 divide-y divide-dashed divide-slate-600/50">
                    {players.map((p, idx) => {
                        const isMe = p.id === currentUserId;
                        const rank = rankedIds.indexOf(p.id) + 1;
                        const palette = isMe ? CAR_PALETTES[0] : CAR_PALETTES[(idx % 3) + 1];
                        const safeProgress = Math.min(100, Math.max(0, p.progress || 0));
                        // Map 0..100% progress to 2%..86% left offset so car nose hits finish line at 100%
                        const carLeftPercent = 2 + (safeProgress / 100) * 84;
                        const isFast = (p.wpm || 0) >= 45 && (gameState === 'racing' || gameState === 'grace_period');

                        return (
                            <div key={p.id} className="relative h-14 md:h-16 flex items-center">
                                {/* Moving Dashed Road Centerline */}
                                <div
                                    className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-[2px] opacity-25 pointer-events-none"
                                    style={{
                                        backgroundImage: 'repeating-linear-gradient(to right, #cbd5e1 0px, #cbd5e1 24px, transparent 24px, transparent 64px)',
                                        animation: roadAnimDuration > 0 ? `roadScroll ${roadAnimDuration}s linear infinite` : 'none'
                                    }}
                                />

                                {/* Car + Label Wrapper */}
                                <div
                                    className="absolute flex items-center gap-2 transition-all duration-500 ease-out will-change-transform"
                                    style={{ left: `${carLeftPercent}%`, transform: 'translateX(-15%)' }}
                                >
                                    {/* Player Tag + Rank */}
                                    <div className="hidden sm:flex items-center gap-1.5 -ml-28 w-28 justify-end pr-1">
                                        <span className={`text-[11px] font-bold truncate max-w-[78px] ${isMe ? 'text-primary' : 'text-slate-300'}`}>
                                            {p.name}
                                        </span>
                                        {isMe ? (
                                            <span className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-black text-[10px] leading-none shadow-sm">
                                                #{rank}
                                            </span>
                                        ) : (
                                            <span className="px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300 font-bold text-[10px] leading-none border border-slate-700">
                                                #{rank}
                                            </span>
                                        )}
                                    </div>

                                    <div className="relative">
                                        {isMe && (
                                            <span className="sm:hidden absolute -top-3 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 font-black text-[9px] leading-none">
                                                YOU #{rank}
                                            </span>
                                        )}
                                        <RaceCarSvg palette={palette} isMovingFast={isFast} />
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {/* Optional Champion Ghost Lane */}
                    {championGhost && championGhost.wpm > 0 && (
                        <div className="relative h-12 flex items-center opacity-80">
                            <div
                                className="absolute flex items-center gap-2 transition-all duration-200 ease-linear"
                                style={{ left: `${2 + (Math.min(100, Math.max(0, ghostProgress)) / 100) * 84}%`, transform: 'translateX(-15%)' }}
                            >
                                <div className="hidden sm:flex items-center gap-1 -ml-28 w-28 justify-end pr-1">
                                    <Ghost className="w-3 h-3 text-yellow-400" />
                                    <span className="text-[10px] font-bold text-yellow-400 truncate max-w-[75px]">
                                        {championGhost.name}
                                    </span>
                                </div>
                                <RaceCarSvg
                                    palette={{ body: '#facc15', accent: '#ca8a04', window: '#0f172a', glow: 'rgba(250,204,21,0.4)' }}
                                    isMovingFast={gameState === 'racing' || gameState === 'grace_period'}
                                    isGhost
                                />
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

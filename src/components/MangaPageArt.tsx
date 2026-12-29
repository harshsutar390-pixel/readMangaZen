import React, { useState } from 'react';
import { AppTheme, MangaPage, PanelBeat } from '../types/manga';

interface MangaPageArtProps {
  page: MangaPage;
  seriesTitle: string;
  chapterNumber: number;
  theme: AppTheme;
  isRightToLeft?: boolean;
  className?: string;
}

const MOOD_COLORS: Record<PanelBeat['mood'], { sky: string; horizon: string; accent: string }> = {
  violet: { sky: '#1e1b4b', horizon: '#6d28d9', accent: '#f472b6' },
  indigo: { sky: '#0f172a', horizon: '#3730a3', accent: '#38bdf8' },
  cyan: { sky: '#082f49', horizon: '#0e7490', accent: '#67e8f9' },
  amber: { sky: '#292524', horizon: '#b45309', accent: '#fde68a' },
  rose: { sky: '#1f1629', horizon: '#9d174d', accent: '#fbcfe8' },
  slate: { sky: '#0f172a', horizon: '#334155', accent: '#cbd5e1' },
};

function SceneIllustration({ scene, mood, seed }: { scene: PanelBeat['scene']; mood: PanelBeat['mood']; seed: number }) {
  const palette = MOOD_COLORS[mood];
  const gradId = `scene-${scene}-${seed}`;

  return (
    <svg viewBox="0 0 400 260" className="h-full w-full" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={palette.sky} />
          <stop offset="72%" stopColor={palette.horizon} />
          <stop offset="100%" stopColor="#09090f" />
        </linearGradient>
      </defs>
      <rect width="400" height="260" fill={`url(#${gradId})`} />

      {/* Subtle atmospheric moon / prism */}
      <circle cx={scene === 'ocean' ? 200 : 290} cy={66} r={scene === 'conservatory' ? 46 : 28} fill={palette.accent} fillOpacity="0.22" />
      <circle cx={scene === 'ocean' ? 200 : 290} cy={66} r={scene === 'conservatory' ? 22 : 16} fill="#ffffff" fillOpacity="0.82" />

      {/* Rain / speed lines */}
      <g stroke="#ffffff" strokeOpacity="0.16" strokeWidth="1">
        <line x1="40" y1="0" x2="22" y2="140" />
        <line x1="110" y1="10" x2="88" y2="170" />
        <line x1="210" y1="0" x2="188" y2="130" />
        <line x1="330" y1="14" x2="310" y2="160" />
        <line x1="370" y1="0" x2="352" y2="140" />
      </g>

      {scene === 'rooftop' && (
        <>
          <polygon points="0,190 95,126 190,152 290,114 400,156 400,260 0,260" fill="#090910" fillOpacity="0.85" />
          <path d="M20 220 Q110 175 210 198 T400 184 V260 H0 Z" fill="#050509" />
          <rect x="130" y="138" width="14" height="36" rx="2" fill="#050509" />
          <circle cx="137" cy="130" r="8" fill="#050509" />
          <path d="M126 146 Q104 150 92 162" stroke={palette.accent} strokeWidth="5" fill="none" strokeLinecap="round" />
        </>
      )}

      {scene === 'lantern' && (
        <>
          <path d="M0 90 Q200 132 400 84" fill="none" stroke="#0b0b14" strokeWidth="2.5" />
          {[70, 150, 235, 325].map((x, idx) => (
            <g key={x}>
              <line x1={x} y1={98 + (idx % 2) * 8} x2={x} y2={122 + (idx % 2) * 8} stroke="#0b0b14" strokeWidth="1.5" />
              <ellipse cx={x} cy={140 + (idx % 2) * 8} rx="15" ry="20" fill={palette.accent} fillOpacity="0.86" />
              <ellipse cx={x} cy={140 + (idx % 2) * 8} rx="28" ry="30" fill={palette.accent} fillOpacity="0.16" />
            </g>
          ))}
          <rect x="0" y="210" width="400" height="50" fill="#07070c" />
        </>
      )}

      {scene === 'conservatory' && (
        <>
          <path d="M40 260 V135 A160 110 0 0 1 360 135 V260" fill="none" stroke="#ffffff" strokeOpacity="0.4" strokeWidth="2.5" />
          <path d="M110 260 V142 A90 95 0 0 1 290 142 V260" fill="none" stroke="#ffffff" strokeOpacity="0.28" strokeWidth="1.8" />
          <line x1="200" y1="28" x2="200" y2="260" stroke="#ffffff" strokeOpacity="0.22" strokeWidth="1.5" />
          <circle cx="145" cy="195" r="5" fill="#67e8f9" fillOpacity="0.8" />
          <circle cx="242" cy="172" r="4" fill="#67e8f9" fillOpacity="0.7" />
          <circle cx="204" cy="212" r="6" fill="#67e8f9" fillOpacity="0.65" />
          <path d="M0 240 Q120 205 200 228 T400 222 V260 H0 Z" fill="#07131d" />
        </>
      )}

      {scene === 'ocean' && (
        <>
          <rect x="0" y="156" width="400" height="104" fill="#082f49" fillOpacity="0.85" />
          {[168, 184, 204, 228, 246].map((y, idx) => (
            <line key={y} x1={40 + idx * 14} y1={y} x2={360 - idx * 18} y2={y} stroke={palette.accent} strokeOpacity="0.32" strokeWidth="1.5" />
          ))}
          <rect x="192" y="128" width="16" height="44" rx="2" fill="#050810" />
          <circle cx="200" cy="120" r="8" fill="#050810" />
          <circle cx="110" cy="208" r="10" fill="#67e8f9" fillOpacity="0.45" />
          <circle cx="288" cy="220" r="13" fill="#67e8f9" fillOpacity="0.35" />
        </>
      )}

      {(scene === 'harbor' || scene === 'bridge' || scene === 'train' || scene === 'workshop') && (
        <>
          <polygon points="0,178 82,130 140,148 240,104 330,152 400,138 400,260 0,260" fill="#090912" fillOpacity="0.88" />
          <path d="M0 198 H400" stroke={palette.accent} strokeWidth="2" strokeOpacity="0.6" />
          <line x1="80" y1="198" x2="80" y2="260" stroke="#090912" strokeWidth="12" />
          <line x1="200" y1="198" x2="200" y2="260" stroke="#090912" strokeWidth="12" />
          <line x1="320" y1="198" x2="320" y2="260" stroke="#090912" strokeWidth="12" />
          <circle cx="122" cy="176" r="4" fill="#fde68a" />
          <circle cx="268" cy="166" r="4" fill="#fde68a" />
        </>
      )}
    </svg>
  );
}

export const MangaPageArt: React.FC<MangaPageArtProps> = ({
  page,
  seriesTitle,
  chapterNumber,
  theme,
  isRightToLeft = true,
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  const paperStyles =
    theme === 'light'
      ? 'bg-[#faf9f5] text-[#18161a] border-[#d8d4ca]'
      : theme === 'sepia'
      ? 'bg-[#f4ead7] text-[#2c2117] border-[#d3c2a6]'
      : 'bg-[#12121d] text-[#f1f0f7] border-white/10';

  const bubbleStyles =
    theme === 'dark'
      ? 'bg-[#f8f7fc] text-[#151520] border-[#151520]'
      : 'bg-white text-[#14141c] border-[#1d1c22]';

  const narrationStyles =
    theme === 'sepia'
      ? 'bg-[#efe1c8]/95 text-[#2c2117] border-[#8b7355]'
      : theme === 'light'
      ? 'bg-white/95 text-[#17171f] border-[#262634]'
      : 'bg-[#090911]/92 text-[#f4f3fa] border-white/25';

  // Full generated artwork splash for page 1 if available
  if (page.imageUrl && !imgError) {
    return (
      <div className={`relative flex h-full w-full flex-col overflow-hidden border select-none ${paperStyles} ${className}`}>
        <img
          src={page.imageUrl}
          alt={`${seriesTitle} Chapter ${chapterNumber} cover splash`}
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`h-full w-full ${page.panel.narration ? 'object-cover' : 'object-contain'}`}
        />
        {page.panel.narration && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/88 via-black/45 to-transparent p-6 pt-16">
            <p className="font-mono-num text-[11px] tracking-[0.18em] uppercase text-white/75">
              Chapter {String(chapterNumber).padStart(2, '0')}
            </p>
            <h3 className="font-display mt-1 text-2xl font-bold leading-tight text-white">
              {seriesTitle}
            </h3>
            <p className="mt-2 text-xs text-white/80">
              {page.panel.narration.split('—')[1]?.trim() || page.panel.narration}
            </p>
          </div>
        )}
        <div className="pointer-events-none absolute top-4 right-4 font-mono-num text-[10px] tracking-widest text-white/80 drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]">
          {String(page.pageNumber).padStart(2, '0')}
        </div>
      </div>
    );
  }

  return (
    <div className={`relative flex h-full w-full flex-col justify-between overflow-hidden border p-3 sm:p-4 select-none ${paperStyles} ${className}`}>
      {/* Authentic multi-panel comic page grid */}
      <div className="flex flex-1 flex-col gap-2.5 overflow-hidden">
        {page.panel.layout === 'hero' && (
          <div className="relative flex-1 overflow-hidden border-2 border-current/25">
            <SceneIllustration scene={page.panel.scene} mood={page.panel.mood} seed={page.index * 11 + chapterNumber} />
            {page.panel.sfx && (
              <span
                className={`pointer-events-none absolute top-4 ${isRightToLeft ? 'left-4' : 'right-4'} font-display text-2xl font-bold italic tracking-wider text-white/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)] sm:text-3xl`}
              >
                {page.panel.sfx}
              </span>
            )}
            {page.panel.narration && (
              <div className={`absolute top-4 ${isRightToLeft ? 'right-4' : 'left-4'} max-w-[74%] border px-3 py-2 text-[11px] leading-snug sm:text-xs ${narrationStyles}`}>
                {page.panel.narration}
              </div>
            )}
            {page.panel.dialogue && (
              <div className={`absolute bottom-5 ${isRightToLeft ? 'left-5' : 'right-5'} max-w-[70%] rounded-[22px] border-2 px-4 py-2.5 text-xs font-medium leading-snug shadow-lg sm:text-[13px] ${bubbleStyles}`}>
                {page.panel.dialogue}
              </div>
            )}
          </div>
        )}

        {page.panel.layout === 'split' && (
          <>
            <div className="relative flex-[1.25] overflow-hidden border-2 border-current/25">
              <SceneIllustration scene={page.panel.scene} mood={page.panel.mood} seed={page.index * 7 + chapterNumber} />
              {page.panel.narration && (
                <div className={`absolute bottom-3 ${isRightToLeft ? 'right-3' : 'left-3'} max-w-[82%] border px-3 py-2 text-[11px] leading-snug sm:text-xs ${narrationStyles}`}>
                  {page.panel.narration}
                </div>
              )}
            </div>
            <div className="grid flex-1 grid-cols-5 gap-2.5">
              <div className={`relative col-span-2 overflow-hidden border-2 border-current/25 halftone-dots flex items-center justify-center p-2 ${theme === 'dark' ? 'bg-[#1a1a2a]' : 'bg-[#ece9e2]'}`}>
                {page.panel.sfx ? (
                  <span className="font-display text-lg font-bold italic tracking-wide opacity-80 -rotate-6">
                    {page.panel.sfx}
                  </span>
                ) : (
                  <span className="font-mono-num text-[10px] opacity-50">CH.{chapterNumber}</span>
                )}
              </div>
              <div className="relative col-span-3 overflow-hidden border-2 border-current/25">
                <SceneIllustration scene="lantern" mood={page.panel.mood} seed={page.index * 13 + chapterNumber} />
                {page.panel.dialogue && (
                  <div className={`absolute inset-x-3 top-1/2 -translate-y-1/2 rounded-[20px] border-2 px-3 py-2 text-center text-[11px] font-medium leading-snug shadow-md sm:text-xs ${bubbleStyles}`}>
                    {page.panel.dialogue}
                  </div>
                )}
              </div>
            </div>
          </>
        )}

        {page.panel.layout === 'trio' && (
          <>
            <div className="grid flex-1 grid-cols-2 gap-2.5">
              <div className="relative overflow-hidden border-2 border-current/25">
                <SceneIllustration scene={page.panel.scene} mood={page.panel.mood} seed={page.index * 3 + chapterNumber} />
              </div>
              <div className="relative overflow-hidden border-2 border-current/25">
                <SceneIllustration scene="bridge" mood="indigo" seed={page.index * 5 + chapterNumber} />
                {page.panel.sfx && (
                  <span className="absolute bottom-2 right-2 font-display text-base font-bold italic text-white/90 drop-shadow">
                    {page.panel.sfx}
                  </span>
                )}
              </div>
            </div>
            <div className="relative flex-[1.15] overflow-hidden border-2 border-current/25">
              <SceneIllustration scene="ocean" mood={page.panel.mood} seed={page.index * 17 + chapterNumber} />
              {page.panel.dialogue && (
                <div className={`absolute top-4 ${isRightToLeft ? 'left-4' : 'right-4'} max-w-[72%] rounded-[22px] border-2 px-3.5 py-2.5 text-xs font-medium leading-snug shadow-md ${bubbleStyles}`}>
                  {page.panel.dialogue}
                </div>
              )}
              {page.panel.narration && (
                <div className={`absolute bottom-3 ${isRightToLeft ? 'right-3' : 'left-3'} max-w-[78%] border px-3 py-2 text-[11px] leading-snug ${narrationStyles}`}>
                  {page.panel.narration}
                </div>
              )}
            </div>
          </>
        )}

        {page.panel.layout === 'wide' && (
          <>
            <div className="relative flex-[0.9] overflow-hidden border-2 border-current/25">
              <SceneIllustration scene="harbor" mood={page.panel.mood} seed={page.index * 9 + chapterNumber} />
              {page.panel.narration && (
                <div className={`absolute top-3 ${isRightToLeft ? 'right-3' : 'left-3'} max-w-[84%] border px-3 py-2 text-[11px] leading-snug sm:text-xs ${narrationStyles}`}>
                  {page.panel.narration}
                </div>
              )}
            </div>
            <div className="relative flex-[1.1] overflow-hidden border-2 border-current/25">
              <SceneIllustration scene={page.panel.scene} mood="violet" seed={page.index * 19 + chapterNumber} />
              {page.panel.dialogue && (
                <div className={`absolute bottom-4 ${isRightToLeft ? 'left-4' : 'right-4'} max-w-[74%] rounded-[22px] border-2 px-4 py-2.5 text-xs font-medium leading-snug shadow-md ${bubbleStyles}`}>
                  {page.panel.dialogue}
                </div>
              )}
              {page.panel.sfx && (
                <span className={`absolute top-3 ${isRightToLeft ? 'left-3' : 'right-3'} font-display text-xl font-bold italic text-white/80 drop-shadow`}>
                  {page.panel.sfx}
                </span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Subtle manga folio footer */}
      <div className="mt-2 flex items-center justify-between text-[10px] opacity-55">
        <span className="truncate font-medium">{seriesTitle} · Ch. {chapterNumber}</span>
        <span className="font-mono-num ml-2 shrink-0">{String(page.pageNumber).padStart(2, '0')}</span>
      </div>
    </div>
  );
};

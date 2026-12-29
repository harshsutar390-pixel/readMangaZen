import React, { useState } from 'react';
import { MangaTitle } from '../types/manga';

interface MangaCoverArtProps {
  manga: MangaTitle;
  className?: string;
  priority?: boolean;
  showTitleOverlay?: boolean;
}

function EditorialMotif({ motif, stroke }: { motif: MangaTitle['accentPalette']['motif']; stroke: string }) {
  switch (motif) {
    case 'lantern':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <line x1="90" y1="0" x2="90" y2="56" stroke={stroke} strokeWidth="1.5" />
          <ellipse cx="90" cy="112" rx="44" ry="56" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M52 88 Q90 100 128 88 M47 112 Q90 124 133 112 M52 136 Q90 148 128 136" fill="none" stroke={stroke} strokeWidth="1.2" />
          <rect x="74" y="50" width="32" height="10" rx="3" fill={stroke} fillOpacity="0.35" />
          <rect x="76" y="166" width="28" height="8" rx="2" fill={stroke} fillOpacity="0.35" />
          <circle cx="90" cy="112" r="22" fill={stroke} fillOpacity="0.16" />
        </svg>
      );
    case 'metro':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <path d="M18 240 L76 42 H104 L162 240" fill="none" stroke={stroke} strokeWidth="1.8" />
          <path d="M48 240 L84 42 M132 240 L96 42" stroke={stroke} strokeWidth="1" strokeOpacity="0.7" />
          <circle cx="90" cy="96" r="28" fill="none" stroke={stroke} strokeWidth="1.6" />
          <line x1="16" y1="158" x2="164" y2="158" stroke={stroke} strokeWidth="1" strokeDasharray="4 6" />
          <line x1="10" y1="196" x2="170" y2="196" stroke={stroke} strokeWidth="1" strokeDasharray="6 6" />
        </svg>
      );
    case 'leaf':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <path d="M24 220 C34 110, 96 58, 154 34 C144 128, 92 184, 24 220 Z" fill={stroke} fillOpacity="0.12" stroke={stroke} strokeWidth="1.6" />
          <path d="M24 220 Q92 128 154 34" fill="none" stroke={stroke} strokeWidth="1.4" />
          <path d="M62 174 L108 148 M78 144 L126 116 M96 110 L138 86" stroke={stroke} strokeWidth="1" />
        </svg>
      );
    case 'kintsugi':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-55" aria-hidden="true">
          <circle cx="90" cy="116" r="64" fill="none" stroke={stroke} strokeWidth="1.4" strokeOpacity="0.45" />
          <path d="M36 74 L78 104 L68 142 L106 164 L132 196 M78 104 L126 68 M106 164 L152 132" fill="none" stroke="#fbbf24" strokeWidth="2.4" strokeLinejoin="round" />
        </svg>
      );
    case 'clock':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <circle cx="90" cy="112" r="56" fill="none" stroke={stroke} strokeWidth="1.8" />
          <circle cx="90" cy="112" r="44" fill="none" stroke={stroke} strokeWidth="0.9" strokeDasharray="3 5" />
          <line x1="90" y1="112" x2="90" y2="72" stroke={stroke} strokeWidth="2.2" />
          <line x1="90" y1="112" x2="122" y2="128" stroke={stroke} strokeWidth="1.8" />
          <circle cx="90" cy="112" r="4" fill={stroke} />
        </svg>
      );
    case 'rain':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <path d="M32 140 Q90 66 148 140 Z" fill={stroke} fillOpacity="0.14" stroke={stroke} strokeWidth="1.6" />
          <line x1="90" y1="104" x2="90" y2="190" stroke={stroke} strokeWidth="1.6" />
          <path d="M90 190 Q90 204 78 204" fill="none" stroke={stroke} strokeWidth="1.6" />
          <path d="M26 26 L18 52 M62 18 L52 46 M114 28 L104 58 M152 20 L142 52 M38 176 L26 212 M146 168 L134 206" stroke={stroke} strokeWidth="1.1" strokeOpacity="0.65" />
        </svg>
      );
    case 'moon':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-50" aria-hidden="true">
          <path d="M112 54 A52 52 0 1 0 112 158 A40 40 0 1 1 112 54 Z" fill={stroke} fillOpacity="0.24" stroke={stroke} strokeWidth="1.4" />
          <circle cx="136" cy="70" r="2.2" fill={stroke} />
          <circle cx="148" cy="106" r="1.6" fill={stroke} />
          <circle cx="38" cy="184" r="2" fill={stroke} />
          <line x1="20" y1="198" x2="160" y2="198" stroke={stroke} strokeWidth="1" strokeOpacity="0.45" />
        </svg>
      );
    case 'compass':
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-45" aria-hidden="true">
          <circle cx="90" cy="112" r="56" fill="none" stroke={stroke} strokeWidth="1.4" />
          <polygon points="90,44 102,112 90,180 78,112" fill={stroke} fillOpacity="0.22" stroke={stroke} strokeWidth="1.2" />
          <polygon points="28,112 90,100 152,112 90,124" fill="none" stroke={stroke} strokeWidth="1.2" />
          <circle cx="90" cy="112" r="5" fill={stroke} />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 180 240" className="h-full w-full opacity-40" aria-hidden="true">
          <circle cx="90" cy="108" r="50" fill="none" stroke={stroke} strokeWidth="1.5" />
          <line x1="24" y1="184" x2="156" y2="184" stroke={stroke} strokeWidth="1.2" />
        </svg>
      );
  }
}

export const MangaCoverArt: React.FC<MangaCoverArtProps> = ({
  manga,
  className = '',
  priority = false,
  showTitleOverlay = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const { from, via, to, ink, motif } = manga.accentPalette;

  const hasValidImage = Boolean(manga.coverUrl) && !imgFailed;

  if (hasValidImage) {
    return (
      <div className={`relative overflow-hidden bg-[var(--bg-subtle)] ${className}`}>
        {!loaded && (
          <div
            className="pointer-events-none absolute inset-0 animate-pulse bg-gradient-to-br from-white/5 via-white/10 to-white/5"
            aria-hidden="true"
          />
        )}
        <img
          ref={(el) => {
            if (el?.complete && el.naturalWidth > 0 && !loaded) {
              setLoaded(true);
            }
          }}
          src={manga.coverUrl}
          alt={`${manga.title} cover art`}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          fetchPriority={priority ? 'high' : 'auto'}
          referrerPolicy="no-referrer"
          onLoad={() => setLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover transition-[opacity,transform] duration-500 ease-out group-hover:scale-[1.04] ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {showTitleOverlay && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent p-3 pt-10">
            <p className="font-display text-sm font-semibold leading-tight text-white line-clamp-2">
              {manga.title}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden p-4 ${className}`}
      style={{
        background: `linear-gradient(155deg, ${from} 0%, ${via} 52%, ${to} 100%)`,
      }}
    >
      <div className="halftone-dots pointer-events-none absolute inset-0 opacity-45" aria-hidden="true" />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <EditorialMotif motif={motif} stroke={ink} />
      </div>
      <div className="relative z-10 flex items-center justify-between">
        <span
          className="font-mono-num text-[10px] tracking-[0.14em] uppercase opacity-80"
          style={{ color: ink }}
        >
          {manga.language}
        </span>
        <span
          className="font-mono-num text-[10px] opacity-75"
          style={{ color: ink }}
        >
          {manga.year}
        </span>
      </div>
      <div className="relative z-10 pt-8">
        <p
          className="font-display text-base font-bold leading-[1.08] tracking-tight sm:text-lg"
          style={{ color: ink }}
        >
          {manga.title}
        </p>
        <p
          className="mt-1.5 text-[11px] opacity-80"
          style={{ color: ink }}
        >
          {manga.author}
        </p>
      </div>
      <div
        className="pointer-events-none absolute inset-2 rounded-lg border opacity-20"
        style={{ borderColor: ink }}
        aria-hidden="true"
      />
    </div>
  );
};

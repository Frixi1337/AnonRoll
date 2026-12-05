import type { CSSProperties, ReactNode } from 'react';
import './cosmetics.css';

export type Slot = 'frame' | 'theme' | 'effect' | 'nameStyle' | 'badge';

type Tone = { c1: string; c2: string; c3: string; bg: string };

// Палитры каждого предмета. Цвета подобраны вручную, без стандартных «нейро»-градиентов.
export const TONES: Record<string, Tone> = {
  FRAME_GOLD: { c1: '#f6d27a', c2: '#b9812a', c3: '#fff2c4', bg: '#2a1d08' },
  FRAME_CRIMSON: { c1: '#ff2e4d', c2: '#6d0b1e', c3: '#ff9aa8', bg: '#220810' },
  FRAME_GLACIER: { c1: '#9be4ff', c2: '#3a74d8', c3: '#ecfaff', bg: '#08182a' },
  VIP_FRAME: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#2a1406' },
  THEME_AURORA: { c1: '#6fe3c1', c2: '#7a8cff', c3: '#c58bff', bg: '#071a22' },
  THEME_OBSIDIAN: { c1: '#ff3b52', c2: '#2a2a36', c3: '#ff8a98', bg: '#0b0b10' },
  THEME_ASTRAL: { c1: '#a96bff', c2: '#4b2bd6', c3: '#ff8be0', bg: '#12082a' },
  VIP_THEME: { c1: '#ffcf6b', c2: '#9a6bff', c3: '#ffe9b0', bg: '#16102a' },
  EFFECT_GLITCH: { c1: '#ff4f9a', c2: '#43b8ff', c3: '#d6ff5a', bg: '#0c0c18' },
  EFFECT_NEBULA: { c1: '#ff7ad9', c2: '#6a5cff', c3: '#7ae7ff', bg: '#0e0a22' },
  EFFECT_ICE: { c1: '#c4f1ff', c2: '#4aa8ff', c3: '#ffffff', bg: '#071626' },
  VIP_EFFECT: { c1: '#ffcf6b', c2: '#ff6a3d', c3: '#fff0c0', bg: '#1c0f08' },
  BADGE_ROYAL: { c1: '#f6d27a', c2: '#7a3cff', c3: '#fff2c4', bg: '#140c26' },
  BADGE_CRIMSON: { c1: '#ff2e4d', c2: '#2a0a12', c3: '#ffb0ba', bg: '#14080c' },
  BADGE_GLACIER: { c1: '#9be4ff', c2: '#2f66c8', c3: '#ffffff', bg: '#08162a' },
  VIP_BADGE: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#1c1006' },
  NAME_STYLE_CRIMSON: { c1: '#ff2e4d', c2: '#8a1028', c3: '#ffb0ba', bg: '#14080c' },
  NAME_STYLE_NEON: { c1: '#c46bff', c2: '#5b3cff', c3: '#ff8be8', bg: '#10082a' },
  NAME_STYLE_GOLD: { c1: '#ffe08a', c2: '#c48a24', c3: '#fff6d6', bg: '#1c1406' },
  NAME_STYLE_ICE: { c1: '#c4f1ff', c2: '#4aa8ff', c3: '#ffffff', bg: '#08162a' },
  NAME_STYLE_COSMIC: { c1: '#ff7ad9', c2: '#7a8cff', c3: '#6fe3c1', bg: '#0e0a22' },
  BUNDLE_NIGHT: { c1: '#f6d27a', c2: '#7a8cff', c3: '#6fe3c1', bg: '#0a1020' },
  VIP_30D: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#1c1006' },
};

const FALLBACK: Tone = { c1: '#b49cff', c2: '#6a4cff', c3: '#ffffff', bg: '#10101c' };
export const toneOf = (sku?: string | null): Tone => (sku && TONES[sku]) || FALLBACK;
export const toneStyle = (sku?: string | null): CSSProperties => {
  const t = toneOf(sku);
  return { '--c1': t.c1, '--c2': t.c2, '--c3': t.c3, '--bg': t.bg } as CSSProperties;
};

export const SLOT_BY_TYPE: Record<string, Slot | undefined> = { FRAME: 'frame', THEME: 'theme', EFFECT: 'effect', NAME_STYLE: 'nameStyle', BADGE: 'badge' };
export const SLOT_TITLE: Record<Slot, string> = { frame: 'Рамка', theme: 'Тема', effect: 'Эффект', nameStyle: 'Стиль ника', badge: 'Значок' };
export const TYPE_TITLE: Record<string, string> = { VIP: 'VIP', FRAME: 'Рамка', THEME: 'Тема', EFFECT: 'Эффект', NAME_STYLE: 'Ник', BADGE: 'Значок', BUNDLE: 'Набор' };

// ---------- Значок ----------
export function Emblem({ sku, size = 28 }: { sku: string; size?: number }) {
  const id = `g-${sku}`;
  const t = toneOf(sku);
  return <span className="emblem" style={{ width: size, height: size, ...toneStyle(sku) }}>
    <svg viewBox="0 0 48 48" width={size} height={size}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={t.c3} /><stop offset=".45" stopColor={t.c1} /><stop offset="1" stopColor={t.c2} /></linearGradient>
      </defs>
      <path d="M24 3l17 6v13c0 11-7.5 19.5-17 23C14.500 41.500 7 33 7 22V9l17-6z" fill={`url(#${id})`} stroke={t.c3} strokeOpacity=".7" strokeWidth="1.2" />
      <path d="M24 12l3.600 7.400 8 1.100-5.800 5.600 1.400 8L24 30.200 16.800 34l1.400-8-5.800-5.600 8-1.100L24 12z" fill={t.bg} fillOpacity=".78" />
    </svg>
    <i className="emblem-shine" />
  </span>;
}

// ---------- Ник ----------
export function Nick({ user, text, className = '' }: { user?: any; text?: string; className?: string }) {
  const name = text ?? (user?.username ? `@${user.username}` : user?.firstName || 'Игрок');
  const style = user?.equippedNameStyle as string | undefined;
  return <span className={`nick ${className}`}>
    {user?.equippedBadge && <Emblem sku={user.equippedBadge} size={17} />}
    <span className={style ? 'nick-text ns' : 'nick-text'} style={style ? toneStyle(style) : undefined}>{name}</span>
  </span>;
}

// ---------- Аватар с рамкой ----------
export function FramedAvatar({ user, size = 42, frame }: { user?: any; size?: number; frame?: string | null }) {
  const f = frame === undefined ? user?.equippedFrame : frame;
  const initials = (user?.firstName || user?.username || 'A').slice(0, 1).toUpperCase();
  return <div className={`avatar-fx ${f ? 'has-frame' : ''}`} style={{ width: size, height: size, ...(f ? toneStyle(f) : {}) }}>
    {f && <><i className="af-ring" /><i className="af-glow" /><i className="af-spark s1" /><i className="af-spark s2" /><i className="af-spark s3" /></>}
    <div className="af-face">{user?.photoUrl ? <img src={user.photoUrl} alt="" /> : <span>{initials}</span>}</div>
  </div>;
}

// ---------- Превью предмета ----------
export function CosmeticPreview({ sku, type, user, compact = false }: { sku: string; type: string; user?: any; compact?: boolean }) {
  const me = user || { firstName: 'Anon' };
  const name = me.username ? `@${me.username}` : me.firstName || 'Игрок';
  let body: ReactNode;
  if (type === 'FRAME') body = <FramedAvatar user={me} size={compact ? 54 : 78} frame={sku} />;
  else if (type === 'NAME_STYLE') body = <span className="nick-text ns pv-name" style={toneStyle(sku)}>{name}</span>;
  else if (type === 'BADGE') body = <Emblem sku={sku} size={compact ? 52 : 76} />;
  else if (type === 'THEME') body = <div className="pv-theme"><i className="pv-t1" /><i className="pv-t2" /><i className="pv-t3" /><div className="pv-card"><b /><b /></div></div>;
  else if (type === 'EFFECT') body = <div className="pv-effect"><div className="pv-orb"><span>+888</span></div>{Array.from({ length: 14 }).map((_, i) => <i key={i} className="pv-dot" style={{ '--i': i } as CSSProperties} />)}</div>;
  else if (type === 'BUNDLE') body = <div className="pv-bundle"><FramedAvatar user={me} size={64} frame="FRAME_GOLD" /><span className="nick-text ns pv-name" style={toneStyle('NAME_STYLE_GOLD')}>{name}</span><div className="pv-bundle-row"><i style={toneStyle('THEME_AURORA')} /><i style={toneStyle('EFFECT_GLITCH')} /><i style={toneStyle('BADGE_ROYAL')} /></div></div>;
  else body = <div className="pv-vip"><svg viewBox="0 0 64 64" width="74" height="74"><defs><linearGradient id="vipg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0c0" /><stop offset=".5" stopColor="#ffcf6b" /><stop offset="1" stopColor="#ff7a3d" /></linearGradient></defs><path d="M8 46L4 18l15 13L32 10l13 21 15-13-4 28z" fill="url(#vipg)" /><rect x="10" y="48" width="44" height="7" rx="3" fill="url(#vipg)" /></svg><i className="pv-vip-ray r1" /><i className="pv-vip-ray r2" /></div>;
  return <div className={`pv pvt-${type.toLowerCase()} ${compact ? 'compact' : ''}`} style={toneStyle(sku)}>{body}</div>;
}

// Стиль корневого контейнера приложения: тема и эффект игрока.
export function shellStyle(user?: any): CSSProperties {
  const style: Record<string, string> = {};
  if (user?.equippedTheme) {
    const t = toneOf(user.equippedTheme);
    Object.assign(style, { '--accent': t.c1, '--accent2': t.c3, '--theme-bg': t.bg, '--theme-c1': t.c1, '--theme-c2': t.c2 });
  }
  if (user?.equippedEffect) {
    const t = toneOf(user.equippedEffect);
    Object.assign(style, { '--fx1': t.c1, '--fx2': t.c2, '--fx3': t.c3 });
  }
  return style as CSSProperties;
}

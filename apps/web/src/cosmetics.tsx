import { useEffect, useId, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import './cosmetics.css';
import { RARITY_COLOR } from './lib/numbers';

export type Slot = 'frame' | 'theme' | 'effect' | 'nameStyle' | 'badge' | 'card' | 'numberStyle';

type Tone = { c1: string; c2: string; c3: string; bg: string };

// Палитры каждого предмета. Цвета подобраны вручную, без стандартных «нейро»-градиентов.
export const TONES: Record<string, Tone> = {
  FRAME_GOLD: { c1: '#f6d27a', c2: '#b9812a', c3: '#fff2c4', bg: '#2a1d08' },
  FRAME_CRIMSON: { c1: '#ff2e4d', c2: '#6d0b1e', c3: '#ff9aa8', bg: '#220810' },
  FRAME_GLACIER: { c1: '#9be4ff', c2: '#3a74d8', c3: '#ecfaff', bg: '#08182a' },
  VIP_FRAME: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#2a1406' },
  FRAME_OBSIDIAN: { c1: '#c2a8ff', c2: '#4b386f', c3: '#f0e8ff', bg: '#100b19' },
  FRAME_AMETHYST: { c1: '#e5a0ff', c2: '#8338ec', c3: '#ffe2ff', bg: '#1b0828' },
  FRAME_ARCTIC: { c1: '#a8f0ff', c2: '#3c89ba', c3: '#f2ffff', bg: '#071a2a' },
  THEME_AURORA: { c1: '#6fe3c1', c2: '#7a8cff', c3: '#c58bff', bg: '#071a22' },
  THEME_OBSIDIAN: { c1: '#ff3b52', c2: '#2a2a36', c3: '#ff8a98', bg: '#0b0b10' },
  THEME_ASTRAL: { c1: '#a96bff', c2: '#4b2bd6', c3: '#ff8be0', bg: '#12082a' },
  THEME_MIDNIGHT: { c1: '#6079ff', c2: '#17234f', c3: '#a5baff', bg: '#070d20' },
  THEME_CELESTIAL: { c1: '#f6d58a', c2: '#6f83d8', c3: '#f9eaff', bg: '#10132d' },
  THEME_EMBER: { c1: '#ff8b4d', c2: '#a92825', c3: '#ffd29e', bg: '#1c0908' },
  VIP_THEME: { c1: '#ffcf6b', c2: '#9a6bff', c3: '#ffe9b0', bg: '#16102a' },
  EFFECT_GLITCH: { c1: '#ff4f9a', c2: '#43b8ff', c3: '#d6ff5a', bg: '#0c0c18' },
  EFFECT_NEBULA: { c1: '#ff7ad9', c2: '#6a5cff', c3: '#7ae7ff', bg: '#0e0a22' },
  EFFECT_ICE: { c1: '#c4f1ff', c2: '#4aa8ff', c3: '#ffffff', bg: '#071626' },
  EFFECT_CHROMA: { c1: '#20f5d2', c2: '#bc50ff', c3: '#fff3a8', bg: '#080c1a' },
  EFFECT_VOID: { c1: '#b17cff', c2: '#3d246e', c3: '#e8d5ff', bg: '#080510' },
  EFFECT_METEOR: { c1: '#ffb454', c2: '#f04b65', c3: '#fff0bc', bg: '#18080d' },
  VIP_EFFECT: { c1: '#ffcf6b', c2: '#ff6a3d', c3: '#fff0c0', bg: '#1c0f08' },
  BADGE_ROYAL: { c1: '#f6d27a', c2: '#7a3cff', c3: '#fff2c4', bg: '#140c26' },
  BADGE_CRIMSON: { c1: '#ff2e4d', c2: '#2a0a12', c3: '#ffb0ba', bg: '#14080c' },
  BADGE_GLACIER: { c1: '#9be4ff', c2: '#2f66c8', c3: '#ffffff', bg: '#08162a' },
  BADGE_PHOENIX: { c1: '#ffb34f', c2: '#d52a42', c3: '#fff0bc', bg: '#20070a' },
  BADGE_ORBIT: { c1: '#a9b8ff', c2: '#5863d7', c3: '#eff3ff', bg: '#0a1028' },
  BADGE_CROWN: { c1: '#ffe08a', c2: '#b47b25', c3: '#fff8d8', bg: '#211604' },
  VIP_BADGE: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#1c1006' },
  NAME_STYLE_CRIMSON: { c1: '#ff2e4d', c2: '#8a1028', c3: '#ffb0ba', bg: '#14080c' },
  NAME_STYLE_NEON: { c1: '#c46bff', c2: '#5b3cff', c3: '#ff8be8', bg: '#10082a' },
  NAME_STYLE_GOLD: { c1: '#ffe08a', c2: '#c48a24', c3: '#fff6d6', bg: '#1c1406' },
  NAME_STYLE_ICE: { c1: '#c4f1ff', c2: '#4aa8ff', c3: '#ffffff', bg: '#08162a' },
  NAME_STYLE_COSMIC: { c1: '#ff7ad9', c2: '#7a8cff', c3: '#6fe3c1', bg: '#0e0a22' },
  NAME_STYLE_PLASMA: { c1: '#ff49d7', c2: '#6f3cff', c3: '#59f2ff', bg: '#100624' },
  NAME_STYLE_SILVER: { c1: '#f1f5ff', c2: '#8797b0', c3: '#ffffff', bg: '#111a2b' },
  NAME_STYLE_CELESTIAL: { c1: '#ffe2a6', c2: '#9d8bff', c3: '#ffffff', bg: '#15132d' },
  CARD_MIDNIGHT: { c1: '#f1d58a', c2: '#514d93', c3: '#e9e5ff', bg: '#0a0918' },
  CARD_CRIMSON: { c1: '#ff2e4d', c2: '#6d0b1e', c3: '#ff9aa8', bg: '#0d0508' },
  CARD_NEON: { c1: '#c46bff', c2: '#5b3cff', c3: '#ff8be8', bg: '#0e0720' },
  CARD_EMERALD: { c1: '#3ee6a5', c2: '#0f7a56', c3: '#b8ffe1', bg: '#04140f' },
  CARD_SUNSET: { c1: '#ff9a4d', c2: '#ff4d6d', c3: '#ffd9a0', bg: '#1d0a10' },
  CARD_AURORA: { c1: '#6fe3c1', c2: '#7a8cff', c3: '#c58bff', bg: '#061320' },
  CARD_GLACIER: { c1: '#9be4ff', c2: '#3a74d8', c3: '#ecfaff', bg: '#08182a' },
  CARD_ROYAL: { c1: '#f6d27a', c2: '#b9812a', c3: '#fff2c4', bg: '#0b0906' },
  CARD_SAKURA: { c1: '#ff9ecb', c2: '#d94b8c', c3: '#ffe0ef', bg: '#1c0b16' },
  CARD_CYBER: { c1: '#19f0ff', c2: '#ff2bd6', c3: '#e8ffff', bg: '#060814' },
  CARD_NEBULA: { c1: '#a96bff', c2: '#4b2bd6', c3: '#7ae7ff', bg: '#0b0620' },
  CARD_INFERNO: { c1: '#ff7a2e', c2: '#c4160a', c3: '#ffd27a', bg: '#140503' },
  CARD_DIAMOND: { c1: '#9be4ff', c2: '#c58bff', c3: '#ffffff', bg: '#0b1020' },
  CARD_HOLO: { c1: '#ff9ed8', c2: '#9ec5ff', c3: '#a6ffd9', bg: '#10101c' },
  CARD_VOID: { c1: '#ab7bff', c2: '#28104f', c3: '#e4d4ff', bg: '#070411' },
  CARD_PHOENIX: { c1: '#ffb34f', c2: '#c52642', c3: '#ffe3a1', bg: '#1b070a' },
  CARD_AQUA: { c1: '#39f0d0', c2: '#176c91', c3: '#d5fff7', bg: '#04171e' },
  CARD_ORACLE: { c1: '#f4d38c', c2: '#8668c8', c3: '#fff3ce', bg: '#151126' },
  CARD_CELESTIAL: { c1: '#b3c5ff', c2: '#6c64c7', c3: '#fff1db', bg: '#0b1028' },
  CARD_OBSIDIAN: { c1: '#ee8d9f', c2: '#42313e', c3: '#fbe5e8', bg: '#0b090f' },
  NUM_STEEL: { c1: '#d9dde3', c2: '#767d88', c3: '#ffffff', bg: '#14161a' },
  NUM_GLASS: { c1: '#e4f0ff', c2: '#7fa4d1', c3: '#ffffff', bg: '#101d2e' },
  NUM_CHROMIUM: { c1: '#d7e6f4', c2: '#6e9bb8', c3: '#f7fbff', bg: '#111820' },
  NUM_DISTORTION: { c1: '#00f0ff', c2: '#ff2e9a', c3: '#e9ffff', bg: '#070b15' },
  NUM_BOLT: { c1: '#bfe3ff', c2: '#4d8dff', c3: '#eff8ff', bg: '#071329' },
  NUM_CRIMSON: { c1: '#ff5a74', c2: '#8a1028', c3: '#ffb0ba', bg: '#14060a' },
  NUM_NEON: { c1: '#c46bff', c2: '#5b3cff', c3: '#ff8be8', bg: '#0e0720' },
  NUM_EMERALD: { c1: '#3ee6a5', c2: '#0f7a56', c3: '#c9ffe9', bg: '#06241a' },
  NUM_GOLD: { c1: '#ffe08a', c2: '#c48a24', c3: '#fff6d6', bg: '#1c1406' },
  NUM_GLACIER: { c1: '#9be4ff', c2: '#3a74d8', c3: '#ecfaff', bg: '#08182a' },
  NUM_PLASMA: { c1: '#ff2bd6', c2: '#19f0ff', c3: '#a96bff', bg: '#0b0620' },
  NUM_HOLO: { c1: '#9be4ff', c2: '#ff9ad5', c3: '#c6ff9a', bg: '#10142a' },
  NUM_INFERNO: { c1: '#ff7a2e', c2: '#c4160a', c3: '#ffd27a', bg: '#140503' },
  NUM_DIAMOND: { c1: '#9be4ff', c2: '#c58bff', c3: '#ffffff', bg: '#0b1020' },
  NUM_VOID: { c1: '#bc8fff', c2: '#4b2684', c3: '#f7eaff', bg: '#0d0718' },
  NUM_CHROMA: { c1: '#26f3d0', c2: '#da55ff', c3: '#fff4a8', bg: '#07121b' },
  NUM_CELESTIAL: { c1: '#ffe1a0', c2: '#7889e8', c3: '#ffffff', bg: '#11152d' },
  BUNDLE_NIGHT: { c1: '#f6d27a', c2: '#7a8cff', c3: '#6fe3c1', bg: '#0a1020' },
  VIP_30D: { c1: '#ffcf6b', c2: '#ff7a3d', c3: '#fff0c0', bg: '#1c1006' },
};

const FALLBACK: Tone = { c1: '#b49cff', c2: '#6a4cff', c3: '#ffffff', bg: '#10101c' };
export const toneOf = (sku?: string | null): Tone => (sku && TONES[sku]) || FALLBACK;
export const toneStyle = (sku?: string | null): CSSProperties => {
  const t = toneOf(sku);
  return { '--c1': t.c1, '--c2': t.c2, '--c3': t.c3, '--bg': t.bg } as CSSProperties;
};

export const SLOT_BY_TYPE: Record<string, Slot | undefined> = { FRAME: 'frame', THEME: 'theme', EFFECT: 'effect', NAME_STYLE: 'nameStyle', BADGE: 'badge', PROFILE_CARD: 'card', NUMBER_STYLE: 'numberStyle' };
export const SLOT_TITLE: Record<Slot, string> = { frame: 'Рамка', theme: 'Тема', effect: 'Эффект', nameStyle: 'Стиль ника', badge: 'Значок', card: 'Карточка профиля', numberStyle: 'Оформление номера' };
export const TYPE_TITLE: Record<string, string> = { VIP: 'VIP', FRAME: 'Рамка', THEME: 'Тема', EFFECT: 'Эффект', NAME_STYLE: 'Ник', BADGE: 'Значок', BUNDLE: 'Набор', PROFILE_CARD: 'Карточка', NUMBER_STYLE: 'Номер' };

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
export function Nick({ user, text, className = '', title = true }: { user?: any; text?: string; className?: string; title?: boolean }) {
  const name = text ?? (user?.username ? `@${user.username}` : user?.firstName || 'Игрок');
  const style = user?.equippedNameStyle as string | undefined;
  const line = <span className={`nick ${className}`}>
    {user?.equippedBadge && <Emblem sku={user.equippedBadge} size={17} />}
    <span className={style ? 'nick-text ns' : 'nick-text'} style={style ? toneStyle(style) : undefined}>{name}</span>
  </span>;
  if (title && user?.isCreator) return <span className="nick-stack">{line}<CreatorTitle size="lg" /></span>;
  return line;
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
export function CosmeticPreview({ sku, type, user, compact = false, animated = false }: { sku: string; type: string; user?: any; compact?: boolean; animated?: boolean }) {
  const me = user || { firstName: 'Anon' };
  const [tiltMode, setTiltMode] = useState<'auto' | 'device' | 'touch'>('auto');
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [appActive, setAppActive] = useState(true);

  useEffect(() => {
    if (!animated) return;
    const webApp = window.Telegram?.WebApp;
    const onVisibilityChange = () => setAppActive(document.visibilityState !== 'hidden');
    const onDeactivated = () => setAppActive(false);
    const onActivated = () => setAppActive(true);
    document.addEventListener('visibilitychange', onVisibilityChange);
    webApp?.onEvent?.('deactivated', onDeactivated);
    webApp?.onEvent?.('activated', onActivated);
    onVisibilityChange();
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      webApp?.offEvent?.('deactivated', onDeactivated);
      webApp?.offEvent?.('activated', onActivated);
    };
  }, [animated]);

  useEffect(() => {
    if (!animated || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setTiltMode('auto');
      setTilt({ x: 0, y: 0 });
      return;
    }
    const webApp = window.Telegram?.WebApp;
    const orientation = webApp?.DeviceOrientation;
    if (!orientation?.start || !webApp?.onEvent) return;

    let started = false;
    const updateOrientation = () => {
      const current = webApp.DeviceOrientation;
      if (!current) return;
      const toDegrees = (value: number | undefined) => Number(value || 0) * 180 / Math.PI;
      const x = Math.max(-12, Math.min(12, toDegrees(current.gamma)));
      const y = Math.max(-12, Math.min(12, -toDegrees(current.beta)));
      setTilt({ x, y });
      setTiltMode('device');
    };
    const failed = () => {
      if (!started) {
        setTiltMode('auto');
        setTilt({ x: 0, y: 0 });
      }
    };
    webApp.onEvent('deviceOrientationChanged', updateOrientation);
    webApp.onEvent('deviceOrientationFailed', failed);
    orientation.start({ refresh_rate: 100 }, success => {
      started = success;
      if (success) updateOrientation();
      else failed();
    });
    return () => {
      webApp.offEvent?.('deviceOrientationChanged', updateOrientation);
      webApp.offEvent?.('deviceOrientationFailed', failed);
      if (started || orientation.isStarted) orientation.stop?.();
    };
  }, [animated]);

  const onPreviewPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!animated || tiltMode === 'device' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / Math.max(1, rect.width) - .5;
    const y = (event.clientY - rect.top) / Math.max(1, rect.height) - .5;
    setTilt({ x: Math.max(-10, Math.min(10, x * 20)), y: Math.max(-10, Math.min(10, -y * 20)) });
    setTiltMode('touch');
  };
  const onPreviewPointerLeave = () => {
    if (tiltMode !== 'device') {
      setTiltMode('auto');
      setTilt({ x: 0, y: 0 });
    }
  };
  const name = me.username ? `@${me.username}` : me.firstName || 'Игрок';
  let body: ReactNode;
  if (type === 'FRAME') body = <FramedAvatar user={me} size={compact ? 54 : 78} frame={sku} />;
  else if (type === 'NAME_STYLE') body = <div className="pv-name-stack"><span className="nick-text ns pv-name" style={toneStyle(sku)}>{name}</span>{me.isCreator && <CreatorTitle size="sm" />}</div>;
  else if (type === 'BADGE') body = <Emblem sku={sku} size={compact ? 52 : 76} />;
  else if (type === 'THEME') body = <div className="pv-theme"><i className="pv-t1" /><i className="pv-t2" /><i className="pv-t3" /><div className="pv-card"><b /><b /></div></div>;
  else if (type === 'EFFECT') body = <div className="pv-effect"><div className="pv-orb"><span>+888</span></div>{Array.from({ length: 14 }).map((_, i) => <i key={i} className="pv-dot" style={{ '--i': i } as CSSProperties} />)}</div>;
  else if (type === 'PROFILE_CARD') body = <div className="pv-pcard"><CardSkin sku={sku} /><div className="pv-pcard-body"><FramedAvatar user={me} size={compact ? 30 : 38} /><div><Nick user={me} text={name} /><small>Уровень {me.level || 1}</small>{me.featured?.code ? <NumberPlate code={me.featured.code} rarity={me.featured.rarity} styleSku={me.equippedNumberStyle} size="xs" /> : <small>Выбери номер в профиле</small>}</div></div></div>;
  else if (type === 'NUMBER_STYLE') body = <NumberPlate code={me.featured?.code || '+888 · 1337 7331'} rarity={me.featured?.rarity || 'LEGENDARY'} styleSku={sku} size={compact ? 'sm' : 'md'} />;
  else if (type === 'BUNDLE') body = <div className="pv-bundle"><FramedAvatar user={me} size={64} frame="FRAME_GOLD" /><div className="pv-name-stack"><span className="nick-text ns pv-name" style={toneStyle('NAME_STYLE_GOLD')}>{name}</span>{me.isCreator && <CreatorTitle size="sm" />}</div><div className="pv-bundle-row"><i style={toneStyle('THEME_AURORA')} /><i style={toneStyle('EFFECT_GLITCH')} /><i style={toneStyle('BADGE_ROYAL')} /></div></div>;
  else body = <div className="pv-vip"><svg viewBox="0 0 64 64" width="74" height="74"><defs><linearGradient id="vipg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0c0" /><stop offset=".5" stopColor="#ffcf6b" /><stop offset="1" stopColor="#ff7a3d" /></linearGradient></defs><path d="M8 46L4 18l15 13L32 10l13 21 15-13-4 28z" fill="url(#vipg)" /><rect x="10" y="48" width="44" height="7" rx="3" fill="url(#vipg)" /></svg><i className="pv-vip-ray r1" /><i className="pv-vip-ray r2" /></div>;
  return <div className={`pv pvt-${type.toLowerCase()} ${compact ? 'compact' : ''} ${animated ? `pv-live pv-tilt-${tiltMode} ${appActive ? '' : 'pv-paused'}` : ''}`} style={{ ...toneStyle(sku), '--pv-tilt-x': `${tilt.x}deg`, '--pv-tilt-y': `${tilt.y}deg` } as CSSProperties} onPointerMove={animated ? onPreviewPointerMove : undefined} onPointerLeave={animated ? onPreviewPointerLeave : undefined}>{body}</div>;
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


// ---------- Титул Creator: только для администратора ----------
export function CreatorTitle({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const gradientId = `ct-g-${useId().replace(/:/g, '')}`;
  return <span className={`creator-title ct-${size}`} title="Создатель ANON ROLL">
    <i className="ct-line l" /><i className="ct-gem" />
    <svg className="ct-crown" viewBox="0 0 24 24" aria-hidden>
      <defs><linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff6d6" /><stop offset=".5" stopColor="#ffcf6b" /><stop offset="1" stopColor="#d9822b" /></linearGradient></defs>
      <path d="M2.500 8.500l4.700 4.200L12 4.500l4.800 8.200 4.700-4.200-1.700 10.500H4.200L2.500 8.500z" fill={`url(#${gradientId})`} stroke="#fff2c4" strokeOpacity=".7" strokeWidth=".6" strokeLinejoin="round" />
      <circle cx="12" cy="3.600" r="1.200" fill="#fff6d6" /><circle cx="2.500" cy="8" r="1" fill="#fff6d6" /><circle cx="21.500" cy="8" r="1" fill="#fff6d6" />
    </svg>
    <span className="ct-text">Creator</span>
    <i className="ct-gem" /><i className="ct-line r" />
    <b className="ct-spark s1" /><b className="ct-spark s2" /><b className="ct-spark s3" />
  </span>;
}

// ---------- Табличка номера (в профиле, в рейтинге, в магазине) ----------
export function NumberPlate({ code, rarity, styleSku, size = 'md' }: { code: string; rarity?: string; styleSku?: string | null; size?: 'xs' | 'sm' | 'md' | 'lg' }) {
  const d = String(code || '').replace(/\D/g, '').slice(-8);
  const rc = RARITY_COLOR[rarity || 'COMMON'] || RARITY_COLOR.COMMON;
  const variant = styleSku ? styleSku.toLowerCase().replace('num_', '') : '';
  return <span className={`nplate np-${size} ${variant ? `nps nps-${variant}` : ''}`} style={{ ...(styleSku ? toneStyle(styleSku) : {}), '--rc': rc } as CSSProperties}>
    <span className="np-pre">+888</span>
    <b className="np-dig">{d.slice(0, 4)} {d.slice(4)}</b>
    <s className="np-shine" />
  </span>;
}

// ---------- Обои карточки профиля ----------
const seeded = (n: number, seed: number) => { const x = Math.sin(seed * 9301 + n * 49297 + 17) * 233280; return x - Math.floor(x); };
const PARTICLES: Record<string, number> = { CARD_MIDNIGHT: 18, CARD_HOLO: 24, CARD_SAKURA: 14, CARD_GLACIER: 18, CARD_NEBULA: 32, CARD_INFERNO: 20, CARD_DIAMOND: 10, CARD_ROYAL: 10, CARD_EMERALD: 12, CARD_VOID: 30, CARD_PHOENIX: 26, CARD_AQUA: 24, CARD_ORACLE: 18, CARD_CELESTIAL: 34, CARD_OBSIDIAN: 22 };
export function CardSkin({ sku }: { sku: string }) {
  const count = PARTICLES[sku] || 0;
  return <div className={`pcs pcs-${sku.toLowerCase().replace('card_', '')}`} style={toneStyle(sku)} aria-hidden>
    <i className="pcs-a" /><i className="pcs-b" /><i className="pcs-c" />
    {Array.from({ length: count }).map((_, i) => <b key={i} className="pcs-p" style={{
      left: `${seeded(i, 1) * 100}%`, top: `${seeded(i, 2) * 100}%`, '--s': `${5 + seeded(i, 3) * 9}px`,
      '--d': `${5 + seeded(i, 4) * 7}s`, '--w': `${-seeded(i, 5) * 10}s`, '--x': `${(seeded(i, 6) - 0.5) * 70}px`,
    } as CSSProperties} />)}
  </div>;
}

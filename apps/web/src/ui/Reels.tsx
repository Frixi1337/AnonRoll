import { Fragment, useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { RARITY_COLOR } from '../lib/numbers';

// Восьмь барабанов: пока идёт поиск — цифры мелькают, потом каждый барабан останавливается на реальной цифре
// слева направо, а в конце подсвечиваются цифры, из-за которых номер получил свою редкость.
export function RollReels({ digits, locked, spinning, hot, rarity }: { digits: string; locked: number; spinning: boolean; hot?: boolean[]; rarity?: string }) {
  const [flick, setFlick] = useState<string[]>(() => Array(8).fill('0'));
  useEffect(() => {
    if (!spinning) return;
    const id = window.setInterval(() => setFlick(Array.from({ length: 8 }, () => String(Math.floor(Math.random() * 10)))), 70);
    return () => window.clearInterval(id);
  }, [spinning]);
  return <div className={`reels ${hot ? 'done' : ''}`} style={{ '--rc': RARITY_COLOR[rarity || 'COMMON'] } as CSSProperties}>
    {Array.from({ length: 8 }).map((_, i) => {
      const isLocked = i < locked;
      const cls = `reel ${isLocked ? 'lock' : spinning ? 'spin' : ''} ${hot?.[i] ? 'hot' : ''}`;
      return <Fragment key={i}>
        {i === 4 && <span className="reels-gap" />}
        <div className={cls} style={{ '--i': i } as CSSProperties}><span>{isLocked ? digits[i] : spinning ? flick[i] : '•'}</span></div>
      </Fragment>;
    })}
  </div>;
}

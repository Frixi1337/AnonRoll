import { ArrowLeft, Gem, Star } from 'lucide-react';

const money = (n: number) => new Intl.NumberFormat('ru-RU').format(n || 0);
const TAGS: Record<number, string> = { 1: 'ПОПУЛЯРНЫЙ', 3: 'ЛУЧШАЯ ЦЕНА' };

export type AnonPack = { sku: string; anon: number; stars: number; name: string; bonusPercent: number };

export function AnonShop({ packs, balance, busy, onBuy, onClose }: { packs: AnonPack[]; balance: number; busy: boolean; onBuy: (sku: string) => void; onClose: () => void }) {
  return <div className="shop-screen">
    <div className="shop-wrap">
      <div className="shop-bar"><button className="icon-btn" onClick={onClose}><ArrowLeft size={18} /></button><h2>Пополнить ANON</h2><span className="shop-balance"><Gem size={13} /> {money(balance)}</span></div>
      <p className="anon-lead">ANON нужны для покупок на рынке и сделок с другими игроками. Оплата — Telegram Stars, зачисление сразу после платежа.</p>
      <div className="pack-list">
        {packs.map((p, i) => <button key={p.sku} className={`pack pack-${i}`} disabled={busy} onClick={() => onBuy(p.sku)}>
          {TAGS[i] && <span className="pack-tag">{TAGS[i]}</span>}
          <span className="pack-coins">{Array.from({ length: Math.min(i + 1, 5) }).map((_, k) => <i key={k} style={{ '--k': k } as any} />)}</span>
          <span className="pack-main"><b>{money(p.anon)} <small>ANON</small></b><em>{p.name}{p.bonusPercent > 0 ? ` · бонус +${p.bonusPercent}%` : ''}</em></span>
          <span className="pack-price"><Star size={15} fill="currentColor" /> {p.stars}</span>
        </button>)}
      </div>
      {!packs.length && <p className="anon-lead">Пакеты загружаются…</p>}
    </div>
  </div>;
}

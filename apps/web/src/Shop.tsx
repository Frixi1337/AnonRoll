import { useState } from 'react';
import { ArrowLeft, Check, Crown, Star } from 'lucide-react';
import { CosmeticPreview, FramedAvatar, Nick, SLOT_BY_TYPE, SLOT_TITLE, TYPE_TITLE, toneStyle } from './cosmetics';
import type { Slot } from './cosmetics';

const TABS: [string, string][] = [
  ['ALL', 'Все'], ['VIP', 'VIP'], ['FRAME', 'Рамки'], ['NAME_STYLE', 'Ники'], ['PROFILE_CARD', 'Карточки'], ['NUMBER_STYLE', 'Номера'], ['BADGE', 'Значки'], ['THEME', 'Темы'], ['EFFECT', 'Эффекты'], ['BUNDLE', 'Наборы'],
];
const SLOTS: Slot[] = ['frame', 'nameStyle', 'card', 'numberStyle', 'badge', 'theme', 'effect'];
const SLOT_TYPE: Record<Slot, string> = { frame: 'FRAME', nameStyle: 'NAME_STYLE', badge: 'BADGE', theme: 'THEME', effect: 'EFFECT', card: 'PROFILE_CARD', numberStyle: 'NUMBER_STYLE' };
const VIP_PERKS = ['100 бесплатных прокруток каждый день вместо 20', 'Эксклюзивные рамка, тема, эффект и значок', 'Расширенная статистика и доступ к VIP-косметике', 'Действует 30 дней, без автопродления'];
const dateRu = (iso?: string) => iso ? new Date(iso).toLocaleDateString('ru-RU') : '';

type ShopProps = {
  shop: any; user: any; busy: boolean; onClose: () => void;
  onBuy: (sku: string) => void; onEquip: (sku: string) => void; onUnequip: (slot: Slot) => void;
};

export function ShopScreen({ shop, user, busy, onClose, onBuy, onEquip, onUnequip }: ShopProps) {
  const [tab, setTab] = useState('ALL');
  const catalog: any[] = shop?.catalog || [];
  const vip = catalog.find(p => p.type === 'VIP');
  const items = catalog.filter(p => p.type !== 'VIP' && (tab === 'ALL' ? true : tab === 'VIP' ? !!p.requiresVip : p.type === tab));

  const action = (p: any) => {
    const slot = SLOT_BY_TYPE[p.type];
    if (p.requiresVip && !shop?.vipActive) return <button className="shop-btn ghost" disabled>Нужен VIP</button>;
    if (p.owned && p.type === 'BUNDLE') return <button className="shop-btn on" disabled><Check size={13} /> В коллекции</button>;
    if (p.owned && slot) return p.equipped
      ? <button className="shop-btn on" disabled={busy} onClick={() => onUnequip(slot)}><Check size={13} /> Надето</button>
      : <button className="shop-btn ghost" disabled={busy} onClick={() => onEquip(p.sku)}>Надеть</button>;
    return <button className="shop-btn" disabled={busy} onClick={() => onBuy(p.sku)}>Купить</button>;
  };

  return <div className="shop-screen">
    <div className="shop-wrap">
      <div className="shop-bar">
        <button className="icon-btn" onClick={onClose}><ArrowLeft size={18} /></button>
        <h2>Магазин</h2>
        {shop?.vipActive && <span className="shop-balance"><Crown size={13} /> VIP до {dateRu(shop.vipUntil)}</span>}
      </div>
      <div className="shop-tabs">{TABS.map(([id, label]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label}</button>)}</div>

      {vip && (tab === 'ALL' || tab === 'VIP') && <section className="vip-hero">
        <div className="vip-hero-copy">
          <h3>ANON VIP</h3>
          <p>{vip.description}</p>
          <ul className="vip-perks">{VIP_PERKS.map(t => <li key={t}>{t}</li>)}</ul>
          <div className="shop-item-foot">
            <span className="shop-price">{vip.stars} ⭐</span>
            <button className="shop-btn" disabled={busy || (vip.owned && !vip.renewable)} onClick={() => onBuy(vip.sku)}>{vip.owned ? (vip.renewable ? 'Продлить' : 'VIP активен') : 'Получить VIP'}</button>
          </div>
        </div>
        <CosmeticPreview sku="VIP_30D" type="VIP" />
      </section>}

      <div className="shop-grid2">{items.map(p => <article key={p.sku} className={`shop-item ${p.owned ? 'owned' : ''}`} style={toneStyle(p.sku)}>
        {p.owned && <span className="owned-tag">Есть</span>}
        <CosmeticPreview sku={p.sku} type={p.type} user={user} />
        <div className="shop-item-body">
          <span className="shop-item-type">{p.requiresVip ? 'VIP · ' : ''}{TYPE_TITLE[p.type] || p.type}</span>
          <b>{p.name}</b>
          <p>{p.description}</p>
          <div className="shop-item-foot">
            {p.stars > 0 ? <span className="shop-price">{p.stars} ⭐</span> : <span className="shop-price"><Star size={13} /> VIP</span>}
            {action(p)}
          </div>
        </div>
      </article>)}</div>
      {!items.length && <p style={{ color: '#8f8aa6', textAlign: 'center', padding: 30 }}>В этом разделе пока ничего нет.</p>}
      <p style={{ color: '#6f6a86', fontSize: 11, lineHeight: 1.5, marginTop: 18 }}>Оплата проходит через Telegram Stars. ANON — внутриигровая валюта: её можно купить за Stars («+» рядом с балансом), но нельзя вывести или обменять обратно.</p>
    </div>
  </div>;
}

type SettingsProps = {
  shop: any; user: any; settings: any; sound: boolean; music: boolean; onMusic: (v: boolean) => void; busy: boolean;
  onClose: () => void; onOpenShop: () => void; onSound: (v: boolean) => void;
  onEquip: (sku: string) => void; onUnequip: (slot: Slot) => void; onToggle: (key: string, value: boolean) => void;
};

const TOGGLES: [string, string, string][] = [
  ['hideFromTop', 'Скрыть меня из рейтинга', 'В рейтинге вместо ника и аватара будет «Скрытый игрок», профиль не откроется.'],
  ['hideBalance', 'Скрыть баланс ANON', 'Другие игроки не увидят сколько у тебя ANON.'],
  ['hideCollection', 'Скрыть коллекцию', 'Номера из коллекции не показываются в твоём публичном профиле.'],
  ['showCosmetics', 'Показывать мою косметику', 'Рамка, значок и стиль ника видны другим игрокам.'],
];

export function ProfileSettings({ shop, user, settings, sound, music, onMusic, busy, onClose, onOpenShop, onSound, onEquip, onUnequip, onToggle }: SettingsProps) {
  const owned: any[] = (shop?.owned || []).map((o: any) => o.cosmetic).filter(Boolean);
  const equipped = shop?.equipped || {};
  const vipActive = !!shop?.vipActive;
  const count = owned.filter(c => c.type !== 'BUNDLE').length;
  const bySlot = (slot: Slot) => owned.filter(c => c.type === SLOT_TYPE[slot]);

  return <div className="shop-screen">
    <div className="shop-wrap">
      <div className="shop-bar"><button className="icon-btn" onClick={onClose}><ArrowLeft size={18} /></button><h2>Настройки профиля</h2></div>

      <div className="set-preview" style={user?.equippedTheme ? ({ ...toneStyle(user.equippedTheme), '--theme-c1': 'var(--c1)', '--theme-bg': 'var(--bg)' } as any) : undefined}>
        <FramedAvatar user={user} size={72} />
        <div style={{ minWidth: 0 }}>
          <b><Nick user={user} text={user?.username ? `@${user.username}` : user?.firstName} /></b>
          <small>Уровень {user?.level} · {user?.isVip ? 'VIP' : 'без VIP'} · предметов косметики: {count}</small>
        </div>
      </div>

      {SLOTS.map(slot => {
        const list = bySlot(slot);
        return <section className="set-section" key={slot}>
          <h4>{SLOT_TITLE[slot]}</h4>
          {list.length ? <div className="slot-row">
            <button className={`slot-card ${!equipped[slot] ? 'active' : ''}`} disabled={busy} onClick={() => equipped[slot] && onUnequip(slot)}><div className="slot-none">∅</div><span>Без украшения</span></button>
            {list.map(c => {
              const locked = c.sku.startsWith('VIP_') && !vipActive;
              return <button key={c.sku} className={`slot-card ${equipped[slot] === c.sku ? 'active' : ''}`} style={{ ...toneStyle(c.sku), opacity: locked ? .45 : 1 }} disabled={busy || locked} onClick={() => equipped[slot] !== c.sku && onEquip(c.sku)}>
                <CosmeticPreview sku={c.sku} type={c.type} user={user} compact /><span>{c.name}</span>
              </button>;
            })}
          </div> : <small>Пока нет предметов этого типа. <a style={{ color: '#ffcf6b', cursor: 'pointer' }} onClick={onOpenShop}>Открыть магазин</a></small>}
        </section>;
      })}

      <section className="set-section">
        <h4>Приватность</h4>
        {TOGGLES.map(([key, title, hint]) => <div className="toggle-row" key={key}>
          <div><b>{title}</b><small>{hint}</small></div>
          <button className={`switch ${settings?.[key] ? 'on' : ''}`} disabled={busy} onClick={() => onToggle(key, !settings?.[key])} aria-label={title} />
        </div>)}
      </section>

      <section className="set-section">
        <h4>Приложение</h4>
        <div className="toggle-row"><div><b>Звуки</b><small>Звук прокрутки и событий.</small></div><button className={`switch ${sound ? 'on' : ''}`} onClick={() => onSound(!sound)} aria-label="Звуки" /></div>
        <div className="toggle-row"><div><b>Музыка</b><small>Фоновая мелодия в игре.</small></div><button className={`switch ${music ? 'on' : ''}`} onClick={() => onMusic(!music)} aria-label="Музыка" /></div>
      </section>
      <div style={{ height: 24 }} />
    </div>
  </div>;
}

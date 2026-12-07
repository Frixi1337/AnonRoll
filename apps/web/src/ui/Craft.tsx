import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { ArrowLeft, Flame, Hammer, Sparkles } from 'lucide-react';
import { api, post, rarityClass, rarityLabel } from '../lib/api';
import { RARITY_COLOR, digitsOf, patternOf, spaceDigits } from '../lib/numbers';
import { RollReels } from './Reels';

type Recipe = { from: string; next: string; need: number; chance: number };
type Info = { recipes: Recipe[]; counts: Record<string, number> };
const sleep = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

export function CraftScreen({ onClose, onChanged, notify, haptic, featuredItemId }: { onClose: () => void; onChanged: () => void; notify: (m: string) => void; haptic: (style?: string) => void; featuredItemId?: string | null }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(false);
  const loadSequence = useRef(0);
  const forgeInFlight = useRef(false);
  const [tier, setTier] = useState('COMMON');
  const [items, setItems] = useState<any[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [phase, setPhase] = useState<'idle' | 'working' | 'result'>('idle');
  const [result, setResult] = useState<any>(null);
  const [lock, setLock] = useState(0);

  const load = async (t: string) => {
    const sequence = ++loadSequence.current;
    setLoading(true);
    setLoadError('');
    try {
      const [i, c] = await Promise.all([api<Info>('/api/craft'), api('/api/collection?rarity=ALL&sort=newest')]);
      if (sequence !== loadSequence.current) return;
      setInfo(i);
      setItems((c.items || []).filter((x: any) => x.status === 'IN_COLLECTION'));
    } catch (error: any) {
      if (sequence === loadSequence.current) setLoadError(error?.message || 'Не удалось загрузить данные кузницы');
      throw error;
    } finally {
      if (sequence === loadSequence.current) setLoading(false);
    }
  };
  useEffect(() => {
    setPicked([]);
    setInfo(null);
    setItems([]);
    load(tier).catch(e => notify(e.message));
    return () => { loadSequence.current++; };
  }, [tier]);

  const recipe = info?.recipes.find(r => r.from === tier);
  const tierItems = useMemo(() => items.filter(x => x.rarity === tier), [items, tier]);
  const selectableTierItems = useMemo(() => tierItems.filter(x => x.id !== featuredItemId), [tierItems, featuredItemId]);
  const pickedItems = useMemo(() => picked.map(id => items.find(x => x.id === id)).filter(Boolean), [picked, items]);
  const ready = !!recipe && picked.length === recipe.need && phase === 'idle';

  function toggle(id: string) {
    if (phase !== 'idle' || !recipe) return;
    const item = items.find(x => x.id === id);
    if (!item || item.rarity !== tier || id === featuredItemId) return;
    haptic('light');
    setPicked(prev => prev.includes(id) ? prev.filter(x => x !== id) : prev.length < recipe.need ? [...prev, id] : prev);
  }
  function autoPick() {
    if (!recipe || phase !== 'idle') return;
    setPicked(selectableTierItems.slice(0, recipe.need).map(x => x.id));
    haptic('light');
  }

  async function forge() {
    if (forgeInFlight.current || !recipe || !ready) return;
    forgeInFlight.current = true;
    setPhase('working'); setLock(0); haptic('medium');
    try {
      const [res] = await Promise.all([post('/api/craft', { itemIds: picked, requestId: crypto.randomUUID() }), sleep(2300)]);
      setResult(res); setPhase('result'); onChanged();
      haptic(res.success ? 'success' : 'warning');
      if (res.success && res.item) {
        for (let i = 1; i <= 8; i++) { await sleep(170); setLock(i); haptic('light'); }
      }
    } catch (e: any) { notify(e.message); setPhase('idle'); forgeInFlight.current = false; }
  }
  async function closeResult() {
    forgeInFlight.current = false;
    setPhase('idle'); setResult(null); setPicked([]);
    try { await load(tier); } catch (e: any) { notify(e.message); }
  }

  const color = RARITY_COLOR[recipe?.next || 'UNCOMMON'];
  const newDigits = result?.item ? digitsOf(result.item.code) : '';
  const pattern = result?.item && lock >= 8 ? patternOf(result.item.code) : null;

  return <div className="shop-screen craft-screen">
    <div className="shop-wrap">
      <div className="shop-bar"><button className="icon-btn" onClick={onClose}><ArrowLeft size={18} /></button><h2>Кузница номеров</h2></div>
      <p className="craft-lead">Объедини ровно 5 номеров одной редкости и попробуй получить номер на ступень выше. Чем редкая цель, тем ниже шанс. При неудаче все 5 номеров сгорят.</p>

      <div className="craft-tiers">{(info?.recipes || []).map(r => <button key={r.from} className={tier === r.from ? 'active' : ''} style={{ '--rc': RARITY_COLOR[r.from] } as CSSProperties} disabled={phase !== 'idle'} onClick={() => setTier(r.from)}>
        <b>{rarityLabel[r.from]}</b><small>{info?.counts[r.from] || 0} шт</small>
      </button>)}</div>

      {loadError && <section className="craft-error" role="alert">
        <b>Кузница не смогла загрузить данные</b>
        <p>{loadError}</p>
        <button className="btn-secondary" disabled={loading} onClick={() => load(tier).catch(e => notify(e.message))}>
          {loading ? 'ЗАГРУЖАЕМ…' : 'ПОВТОРИТЬ'}
        </button>
      </section>}
      {loading && !info && !loadError && <p className="craft-empty">Подключаем кузницу и загружаем твою коллекцию…</p>}
      {!loadError && recipe && <>
        <section className={`forge ${phase}`} style={{ '--rc': color } as CSSProperties}>
          <div className="forge-slots">{Array.from({ length: recipe.need }).map((_, i) => {
            const it: any = pickedItems[i];
            return <div key={i} className={`forge-slot ${it ? 'filled' : ''}`} style={{ '--i': i, '--src': RARITY_COLOR[recipe.from] } as CSSProperties} onClick={() => it && toggle(it.id)}>
              {it ? <span>{digitsOf(it.code).slice(0, 4)}<br />{digitsOf(it.code).slice(4)}</span> : <em>+</em>}
            </div>;
          })}</div>
          <div className="forge-core"><Hammer size={22} /><i /><i /><i /></div>
          <div className="forge-out"><div className="forge-out-box"><span>?</span></div><b>{rarityLabel[recipe.next]}</b><small>шанс {recipe.chance}%</small></div>
        </section>
        <div className="chance-bar" style={{ '--rc': color } as CSSProperties}><span style={{ width: `${recipe.chance}%` }} /><b>{recipe.chance}%</b></div>
        <div className="craft-actions">
          <button className="btn-secondary" disabled={phase !== 'idle' || selectableTierItems.length < recipe.need} onClick={autoPick}>АВТОВЫБОР</button>
          <button className="btn-primary" disabled={!ready} onClick={forge}><Flame size={16} /> СОЗДАТЬ</button>
        </div>
        <h4 className="craft-sub">Выбери 5 номеров одной редкости · {picked.length}/5</h4>
        {selectableTierItems.length >= recipe.need ? <div className="craft-grid">{items.map(it => {
          const on = picked.includes(it.id);
          const mismatch = it.rarity !== tier;
          const featured = it.id === featuredItemId;
          return <button key={it.id} disabled={phase !== 'idle' || mismatch || featured || (!on && picked.length >= recipe.need)} title={featured ? 'Сначала сними этот номер с витрины профиля' : mismatch ? 'Можно выбирать только номера одной редкости' : undefined} className={`craft-item ${on ? 'on' : ''} ${mismatch || featured ? 'blocked' : ''}`} style={{ '--rc': RARITY_COLOR[it.rarity] } as CSSProperties} onClick={() => toggle(it.id)}>
            <b>{spaceDigits(digitsOf(it.code))}</b><small>{featured ? 'Выбран в профиле' : rarityLabel[it.rarity] + ' · ' + patternOf(it.code).note}</small>
          </button>;
        })}</div> : <p className="craft-empty">Нужно минимум 5 номеров этой редкости в коллекции. Номера на рынке, в обмене и выбранные в профиле не подходят.</p>}
      </>}
    </div>

    {phase === 'result' && result && <div className={`craft-result ${result.success ? 'win' : 'lose'}`} style={{ '--rc': RARITY_COLOR[result.success ? result.item?.rarity : result.from] } as CSSProperties}>
      <div className="craft-result-card">
        <div className="craft-result-icon">{result.success ? <Sparkles size={26} /> : <Flame size={26} />}</div>
        <h3>{result.success ? 'Крафт удался' : 'Не вышло'}</h3>
        {result.success && result.item ? <>
          <p>Ты получил номер редкости <b style={{ color: RARITY_COLOR[result.item.rarity] }}>{rarityLabel[result.item.rarity]}</b></p>
          <RollReels digits={newDigits} locked={lock} spinning={lock < 8} hot={pattern?.hot} rarity={result.item.rarity} />
          {pattern && <div className="pattern-note"><Sparkles size={13} /> {pattern.note}</div>}
        </> : <>
          <p>Шанс был {result.chance}%. Сгорели все {result.burnedIds?.length || 5} номеров.</p>
          <p>Все 5 исходных номеров сгорели и не вернутся в коллекцию.</p>
        </>}
        <button className="btn-primary full" onClick={closeResult} disabled={result.success && lock < 8}>{result.success ? 'ОТЛИЧНО' : 'ПОПРОБОВАТЬ ЕЩЁ'}</button>
      </div>
    </div>}
  </div>;
}

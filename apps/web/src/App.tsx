import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Activity, ArrowDownUp, ArrowLeft, ArrowRight, BadgeCheck, Bell, Check, ChevronDown,
  ChevronRight, CircleHelp, Clock3, Crown, Filter, Gem, Gift, History, Home,
  Lock, Medal, Minus, Plus, Search, Send, Settings2, ShieldCheck, ShoppingBag,
  ShoppingCart, Sparkles, Star, Store, Ticket, Trophy, UserRound, Volume2, VolumeX, Wallet, X, Zap, LayoutGrid, Hammer, Music2, Pin,
} from 'lucide-react';
import { api, post, rarityClass, rarityLabel, telegram } from './lib/api';
import { CardSkin, FramedAvatar, NumberPlate, Nick, shellStyle, toneStyle } from './cosmetics';
import { ProfileSettings, ShopScreen } from './Shop';
import { music } from './lib/music';
import { RARITY_COLOR, WHEEL_STOP, digitsOf, nextWheelAngle, patternOf } from './lib/numbers';
import { RollReels } from './ui/Reels';
import { CraftScreen } from './ui/Craft';
import { AnonShop } from './ui/AnonShop';
import { AdminBroadcast, AdminCurrency, AdminTaskDelete, AdminTaskForm, TASK_KIND_LABEL } from './ui/Admin';

type Tab = 'home' | 'collection' | 'market' | 'leaderboard' | 'profile';
type Rarity = 'COMMON' | 'UNCOMMON' | 'RARE' | 'EPIC' | 'LEGENDARY' | 'MYTHIC';
const rarityOrder = ['COMMON', 'UNCOMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
const money = (n: number) => new Intl.NumberFormat('ru-RU').format(n || 0);
const sleep = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));
const taskRank = (t: any) => t.claimedAt ? 3 : t.task.kind !== 'EVENT' ? 0 : t.completedAt ? 1 : 2;
const timeLeft = (iso: string) => {
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};

function RarityBadge({ rarity }: { rarity: string }) {
  return <span className={`rarity-badge ${rarityClass[rarity] || 'common'}`}>{rarityLabel[rarity] || rarity}</span>;
}
function ItemGlyph({ rarity }: { rarity: string }) {
  return <div className={`item-glyph ${rarityClass[rarity] || 'common'}`}><span>+888</span><Gem size={22} strokeWidth={1.5} /></div>;
}
function Avatar({ user, size = 42 }: { user?: any; size?: number }) {
  return <FramedAvatar user={user} size={size} />;
}
function Modal({ title, children, onClose, wide = false }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return <div className="modal-backdrop" onClick={onClose}><section className={`modal ${wide ? 'wide' : ''}`} onClick={e => e.stopPropagation()}>
    <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}><X size={18} /></button></div>{children}
  </section></div>;
}

export default function App() {
  const [tab, setTab] = useState<Tab>('home');
  const [boot, setBoot] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [collection, setCollection] = useState<any[]>([]);
  const [homeItems, setHomeItems] = useState<any[]>([]);
  const [market, setMarket] = useState<any>(null);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [leaderType, setLeaderType] = useState('anon');
  const [achievements, setAchievements] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [shop, setShop] = useState<any>(null);
  const [trades, setTrades] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [pendingRoll, setPendingRoll] = useState<any>(null);
  const [rolling, setRolling] = useState(false);
  const [sound, setSound] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [filterRarity, setFilterRarity] = useState('ALL');
  const [sortBy, setSortBy] = useState('newest');
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [listingItem, setListingItem] = useState<any>(null);
  const [listingPrice, setListingPrice] = useState('100');
  const [tradeModal, setTradeModal] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchUsers, setSearchUsers] = useState<any[]>([]);
  const [tradeTarget, setTradeTarget] = useState<any>(null);
  const [targetItems, setTargetItems] = useState<any[]>([]);
  const [offerIds, setOfferIds] = useState<string[]>([]);
  const [requestIds, setRequestIds] = useState<string[]>([]);
  const [giftMode, setGiftMode] = useState(false);
  const [selectedTrade, setSelectedTrade] = useState<any>(null);
  const [transactions, setTransactions] = useState<any>(null);
  const [showShop, setShowShop] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<any>(null);
  const [publicProfile, setPublicProfile] = useState<any>(null);
  const [adminModal, setAdminModal] = useState(false);
  const [adminData, setAdminData] = useState<any>(null);
  const [adminTasks, setAdminTasks] = useState<any[]>([]);
  const [adminAchievements, setAdminAchievements] = useState<any[]>([]);
  const [adminCosmetics, setAdminCosmetics] = useState<any[]>([]);
  const [adminListings, setAdminListings] = useState<any[]>([]);
  const [adminLedger, setAdminLedger] = useState<any[]>([]);
  const [adminPayments, setAdminPayments] = useState<any[]>([]);
  const [adminPlatformLedger, setAdminPlatformLedger] = useState<any[]>([]);
  const [countdown, setCountdown] = useState('00:00:00');
  const [referralData, setReferralData] = useState<any>(null);
  const [revealPhase, setRevealPhase] = useState<'idle' | 'spinning' | 'reveal'>('idle');
  const [reelDigits, setReelDigits] = useState('');
  const [reelLocked, setReelLocked] = useState(0);
  const [wheel, setWheel] = useState({ angle: 0, ms: 0, ease: 'cubic-bezier(.12,.72,.08,1)' });
  const [musicOn, setMusicOn] = useState(() => music.enabled);
  const [showCraft, setShowCraft] = useState(false);
  const [showAnon, setShowAnon] = useState(false);
  const [anonPacks, setAnonPacks] = useState<any[]>([]);
  const [pickNumber, setPickNumber] = useState(false);
  const [pickItems, setPickItems] = useState<any[]>([]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2800);
  }, []);

  useEffect(() => {
    const unlock = () => { if (music.enabled) void music.start(); };
    window.addEventListener('pointerdown', unlock, { once: true });
    const onVisibility = () => { if (document.hidden) music.suspend(); else music.wake(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => { window.removeEventListener('pointerdown', unlock); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  const toggleMusic = (value?: boolean) => { const next = typeof value === 'boolean' ? value : !musicOn; setMusicOn(next); music.setEnabled(next); };

  const loadBootstrap = useCallback(async () => {
    const [data, inventory] = await Promise.all([
      api('/api/bootstrap'),
      api('/api/collection?take=4').catch(() => ({ items: [] })),
    ]);
    setBoot(data);
    setPendingRoll(data.pendingRoll || null);
    setHomeItems((inventory.items || []).slice(0, 4));
  }, []);

  useEffect(() => {
    telegram?.setHeaderColor?.('#08070d');
    telegram?.setBackgroundColor?.('#08070d');
    telegram?.expand?.();
    telegram?.ready?.();
    loadBootstrap().catch(e => notify(e.message)).finally(() => setLoading(false));
  }, [loadBootstrap, notify]);

  useEffect(() => {
    if (pendingRoll && revealPhase === 'idle') {
      setWheel(w => ({ ...w, angle: Math.round(w.angle / 360) * 360 + (WHEEL_STOP[pendingRoll.rarity] ?? 0), ms: 0 }));
      setReelDigits(digitsOf(pendingRoll.code)); setReelLocked(8);
    }
  }, [pendingRoll?.id]);

  useEffect(() => {
    if (!boot?.daily?.resetAt) return;
    const update = () => setCountdown(timeLeft(boot.daily.resetAt));
    update(); const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [boot?.daily?.resetAt]);

  const refresh = async () => {
    await loadBootstrap();
    if (tab === 'collection') await loadCollection();
    if (tab === 'market') await loadMarket();
    if (tab === 'profile') await loadProfile();
  };
  const loadCollection = async () => {
    const params = new URLSearchParams({ rarity: filterRarity, sort: sortBy, favorites: String(favoritesOnly) });
    const data = await api(`/api/collection?${params}`); setCollection(data.items);
  };
  const loadMarket = async () => setMarket(await api('/api/market'));
  const loadHistory = async (reset = false) => {
    const cursor = reset ? null : historyCursor;
    const params = new URLSearchParams({ take: '50' });
    if (cursor) params.set('cursor', cursor);
    const data = await api(`/api/history?${params}`);
    setHistory(prev => reset ? data.rolls : [...prev, ...data.rolls]);
    setHistoryCursor(data.nextCursor || null);
    setHistoryHasMore(!!data.hasMore);
    return data.rolls;
  };
  const loadProfile = async () => {
    const [p, a, t, tr] = await Promise.all([api('/api/profile'), api('/api/achievements'), api('/api/transactions'), api('/api/trades')]);
    setProfile(p); setAchievements(a.achievements); setTransactions(t); setTrades(tr.trades);
  };
  useEffect(() => {
    if (tab === 'collection') loadCollection().catch(e => notify(e.message));
    if (tab === 'market') loadMarket().catch(e => notify(e.message));
    if (tab === 'leaderboard') loadLeaderboard(leaderType).catch(e => notify(e.message));
    if (tab === 'profile') { loadProfile().catch(e => notify(e.message)); loadReferrals().catch(e => notify(e.message)); }
  }, [tab]);
  useEffect(() => { if (tab === 'collection') loadCollection().catch(e => notify(e.message)); }, [filterRarity, sortBy, favoritesOnly]);

  async function loadLeaderboard(type: string) {
    const data = await api(`/api/leaderboard?by=${type}`); setLeaderboard(data.players);
  }
  async function playTone(freq = 650, duration = 0.045) {
    if (!sound) return;
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new Ctx(); const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq; gain.gain.value = 0.035;
      osc.connect(gain); gain.connect(ctx.destination); osc.start(); gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.stop(ctx.currentTime + duration); window.setTimeout(() => ctx.close(), 120);
    } catch { /* Audio is optional. */ }
  }
  const haptic = (style = 'light') => {
    const feedback = telegram?.HapticFeedback;
    const notification = style === 'success' || style === 'error' || style === 'warning';
    if (notification && feedback?.notificationOccurred) { feedback.notificationOccurred(style); return; }
    if (!notification && feedback?.impactOccurred) { feedback.impactOccurred(style); return; }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const pattern: number | number[] = style === 'success' ? [18, 30, 42] : style === 'error' ? [45, 28, 45] : style === 'warning' ? [35, 20, 35] : style === 'heavy' ? [35, 25, 55] : style === 'medium' ? 26 : 14;
      try { navigator.vibrate(pattern); } catch { /* Device may not expose vibration. */ }
    }
  };
  async function loadReferrals() { setReferralData(await api('/api/referrals')); }

  async function spin() {
    if (rolling || pendingRoll) return;
    if (!boot?.daily) { await loadBootstrap(); return; }
    const freeLeft = Number(boot.daily.remaining || 0);
    const paidSpinCost = Number(boot.daily.paidSpinCost ?? 0);
    if (freeLeft <= 0 && paidSpinCost <= 0) { notify('Не удалось получить цену прокрутки. Обновите состояние.'); return; }
    const paid = freeLeft <= 0;
    if (paid && Number(user?.anonBalance || 0) < paidSpinCost) {
      await openAnon();
      return;
    }
    setRolling(true); setRevealPhase('spinning'); setReelDigits(''); setReelLocked(0); haptic('medium');
    void music.start();
    setWheel(w => ({ angle: w.angle + 240, ms: 700, ease: 'cubic-bezier(.45,0,.9,.6)' }));
    let completedReveal = false;
    try {
      const startedAt = Date.now();
      const result = await post('/api/rolls', { paid }, true);
      const roll = result.roll;
      if (result.spentAnon > 0) notify(`Списано ${money(result.spentAnon)} ANON за прокрутку`);
      const digits = digitsOf(roll.code);
      const warmup = 750 - (Date.now() - startedAt);
      if (warmup > 0) await sleep(warmup);
      setReelDigits(digits);
      // колесо плавно замедляется и останавливается указателем на выпавшей редкости, а цифры замирают по одной слева направо
      setWheel(w => ({ angle: nextWheelAngle(w.angle, roll.rarity), ms: 3300, ease: 'cubic-bezier(.12,.72,.08,1)' }));
      for (let i = 1; i <= 8; i++) {
        await sleep(i === 1 ? 650 : 230 + i * 16);
        setReelLocked(i);
        haptic(i < 6 ? 'light' : i < 8 ? 'medium' : 'heavy');
        await playTone(420 + i * 44, 0.05);
      }
      await sleep(450);
      setRevealPhase('reveal'); setPendingRoll(roll); completedReveal = true;
      haptic('success'); await loadBootstrap();
    } catch (e: any) {
      notify(e.message);
      if (/Недостаточно ANON/i.test(e.message || '')) await openAnon();
    }
    finally { setRolling(false); if (!completedReveal) { setRevealPhase('idle'); setReelLocked(0); setReelDigits(''); } }
  }
  async function decideRoll(action: 'SAVE' | 'SKIP') {
    if (!pendingRoll || busy) return;
    setBusy(true);
    try {
      await post(`/api/rolls/${pendingRoll.id}/decision`, { action });
      notify(action === 'SAVE' ? 'Номер сохранён в коллекцию' : 'Номер пропущен и оставлен в истории');
      setPendingRoll(null); setReelDigits(''); setReelLocked(0); setRevealPhase('idle'); await loadBootstrap();
      if (tab === 'collection') await loadCollection();
      if (action === 'SAVE') haptic('success');
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  async function favorite(item: any) {
    try { await api(`/api/items/${item.id}/favorite`, { method: 'PATCH', body: JSON.stringify({ favorite: !item.isFavorite }) }); await loadCollection(); }
    catch (e: any) { notify(e.message); }
  }
  async function createListing() {
    if (!listingItem) return;
    const price = Number(listingPrice);
    if (!Number.isSafeInteger(price) || price < 1) return notify('Укажи корректную цену в ANON');
    setBusy(true);
    try {
      await post('/api/market/listings', { itemId: listingItem.id, price });
      setListingItem(null); notify('Предмет выставлен на рынок'); await Promise.all([loadCollection(), loadMarket(), loadBootstrap()]);
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }
  async function cancelListing(id: string) {
    try { await api(`/api/market/listings/${id}`, { method: 'DELETE' }); notify('Объявление снято'); await loadMarket(); await loadCollection(); }
    catch (e: any) { notify(e.message); }
  }
  async function buyListing(listing: any) {
    if (!window.confirm(`Купить ${listing.item.code} за ${money(listing.price)} ANON?`)) return;
    setBusy(true);
    try {
      await post(`/api/market/listings/${listing.id}/buy`, {}, true);
      notify('Покупка прошла успешно'); await Promise.all([loadMarket(), loadBootstrap()]);
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  async function openShop() {
    setShowShop(true);
    try { setShop(await api('/api/shop')); } catch (e: any) { notify(e.message); }
  }
  async function openAnon() {
    setShowAnon(true);
    try { setAnonPacks((await api('/api/anon-packs')).packs); } catch (e: any) { notify(e.message); }
  }
  async function openPick() {
    setPickItems([]);
    setPickNumber(true);
    try {
      const data = await api('/api/collection?rarity=ALL&sort=rarity');
      setPickItems(data.items || []);
    } catch (e: any) { setPickNumber(false); notify(e.message); }
  }
  async function setFeatured(itemId: string | null) {
    try {
      await post('/api/profile/featured', { itemId });
      await Promise.all([loadBootstrap(), loadProfile(), tab === 'collection' ? loadCollection() : Promise.resolve()]);
      setPickNumber(false);
      notify(itemId ? 'Номер показывается в профиле и в рейтинге' : 'Номер убран из профиля');
    } catch (e: any) { notify(e.message); }
  }
  async function verifyTask(task: any) {
    try {
      await post(`/api/tasks/${task.id}/verify`);
      notify('Задание выполнено! Награда зачислена');
      await Promise.all([loadBootstrap(), tab === 'profile' ? loadProfile() : Promise.resolve()]);
    } catch (e: any) { notify(e.message); }
  }
  function openTaskLink(t: any) {
    const url: string | undefined = t?.targetUrl;
    if (!url) return;
    if (telegram?.openTelegramLink && /^https:\/\/(t|telegram)\.me\//.test(url)) telegram.openTelegramLink(url);
    else window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function buyStarsProduct(sku: string) {
    setBusy(true);
    try {
      const data = await post('/api/payments/invoice', { sku });
      if (telegram?.openInvoice) {
        telegram.openInvoice(data.invoiceUrl, async status => {
          if (status === 'paid') {
            let credited = false;
            for (let attempt = 0; attempt < 30; attempt++) {
              await new Promise(resolve => window.setTimeout(resolve, 1000));
              const txData = await api('/api/transactions');
              if (txData.payments?.some((payment: any) => payment.id === data.orderId && payment.status === 'PAID')) {
                credited = true;
                const shopData = await api('/api/shop');
                setShop(shopData);
                await Promise.all([loadBootstrap(), loadProfile()]);
                break;
              }
            }
            if (credited) {
              haptic('success');
              if (data.product?.type === 'ANON') setShowAnon(false);
            }
            notify(credited ? (data.product?.type === 'ANON' ? `Зачислено ${money(data.product.anon)} ANON` : 'Покупка зачислена на аккаунт') : 'Telegram принял оплату. Сервер ещё ожидает подтверждение webhook; повторно платить не нужно.');
          } else if (status === 'cancelled') { notify('Оплата отменена'); post(`/api/payments/${data.orderId}/cancel`).catch(() => undefined); }
          else if (status === 'failed') { notify('Не удалось завершить оплату'); post(`/api/payments/${data.orderId}/cancel`).catch(() => undefined); }
        });
      } else {
        window.open(data.invoiceUrl, '_blank', 'noopener,noreferrer');
        notify('Счёт открыт в Telegram');
      }
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  async function refreshLook() { setShop(await api('/api/shop')); await Promise.all([loadBootstrap(), loadProfile()]); }
  async function equipCosmetic(sku: string) {
    try { await post('/api/cosmetics/equip', { sku }); await refreshLook(); notify('Надето'); }
    catch (e: any) { notify(e.message); }
  }
  async function unequipCosmetic(slot: string) {
    try { await post('/api/cosmetics/unequip', { slot }); await refreshLook(); notify('Снято'); }
    catch (e: any) { notify(e.message); }
  }
  async function openSettings() {
    setShowSettings(true);
    try { const [shopData, settingsData] = await Promise.all([api('/api/shop'), api('/api/settings')]); setShop(shopData); setSettings(settingsData.settings); }
    catch (e: any) { notify(e.message); }
  }
  async function toggleSetting(key: string, value: boolean) {
    const previous = settings;
    setSettings({ ...settings, [key]: value });
    try { const data = await api('/api/settings', { method: 'PATCH', body: JSON.stringify({ [key]: value }) }); setSettings(data.settings); await loadBootstrap(); }
    catch (e: any) { setSettings(previous); notify(e.message); }
  }

  async function searchPlayers() {
    if (searchText.trim().length < 2) return notify('Введи минимум 2 символа');
    try { const data = await api(`/api/users/search?q=${encodeURIComponent(searchText.trim())}`); setSearchUsers(data.users); }
    catch (e: any) { notify(e.message); }
  }
  async function chooseTradeTarget(target: any) {
    try {
      const data = await api(`/api/users/${target.id}`);
      setTradeTarget(data.user); setTargetItems(data.items.filter((x: any) => x.status === 'IN_COLLECTION'));
    } catch (e: any) { notify(e.message); }
  }
  async function submitTrade() {
    if (!tradeTarget || !offerIds.length || (!giftMode && !requestIds.length)) return notify('Выбери предметы для предложения');
    setBusy(true);
    try {
      await post('/api/trades', { recipientId: tradeTarget.id, offeredItemIds: offerIds, requestedItemIds: giftMode ? [] : requestIds, isGift: giftMode });
      notify('Предложение отправлено. Твои предметы временно заблокированы до ответа.');
      setTradeModal(false); setTradeTarget(null); setOfferIds([]); setRequestIds([]); setGiftMode(false); await loadProfile();
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }
  async function tradeAction(id: string, action: string) {
    setBusy(true);
    try {
      if (action === 'accept') await post(`/api/trades/${id}/accept`, { requestedItemIds: requestIds });
      if (action === 'reject') await post(`/api/trades/${id}/reject`);
      if (action === 'confirm') await post(`/api/trades/${id}/confirm`);
      if (action === 'cancel') await post(`/api/trades/${id}/cancel`);
      notify(action === 'confirm' ? 'Подтверждение принято' : 'Действие выполнено'); await loadProfile();
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }
  async function openAdmin() {
    setAdminModal(true);
    try {
      const [analytics, taskData, listingData, achievementData, cosmeticData, ledgerData, paymentData, platformLedgerData] = await Promise.all([
        api('/api/admin/analytics'), api('/api/admin/tasks'), api('/api/admin/listings'), api('/api/admin/achievements'), api('/api/admin/cosmetics'),
        api('/api/admin/ledger?take=50'), api('/api/admin/payments'), api('/api/admin/platform-ledger'),
      ]);
      setAdminData(analytics); setAdminTasks(taskData.tasks); setAdminListings(listingData.listings); setAdminAchievements(achievementData.achievements); setAdminCosmetics(cosmeticData.cosmetics);
      setAdminLedger(ledgerData.rows); setAdminPayments(paymentData.payments); setAdminPlatformLedger(platformLedgerData.rows);
    } catch (e: any) { notify(e.message); }
  }
  async function toggleAdminTask(task: any) {
    try {
      const data = await api(`/api/admin/tasks/${task.id}`, { method: 'PATCH', body: JSON.stringify({ active: !task.active }) });
      setAdminTasks(prev => prev.map(x => x.id === task.id ? data.task : x));
      notify('Настройки задания обновлены');
    } catch (e: any) { notify(e.message); }
  }
  async function toggleAdminAchievement(item: any) {
    try {
      const data = await api(`/api/admin/achievements/${item.id}`, { method: 'PATCH', body: JSON.stringify({ active: !item.active }) });
      setAdminAchievements(prev => prev.map(x => x.id === item.id ? data.achievement : x));
      notify('Настройки достижения обновлены');
    } catch (e: any) { notify(e.message); }
  }
  async function toggleAdminCosmetic(item: any) {
    try {
      const data = await api(`/api/admin/cosmetics/${item.id}`, { method: 'PATCH', body: JSON.stringify({ active: !item.active }) });
      setAdminCosmetics(prev => prev.map(x => x.id === item.id ? data.cosmetic : x));
      notify('Настройки косметики обновлены');
    } catch (e: any) { notify(e.message); }
  }
  async function moderateListing(id: string) {
    if (!window.confirm('Снять объявление с рынка?')) return;
    try { await post(`/api/admin/listings/${id}/remove`); setAdminListings(prev => prev.filter(x => x.id !== id)); notify('Объявление снято'); }
    catch (e: any) { notify(e.message); }
  }
  async function openPublicProfile(id: string) {
    try { const data = await api(`/api/users/${id}`); setPublicProfile(data); }
    catch (e: any) { notify(e.message); }
  }

  const user = boot?.user;
  const remaining = boot?.daily?.remaining ?? 0;
  const sortedTasks = [...(boot?.tasks || [])].sort((a: any, b: any) => taskRank(a) - taskRank(b));
  const rarityClassName = pendingRoll ? rarityClass[pendingRoll.rarity] : '';

  if (loading) return <div className="splash"><div className="brand-mark"><span>+888</span></div><div className="splash-title">ANON ROLL</div><div className="loader-line" /></div>;

  return <div className={`app-shell ${telegram ? 'telegram-hosted' : ''} ${user?.equippedTheme ? `theme-${String(user.equippedTheme).toLowerCase()}` : ''} ${user?.equippedEffect ? `effect-${String(user.equippedEffect).toLowerCase()}` : ''}`} style={shellStyle(user)}>
    <div className="ambient ambient-one" /><div className="ambient ambient-two" />
    <header className="topbar miniapp-topbar">
      <button className="topbar-back" onClick={() => setTab('home')} aria-label="На главную"><ArrowLeft size={19} /></button>
      <button className="miniapp-title" onClick={() => setTab('home')}>
        <strong>ANON ROLL</strong><span className="miniapp-mark"><Gem size={13} fill="currentColor" /></span>
      </button>
      <div className="top-actions">
        <button className={`icon-btn music-btn ${musicOn ? '' : 'off'}`} onClick={() => toggleMusic()} title={musicOn ? 'Выключить музыку' : 'Включить музыку'}><Music2 size={17} /></button>
        <button className="icon-btn sound-btn" onClick={() => setSound(!sound)} title={sound ? 'Выключить звук' : 'Включить звук'}>{sound ? <Volume2 size={17} /> : <VolumeX size={17} />}</button>
        <button className="avatar-button" onClick={() => setTab('profile')}><Avatar user={user} size={32} /></button>
      </div>
    </header>

    <main className="main-content">
      {tab === 'home' && <>
        <div className="home-metrics">
          <div className="balance-pill metric-pill"><Gem size={22} fill="currentColor" /><b>{money(user?.anonBalance || 0)}</b><button type="button" className="balance-plus" aria-label="Пополнить ANON" onClick={openAnon}>+</button></div>
          <button className="energy-pill metric-pill" onClick={() => setShowHistory(true)}><Zap size={21} fill="currentColor" /><span><b>{remaining} / {(boot?.daily?.total ?? 0) + (boot?.daily?.bonusSpins ?? 0)}</b><small>Бесплатных · обновятся через {countdown}</small></span><ChevronRight size={16} /></button>
        </div>

        <section className="hero-intro reference-hero">
          <div className="hero-copy">
            <Crown className="hero-crown" size={27} strokeWidth={1.6} />
            <h1>ANON<br /><span>ROLL</span></h1>
            <p>СОБИРАЙ <i>•</i> УЛУЧШАЙ <i>•</i> ПОБЕЖДАЙ</p>
          </div>
          <div className="hero-collectible legendary">
            <div className="asset-index">#0742</div>
            <span className="asset-prefix">+888</span>
            <strong>742 0193</strong>
            <span className="asset-rarity"><Crown size={13} fill="currentColor" /> ЛЕГЕНДАРНАЯ</span>
            <span className="asset-orbit" />
          </div>
          <div className="hero-caption">Игровые предметы · не номера Telegram</div>
        </section>

        <section className={`roll-stage reference-roll ${pendingRoll ? `has-result ${rarityClassName}` : ''} ${rolling ? 'stage-spinning' : ''} ${revealPhase === 'reveal' ? 'stage-reveal' : ''}`}>
          <div className="wheel-heading"><span>КОЛЕСО РЕДКОСТЕЙ</span><span className="wheel-live"><i /> {rolling ? 'ИДЁТ РОЗЫГРЫШ' : 'ГОТОВО К ПРОКРУТКЕ'}</span></div>
          <div className={`roulette-wheel ${rolling ? 'is-rolling' : ''}`} aria-live="polite">
            <div className="wheel-rotor" style={{ transform: `rotate(${wheel.angle}deg)`, transition: wheel.ms ? `transform ${wheel.ms}ms ${wheel.ease}` : 'none' }}>
              <div className="wheel-disc" />
              {(boot?.rarityOdds || []).map((r: any, i: number) => <div className={`wheel-odds wheel-odds-${i}`} key={r.key} style={{ transform: `rotate(${-wheel.angle}deg)`, transition: wheel.ms ? `transform ${wheel.ms}ms ${wheel.ease}` : 'none' }}>
                <span className={`odds-symbol ${rarityClass[r.key]}`}><Crown size={16} fill={r.key === 'COMMON' ? 'none' : 'currentColor'} /></span>
                <b>{r.chance}%</b><small>{r.label}</small>
              </div>)}
            </div>
            <div className="wheel-tick" />
            <button type="button" className="wheel-center" onClick={spin} disabled={rolling || !!pendingRoll}>
              <span className="wheel-center-plane"><Send size={22} fill="currentColor" /></span>
              <span className="wheel-center-code">{pendingRoll ? digitsOf(pendingRoll.code).replace(/(\d{4})(\d{4})/, '$1 $2') : rolling ? `${reelDigits.slice(0, reelLocked)}${'·'.repeat(8 - reelLocked)}` : '•••• ••••'}</span>
              <span className="wheel-center-title">{rolling ? 'ИЩЕМ НОМЕР' : pendingRoll ? 'НОМЕР ГОТОВ' : !boot?.daily ? 'ЗАГРУЗКА' : remaining > 0 ? 'КРУТИТЬ' : Number(user?.anonBalance || 0) >= Number(boot.daily.paidSpinCost ?? 0) ? `КРУТИТЬ ЗА ${money(boot.daily.paidSpinCost ?? 0)} ANON` : 'ПОПОЛНИТЬ ANON'}</span>
              <span className="wheel-center-count"><Zap size={12} fill="currentColor" /> {remaining > 0 ? `×${remaining}` : boot?.daily ? `${money(boot.daily.paidSpinCost ?? 0)} ANON` : '…'}</span>
            </button>
          </div>
          {(rolling || pendingRoll) && <div className={`roll-result reference-result ${revealPhase === 'reveal' ? 'result-enter' : ''}`} style={{ '--rc': RARITY_COLOR[pendingRoll?.rarity || 'COMMON'] } as any}>
            <div className="result-kicker">{pendingRoll && !rolling ? 'ТВОЙ НОВЫЙ ИГРОВОЙ НОМЕР' : 'ПОДБИРАЕМ НОМЕР'}</div>
            <RollReels digits={pendingRoll ? digitsOf(pendingRoll.code) : reelDigits} locked={pendingRoll ? 8 : reelLocked} spinning={rolling} hot={pendingRoll && !rolling ? patternOf(pendingRoll.code).hot : undefined} rarity={pendingRoll?.rarity} />
            {pendingRoll && !rolling && <>
              <RarityBadge rarity={pendingRoll.rarity} />
              <div className="pattern-note"><Sparkles size={13} /> {patternOf(pendingRoll.code).note}</div>
              {user?.equippedNumberStyle && <div className="result-plate"><div><small>В твоём профиле он будет выглядеть так</small><NumberPlate code={pendingRoll.code} rarity={pendingRoll.rarity} styleSku={user.equippedNumberStyle} size="md" /></div></div>}
              <div className="fiction-note"><ShieldCheck size={13} /> Игровой предмет ANON ROLL · не номер Telegram</div>
              <div className="result-actions"><button className="btn-primary" disabled={busy} onClick={() => decideRoll('SAVE')}><Check size={17} /> СОХРАНИТЬ</button><button className="btn-secondary" disabled={busy} onClick={() => decideRoll('SKIP')}>ПРОПУСТИТЬ</button></div>
            </>}
          </div>}
        </section>

        <button className="daily-panel reference-daily" onClick={() => setShowHistory(true)}>
          <div className="daily-icon"><Gift size={27} /></div><div className="daily-text"><b>Ежедневный бесплатный спин</b><small>Следующее обновление через {countdown}</small></div><ChevronRight size={20} />
        </button>

        <section className="home-collection-section">
          <div className="home-collection-heading"><div><span>ТВОИ ПРЕДМЕТЫ</span><h2>Коллекция</h2></div><button className="text-action" onClick={() => setTab('collection')}>Все <ArrowRight size={15} /></button></div>
          <div className="home-collection-grid">
            {homeItems.length ? homeItems.map((item: any) => <button className={`home-collection-card ${rarityClass[item.rarity] || 'common'}`} key={item.id} onClick={() => setTab('collection')}>
              <div className="home-collection-art"><span className="home-collection-id">#{String(item.id).slice(-3).toUpperCase()}</span><ItemGlyph rarity={item.rarity} /></div>
              <b className="home-collection-code">{String(item.code || '').replace('+888 · ', '')}</b>
              <RarityBadge rarity={item.rarity} />
            </button>) : <button className="home-collection-empty" onClick={() => setTab('collection')}><Gem size={18} /><span>Сохрани первый номер, чтобы начать коллекцию</span><ChevronRight size={16} /></button>}
          </div>
        </section>

        <button className="home-referral-link" onClick={() => setTab('profile')}><span className="referral-link-icon"><Gift size={22} /></span><span><b>Приглашай друзей</b><small>+100 ANON тебе · +25 ANON другу</small></span><ChevronRight size={18} /></button>

        <section className="section-block tasks-section"><div className="section-heading"><div><div className="section-overline">ЕЖЕДНЕВНАЯ АКТИВНОСТЬ</div><h2>Задания</h2></div><button className="text-action" onClick={() => setTab('profile')}>Все задания <ChevronRight size={14} /></button></div><div className="task-stack">{sortedTasks.filter((t: any) => !t.claimedAt).slice(0, 3).map((task: any) => <TaskCard key={task.id} task={task} onVerify={() => verifyTask(task)} onOpen={() => openTaskLink(task.task)} onClaim={async () => { try { await post(`/api/tasks/${task.id}/claim`); notify('Награда получена'); await loadBootstrap(); } catch (e: any) { notify(e.message); } }} />)}</div></section>
      </>}
      {tab === 'collection' && <>
        <PageHeading eyebrow="ТВОЯ КОЛЛЕКЦИЯ" title="Коллекция" description="Каждая находка — часть твоей цифровой истории." action={<div className="heading-actions"><button className="outline-btn" onClick={() => setShowCraft(true)}><Hammer size={14} /> КРАФТ</button><span className="count-chip">{collection.length} шт.</span></div>} />
        <div className="filter-bar"><div className="filter-select"><Filter size={15} /><select value={filterRarity} onChange={e => setFilterRarity(e.target.value)}><option value="ALL">Все редкости</option>{rarityOrder.map(r => <option value={r} key={r}>{rarityLabel[r]}</option>)}</select><ChevronDown size={14} /></div><div className="filter-select"><Settings2 size={15} /><select value={sortBy} onChange={e => setSortBy(e.target.value)}><option value="newest">Сначала новые</option><option value="oldest">Сначала старые</option><option value="rarity">По редкости</option><option value="code">По номеру</option></select><ChevronDown size={14} /></div><button className={`filter-icon ${favoritesOnly ? 'active' : ''}`} onClick={() => setFavoritesOnly(!favoritesOnly)}><Star size={16} fill={favoritesOnly ? 'currentColor' : 'none'} /></button></div>
        {collection.length ? <div className="item-grid">{collection.map(item => <article className={`collectible-card ${rarityClass[item.rarity]} ${user?.featuredItemId === item.id ? 'is-featured' : ''}`} key={item.id}><button className={`pin-btn ${user?.featuredItemId === item.id ? 'active' : ''}`} title="Показывать в профиле" onClick={() => setFeatured(user?.featuredItemId === item.id ? null : item.id)}><Pin size={15} fill={user?.featuredItemId === item.id ? 'currentColor' : 'none'} /></button><button className={`favorite-btn ${item.isFavorite ? 'active' : ''}`} disabled={item.status === 'TRADE_LOCKED'} onClick={() => favorite(item)}><Star size={15} fill={item.isFavorite ? 'currentColor' : 'none'} /></button><ItemGlyph rarity={item.rarity} /><RarityBadge rarity={item.rarity} /><div className="item-code">{item.code}</div><div className="item-meta"><span>{new Date(item.acquiredAt || item.mintedAt).toLocaleDateString('ru-RU')} · {({ ROLL: 'ПРОКРУТКА', MARKET: 'РЫНОК', TRADE: 'ОБМЕН', GIFT: 'ПОДАРОК' } as Record<string, string>)[item.source] || item.source}</span><span>{item.status === 'LISTED' ? 'НА РЫНКЕ' : item.status === 'TRADE_LOCKED' ? 'ЗАБЛОКИРОВАНО' : 'В КОЛЛЕКЦИИ'}</span></div>{item.status === 'LISTED' ? <button className="card-action muted" onClick={() => cancelListing(item.listing?.id)}>Снять с рынка</button> : item.status === 'TRADE_LOCKED' ? <button className="card-action muted" disabled>В обмене</button> : <button className="card-action" onClick={() => { setListingItem(item); setListingPrice('100'); }}>Выставить <ArrowDownUp size={13} /></button>}</article>)}</div> : <EmptyState icon={<Gem size={28} />} title="Здесь пока пусто" text="Твои сохранённые номера появятся здесь. Вернись на главную и сделай первую прокрутку." action={<button className="btn-primary small" onClick={() => setTab('home')}>К генератору</button>} />}
      </>}

      {tab === 'market' && <>
        <PageHeading eyebrow="ОБМЕН МЕЖДУ ИГРОКАМИ" title="Рынок" description="Покупай и продавай редкие игровые предметы за ANON." action={<span className="fee-chip">КОМИССИЯ 5%</span>} />
        <div className="market-balance"><div><span>ТВОЙ БАЛАНС</span><strong><span className="anon-coin">A</span> {money(user?.anonBalance || 0)} <small>ANON</small></strong><button className="mini-topup" onClick={openAnon}>+ ПОПОЛНИТЬ</button></div><div className="market-balance-icon"><Store size={23} /></div></div>
        {market?.ownListings?.length > 0 && <><div className="section-heading compact"><div><div className="section-overline">ТВОИ ЛОТЫ</div><h2>Мои объявления</h2></div></div><div className="own-listings">{market.ownListings.map((l: any) => <div className="own-listing" key={l.id}><ItemGlyph rarity={l.item.rarity} /><div className="own-listing-info"><b>{l.item.code}</b><RarityBadge rarity={l.item.rarity} /></div><strong>{money(l.price)} <small>ANON</small></strong><button className="icon-btn" onClick={() => cancelListing(l.id)}><X size={16} /></button></div>)}</div></>}
        <div className="section-heading market-heading"><div><div className="section-overline">РЫНОК СЕЙЧАС</div><h2>Свежие предложения</h2></div><span className="live-count"><span className="live-dot" /> СЕЙЧАС</span></div>
        {market?.listings?.length ? <div className="market-list">{market.listings.map((l: any) => <article className="market-card" key={l.id}><ItemGlyph rarity={l.item.rarity} /><div className="market-card-main"><RarityBadge rarity={l.item.rarity} /><b>{l.item.code}</b><small>от <Nick user={l.seller} /></small></div><div className="market-card-price"><strong>{money(l.price)}</strong><small>ANON</small><button className="buy-button" disabled={busy || (user?.anonBalance || 0) < l.price} onClick={() => buyListing(l)}>{(user?.anonBalance || 0) < l.price ? 'НЕТ СРЕДСТВ' : 'КУПИТЬ'}</button></div></article>)}</div> : <EmptyState icon={<ShoppingBag size={28} />} title="Пока нет предложений" text="Стань первым: выставь предмет из своей коллекции на рынок." action={<button className="btn-primary small" onClick={() => setTab('collection')}>Открыть коллекцию</button>} />}
      </>}

      {tab === 'leaderboard' && <>
        <PageHeading eyebrow="ЗАЛ СЛАВЫ" title="Рейтинг игроков" description="Соревнуйся с коллекционерами со всего ANON ROLL." />
        <div className="segmented"><button className={leaderType === 'anon' ? 'active' : ''} onClick={() => { setLeaderType('anon'); loadLeaderboard('anon'); }}>ANON</button><button className={leaderType === 'rare' ? 'active' : ''} onClick={() => { setLeaderType('rare'); loadLeaderboard('rare'); }}>РЕДКОСТИ</button><button className={leaderType === 'activity' ? 'active' : ''} onClick={() => { setLeaderType('activity'); loadLeaderboard('activity'); }}>АКТИВНОСТЬ</button></div>
        <div className="leaderboard-list">{leaderboard.map((p, i) => <div className={`leader-row ${i < 3 ? `top-${i + 1}` : ''} ${p.equippedCard ? 'has-skin' : ''}`} style={p.equippedCard ? toneStyle(p.equippedCard) : undefined} key={p.id} onClick={() => { if (p.hidden) { notify('Игрок скрыл свой профиль'); return; } openPublicProfile(p.id); }}>{p.equippedCard && <CardSkin sku={p.equippedCard} />}<div className="leader-rank">{i < 3 ? ['Ⅰ', 'Ⅱ', 'Ⅲ'][i] : String(p.rank).padStart(2, '0')}</div><Avatar user={p} size={42} /><div className="leader-name"><b><Nick user={p} />{p.isMe && p.hiddenFromOthers && <small> · скрыт от других</small>}</b><small>УР. {p.level} · достижений: {p._count?.achievements || 0}</small>{p.featured && <NumberPlate size="xs" code={p.featured.code} rarity={p.featured.rarity} styleSku={p.equippedNumberStyle} />}</div><div className="leader-score"><b>{p.scoreHidden ? '—' : money(p.score)}</b><small>{leaderType === 'rare' ? 'РЕДКИХ' : leaderType === 'activity' ? 'КРУТОК ЗА 7 ДНЕЙ' : 'ANON'}</small></div><ChevronRight size={15} className="leader-arrow" /></div>)}</div>
      </>}

      {tab === 'profile' && <>
        <PageHeading eyebrow="ЛИЧНЫЙ КАБИНЕТ" title="Профиль" description="Твоя статистика, награды и история операций." action={<button className="outline-btn" onClick={openShop}><ShoppingBag size={14} /> МАГАЗИН</button>} />
        {profile && <>
          <section className={`profile-card ${profile.user.equippedCard ? 'has-skin' : ''}`} style={profile.user.equippedCard ? toneStyle(profile.user.equippedCard) : undefined}>{profile.user.equippedCard && <CardSkin sku={profile.user.equippedCard} />}<div className="profile-top"><div className="profile-avatar-wrap"><Avatar user={profile.user} size={72} />{profile.user.isVip && <span className="vip-crown"><Crown size={13} fill="currentColor" /></span>}</div><div className="profile-name"><h2><Nick user={profile.user} text={`${profile.user.firstName} ${profile.user.lastName || ''}`.trim()} /></h2><span>@{profile.user.username || 'anon_player'}</span><div className="level-chip"><Medal size={13} /> УРОВЕНЬ {profile.user.level}</div></div><div className="profile-balance"><span>БАЛАНС</span><b>{money(profile.user.anonBalance)}</b><small>ANON</small></div></div><div className="xp-track"><span style={{ width: `${Math.min(100, profile.user.xp % 100)}%` }} /></div><div className="profile-foot"><span>ОПЫТ</span><span>{profile.user.xp % 100} / 100 XP</span></div>{profile.user.featured ? <button className="featured-number" onClick={openPick}><NumberPlate size="lg" code={profile.user.featured.code} rarity={profile.user.featured.rarity} styleSku={profile.user.equippedNumberStyle} /><small>Твой номер · изменить</small></button> : <button className="featured-number empty" onClick={openPick}><Pin size={14} /> Поставить номер в профиль</button>}<div className="profile-stats"><div><strong>{profile.stats.rolls}</strong><span>ПРОКРУТОК</span></div><div><strong>{profile.stats.items}</strong><span>ПРЕДМЕТОВ</span></div><div><strong>{profile.stats.sold}</strong><span>ПРОДАЖ</span></div><div><strong>{profile.stats.bought}</strong><span>ПОКУПОК</span></div></div></section>
          <section className="referral-panel">
            <div className="referral-heading"><div className="referral-emblem"><Gift size={21} /></div><div><span className="section-overline">ПРИГЛАШАЙ И ЗАРАБАТЫВАЙ</span><h3>Приглашай друзей</h3><p>Друг получает 25 ANON, ты — 100 ANON за каждого приглашённого.</p></div></div>
            <div className="referral-stats"><div><b>{referralData?.count ?? '—'}</b><span>ПРИГЛАШЕНО</span></div><div><b>{money((referralData?.count || 0) * 100)}</b><span>ЗАРАБОТАНО ANON</span></div></div>
            <button className="referral-share" disabled={!referralData?.link} onClick={() => { if (referralData?.link) { if (telegram?.openTelegramLink) telegram.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(referralData.link)}&text=${encodeURIComponent('Залетай в ANON ROLL — забирай свой первый бонус!')}`); else { navigator.clipboard?.writeText(referralData.link); notify('Ссылка скопирована'); } } }}><span><b>ПРИГЛАСИТЬ ДРУГА</b><small>{referralData?.link ? 'Отправить персональную ссылку' : 'Ссылка появится после настройки BOT_USERNAME'}</small></span><ArrowRight size={18} /></button>
            {!!referralData?.referrals?.length && <div className="referral-list">{referralData.referrals.slice(0, 5).map((r: any) => <div key={r.id}><span><Nick user={r} /></span><small>{new Date(r.joinedAt || r.createdAt).toLocaleDateString('ru-RU')}</small><b>+100</b></div>)}</div>}
          </section>
          {profile.rareItem && <div className="profile-rare"><div><div className="section-overline">ТВОЯ ЛУЧШАЯ НАХОДКА</div><b>{profile.rareItem.code}</b><RarityBadge rarity={profile.rareItem.rarity} /></div><Gem size={21} /></div>}
          {profile.vipStats && <div className="vip-stats"><div><b>{profile.vipStats.rareFound}</b><span>РЕДКИЕ+</span></div><div><b>{profile.vipStats.mythicFound}</b><span>МИФИЧЕСКИЕ</span></div><div><b>{profile.vipStats.activityDays}</b><span>ДНЕЙ</span></div><div><b>{profile.vipStats.collectionRate}%</b><span>РЕДКОСТИ</span></div></div>}
          <div className="profile-actions"><button onClick={openSettings}><Settings2 size={17} /><span><b>НАСТРОЙКИ ПРОФИЛЯ</b><small>Косметика, приватность, рейтинг</small></span><ChevronRight size={16} /></button><button onClick={openShop}><Crown size={17} /><span><b>МАГАЗИН И VIP</b><small>{profile.user.isVip ? 'VIP активен' : 'Косметика, рамки, значки, VIP'}</small></span><ChevronRight size={16} /></button>{boot?.isAdmin && <button onClick={openAdmin}><ShieldCheck size={17} /><span><b>АДМИН-ПАНЕЛЬ</b><small>Аналитика, задания и модерация рынка</small></span><ChevronRight size={16} /></button>}<button onClick={() => { setTradeModal(true); setGiftMode(false); setOfferIds([]); setRequestIds([]); loadCollection().catch((e: any) => notify(e.message)); }}><ArrowDownUp size={17} /><span><b>P2P ОБМЕН</b><small>Обменивайся с другими игроками</small></span><ChevronRight size={16} /></button><button onClick={() => setSelectedTrade({ mode: 'list' })}><Activity size={17} /><span><b>ИСТОРИЯ ОБМЕНОВ</b><small>{trades.length} предложений</small></span><ChevronRight size={16} /></button><button onClick={() => setSelectedTrade({ mode: 'transactions' })}><Wallet size={17} /><span><b>ТРАНЗАКЦИИ ANON</b><small>История баланса и оплат</small></span><ChevronRight size={16} /></button></div>
          <div className="section-heading compact"><div><div className="section-overline">ПРОГРЕСС</div><h2>Достижения</h2></div><span className="count-chip">{achievements.filter(a => a.unlockedAt).length}/{achievements.length}</span></div>
          <div className="achievement-grid">{achievements.slice(0, 6).map(a => <div className={`achievement-card ${a.unlockedAt ? 'unlocked' : ''}`} key={a.id}><div>{a.badge || '✦'}</div><b>{a.title}</b><span>{a.description}</span>{a.unlockedAt && <small><Check size={11} /> ПОЛУЧЕНО</small>}</div>)}</div>
          <div className="section-heading compact tasks-profile-heading"><div><div className="section-overline">ЕЖЕДНЕВНЫЕ И НЕДЕЛЬНЫЕ</div><h2>Твои задания</h2></div></div>
          <div className="task-stack">{sortedTasks.map((task: any) => <TaskCard key={task.id} task={task} onVerify={() => verifyTask(task)} onOpen={() => openTaskLink(task.task)} onClaim={async () => { try { await post(`/api/tasks/${task.id}/claim`); notify('Награда получена'); await Promise.all([loadBootstrap(), loadProfile()]); } catch (e: any) { notify(e.message); } }} />)}</div>
        </>}
      </>}
    </main>

    <nav className="bottom-nav">{[
      { id: 'home', label: 'Главная', icon: Home }, { id: 'collection', label: 'Коллекция', icon: LayoutGrid }, { id: 'market', label: 'Рынок', icon: Store }, { id: 'leaderboard', label: 'Рейтинг', icon: Trophy }, { id: 'profile', label: 'Профиль', icon: UserRound },
    ].map(n => <button key={n.id} className={tab === n.id ? 'active' : ''} onClick={() => setTab(n.id as Tab)}><n.icon size={20} strokeWidth={tab === n.id ? 2.4 : 1.8} /><span>{n.label}</span></button>)}</nav>

    {toast && <div className="toast"><span className="toast-dot" />{toast}</div>}

    {showHistory && <Modal title="История выпадений" onClose={() => setShowHistory(false)} wide><HistoryContent onLoad={() => loadHistory(true)} onLoadMore={() => loadHistory(false)} hasMore={historyHasMore} history={history} /></Modal>}

    {listingItem && <Modal title="Выставить на рынок" onClose={() => setListingItem(null)}><div className="listing-preview"><ItemGlyph rarity={listingItem.rarity} /><div><RarityBadge rarity={listingItem.rarity} /><b>{listingItem.code}</b></div></div><label className="field-label">Цена в ANON</label><div className="price-input"><input type="number" min="1" value={listingPrice} onChange={e => setListingPrice(e.target.value)} /><span>ANON</span></div><div className="fee-breakdown"><span>Комиссия рынка (5%)</span><b>{money(Math.floor((Number(listingPrice) || 0) * .05))} ANON</b><span>Ты получишь</span><b className="positive">{money(Math.max(0, (Number(listingPrice) || 0) - Math.floor((Number(listingPrice) || 0) * .05)))} ANON</b></div><button className="btn-primary full" disabled={busy} onClick={createListing}>ВЫСТАВИТЬ ПРЕДМЕТ <ArrowRight size={16} /></button></Modal>}

    {showShop && <ShopScreen shop={shop} user={user} busy={busy} onClose={() => setShowShop(false)} onBuy={buyStarsProduct} onEquip={equipCosmetic} onUnequip={unequipCosmetic} />}
    {showCraft && <CraftScreen onClose={() => setShowCraft(false)} notify={notify} haptic={haptic} featuredItemId={user?.featuredItemId || null} onChanged={() => { void loadBootstrap(); void loadCollection().catch(() => undefined); }} />}
    {showAnon && <AnonShop packs={anonPacks} balance={user?.anonBalance || 0} busy={busy} onClose={() => setShowAnon(false)} onBuy={buyStarsProduct} />}
    {pickNumber && <Modal title="Номер в профиле" onClose={() => setPickNumber(false)}><p className="modal-note">Этот номер увидят в твоём профиле и в рейтинге.</p><div className="pick-list">{pickItems.map((x: any) => <button key={x.id} className={user?.featuredItemId === x.id ? 'on' : ''} onClick={() => setFeatured(x.id)}><NumberPlate size="sm" code={x.code} rarity={x.rarity} styleSku={user?.equippedNumberStyle} /><RarityBadge rarity={x.rarity} /></button>)}{!pickItems.length && <div className="empty-inline">Сначала сохрани хотя бы один номер.</div>}</div>{user?.featuredItemId && <button className="btn-secondary full" style={{ marginTop: 10 }} onClick={() => setFeatured(null)}>УБРАТЬ НОМЕР ИЗ ПРОФИЛЯ</button>}</Modal>}
    {showSettings && <ProfileSettings shop={shop} user={user} settings={settings} sound={sound} busy={busy} onClose={() => setShowSettings(false)} onOpenShop={() => { setShowSettings(false); openShop(); }} onSound={setSound} music={musicOn} onMusic={toggleMusic} onEquip={equipCosmetic} onUnequip={unequipCosmetic} onToggle={toggleSetting} />}

    {tradeModal && <Modal title="Новое предложение обмена" onClose={() => { setTradeModal(false); setTradeTarget(null); }} wide><div className="trade-search"><input placeholder="Найти игрока по имени или @username" value={searchText} onChange={e => setSearchText(e.target.value)} onKeyDown={e => e.key === 'Enter' && searchPlayers()} /><button className="btn-secondary" onClick={searchPlayers}><Search size={16} /></button></div>{!tradeTarget ? <div className="search-results">{searchUsers.filter(p => p.id !== user?.id).map(p => <button key={p.id} onClick={() => chooseTradeTarget(p)}><Avatar user={p} size={34} /><span><Nick user={p} /><small>УРОВЕНЬ {p.level}</small></span><ChevronRight size={15} /></button>)}</div> : <><div className="trade-target"><Avatar user={tradeTarget} size={36} /><span>Обмен с <Nick user={tradeTarget} /></span><button onClick={() => setTradeTarget(null)}><X size={14} /></button></div><div className="trade-columns"><div><b>ТВОИ ПРЕДМЕТЫ</b><small>Выбери, что отдаёшь</small><div className="trade-item-select">{collection.filter(x => x.status === 'IN_COLLECTION').map(x => <label key={x.id}><input type="checkbox" checked={offerIds.includes(x.id)} onChange={e => setOfferIds(prev => e.target.checked ? [...prev, x.id] : prev.filter(i => i !== x.id))} /><span>{x.code}</span><RarityBadge rarity={x.rarity} /></label>)}</div></div><div><b>ПРЕДМЕТЫ ИГРОКА</b><small>Выбери, что хочешь получить</small><div className="trade-item-select">{targetItems.map(x => <label key={x.id}><input type="checkbox" checked={requestIds.includes(x.id)} onChange={e => setRequestIds(prev => e.target.checked ? [...prev, x.id] : prev.filter(i => i !== x.id))} /><span>{x.code}</span><RarityBadge rarity={x.rarity} /></label>)}</div></div></div><p className="modal-note"><Lock size={13} /> После отправки твои предметы будут временно заблокированы. Обмен завершится только после подтверждения обеими сторонами.</p><label className="gift-toggle"><input type="checkbox" checked={giftMode} onChange={e => setGiftMode(e.target.checked)} /><span><b>Отправить как подарок</b><small>Получателю не нужно отдавать предмет в ответ.</small></span><Gift size={16} /></label><button className="btn-primary full" disabled={busy || !offerIds.length || (!giftMode && !requestIds.length)} onClick={submitTrade}>ОТПРАВИТЬ ПРЕДЛОЖЕНИЕ</button></>}</Modal>}

    {selectedTrade?.mode === 'list' && <Modal title="История обменов" onClose={() => setSelectedTrade(null)} wide><div className="trade-history">{trades.length ? trades.map(t => <TradeRow key={t.id} trade={t} currentUserId={user?.id} onAction={tradeAction} busy={busy} onDetails={(x) => { setSelectedTrade(x); if (x.mode === 'accept') { setRequestIds([]); api('/api/collection').then((d: any) => setTargetItems(d.items.filter((i: any) => i.status === 'IN_COLLECTION' && x.trade.requestedItemIds.includes(i.id)))).catch((e: any) => notify(e.message)); } }} />) : <div className="empty-inline">Пока нет предложений обмена.</div>}</div></Modal>}
    {selectedTrade?.mode === 'transactions' && <Modal title="История транзакций" onClose={() => setSelectedTrade(null)} wide><div className="transactions-list">{transactions?.ledger?.map((t: any) => <div className="transaction-row" key={t.id}><div className={`transaction-icon ${t.delta > 0 ? 'positive' : 'negative'}`}>{t.delta > 0 ? <Plus size={16} /> : <Minus size={16} />}</div><div><b>{t.note || t.type}</b><small>{new Date(t.createdAt).toLocaleString('ru-RU')}</small></div><strong className={t.delta > 0 ? 'positive' : 'negative'}>{t.delta > 0 ? '+' : ''}{money(t.delta)} ANON</strong></div>)}{transactions?.payments?.map((p: any) => <div className="transaction-row" key={p.id}><div className="transaction-icon stars"><Star size={16} /></div><div><b>{p.sku}{p.anonAmount ? ` · +${money(p.anonAmount)} ANON` : ''}</b><small>{new Date(p.createdAt).toLocaleString('ru-RU')} · {p.status}{p.telegramPaymentChargeId ? ` · ${String(p.telegramPaymentChargeId).slice(-8)}` : ''}</small></div><strong>{p.stars} <Star size={13} fill="currentColor" /></strong></div>)}{transactions?.marketHistory?.map((l: any) => { const bought = l.buyerId === user?.id; return <div className="transaction-row" key={`market-${l.id}`}><div className={`transaction-icon ${bought ? 'negative' : 'positive'}`}>{bought ? <ShoppingCart size={16} /> : <Store size={16} />}</div><div><b>{bought ? 'Покупка' : 'Продажа'} · {l.item.code}</b><small>{new Date(l.soldAt || l.createdAt).toLocaleString('ru-RU')} · {bought ? <Nick user={l.seller} /> : l.buyer ? <Nick user={l.buyer} /> : 'Ожидает покупателя'} · {l.status === 'SOLD' ? 'ЗАВЕРШЕНО' : l.status === 'OPEN' ? 'АКТИВНО' : 'ОТМЕНЕНО'}</small></div><strong>{bought ? '-' : '+'}{money(bought ? l.price : l.price - l.feeAmount)} ANON</strong></div>; })}</div></Modal>}
    {selectedTrade?.mode === 'accept' && <Modal title={selectedTrade.trade.isGift ? 'Принять подарок' : 'Подтвердить обмен'} onClose={() => setSelectedTrade(null)} wide><div className="modal-note"><ArrowDownUp size={14} /> {selectedTrade.trade.isGift ? 'Игрок хочет передать тебе предметы без встречного обмена.' : 'Предметы, которые предлагает другой игрок. Выбери, что готов отдать в ответ.'}</div>{!selectedTrade.trade.isGift && <div className="trade-item-select accept-items">{targetItems.map((x: any) => <label key={x.id}><input type="checkbox" checked={requestIds.includes(x.id)} onChange={e => setRequestIds(prev => e.target.checked ? [...prev, x.id] : prev.filter(i => i !== x.id))} /><span>{x.code}</span><RarityBadge rarity={x.rarity} /></label>)}</div>}<button className="btn-primary full" disabled={busy || (!selectedTrade.trade.isGift && !requestIds.length)} onClick={async () => { await tradeAction(selectedTrade.trade.id, 'accept'); setSelectedTrade(null); }}>{selectedTrade.trade.isGift ? 'ПРИНЯТЬ ПОДАРОК' : 'ПРИНЯТЬ И ВЫБРАТЬ ПРЕДМЕТЫ'}</button></Modal>}
    {adminModal && <Modal title="Административная панель" onClose={() => setAdminModal(false)} wide><div className="admin-grid">{[
      ['Пользователи', adminData?.users ?? '—'], ['Активные · 7 дней', adminData?.active7d ?? '—'], ['Выпадения', adminData?.rolls ?? '—'], ['Продажи', adminData?.sales ?? '—'], ['Обмены', adminData?.trades ?? '—'], ['Оборот рынка', `${money(adminData?.marketTurnover || 0)} ANON`], ['Комиссия рынка', `${money(adminData?.marketFees || 0)} ANON`], ['VIP-покупки', adminData?.vipPurchases ?? '—'],
    ].map(([label, value]) => <div className="admin-stat" key={label}><span>{label}</span><b>{value}</b></div>)}</div><div className="admin-subhead"><b>НОВОЕ ЗАДАНИЕ</b><span>подписка · старт бота</span></div><AdminTaskForm notify={notify} onCreated={task => setAdminTasks(prev => [task, ...prev])} /><div className="admin-subhead"><b>УПРАВЛЕНИЕ ЗАДАНИЯМИ</b><span>{adminTasks.length} задач</span></div><div className="admin-list">{adminTasks.map(t => <div className="admin-row" key={t.id}><div><b>{t.title}</b><small>{t.kind && t.kind !== 'EVENT' ? `${TASK_KIND_LABEL[t.kind]} · ` : `${t.period} · ${t.goal} действий · `}{t.rewardAnon} ANON{t.rewardSpins ? ` · +${t.rewardSpins} прокр.` : ''}</small></div><div className="admin-row-actions"><button className={t.active ? 'admin-toggle on' : 'admin-toggle'} onClick={() => toggleAdminTask(t)}>{t.active ? 'АКТИВНО' : 'ВЫКЛ'}</button>{t.kind && t.kind !== 'EVENT' && <AdminTaskDelete task={t} notify={notify} onDeleted={id => setAdminTasks(prev => prev.filter(x => x.id !== id))} />}</div></div>)}</div><div className="admin-subhead"><b>ВАЛЮТА ИГРОКОВ</b><span>начислить / списать</span></div><AdminCurrency notify={notify} /><div className="admin-subhead"><b>РАССЫЛКА</b><span>через бота</span></div><AdminBroadcast notify={notify} /><div className="admin-subhead"><b>УПРАВЛЕНИЕ ДОСТИЖЕНИЯМИ</b><span>{adminAchievements.length} наград</span></div><div className="admin-list">{adminAchievements.map(a => <div className="admin-row" key={a.id}><div><b>{a.title}</b><small>{a.description} · {a.rewardAnon} ANON</small></div><button className={a.active ? 'admin-toggle on' : 'admin-toggle'} onClick={() => toggleAdminAchievement(a)}>{a.active ? 'АКТИВНО' : 'ВЫКЛ'}</button></div>)}</div><div className="admin-subhead"><b>КОСМЕТИЧЕСКИЕ ТОВАРЫ</b><span>{adminCosmetics.length} позиций</span></div><div className="admin-list">{adminCosmetics.map(c => <div className="admin-row" key={c.id}><div><b>{c.name}</b><small>{c.sku} · {c.starsPrice} Stars · {c.type}</small></div><button className={c.active ? 'admin-toggle on' : 'admin-toggle'} onClick={() => toggleAdminCosmetic(c)}>{c.active ? 'АКТИВНО' : 'ВЫКЛ'}</button></div>)}</div><div className="admin-subhead"><b>МОДЕРАЦИЯ РЫНКА</b><span>{adminListings.length} активных</span></div><div className="admin-list">{adminListings.length ? adminListings.map(l => <div className="admin-row" key={l.id}><div><b>{l.item.code} · {money(l.price)} ANON</b><small><Nick user={l.seller} /> · {rarityLabel[l.item.rarity]}</small></div><button className="admin-remove" onClick={() => moderateListing(l.id)}>СНЯТЬ</button></div>) : <div className="empty-inline">Активных объявлений нет.</div>}</div><div className="admin-subhead"><b>ИСТОРИЯ ANON</b><span>{adminLedger.length} записей</span></div><div className="admin-list">{adminLedger.slice(0, 20).map((l: any) => <div className="admin-row" key={l.id}><div><b><Nick user={l.user} /> · {l.note || l.type}</b><small>{new Date(l.createdAt).toLocaleString('ru-RU')} · баланс после операции {money(l.balanceAfter)}</small></div><strong className={l.delta >= 0 ? 'positive' : 'negative'}>{l.delta > 0 ? '+' : ''}{money(l.delta)}</strong></div>)}</div><div className="admin-subhead"><b>ПЛАТЕЖИ STARS</b><span>{adminPayments.length} записей</span></div><div className="admin-list">{adminPayments.slice(0, 20).map((p: any) => <div className="admin-row" key={p.id}><div><b><Nick user={p.user} /> · {p.sku}</b><small>{new Date(p.createdAt).toLocaleString('ru-RU')} · {p.status}{p.telegramPaymentChargeId ? ` · ${String(p.telegramPaymentChargeId).slice(-8)}` : ''}</small>{p.anonAmount ? <small>Зачисление: +{money(p.anonAmount)} ANON</small> : null}</div><strong>{p.stars} <Star size={13} fill="currentColor" /></strong></div>)}</div><div className="admin-subhead"><b>КОМИССИИ РЫНКА</b><span>{adminPlatformLedger.length} операций</span></div><div className="admin-list">{adminPlatformLedger.slice(0, 20).map((p: any) => <div className="admin-row" key={p.id}><div><b>{p.reason} · {p.listingId}</b><small>{new Date(p.createdAt).toLocaleString('ru-RU')}</small></div><strong className="positive">+{money(p.delta)} ANON</strong></div>)}</div><div className="admin-subhead"><b>ПОСЛЕДНИЕ ДЕЙСТВИЯ</b></div><div className="admin-list">{adminData?.recentActions?.map((a: any) => <div className="admin-row" key={a.id}><div><b>{a.action}</b><small>{a.user ? <Nick user={a.user} /> : 'Система'} · {new Date(a.createdAt).toLocaleString('ru-RU')}</small></div></div>)}</div></Modal>}
    {publicProfile && <Modal title="Профиль игрока" onClose={() => setPublicProfile(null)} wide><div className={`public-profile ${publicProfile.user.equippedCard ? 'has-skin' : ''}`} style={publicProfile.user.equippedCard ? toneStyle(publicProfile.user.equippedCard) : undefined}>{publicProfile.user.equippedCard && <CardSkin sku={publicProfile.user.equippedCard} />}<Avatar user={publicProfile.user} size={60} /><div><h3><Nick user={publicProfile.user} /></h3><span>Уровень {publicProfile.user.level} · предметов: {publicProfile.user._count.items} · достижений: {publicProfile.user._count.achievements}</span></div><strong>{publicProfile.user.anonBalance == null ? 'скрыт' : <>{money(publicProfile.user.anonBalance)} <small>ANON</small></>}</strong></div>{publicProfile.user.featured && <div className="public-plate"><NumberPlate size="lg" code={publicProfile.user.featured.code} rarity={publicProfile.user.featured.rarity} styleSku={publicProfile.user.equippedNumberStyle} /></div>}{publicProfile.achievements?.length > 0 && <div className="public-collection"><b>ДОСТИЖЕНИЯ</b><div className="mini-item-grid">{publicProfile.achievements.map((a: any) => <div key={a.id} className="mini-item"><span>{a.achievement.badge || '✦'} {a.achievement.title}</span></div>)}</div></div>}<div className="public-collection"><b>ПУБЛИЧНАЯ КОЛЛЕКЦИЯ</b>{publicProfile.collectionHidden && <p style={{ color: '#8f8aa6', fontSize: 12 }}>Игрок скрыл свою коллекцию.</p>}<div className="mini-item-grid">{publicProfile.items.map((i: any) => <div key={i.id} className="mini-item"><RarityBadge rarity={i.rarity} /><span>{i.code}</span></div>)}</div></div></Modal>}
  </div>;
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading"><div><div className="section-overline">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>;
}
function EmptyState({ icon, title, text, action }: { icon: ReactNode; title: string; text: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon">{icon}</div><h3>{title}</h3><p>{text}</p>{action}</div>;
}
function TaskCard({ task, onClaim, onVerify, onOpen }: { task: any; onClaim: () => void; onVerify: () => void; onOpen: () => void }) {
  const t = task.task;
  const partner = !!t.kind && t.kind !== 'EVENT';
  const completed = !!task.completedAt;
  const claimed = !!task.claimedAt;
  return <div className={`task-card ${completed ? 'task-complete' : ''} ${partner ? 'partner' : ''}`}>
    <div className="task-symbol">{completed ? <Check size={17} /> : partner ? <Send size={17} /> : <Ticket size={17} />}</div>
    <div className="task-info"><b>{t.title}</b><small>{t.description}</small>{!partner && <><div className="task-track"><span style={{ width: `${Math.min(100, (task.progress / t.goal) * 100)}%` }} /></div><em>{Math.min(task.progress, t.goal)} / {t.goal}</em></>}</div>
    <div className="task-reward"><b>+{t.rewardAnon}</b><small>ANON</small>{t.rewardSpins > 0 && <small>+{t.rewardSpins} прокр.</small>}
      {partner ? (claimed ? <span>ВЫПОЛНЕНО</span> : <div className="task-actions"><button className="ghost" onClick={onOpen}>{t.kind === 'BOT_START' ? 'ОТКРЫТЬ БОТА' : 'ПЕРЕЙТИ'}</button><button onClick={onVerify}>ПРОВЕРИТЬ</button></div>)
        : completed ? <button onClick={onClaim} disabled={claimed}>{claimed ? 'ПОЛУЧЕНО' : 'ЗАБРАТЬ'}</button> : <span>В ПРОЦЕССЕ</span>}
    </div></div>;
}
function HistoryContent({ onLoad, onLoadMore, hasMore, history }: { onLoad: () => Promise<any[]>; onLoadMore: () => Promise<any[]>; hasMore: boolean; history: any[] }) {
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => { onLoad().catch(() => undefined).finally(() => setLoading(false)); }, []);
  return <div className="history-list">{loading && !history.length ? <div className="empty-inline">Загружаем историю…</div> : history.length ? history.map(r => <div className="history-row" key={r.id}><div className="history-symbol"><Gem size={17} /></div><div><b>{r.code}</b><small>{new Date(r.createdAt).toLocaleString('ru-RU')}</small></div><RarityBadge rarity={r.rarity} /><span className={`history-status ${r.status.toLowerCase()}`}>{r.status === 'SAVED' ? 'СОХРАНЁН' : r.status === 'SKIPPED' ? 'ПРОПУЩЕН' : 'ОЖИДАЕТ'}</span></div>) : <div className="empty-inline">История пока пуста.</div>}{hasMore && <button className="btn-secondary full" disabled={loadingMore} onClick={() => { setLoadingMore(true); onLoadMore().catch(() => undefined).finally(() => setLoadingMore(false)); }}>{loadingMore ? 'ЗАГРУЗКА…' : 'ЗАГРУЗИТЬ ЕЩЁ'}</button>}</div>;
}
function TradeRow({ trade, currentUserId, onAction, busy, onDetails }: { trade: any; currentUserId: string; onAction: (id: string, action: string) => void; busy: boolean; onDetails: (x: any) => void }) {
  const incoming = trade.recipientId === currentUserId;
  const partner = incoming ? trade.sender : trade.recipient;
  const statusLabel: any = { PROPOSED: 'ОЖИДАЕТ ОТВЕТА', CONFIRMING: 'ОЖИДАЕТ ПОДТВЕРЖДЕНИЯ', COMPLETED: 'ЗАВЕРШЁН', REJECTED: 'ОТКЛОНЁН', CANCELLED: 'ОТМЕНЁН', EXPIRED: 'ИСТЁК' };
  return <div className="trade-row"><div className="trade-row-top"><Avatar user={partner} size={34} /><div><b><Nick user={partner} /></b><small>{new Date(trade.createdAt).toLocaleDateString('ru-RU')}</small></div><span className={`trade-status ${trade.status.toLowerCase()}`}>{statusLabel[trade.status]}</span></div><div className="trade-lines">{trade.lines.map((l: any) => <span key={l.id}>{l.side === 'SENDER' ? '↗' : '↙'} {l.item.code}</span>)}</div><div className="trade-actions">{trade.status === 'PROPOSED' && incoming && <><button disabled={busy} onClick={() => onDetails({ mode: 'accept', trade })}>ПРИНЯТЬ / ВЫБРАТЬ</button><button className="muted" disabled={busy} onClick={() => onAction(trade.id, 'reject')}>ОТКЛОНИТЬ</button></>}{trade.status === 'CONFIRMING' && <><span>{trade.senderConfirmedAt ? 'Отправитель подтвердил' : 'Ожидает отправителя'} · {trade.recipientConfirmedAt ? 'Получатель подтвердил' : 'Ожидает получателя'}</span><button disabled={busy || (incoming ? !!trade.recipientConfirmedAt : !!trade.senderConfirmedAt)} onClick={() => onAction(trade.id, 'confirm')}>ПОДТВЕРДИТЬ</button></>}{(trade.status === 'PROPOSED' || trade.status === 'CONFIRMING') && !incoming && <button className="muted" disabled={busy} onClick={() => onAction(trade.id, 'cancel')}>ОТМЕНИТЬ</button>}</div></div>;
}

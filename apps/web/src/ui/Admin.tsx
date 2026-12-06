import { useEffect, useState } from 'react';
import { Send, Trash2 } from 'lucide-react';
import { api, post } from '../lib/api';

const money = (n: number) => new Intl.NumberFormat('ru-RU').format(n || 0);
export const TASK_KIND_LABEL: Record<string, string> = { EVENT: 'Игровое', CHANNEL_SUBSCRIPTION: 'Подписка на канал', BOT_START: 'Старт в боте' };

// ---------- Новое задание (подписка на канал / старт бота) ----------
export function AdminTaskForm({ notify, onCreated }: { notify: (m: string) => void; onCreated: (task: any) => void }) {
  const [kind, setKind] = useState<'CHANNEL_SUBSCRIPTION' | 'BOT_START'>('CHANNEL_SUBSCRIPTION');
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [chatId, setChatId] = useState('');
  const [reward, setReward] = useState('100');
  const [spins, setSpins] = useState('0');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    const rewardAnon = Number(reward), rewardSpins = Number(spins || 0);
    if (title.trim().length < 2) return notify('Укажи название задания');
    if (!url.trim().startsWith('https://')) return notify('Ссылка должна быть вида https://t.me/…');
    if (!Number.isInteger(rewardAnon) || rewardAnon < 0) return notify('Награда — целое число ANON');
    if (!Number.isInteger(rewardSpins) || rewardSpins < 0) return notify('Прокрутки — целое число');
    setBusy(true);
    try {
      const body: Record<string, unknown> = {
        code: \`TASK_\${Date.now().toString(36).toUpperCase()}\`, title: title.trim(),
        description: desc.trim() || (kind === 'BOT_START' ? 'Запустите бота и вернитесь за наградой.' : 'Подпишитесь на канал и нажмите «Проверить».'),
        kind, period: 'DAILY', event: 'SPIN', goal: 1, targetUrl: url.trim(), rewardAnon, rewardSpins, active: true,
      };
      if (kind === 'CHANNEL_SUBSCRIPTION' && chatId.trim()) body.targetChatId = chatId.trim();
      const data = await post('/api/admin/tasks', body);
      onCreated(data.task);
      setTitle(''); setUrl(''); setChatId(''); setDesc(''); setReward('100'); setSpins('0');
      notify('Задание добавлено и уже доступно игрокам');
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  return <div className="adm-form">
    <div className="adm-chips">
      <button className={kind === 'CHANNEL_SUBSCRIPTION' ? 'active' : ''} onClick={() => setKind('CHANNEL_SUBSCRIPTION')}>Подписка на канал</button>
      <button className={kind === 'BOT_START' ? 'active' : ''} onClick={() => setKind('BOT_START')}>Старт в боте</button>
    </div>
    <label>Название задания<input value={title} maxLength={80} placeholder={kind === 'BOT_START' ? 'Запусти нашего бота' : 'Подписка на наш канал'} onChange={e => setTitle(e.target.value)} /></label>
    <label>{kind === 'BOT_START' ? 'Ссылка на бота' : 'Ссылка на канал'}<input value={url} inputMode="url" placeholder="https://t.me/…" onChange={e => setUrl(e.target.value)} /></label>
    {kind === 'CHANNEL_SUBSCRIPTION' && <label>ID канала <em>(только для закрытого, вида -100…)</em><input value={chatId} placeholder="-1001234567890" onChange={e => setChatId(e.target.value)} /></label>}
    <div className="adm-row2">
      <label>Награда, ANON<input value={reward} inputMode="numeric" onChange={e => setReward(e.target.value.replace(/\D/g, ''))} /></label>
      <label>Доп. прокрутки<input value={spins} inputMode="numeric" onChange={e => setSpins(e.target.value.replace(/\D/g, ''))} /></label>
    </div>
    <label>Описание <em>(необязательно)</em><input value={desc} maxLength={200} placeholder="Короткая подсказка игроку" onChange={e => setDesc(e.target.value)} /></label>
    <p className="adm-hint">{kind === 'CHANNEL_SUBSCRIPTION' ? 'Бот должен быть администратором канала — только тогда он сможет проверить подписку.' : 'Ссылка должна вести на бота из настроек сервера. Задание засчитается, когда игрок нажмёт Start у бота.'}</p>
    <button className="btn-primary full" disabled={busy} onClick={submit}>{busy ? 'ДОБАВЛЯЕМ…' : 'ДОБАВИТЬ ЗАДАНИЕ'}</button>
  </div>;
}

export function AdminTaskDelete({ task, onDeleted, notify }: { task: any; onDeleted: (id: string) => void; notify: (m: string) => void }) {
  return <button className="admin-remove" aria-label="Удалить" onClick={async () => {
    if (!window.confirm(\`Удалить задание «\${task.title}»?\`)) return;
    try { await api(\`/api/admin/tasks/\${task.id}\`, { method: 'DELETE' }); onDeleted(task.id); notify('Задание удалено'); } catch (e: any) { notify(e.message); }
  }}><Trash2 size={13} /></button>;
}

// ---------- Выдача и списание валюты ----------
export function AdminCurrency({ notify }: { notify: (m: string) => void }) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [target, setTarget] = useState<any>(null);
  const [currency, setCurrency] = useState<'ANON' | 'SPINS'>('ANON');
  const [amount, setAmount] = useState('100');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function find() {
    try { const data = await api(\`/api/admin/users?q=\${encodeURIComponent(q.trim())}\`); setUsers(data.users); setTarget(null); if (!data.users.length) notify('Игрок не найден'); }
    catch (e: any) { notify(e.message); }
  }
  async function apply(action: 'ADD' | 'REMOVE') {
    const value = Number(amount);
    if (!target) return notify('Сначала выбери игрока');
    if (!Number.isInteger(value) || value < 1) return notify('Укажи количество целым числом');
    const who = target.username ? \`@\${target.username}\` : target.firstName;
    if (!window.confirm(\`\${action === 'ADD' ? 'Начислить' : 'Списать'} \${money(value)} \${currency === 'ANON' ? 'ANON' : 'прокруток'} — \${who}?\`)) return;
    setBusy(true);
    try {
      const data = await post('/api/admin/adjust', { userId: target.id, currency, action, amount: value, note: note.trim() || undefined });
      const updated = { ...target, anonBalance: data.anonBalance, extraSpins: data.extraSpins };
      setTarget(updated); setUsers(prev => prev.map(u => u.id === updated.id ? updated : u));
      notify(\`\${data.applied > 0 ? 'Начислено' : 'Списано'}: \${money(Math.abs(data.applied))}. Баланс: \${money(data.anonBalance)} ANON\`);
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  return <div className="adm-form">
    <div className="trade-search"><input placeholder="Имя, @username или Telegram ID" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && find()} /><button className="btn-secondary" onClick={find}>НАЙТИ</button></div>
    {users.length > 0 && <div className="adm-users">{users.map(u => <button key={u.id} className={target?.id === u.id ? 'on' : ''} onClick={() => setTarget(u)}>
      <span><b>{u.username ? \`@\${u.username}\` : u.firstName}</b><small>ID {u.telegramId}</small></span><strong>{money(u.anonBalance)} <small>ANON</small></strong>
    </button>)}</div>}
    {target && <>
      <div className="adm-chips">
        <button className={currency === 'ANON' ? 'active' : ''} onClick={() => setCurrency('ANON')}>ANON · {money(target.anonBalance)}</button>
        <button className={currency === 'SPINS' ? 'active' : ''} onClick={() => setCurrency('SPINS')}>Бонусные прокрутки · {money(target.extraSpins)}</button>
      </div>
      <div className="adm-row2">
        <label>Количество<input value={amount} inputMode="numeric" onChange={e => setAmount(e.target.value.replace(/\D/g, ''))} /></label>
        <label>Причина <em>(необязательно)</em><input value={note} maxLength={100} onChange={e => setNote(e.target.value)} /></label>
      </div>
      <div className="craft-actions">
        <button className="btn-primary" disabled={busy} onClick={() => apply('ADD')}>НАЧИСЛИТЬ</button>
        <button className="btn-secondary danger" disabled={busy} onClick={() => apply('REMOVE')}>СПИСАТЬ</button>
      </div>
      <p className="adm-hint">Списать можно не больше, чем есть у игрока: баланс не уйдёт в минус. Операция попадёт в историю ANON.</p>
    </>}
  </div>;
}

// ---------- Рассылка всем игрокам через бота ----------
const STATUS: Record<string, string> = { RUNNING: 'ИДЁТ', DONE: 'ГОТОВО', FAILED: 'ПРЕРВАНА' };
export function AdminBroadcast({ notify }: { notify: (m: string) => void }) {
  const [text, setText] = useState('');
  const [audience, setAudience] = useState<'started' | 'all'>('started');
  const [button, setButton] = useState<'none' | 'app' | 'url'>('app');
  const [buttonText, setButtonText] = useState('Открыть ANON ROLL');
  const [buttonUrl, setButtonUrl] = useState('');
  const [state, setState] = useState<{ broadcasts: any[]; audience: { started: number; all: number } } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api('/api/admin/broadcasts').then(setState).catch(() => undefined);
  useEffect(() => { load(); }, []);
  const running = state?.broadcasts.some(b => b.status === 'RUNNING');
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(load, 4000);
    return () => window.clearInterval(id);
  }, [running]);

  function payload(test: boolean) {
    return { text: text.trim(), audience, button, buttonText: button === 'none' ? undefined : buttonText.trim() || undefined, buttonUrl: button === 'url' ? buttonUrl.trim() : undefined, test };
  }
  async function send(test: boolean) {
    if (!text.trim()) return notify('Напиши текст рассылки');
    const count = audience === 'all' ? state?.audience.all : state?.audience.started;
    if (!test && !window.confirm(\`Отправить сообщение игрокам (\${count ?? '?'})? Отменить рассылку после запуска нельзя.\`)) return;
    setBusy(true);
    try {
      await post('/api/admin/broadcasts', payload(test));
      if (test) notify('Тестовое сообщение отправлено тебе в бота');
      else { notify('Рассылка запущена'); setText(''); await load(); }
    } catch (e: any) { notify(e.message); }
    finally { setBusy(false); }
  }

  return <div className="adm-form">
    <label>Текст сообщения<textarea value={text} maxLength={3500} rows={5} placeholder="Что хотите сообщить игрокам?" onChange={e => setText(e.target.value)} /></label>
    <div className="adm-chips">
      <button className={audience === 'started' ? 'active' : ''} onClick={() => setAudience('started')}>Запустившим бота · {state?.audience.started ?? '—'}</button>
      <button className={audience === 'all' ? 'active' : ''} onClick={() => setAudience('all')}>Всем · {state?.audience.all ?? '—'}</button>
    </div>
    <div className="adm-chips">
      <button className={button === 'app' ? 'active' : ''} onClick={() => setButton('app')}>Кнопка «Играть»</button>
      <button className={button === 'url' ? 'active' : ''} onClick={() => setButton('url')}>Своя ссылка</button>
      <button className={button === 'none' ? 'active' : ''} onClick={() => setButton('none')}>Без кнопки</button>
    </div>
    {button !== 'none' && <label>Текст на кнопке<input value={buttonText} maxLength={40} onChange={e => setButtonText(e.target.value)} /></label>}
    {button === 'url' && <label>Ссылка кнопки<input value={buttonUrl} inputMode="url" placeholder="https://…" onChange={e => setButtonUrl(e.target.value)} /></label>}
    <p className="adm-hint">Telegram может писать только тем, кто уже нажал Start у бота. Выбери «Всем», чтобы тоже попробовать остальных: те кому не получится, будут посчитаны как недоставленные.</p>
    <div className="craft-actions">
      <button className="btn-secondary" disabled={busy} onClick={() => send(true)}>ТЕСТ МНЕ</button>
      <button className="btn-primary" disabled={busy || !!running} onClick={() => send(false)}><Send size={15} /> {running ? 'ИДЁТ РАССЫЛКА' : 'ОТПРАВИТЬ'}</button>
    </div>
    {!!state?.broadcasts.length && <div className="adm-history">{state.broadcasts.map(b => <div key={b.id} className={\`adm-bc \${b.status.toLowerCase()}\`}>
      <div><b>{b.text.length > 60 ? \`\${b.text.slice(0, 60)}…\` : b.text}</b><small>{new Date(b.createdAt).toLocaleString('ru-RU')} · отправлено {b.sent}/{b.total}{b.blocked ? \` · блок: \${b.blocked}\` : ''}{b.failed ? \` · ошибок: \${b.failed}\` : ''}</small><span className="adm-bar"><i style={{ width: \`\${b.total ? Math.min(100, ((b.sent + b.blocked + b.failed) / b.total) * 100) : 0}%\` }} /></span></div>
      <em>{STATUS[b.status] || b.status}</em>
    </div>)}</div>}
  </div>;
}
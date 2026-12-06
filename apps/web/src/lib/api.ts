const API = import.meta.env.VITE_API_URL ?? '';

type TelegramWebApp = {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  requestFullscreen?: () => Promise<void> | void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  HapticFeedback?: { impactOccurred: (style: string) => void; notificationOccurred: (style: string) => void; selectionChanged?: () => void };
  openInvoice?: (url: string, callback?: (status: string) => void) => void;
  close?: () => void;
  openTelegramLink?: (url: string) => void;
};
declare global { interface Window { Telegram?: { WebApp?: TelegramWebApp } } }

export const telegram = window.Telegram?.WebApp;
export const initDataHeader = () => {
  if (telegram?.initData) return telegram.initData;
  if (import.meta.env.DEV) return `dev:${import.meta.env.VITE_DEV_TELEGRAM_ID || '100000001'}`;
  return '';
};

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('x-telegram-init-data', initDataHeader());
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const fields = data.details?.fieldErrors ? Object.values(data.details.fieldErrors as Record<string, string[]>).flat().join('. ') : '';
    throw new Error(fields || data.error || `Ошибка ${response.status}`);
  }
  return data as T;
}

export const post = <T = any>(path: string, body?: unknown, idempotency = false) => api<T>(path, {
  method: 'POST', body: JSON.stringify(body || {}),
  headers: idempotency ? { 'idempotency-key': crypto.randomUUID() } : undefined,
});
export const rarityLabel: Record<string, string> = {
  COMMON: 'Обычная', UNCOMMON: 'Необычная', RARE: 'Редкая', EPIC: 'Эпическая', LEGENDARY: 'Легендарная', MYTHIC: 'Мифическая',
};
export const rarityClass: Record<string, string> = {
  COMMON: 'common', UNCOMMON: 'uncommon', RARE: 'rare', EPIC: 'epic', LEGENDARY: 'legendary', MYTHIC: 'mythic',
};

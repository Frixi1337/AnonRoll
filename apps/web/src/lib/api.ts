const API = (() => {
  const raw = String(import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  // VITE_API_URL may be configured either as the API origin or with /api.
  // App calls always contain /api/...; strip a trailing /api to avoid /api/api/... 404s.
  return raw.replace(/\/api$/i, '');
})();

type TelegramDeviceOrientation = {
  isStarted?: boolean;
  alpha?: number;
  beta?: number;
  gamma?: number;
  start?: (params: { refresh_rate?: number; need_absolute?: boolean }, callback?: (started: boolean) => void) => TelegramDeviceOrientation;
  stop?: (callback?: (stopped: boolean) => void) => TelegramDeviceOrientation;
};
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
  DeviceOrientation?: TelegramDeviceOrientation;
  onEvent?: (eventType: string, handler: (...args: any[]) => void) => void;
  offEvent?: (eventType: string, handler: (...args: any[]) => void) => void;
};
declare global { interface Window { Telegram?: { WebApp?: TelegramWebApp } } }

export const telegram = window.Telegram?.WebApp;
export const initDataHeader = () => {
  if (telegram?.initData) return telegram.initData;
  if (import.meta.env.DEV) return 'dev:' + (import.meta.env.VITE_DEV_TELEGRAM_ID || '100000001');
  return '';
};

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const requestPath = path.startsWith('/') ? path : '/' + path;
  const url = API + requestPath;
  const headers = new Headers(options.headers || {});
  headers.set('x-telegram-init-data', initDataHeader());
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  let response: Response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new Error('Не удалось связаться с API (' + url + '). Проверьте адрес API и доступность сервера.');
  }
  const raw = await response.text();
  let data: any = {};
  let isJson = false;
  if (raw) {
    try { data = JSON.parse(raw); isJson = true; }
    catch {
      const expressMissing = raw.match(/Cannot\s+(GET|POST|PUT|PATCH|DELETE)\s+(\/[^\s<]+)/i);
      if (expressMissing) {
        data = { error: 'Сервер API не знает маршрут ' + expressMissing[1] + ' ' + expressMissing[2] + '. Вероятно, API-сервис запущен на старом коммите или Web подключён не к тому сервису.' };
      } else if (/^\s*<!doctype html|^\s*<html/i.test(raw)) {
        data = { error: 'Вместо JSON API вернул HTML. Проверьте VITE_API_URL и проксирование /api с Web на API-сервис Railway.' };
      } else {
        data = { error: raw.slice(0, 300) };
      }
    }
  }
  if (!response.ok) {
    const fields = data.details?.fieldErrors ? Object.values(data.details.fieldErrors as Record<string, string[]>).flat().join('. ') : '';
    const message = fields || data.error || (response.status === 404
      ? 'API-маршрут не найден: ' + (options.method || 'GET') + ' ' + requestPath + '. Проверьте, что API и Web развернуты из одной версии main.'
      : 'Ошибка ' + response.status);
    const build = response.headers.get('x-anonroll-build');
    const service = response.headers.get('x-anonroll-service');
    throw Object.assign(new Error(message), { status: response.status, url, path: requestPath, apiBuild: build, apiService: service, responseIsJson: isJson });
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

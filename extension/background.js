/**
 * Service worker расширения.
 * Единственная задача — горячая клавиша Alt+U и открытие панели на вкладке.
 */
const BOT_KEY = 'uchi-bot:v1';

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-bot') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  const isUchi = /^https?:\/\/([a-z0-9-]+\.)?uchi\.ru\//i.test(tab.url || '');
  if (!isUchi) {
    try {
      await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
      setTimeout(() => chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(() => {}), 1500);
    } catch {
      /* ignore */
    }
    return;
  }

  try {
    // контент-скрипт мог не успеть загрузиться — тогда пробуем внедрить
    await chrome.tabs.sendMessage(tab.id, { type: 'uchi-bot:toggle' });
  } catch {
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    } catch {
      /* страница защищена (chrome://, магазин расширений) */
    }
  }
});

/** Показываем «on» на иконке, если помощник включён на этой вкладке */
async function syncBadge(tabId, enabled) {
  if (!tabId) return;
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#2f7d5b' });
  } catch {
    /* вкладка уже закрыта */
  }
  try {
    // Firefox использует browserAction, Chrome — action
    const action = chrome.action || chrome.browserAction;
    await action.setBadgeText({ tabId, text: enabled ? 'on' : '' });
  } catch {
    /* значок недоступен — не критично */
  }
}

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type === 'uchi-bot:state' && sender.tab?.id) {
    syncBadge(sender.tab.id, !!msg.enabled);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'complete') return;
  try {
    const action = chrome.action || chrome.browserAction;
    await action.setBadgeText({ tabId, text: '' });
  } catch {
    /* ignore */
  }
});

/** Хелпер для popup: «включить везде» — один и тот же ключ хранилища */
chrome.runtime.onInstalled.addListener(async () => {
  const { [BOT_KEY]: cfg } = await chrome.storage.local.get(BOT_KEY);
  if (!cfg) {
    await chrome.storage.local.set({
      [BOT_KEY]: {
        enabled: false,
        dryRun: true,
        minConfidence: 0.6,
        intervalMs: 900,
        autoNext: true,
      },
    });
  }
});

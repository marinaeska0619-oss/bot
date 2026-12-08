/**
 * Логика окна расширения: настройки в chrome.storage.local,
 * разовые действия — через сообщения контент-скрипту.
 */
const BOT_KEY = 'uchi-bot:v1';
const DEFAULTS = { enabled: false, dryRun: true, minConfidence: 0.6, intervalMs: 900, autoNext: true };

const $ = (id) => document.getElementById(id);

let tabId = null;
let onUchi = false;

async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function isUchiUrl(url) {
  return /^https?:\/\/([a-z0-9-]+\.)?uchi\.ru\//i.test(url || '');
}

async function loadCfg() {
  const { [BOT_KEY]: cfg } = await chrome.storage.local.get(BOT_KEY);
  return { ...DEFAULTS, ...(cfg || {}) };
}

async function saveCfg(patch) {
  const cfg = await loadCfg();
  const next = { ...cfg, ...patch };
  await chrome.storage.local.set({ [BOT_KEY]: next });
  return next;
}

async function ask(type) {
  if (!onUchi || tabId == null) return null;
  try {
    return await chrome.tabs.sendMessage(tabId, { type });
  } catch {
    // контент-скрипт не загрузился (вкладка открыта до установки) — внедряем
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await new Promise((r) => setTimeout(r, 250));
      return await chrome.tabs.sendMessage(tabId, { type });
    } catch {
      return null;
    }
  }
}

function renderResult(res) {
  if (!res) {
    $('box').style.display = 'none';
    return;
  }
  $('box').style.display = 'block';
  $('task').textContent = res.task || '';
  $('val').textContent = res.answer || '—';
  const conf = Number(res.confidence || 0);
  $('meta').textContent = res.answer
    ? `${res.kind || ''} · уверенность ${conf.toFixed(2)}${res.note ? ' · ' + res.note : ''}`
    : res.note || 'не распознано';
}

(async function init() {
  const tab = await currentTab();
  tabId = tab?.id ?? null;
  onUchi = isUchiUrl(tab?.url);

  $('where').textContent = onUchi ? 'на учи.ру' : 'не учи.ру';
  $('where').classList.toggle('on', onUchi);
  if (!onUchi) $('banner').classList.add('show');

  const cfg = await loadCfg();
  $('en').checked = !!cfg.enabled;
  $('dry').checked = !!cfg.dryRun;
  $('conf').value = String(cfg.minConfidence);
  $('confval').textContent = Number(cfg.minConfidence).toFixed(2);
  $('next').checked = !!cfg.autoNext;

  $('en').addEventListener('change', async () => {
    const next = await saveCfg({ enabled: $('en').checked });
    if (onUchi) await ask({ type: 'uchi-bot:config', cfg: next });
  });
  $('dry').addEventListener('change', async () => {
    const next = await saveCfg({ dryRun: $('dry').checked });
    if (onUchi) await ask({ type: 'uchi-bot:config', cfg: next });
  });
  $('next').addEventListener('change', async () => {
    const next = await saveCfg({ autoNext: $('next').checked });
    if (onUchi) await ask({ type: 'uchi-bot:config', cfg: next });
  });
  $('conf').addEventListener('input', () => {
    $('confval').textContent = Number($('conf').value).toFixed(2);
  });
  $('conf').addEventListener('change', async () => {
    const next = await saveCfg({ minConfidence: Number($('conf').value) });
    if (onUchi) await ask({ type: 'uchi-bot:config', cfg: next });
  });

  $('solve').addEventListener('click', async () => {
    $('solve').disabled = true;
    const res = await ask({ type: 'uchi-bot:solve' });
    renderResult(res);
    $('solve').disabled = false;
  });

  $('answer').addEventListener('click', async () => {
    $('answer').disabled = true;
    const res = await ask({ type: 'uchi-bot:answer' });
    renderResult(res);
    $('answer').disabled = false;
  });

  // если страница уже посчитала ответ — показываем сразу
  if (onUchi) {
    const res = await ask({ type: 'uchi-bot:peek' });
    if (res?.answer) renderResult(res);
  }
})();

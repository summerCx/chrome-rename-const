/**
 * popup.js — 主控制器
 * 串联分词、格式化、UI渲染、历史记录、AI翻译、设置管理
 */

import { segment } from './src/segmenter.js';
import { toCamelCase, toKebabCase, extractWords } from './src/formatter.js';
import { getHistory, addHistory, clearHistory } from './src/history.js';
import { translate, parseAiResult, getConfig, saveConfig, DEFAULT_BASE_URL, DEFAULT_MODEL } from './src/ai.js';

// ===== DOM 引用 =====
const inputText = document.getElementById('inputText');
const resultsEl = document.getElementById('results');
const placeholderEl = document.getElementById('placeholder');

// 历史
const toggleHistoryBtn = document.getElementById('toggleHistory');
const historyListEl = document.getElementById('historyList');
const toggleArrow = document.getElementById('toggleArrow');

// 设置
const toggleSettingsBtn = document.getElementById('toggleSettings');
const settingsPanel = document.getElementById('settingsPanel');
const settingsArrow = document.getElementById('settingsArrow');
const aiEnabledCb = document.getElementById('aiEnabled');
const aiApiKeyInput = document.getElementById('aiApiKey');
const aiBaseUrlInput = document.getElementById('aiBaseUrl');
const aiModelInput = document.getElementById('aiModel');
const saveSettingsBtn = document.getElementById('saveSettings');

// ===== 状态 =====
let currentResult = null;
let debounceTimer = null;
let aiAbortController = null;

// ===== 格式化结果模板 =====
const LANG_CONFIG = [
  { key: 'go',  label: 'Go',  cls: 'go',  fmt: toCamelCase },
  { key: 'js',  label: 'JS',  cls: 'js',  fmt: toCamelCase },
  { key: 'css', label: 'CSS', cls: 'css', fmt: toKebabCase },
];

// ===== 初始化 =====
document.addEventListener('DOMContentLoaded', async () => {
  inputText.addEventListener('input', onInput);
  toggleHistoryBtn.addEventListener('click', toggleHistory);
  toggleSettingsBtn.addEventListener('click', toggleSettings);
  saveSettingsBtn.addEventListener('click', onSaveSettings);

  await loadSettings();
  renderHistory();
});

// ===== 输入处理（防抖300ms，给AI调用留时间）=====
function onInput() {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const text = inputText.value.trim();
    if (!text) {
      showPlaceholder();
      return;
    }
    generateAndRender(text);
  }, 300);
}

// ===== 核心：分词 + 格式化 + (AI兜底) + 渲染 =====
async function generateAndRender(text) {
  // 取消上次的AI请求
  if (aiAbortController) {
    aiAbortController.abort();
    aiAbortController = null;
  }

  const { tokens, hasUnmatched } = segment(text);
  const { words: localWords, unmatchedWords } = extractWords(tokens);

  // 全部未命中
  if (localWords.length === 0) {
    // 尝试AI翻译
    const { words: aiWords, error: aiError } = await tryAiTranslate(text);
    if (aiWords && aiWords.length > 0) {
      showWarning(`本地词典未命中，已使用 AI 翻译`);
      renderFromWords(aiWords, text);
      return;
    }
    showWarning(aiError ? `AI 翻译失败：${aiError}` : `未识别任何关键词，尝试调整描述或启用 AI 翻译`);
    showPlaceholder();
    return;
  }

  // 本地全部命中：直接渲染
  if (!hasUnmatched) {
    hideWarning();
    renderFromWords(localWords, text);
    return;
  }

  // 部分命中：先展示本地结果，再尝试AI兜底
  const hasAi = await getConfig().then(c => c.enabled && c.apiKey);

  if (hasAi) {
    showWarning(`部分已识别，AI 翻译未命中词中...`);
    renderFromWords(localWords, text, true); // 先渲染本地结果（loading态）

    const { words: aiWords, error: aiError } = await tryAiTranslate(text);
    if (aiWords && aiWords.length > localWords.length) {
      // AI翻译覆盖更多词，使用AI结果
      hideWarning();
      renderFromWords(aiWords, text);
      return;
    }
    // AI没有更好的结果，留在本地结果
    showWarning(aiError ? `AI 翻译失败：${aiError}` : `未识别：「${unmatchedWords.join(' ')}」，已跳过`);
    renderFromWords(localWords, text);
  } else {
    showWarning(`未识别：「${unmatchedWords.join(' ')}」，已跳过（可启用 AI 翻译兜底）`);
    renderFromWords(localWords, text);
  }
}

// ===== AI 翻译调用 =====
async function tryAiTranslate(text) {
  const config = await getConfig();
  if (!config.enabled || !config.apiKey) {
    return { words: null, error: 'AI 翻译未启用或未填写 API Key' };
  }

  aiAbortController = new AbortController();

  try {
    // 用简单的超时包装（fetch本身也有AbortController支持）
    const result = await translate(text);
    if (result.success && result.english) {
      const words = parseAiResult(result.english);
      if (words.length > 0) return { words, error: null };
    }
    return { words: null, error: result.error || 'AI 未返回有效结果' };
  } catch (e) {
    if (e.name === 'AbortError') return { words: null, error: null };
    console.warn('AI翻译失败:', e.message);
    return { words: null, error: e.message };
  } finally {
    aiAbortController = null;
  }
}

// ===== 根据英文单词渲染结果 =====
function renderFromWords(words, originalText, isPartial = false) {
  const go  = toCamelCase(words);
  const js  = toCamelCase(words);
  const css = toKebabCase(words);

  currentResult = { text: originalText, go, js, css };

  resultsEl.classList.remove('hidden');
  resultsEl.innerHTML = '';

  for (const cfg of LANG_CONFIG) {
    const varName = currentResult[cfg.key];
    const card = createResultCard(cfg.label, cfg.cls, varName, isPartial);
    resultsEl.appendChild(card);
  }

  hidePlaceholder();
}

// ===== 渲染结果卡片 =====
function createResultCard(langLabel, badgeCls, varName, isPartial = false) {
  const card = document.createElement('div');
  card.className = 'result-card';

  // 语言标签
  const badge = document.createElement('span');
  badge.className = `result-badge ${badgeCls}`;
  badge.textContent = langLabel;

  // 变量名
  const nameEl = document.createElement('span');
  nameEl.className = 'result-name';
  nameEl.textContent = varName || (isPartial ? '⏳ AI 翻译中...' : '');
  nameEl.title = varName || '';

  // 复制按钮（仅在有结果时可用）
  const copyBtn = document.createElement('button');
  copyBtn.className = 'result-copy';
  copyBtn.innerHTML = '📋';
  copyBtn.title = '复制到剪贴板';
  if (varName) {
    copyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      copyToClipboard(varName, copyBtn);
    });
  } else {
    copyBtn.style.opacity = '0.4';
    copyBtn.style.cursor = 'not-allowed';
  }

  card.append(badge, nameEl, copyBtn);
  return card;
}

// ===== 复制到剪贴板 =====
async function copyToClipboard(text, btnEl) {
  try {
    await navigator.clipboard.writeText(text);
    btnEl.classList.add('copied');
    btnEl.innerHTML = '✓';
    setTimeout(() => {
      btnEl.classList.remove('copied');
      btnEl.innerHTML = '📋';
    }, 1200);
    showToast(`已复制: ${text}`);
    if (currentResult) {
      addHistory(currentResult).then(renderHistory);
    }
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    showToast(`已复制: ${text}`);
  }
}

// ===== Toast =====
let toastTimer = null;
function showToast(msg) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1800);
}

// ===== 占位 & 警告 =====
function showPlaceholder() {
  placeholderEl.classList.remove('hidden');
  resultsEl.classList.add('hidden');
}
function hidePlaceholder() {
  placeholderEl.classList.add('hidden');
  resultsEl.classList.remove('hidden');
}

let _warningBar = null;
function getWarningBar() {
  if (!_warningBar) {
    _warningBar = document.getElementById('warningBar');
    if (!_warningBar) {
      _warningBar = document.createElement('div');
      _warningBar.id = 'warningBar';
      _warningBar.className = 'warning-bar';
      resultsEl.before(_warningBar);
    }
  }
  return _warningBar;
}
function showWarning(msg) {
  const bar = getWarningBar();
  bar.textContent = msg;
  bar.classList.remove('hidden');
}
function hideWarning() {
  const bar = getWarningBar();
  bar.classList.add('hidden');
}

// ===== 历史记录 =====
async function renderHistory() {
  const history = await getHistory();
  if (history.length === 0) {
    historyListEl.innerHTML = '<div class="history-empty">暂无记录</div>';
    return;
  }
  historyListEl.innerHTML = '';
  for (const item of history) {
    const el = document.createElement('div');
    el.className = 'history-item';
    el.innerHTML = `
      <span class="history-item-text">${escapeHtml(item.text)}</span>
      <span class="history-item-name">${escapeHtml(item.go)}</span>
      <span class="history-item-time">${formatTime(item.time)}</span>
    `;
    el.addEventListener('click', () => {
      inputText.value = item.text;
      generateAndRender(item.text);
      inputText.scrollIntoView({ behavior: 'smooth' });
    });
    historyListEl.appendChild(el);
  }
  const clearBtn = document.createElement('button');
  clearBtn.className = 'history-clear';
  clearBtn.textContent = '清空记录';
  clearBtn.addEventListener('click', async () => { await clearHistory(); renderHistory(); });
  historyListEl.appendChild(clearBtn);
}

function toggleHistory() {
  const isHidden = historyListEl.classList.contains('hidden');
  historyListEl.classList.toggle('hidden');
  toggleHistoryBtn.classList.toggle('expanded', isHidden);
  toggleArrow.textContent = isHidden ? '▴' : '▾';
  if (isHidden) renderHistory();
}

// ===== 设置面板 =====
async function loadSettings() {
  const config = await getConfig();
  aiEnabledCb.checked = config.enabled;
  aiApiKeyInput.value = config.apiKey;
  aiBaseUrlInput.value = config.baseUrl;
  aiModelInput.value = config.model;
}

async function onSaveSettings() {
  const config = {
    enabled: aiEnabledCb.checked,
    apiKey: aiApiKeyInput.value.trim(),
    baseUrl: aiBaseUrlInput.value.trim() || DEFAULT_BASE_URL,
    model: aiModelInput.value.trim() || DEFAULT_MODEL,
  };
  await saveConfig(config);
  showToast(config.enabled ? 'AI 翻译已启用 ✅' : '设置已保存');

  // 重新触发当前输入生成
  const text = inputText.value.trim();
  if (text) generateAndRender(text);
}

function toggleSettings() {
  const isHidden = settingsPanel.classList.contains('hidden');
  settingsPanel.classList.toggle('hidden');
  toggleSettingsBtn.classList.toggle('expanded', isHidden);
  settingsArrow.textContent = isHidden ? '▴' : '▾';
  if (isHidden) loadSettings();
}

// ===== 工具函数 =====
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
function formatTime(ts) {
  const now = Date.now();
  const diff = now - ts;
  if (diff < 60000) return '刚刚';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  const d = new Date(ts);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

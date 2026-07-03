/**
 * AI 翻译模块
 * 当本地词典无法完全覆盖时，调用 AI 进行智能翻译。
 * 使用 OpenAI 兼容 API 格式，支持用户自定义 API Key / Base URL / Model。
 */

const STORAGE_KEY = 'ai_config';
const CACHE_KEY = 'ai_cache';
const MAX_CACHE = 200;
export const OPENROUTER_BASE_URL = 'https://openrouter.ai/api/v1';
export const OPENROUTER_DEFAULT_MODEL = 'openai/gpt-4o';
export const DEFAULT_BASE_URL = OPENROUTER_BASE_URL;
export const DEFAULT_MODEL = OPENROUTER_DEFAULT_MODEL;

// ===== 配置管理 =====

/**
 * 获取 AI 配置
 * @returns {Promise<{enabled: boolean, apiKey: string, baseUrl: string, model: string}>}
 */
export async function getConfig() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return {
    enabled: false,
    apiKey: '',
    baseUrl: DEFAULT_BASE_URL,
    model: DEFAULT_MODEL,
    ...result[STORAGE_KEY],
  };
}

/**
 * 保存 AI 配置
 */
export async function saveConfig(config) {
  await chrome.storage.local.set({ [STORAGE_KEY]: config });
}

function normalizeBaseUrl(baseUrl) {
  return baseUrl.trim().replace(/\/+$/, '');
}

function buildChatCompletionUrl(baseUrl) {
  const url = normalizeBaseUrl(baseUrl);
  return url.endsWith('/chat/completions') ? url : `${url}/chat/completions`;
}

function buildV1ChatCompletionUrl(baseUrl) {
  return `${normalizeBaseUrl(baseUrl)}/v1/chat/completions`;
}

function isOpenRouterUrl(baseUrl) {
  return normalizeBaseUrl(baseUrl).includes('openrouter.ai');
}

function shouldRetryWithV1(baseUrl) {
  const url = normalizeBaseUrl(baseUrl);
  return !url.endsWith('/v1') && !url.endsWith('/chat/completions');
}

function resolveModel(config) {
  if (config.model) return config.model;
  return isOpenRouterUrl(config.baseUrl) ? OPENROUTER_DEFAULT_MODEL : DEFAULT_MODEL;
}

function buildHeaders(config) {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${config.apiKey}`,
  };

  if (!isOpenRouterUrl(config.baseUrl)) {
    headers['X-API-Key'] = config.apiKey;
    return headers;
  }

  headers['HTTP-Referer'] =
    typeof chrome !== 'undefined' && chrome.runtime?.getURL
      ? chrome.runtime.getURL('popup.html')
      : 'chrome-extension://variable-name-helper';
  headers['X-Title'] = 'Variable Name Helper';
  return headers;
}

// ===== 翻译缓存 =====

async function getCache() {
  const result = await chrome.storage.local.get(CACHE_KEY);
  return result[CACHE_KEY] || {};
}

async function setCacheEntry(key, value) {
  const cache = await getCache();
  cache[key] = value;

  // LRU 淘汰
  const keys = Object.keys(cache);
  if (keys.length > MAX_CACHE) {
    const oldest = keys.slice(0, keys.length - MAX_CACHE);
    for (const k of oldest) delete cache[k];
  }

  await chrome.storage.local.set({ [CACHE_KEY]: cache });
}

// ===== AI 翻译 =====

/**
 * 调用 AI 将中文翻译为英文变量名
 * @param {string} chineseText 中文输入
 * @returns {Promise<{success: boolean, english?: string, error?: string}>}
 */
export async function translate(chineseText) {
  const config = await getConfig();

  if (!config.enabled || !config.apiKey) {
    return { success: false, error: 'AI 翻译未启用，请在设置中配置 API Key' };
  }

  // 查缓存
  const cache = await getCache();
  if (cache[chineseText]) {
    return { success: true, english: cache[chineseText] };
  }

  try {
    const requestOptions = {
      method: 'POST',
      headers: buildHeaders(config),
      body: JSON.stringify({
        model: resolveModel(config),
        messages: [
          {
            role: 'system',
            content: '你是一个编程变量命名助手。将用户输入的中文翻译为适合代码变量名的英文单词（空格分隔）。只输出翻译结果，不要额外解释。例如："获取用户信息列表" → "get user info list"。如果输入是纯英文则直接返回。'
          },
          {
            role: 'user',
            content: chineseText
          }
        ],
        temperature: 0.1,
        max_tokens: 200,
      }),
    };

    let response = await fetch(buildChatCompletionUrl(config.baseUrl), requestOptions);

    if (response.status === 404 && shouldRetryWithV1(config.baseUrl)) {
      response = await fetch(buildV1ChatCompletionUrl(config.baseUrl), requestOptions);
    }

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      return { success: false, error: `API 请求失败 (${response.status}): ${errText.slice(0, 200)}` };
    }

    const data = await response.json();
    const english = data.choices?.[0]?.message?.content?.trim() || '';

    if (!english) {
      return { success: false, error: 'AI 未返回有效翻译结果' };
    }

    // 写入缓存
    await setCacheEntry(chineseText, english);

    return { success: true, english };
  } catch (e) {
    return { success: false, error: `网络错误: ${e.message}` };
  }
}

/**
 * 将 AI 返回的英文结果（空格分隔）转为 token 数组
 * @param {string} englishText AI返回的英文（空格分隔的单词）
 * @returns {string[]}
 */
export function parseAiResult(englishText) {
  // 按空白拆分，过滤空字符串
  return englishText
    .split(/[\s,，、]+/)
    .filter(Boolean)
    .map(w => w.trim());
}

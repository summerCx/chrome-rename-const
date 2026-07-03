/**
 * 历史记录模块
 * 基于 chrome.storage.local 存储最近10条命名历史
 */

const STORAGE_KEY = 'rename_history';
const MAX_ITEMS = 10;

/**
 * 获取全部历史记录
 * @returns {Promise<Array>}
 */
export async function getHistory() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return result[STORAGE_KEY] || [];
  } catch {
    return [];
  }
}

/**
 * 添加一条历史记录（去重，保留最新10条）
 * @param {{ text: string, go: string, js: string, css: string }} item
 */
export async function addHistory(item) {
  const history = await getHistory();

  // 去重：相同输入文本只保留最新一条
  const filtered = history.filter(h => h.text !== item.text);

  // 插入到最前面
  filtered.unshift({
    ...item,
    time: Date.now()
  });

  // 截断到 MAX_ITEMS
  const trimmed = filtered.slice(0, MAX_ITEMS);

  await chrome.storage.local.set({ [STORAGE_KEY]: trimmed });
}

/**
 * 清空全部历史记录
 */
export async function clearHistory() {
  await chrome.storage.local.remove(STORAGE_KEY);
}

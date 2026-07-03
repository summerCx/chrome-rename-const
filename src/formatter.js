/**
 * 命名风格格式化器
 * 将英文 token 数组转换为各语言风格的变量名
 */

/**
 * 将单词数组转为 camelCase
 * 首词全小写，后续词首字母大写。
 * 如果某个 token 已经包含大写字母（复合翻译），保留原样。
 * @param {string[]} words 英文单词数组
 * @returns {string}
 */
export function toCamelCase(words) {
  if (!words || words.length === 0) return '';
  return words
    .map((w, i) => {
      // 已经是大驼峰形式的复合词直接保留（如 userInfo, errorMsg）
      if (/[A-Z]/.test(w)) {
        return i === 0 ? w.charAt(0).toLowerCase() + w.slice(1) : w.charAt(0).toUpperCase() + w.slice(1);
      }
      return i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join('');
}

/**
 * 将单词数组转为 kebab-case
 * 全部小写，用连字符连接。自动拆分驼峰复合词。
 * 例：["get", "userInfo", "list"] → "get-user-info-list"
 * @param {string[]} words 英文单词数组
 * @returns {string}
 */
export function toKebabCase(words) {
  if (!words || words.length === 0) return '';
  return words
    .flatMap(w => splitCamelWord(w))
    .map(w => w.toLowerCase())
    .join('-');
}

/**
 * 拆分驼峰词为单词数组
 * "userInfo" → ["user", "info"], "get" → ["get"]
 */
function splitCamelWord(word) {
  // 在大写字母前分割，保留大写字母作为新词首字母
  return word.split(/(?=[A-Z])/).filter(Boolean);
}

/**
 * 从分词结果中提取英文 token 数组
 * 跳过未识别词，保留命中的翻译
 * @param {Array<{cn:string, en:string|null}>} tokens 分词结果
 * @returns {{ words: string[], unmatchedWords: string[] }}
 */
export function extractWords(tokens) {
  const words = [];
  const unmatchedWords = [];

  for (const t of tokens) {
    if (t.en) {
      words.push(t.en);
    } else {
      unmatchedWords.push(t.cn);
    }
  }

  return { words, unmatchedWords };
}

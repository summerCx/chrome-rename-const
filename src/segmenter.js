/**
 * 最长正向匹配分词器 (Forward Maximum Matching)
 * 
 * 从左往右扫描输入文本，每次取词典中匹配到的最长词。
 * 未匹配到的单字作为未识别标记保留。
 */

import { DICT_INDEX } from './dict.js';

/**
 * 检测文本是否主要为中文
 * @param {string} text 
 * @returns {boolean}
 */
function isChinese(text) {
  const chineseCount = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  return chineseCount > 0;
}

/**
 * 对中文文本执行最长正向匹配分词
 * @param {string} text 输入文本
 * @returns {Array<{cn: string, en: string|null}>} 分词结果
 */
function segmentChinese(text) {
  const result = [];
  let i = 0;

  while (i < text.length) {
    // 跳过空白字符
    if (/\s/.test(text[i])) {
      i++;
      continue;
    }

    // 跳过标点符号
    if (/[，,。.、；;：:！!？?（）()【】\[\]《》""''\/\\|@#$%^&*+=~`]/.test(text[i])) {
      i++;
      continue;
    }

    let matched = false;

    // 在词典中查找最长匹配
    for (const [wordLen, cn, en] of DICT_INDEX) {
      if (i + wordLen > text.length) continue;

      const slice = text.slice(i, i + wordLen);
      if (slice === cn) {
        result.push({ cn, en });
        i += wordLen;
        matched = true;
        break;
      }
    }

    // 未匹配：单字前进
    if (!matched) {
      result.push({ cn: text[i], en: null });
      i++;
    }
  }

  return result;
}

/**
 * 对英文/数字输入按空白分词
 * @param {string} text 
 * @returns {Array<{cn: string, en: string|null}>}
 */
function segmentNonChinese(text) {
  // 按空白分词，驼峰/连字符拆开
  return text
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map(word => ({ cn: word, en: word.toLowerCase() }));
}

/**
 * 主分词入口
 * @param {string} text 输入文本
 * @returns {{ tokens: Array<{cn:string, en:string|null}>, hasUnmatched: boolean }}
 */
export function segment(text) {
  if (!text || !text.trim()) {
    return { tokens: [], hasUnmatched: false };
  }

  const trimmed = text.trim();
  const tokens = isChinese(trimmed) 
    ? segmentChinese(trimmed) 
    : segmentNonChinese(trimmed);

  const hasUnmatched = tokens.some(t => t.en === null);

  return { tokens, hasUnmatched };
}

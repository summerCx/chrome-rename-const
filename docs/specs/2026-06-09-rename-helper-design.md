# 变量命名助手 — 设计文档

**日期**: 2026-06-09
**状态**: 已批准

## 1. 产品概述

Chrome 扩展程序，帮助程序员将中文描述快速转换为规范的变量名。
支持 Go (camelCase)、JS (camelCase)、CSS (kebab-case) 三种命名风格。

**核心场景**: 查需求文档时，复制中文描述 → 生成变量名 → 粘贴回 IDE。

## 2. 技术架构

- **Manifest V3**，仅 `storage` 权限
- **无构建工具**，纯原生 HTML/CSS/JS
- **本地词典映射**，离线可用、零延迟
- **Popup 弹窗** 作为唯一交互入口

## 3. 文件结构

```
manifest.json
popup.html / popup.css / popup.js
src/
  dict.js       — 中英词典（编程高频词 ~300条）
  segmenter.js  — 最长正向匹配分词
  formatter.js  — camelCase / kebab-case 命名转换
  history.js    — chrome.storage.local 历史记录
icons/
  icon16.png / icon48.png / icon128.png
```

## 4. Popup UI 布局 (360px 宽)

- 顶部: textarea 输入框 (2行高)
- 中部: 3行结果卡片，每种语言一行 + 复制按钮
  - Go:  getUserInfo  [📋]
  - JS:  getUserInfo  [📋]
  - CSS: get-user-info [📋]
- 底部: 折叠历史记录 (最近10条，点击回填)

## 5. 核心逻辑

### 5.1 分词策略
最长正向匹配 (FMM)，词典按词长降序索引，优先匹配长词。

例: "获取用户信息列表" → ["获取", "用户信息", "列表"]

### 5.2 词典结构
```js
{ "用户": "user", "获取": "get", "用户信息": "userInfo", ... }
```
一词一译，有歧义取最常见译法。种子词条约300条，覆盖编程高频场景。

### 5.3 命名格式化
- camelCase: tokens → 首词小写 + 其余首字母大写，join("")
- kebab-case: tokens → 全小写，join("-")

### 5.4 历史记录
chrome.storage.local 存储最近10条，结构:
```js
[{ text: "用户信息列表", go: "userInfoList", js: "userInfoList", css: "user-info-list", time: 1234567890 }]
```
点击历史项回填输入框并重新生成。

## 6. 边界处理

| 场景 | 行为 |
|------|------|
| 空输入 | 结果区显示占位提示 |
| 全部命中 | 正常生成3种风格 |
| 部分命中 | 跳过未命中字，命中部分正常翻译 |
| 全部未命中 | 黄色提示 "未识别任何关键词" |
| 纯英文/数字 | 按空格分词后直接套用命名风格 |

## 7. 实现顺序

1. `manifest.json` + 项目骨架
2. `src/dict.js` — 种子词典
3. `src/segmenter.js` — 分词
4. `src/formatter.js` — 命名转换
5. `src/history.js` — 历史存储
6. `popup.html` + `popup.css` — UI
7. `popup.js` — 串联所有模块

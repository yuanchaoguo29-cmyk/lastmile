/* L1 本地 FAQ 检索 —— server/search.py 的逐条移植（打分规则一字不改）
 *
 * 评分（与原版一致）：
 *   alias 精确命中          = 18
 *   alias 包含（双向，≥2 字）= 13
 *   标题子串 zh             = 11 / en = 10
 *   英文 token 命中 ×3      封顶 12
 *   中文 bigram 命中 ×2     封顶 14
 * 阈值：≥11 命中；≥7 相关。
 *
 * 与 Python 版的唯一差别在「字段名」：契约的 kb_entry 只有 title_zh/title_en/body_zh/
 * body_en/tags，没有 aliases / keywords 两列，所以这里把 aliases 与 keywords 合并成
 * tags，统一按 alias 的权重参与匹配。权重、阈值、is_solid_hit 的判定条件都没动。
 */

/** 与 app.js `STOP` 原样一致 */
export const STOP = new Set([
  'the', 'a', 'an', 'to', 'of', 'in', 'on', 'for', 'is', 'are', 'do', 'does',
  'i', 'my', 'how', 'where', 'what', 'when', 'can', 'and', 'at', 'it', 'this',
  'that', 'with', 'be', 'you', 'we', 'me', 'from', 'get', 'got', 'need',
  'should', 'there', 'here', 'about', 'which', 'will', 'if', 'not', 'have',
  'has', 'was', 'were', 'but', 'or', 'so', 'as', 'by', 'up', 'out', 'all',
  'any', 'just', 'than', 'then', 'them', 'they', 'their', 'its', "it's",
  'am', 'been', 'being'
])

/** 与 app.js `norm` 原样一致（去空白 + 标点） */
const NORM_RE = /[\s,，。！？?!、.;:：'"“”‘’()（）\-_/\\]+/g

export function norm(s) {
  return String(s ?? '').toLowerCase().replace(NORM_RE, '')
}

export function tokenize(s) {
  return String(s ?? '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
}

/** 校名等在几乎所有提问里都可能出现，匹配前先剔除，避免稀释覆盖率 */
const SCHOOL_RE = /西南财经大学|西南财大|西财|swufe/gi

export function stripSchool(s) {
  return String(s ?? '').replace(SCHOOL_RE, '').trim()
}

/** 中文二元组（只取 CJK） */
export function bigrams(s) {
  const cjk = String(s ?? '').replace(/[^\u4e00-\u9fa5]/g, '')
  const out = []
  for (let i = 0; i < cjk.length - 1; i++) out.push(cjk.slice(i, i + 2))
  return out
}

/** tags 列 → 字符串数组（容忍 null / 坏 JSON / 已经是数组） */
export function tagList(raw) {
  if (Array.isArray(raw)) return raw.map((v) => String(v ?? '')).filter(Boolean)
  if (!raw) return []
  try {
    const val = JSON.parse(String(raw))
    return Array.isArray(val) ? val.map((v) => String(v ?? '')).filter(Boolean) : []
  } catch {
    return []
  }
}

/** 条目标题侧文本：title + tags（不含正文，避免正文顺带提到的词造成误命中） */
function titleSide(entry) {
  const tags = tagList(entry.tags)
  return norm([entry.title_zh || '', entry.title_en || '', ...tags].join(' '))
}

/** 标题侧原文（保留空格，供英文 token 匹配用） */
function titleSideRaw(entry) {
  return [entry.title_zh || '', entry.title_en || '', ...tagList(entry.tags)].join(' ')
}

/** 对单条 kb 条目打分（复刻 search.py score_entry） */
export function scoreEntry(query, entry) {
  const qn = norm(query)
  const qTokens = tokenize(query)
  const qBi = bigrams(query)
  const tags = tagList(entry.tags)

  const zhText = [entry.title_zh || '', entry.body_zh || '', ...tags].join(' ')
  const enText = [entry.title_en || '', entry.body_en || '', ...tags].join(' ').toLowerCase()
  const zhNorm = norm(zhText)
  const enNorm = norm(enText)

  let s = 0

  // alias 精确 / 包含（双向；`qn in an` 一侧要求 query ≥2 字）
  for (const a of tags) {
    const an = norm(a)
    if (!an) continue
    if (qn === an) s = Math.max(s, 18)
    else if (qn.includes(an) || (an.includes(qn) && qn.length >= 2)) s = Math.max(s, 13)
  }

  // 标题子串
  if (qn.length >= 2 && zhNorm.includes(qn)) s = Math.max(s, 11)
  if (qn.length >= 3 && enNorm.includes(qn)) s = Math.max(s, 10)

  // 英文 token 重叠
  let hits = 0
  for (const w of qTokens) if (enNorm.includes(w)) hits += 1
  s += Math.min(12, hits * 3)

  // 中文 bigram 重叠
  let bHits = 0
  for (const b of qBi) if (zhNorm.includes(b)) bHits += 1
  s += Math.min(14, bHits * 2)

  return s
}

/** 平分时的次级排序：0=题目精确命中，1=题目包含 query，2=其他 */
function exactRank(query, entry) {
  const qn = norm(query)
  const qZh = norm(entry.title_zh)
  const qEn = norm(entry.title_en)
  if (qn && (qn === qZh || qn === qEn)) return 0
  if (qn && (qZh.includes(qn) || qEn.includes(qn))) return 1
  return 2
}

/** 阈值常量（沿用 docs/05 第 5 节） */
export const HIT_SCORE = 11 // ≥ 11 视为命中
export const RELATED_SCORE = 7 // ≥ 7 视为相关

/** 标题/别名覆盖率阈值：query 的 bigram 至少 60% 出现在标题侧 */
export const TITLE_COVERAGE = 0.6

/**
 * 二次校验：分数过线后，判断是否「确实问的是这条」。
 * 规则与 search.py is_solid_hit 一致；英文侧要求 token 覆盖率 ≥60%。
 */
export function isSolidHit(query, entry) {
  const qn = norm(query)
  if (qn.length < 2) return false

  for (const a of tagList(entry.tags)) {
    const an = norm(a)
    if (!an) continue
    if (qn === an) return true
    if (an.includes(qn)) return true
    if (qn.includes(an) && an.length >= 0.5 * qn.length) return true
  }

  const title = titleSide(entry)
  if (title.includes(qn)) return true

  const hasCjk = /[\u4e00-\u9fa5]/.test(String(query ?? ''))
  if (!hasCjk) {
    const qTokens = tokenize(query)
    if (!qTokens.length) return false
    const titleTokens = new Set(tokenize(titleSideRaw(entry)))
    const hitTokens = qTokens.filter((t) => titleTokens.has(t))
    if (qTokens.length === 1) return hitTokens.length > 0
    return hitTokens.length >= 2 && hitTokens.length / qTokens.length >= TITLE_COVERAGE
  }

  const qb = [...new Set(bigrams(query))]
  if (qb.length < 2) return false
  const hit = qb.filter((b) => title.includes(b))
  return hit.length >= 2 && hit.length / qb.length >= TITLE_COVERAGE
}

/**
 * 对全部 kb 条目打分，按 score 降序返回。
 * @returns {{entry:object, score:number}[]}
 */
export function searchKb(entries, query) {
  const scored = (entries || []).map((entry) => ({ entry, score: scoreEntry(query, entry) }))
  scored.sort((a, b) => b.score - a.score || exactRank(query, a.entry) - exactRank(query, b.entry))
  return scored
}

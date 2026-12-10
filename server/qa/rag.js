/* L2 文档检索 —— server/rag.py 的 Node 版
 *
 * 原版是「FTS5 MATCH（英文）+ LIKE 子串扫描（中文兜底）」。契约允许 Node 侧不上 FTS5，
 * 这里就只保留 LIKE 候选集 + 分词打分：
 *   1. search.py 的 bigrams / tokenize 切出检索词；
 *   2. repo.searchChunks() 用 LIKE 把任一词命中的分块捞成候选（上限 400）；
 *   3. 在 JS 里打分排序：整句命中 100，中文 bigram ×2，英文 token ×3；
 *   4. 命中判定与 search.isSolidHit 的思路一致——要么整句子串，要么二元组/单词
 *      至少命中 2 个且覆盖率 ≥60%，避免一个泛词就把不相干的分块顶上来。
 */

import * as search from './search.js'
import { repo } from './repo.js'

/**
 * 分块打分。
 * @returns {{score:number, ok:boolean, hits:{whole:boolean, bigram:number, token:number}}}
 */
export function scoreChunk(query, text) {
  const qn = search.norm(query)
  const content = String(text ?? '')
  const cn = search.norm(content)
  const qBi = [...new Set(search.bigrams(query))]
  const qTokens = [...new Set(search.tokenize(query))]

  const whole = qn.length >= 4 && cn.includes(qn)
  const biHits = qBi.filter((b) => cn.includes(b))
  const tokHits = qTokens.filter((t) => cn.includes(t))

  const score = (whole ? 100 : 0) + biHits.length * 2 + tokHits.length * 3

  const bigramOk = biHits.length >= 2 && biHits.length / Math.max(qBi.length, 1) >= 0.5
  const tokenOk = tokHits.length >= 2 && tokHits.length / Math.max(qTokens.length, 1) >= 0.6
  // 单字/双字中文查询没有 2 个 bigram 可算，整句命中（≥4 字）已经覆盖；其余一律不算命中
  const ok = whole || bigramOk || tokenOk

  return { score, ok, hits: { whole, bigram: biHits.length, token: tokHits.length } }
}

/**
 * 在已入库的文档分块里检索 top-{limit}。
 * @returns {{chunk_id:string, doc_id:string, filename:string, idx:number, text:string, score:number}[]}
 */
export function retrieve(query, { limit = 3 } = {}) {
  const qn = search.norm(query)
  if (!qn) return []

  const terms = [...new Set([qn, ...search.bigrams(query), ...search.tokenize(query)])].filter(
    (t) => t.length >= 2
  )
  if (!terms.length) return []

  const candidates = repo.searchChunks(terms, 400)
  const scored = []
  for (const row of candidates) {
    const { score, ok } = scoreChunk(query, row.text)
    if (!ok) continue
    scored.push({ ...row, score })
  }

  scored.sort((a, b) => b.score - a.score || String(a.doc_id).localeCompare(String(b.doc_id)) || a.idx - b.idx)

  // 同一文档里取最多 2 段，避免整篇文档把 top-3 占满
  const perDoc = new Map()
  const out = []
  for (const row of scored) {
    const used = perDoc.get(row.doc_id) || 0
    if (used >= 2) continue
    perDoc.set(row.doc_id, used + 1)
    out.push(row)
    if (out.length >= limit) break
  }
  return out
}

/**
 * 模糊检索分块：支持短查询、跳字、英文拼写容错与文件名匹配，一次返回复数个相关片段。
 */
export function retrieveFuzzy(query, { limit = 8 } = {}) {
  const qn = search.norm(query)
  if (!qn) return []

  const qBi = [...new Set(search.bigrams(query))]
  const qTokens = [...new Set(search.tokenize(query))]
  const qChars = search.cjkChars(query)
  // 英文词取前 3 个字符作 LIKE 候选，以便后续做编辑距离模糊匹配
  const tokPrefixes = qTokens.filter((t) => t.length >= 4).map((t) => t.slice(0, 3))

  const terms = [...new Set([qn, ...qBi, ...qTokens, ...tokPrefixes, ...qChars.slice(0, 8)])].filter(
    (t) => t.length >= 1
  )
  if (!terms.length) return []

  const candidates = repo.searchChunksFuzzy(terms, 600)
  const scored = []
  for (const row of candidates) {
    const content = String(row.text ?? '')
    const cn = search.norm(content)
    const fn = search.norm(row.filename || '')

    const whole = qn.length >= 2 && cn.includes(qn)
    const filenameHit = qn.length >= 2 && fn.includes(qn)
    const biHits = qBi.filter((b) => cn.includes(b) || fn.includes(b))
    const charHits = qChars.filter((c) => content.includes(c) || String(row.filename || '').includes(c))

    let tokScore = 0
    let tokExact = 0
    if (qTokens.length) {
      const chunkToks = [...new Set(search.tokenize(`${row.filename || ''} ${content}`))]
      for (const qt of qTokens) {
        const m = search.fuzzyTokenMatch(qt, chunkToks)
        if (m >= 3) tokExact += 1
        tokScore += m
      }
    }

    const charRatio = qChars.length ? charHits.length / qChars.length : 0
    const score =
      (whole ? 60 : 0) +
      (filenameHit ? 14 : 0) +
      biHits.length * 4 +
      tokScore * 2 +
      (charRatio >= 0.5 ? charHits.length * 1.5 : 0)

    const ok =
      whole ||
      filenameHit ||
      biHits.length >= 1 ||
      tokExact >= 1 ||
      tokScore >= 2 ||
      (qChars.length === 1 && charHits.length === 1) ||
      (qChars.length >= 2 && charRatio >= 0.6)

    if (!ok || score < 3) continue
    scored.push({ ...row, score })
  }

  scored.sort(
    (a, b) => b.score - a.score || String(a.doc_id).localeCompare(String(b.doc_id)) || a.idx - b.idx
  )

  const perDoc = new Map()
  const out = []
  for (const row of scored) {
    const used = perDoc.get(row.doc_id) || 0
    if (used >= 3) continue
    perDoc.set(row.doc_id, used + 1)
    out.push(row)
    if (out.length >= limit) break
  }
  return out
}

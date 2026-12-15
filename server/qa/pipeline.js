/* 作答编排 —— server/pipeline.py 的 Node 版
 *
 * 顺序（契约 §3.1）：
 *   1. 红线（server/qa/guard.js → 复用 server/guard.js 的关键词表）
 *   2. 知识库（search.js 打分 + is_solid_hit 二次校验）
 *   3. 文档片段（rag.js）
 *   4. 都没有 → 未收录（写 unresolved，同问题累加）
 *
 * 原版还有一条「个人数据不代查」的护栏（我的学号/成绩/密码/护照号/保单号），
 * 这条也照搬：命中就直接未收录，不让它走检索。
 */

import * as search from './search.js'
import * as rag from './rag.js'
import * as guard from './guard.js'
import { repo, safeSourceUrl } from './repo.js'

/** 单个问题最长 500 字（Python 版一致） */
export const MAX_QUESTION = 500

/** 片段最多回多少字 */
export const EXCERPT_MAX = 240

const NOTE = {
  empty: {
    zh: '请先写一个问题（最多 500 字）。',
    en: 'Please write a question first (500 characters max).'
  },
  unknown: {
    zh: '现有资料里没有找到答案。这个问题已经记下来，辅导员会补充到知识库。',
    en: 'I could not find an answer in the current materials. This question has been recorded so a counselor can add it to the knowledge base.'
  },
  private: {
    zh: '个人成绩、学号、密码、护照号这类信息不能在这里代查，请登录学生门户或联系辅导员。',
    en: 'I cannot look up personal records (grades, student ID, passwords, passport numbers) here. Please use the student portal or contact your counselor.'
  }
}

const asText = (v) => (v === null || v === undefined ? '' : String(v))

/** 只用 zh / en 两种语言，其余一律按中文母版处理 */
export function normalizeLang(lang) {
  const l = asText(lang).trim().toLowerCase()
  return l === 'en' ? 'en' : 'zh'
}

/** 中日韩字符：一个都不出现 = 英文提问（见 detectQuestionLang） */
const CJK_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/

/**
 * 提问语言优先于浏览器语言。
 * 问题里不含任何中日韩字符时强制 en；含中文/日文/韩文时沿用传入的 lang
 * （中文浏览器里用英文提问 → 必须用英文作答，而不是回中文母版）。
 */
export function detectQuestionLang(question, lang = 'zh') {
  const q = asText(question)
  if (!q.trim()) return normalizeLang(lang)
  return CJK_RE.test(q) ? normalizeLang(lang) : 'en'
}

/** 按语言取字段，缺了就回退另一种语言（知识库经常只填了一边） */
function pick(entry, base, lang) {
  const zh = asText(entry[`${base}_zh`])
  const en = asText(entry[`${base}_en`])
  if (lang === 'en') return en || zh
  return zh || en
}

function excerpt(text, max = EXCERPT_MAX) {
  const t = asText(text).replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/** 个人数据护栏（pipeline.py 的 unsupported 正则，原样搬过来） */
const PRIVATE_RE =
  /我的.*(学号是多少|成绩是多少|密码|护照号|保单号)|保险.*(赔|多少钱|多少元)|my (password|student id|policy number)/i

/**
 * 知识库命中：分数过线 + is_solid_hit 二次校验。
 * @returns {{entry:object, score:number}|null}
 */
export function findKbHit(question, entries) {
  const scored = search.searchKb(entries, question)
  const top = scored[0]
  if (!top || top.score < search.HIT_SCORE) return null
  if (!search.isSolidHit(question, top.entry)) return null
  return top
}

/**
 * 主入口。
 * @param {string} question
 * @param {string} lang zh | en
 * @returns {{ok:true, answer:{lang,text,source,refs,guard?,refusal?}, unresolved:boolean, guard?:object, topScore?:number}}
 */
export function answer(question, lang = 'zh', options = {}) {
  const q = asText(question).replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION)

  if (!q) {
    const L = normalizeLang(lang)
    return {
      ok: true,
      answer: { lang: L, text: NOTE.empty[L], source: 'none', refs: [], results: [] },
      unresolved: false
    }
  }

  // 浏览器语言只是默认值：问题本身没有中日韩字符 → 按英文作答
  const L = options.forceLang ? normalizeLang(lang) : detectQuestionLang(q, lang)

  // 个人数据：不检索、不回答，直接记一条未收录
  if (PRIVATE_RE.test(q)) {
    repo.addQaLog(q, L, 'none')
    repo.bumpUnresolved(q, L)
    return {
      ok: true,
      answer: { lang: L, text: NOTE.private[L], source: 'none', refs: [], results: [] },
      unresolved: true
    }
  }

  // ---- 1. 红线 ----
  const entries = repo.listKbAll()
  const solidKbHit = findKbHit(q, entries)
  const verdict = guard.check({ question: q, lang: L, hasVettedAnswer: Boolean(solidKbHit) })

  if (verdict.blocked) {
    repo.addQaLog(q, L, 'none')
    console.log(`[qa] 红线拦截 ${verdict.reason_code}：「${excerpt(q, 60)}」`)
    return {
      ok: true,
      answer: {
        lang: L,
        text: verdict.text,
        source: 'none',
        refs: [],
        results: [],
        guard: verdict.reason_code,
        refusal: verdict.refusal
      },
      // 红线问题不写 unresolved：它不是「知识库漏了」，是产品主动不回答
      unresolved: false,
      guard: verdict.refusal
    }
  }

  // ---- 2. 资料库统一模糊检索（手动条目 + 上传文档切块，同时返回复数个结果） ----
  const kbMatches = search.searchKbFuzzy(entries, q, { minScore: 4, limit: 8 })
  const chunkMatches = rag.retrieveFuzzy(q, { limit: 8 })

  const results = []
  for (const hit of kbMatches) {
    const entry = hit.entry
    const body = pick(entry, 'body', L)
    const title = pick(entry, 'title', L)
    const altTitle = L === 'en' ? asText(entry.title_zh) : asText(entry.title_en)
    const altBody = L === 'en' ? asText(entry.body_zh) : asText(entry.body_en)
    const url = safeSourceUrl(entry.source_url)
    const urlLabel = url ? asText(entry.source_label) || '学校官网' : null
    const images = Array.isArray(entry.images)
      ? entry.images.map((img) => ({
          id: asText(img.id),
          filename: asText(img.filename),
          url: asText(img.url),
          mime: asText(img.mime),
          bytes: Number(img.bytes) || 0
        }))
      : []

    results.push({
      id: entry.id,
      kind: 'entry',
      title,
      title_alt: altTitle && altTitle !== title ? altTitle : '',
      excerpt: excerpt(body || title),
      text: body || title,
      text_alt: altBody && altBody !== body ? altBody : '',
      url,
      url_label: urlLabel,
      doc_id: null,
      filename: null,
      images,
      score: hit.score + (solidKbHit && solidKbHit.entry.id === entry.id ? 20 : 0)
    })
  }

  for (const c of chunkMatches) {
    const hasFile = Boolean(c.storage_key)
    results.push({
      id: c.chunk_id,
      kind: 'doc',
      title: `${c.filename}${Number.isFinite(c.idx) ? ` #${Number(c.idx) + 1}` : ''}`,
      title_alt: '',
      excerpt: excerpt(c.text),
      text: asText(c.text).trim(),
      text_alt: '',
      url: hasFile ? `/api/qa/documents/${encodeURIComponent(c.doc_id)}/file` : null,
      url_label: hasFile ? '打开原文件' : null,
      doc_id: c.doc_id,
      filename: c.filename,
      images: [],
      score: c.score
    })
  }

  results.sort((a, b) => b.score - a.score || (a.kind === 'entry' ? -1 : 1))
  const topResults = results.slice(0, 10)

  if (topResults.length) {
    const top = topResults[0]
    const source = top.kind === 'entry' ? 'kb' : 'doc'
    repo.addQaLog(q, L, source)
    return {
      ok: true,
      answer: {
        lang: L,
        text: top.text,
        source,
        refs: topResults.slice(0, 5).map((r) => ({
          title: r.title,
          excerpt: r.excerpt,
          url: r.url,
          url_label: r.url_label
        })),
        results: topResults
      },
      unresolved: false,
      topScore: top.score
    }
  }

  // ---- 3. 未收录 ----
  repo.addQaLog(q, L, 'none')
  const row = repo.bumpUnresolved(q, L)
  return {
    ok: true,
    answer: { lang: L, text: NOTE.unknown[L], source: 'none', refs: [], results: [] },
    unresolved: true,
    unresolved_count: Number(row?.count || 1)
  }
}

export default answer

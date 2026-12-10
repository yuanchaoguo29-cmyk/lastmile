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
export function answer(question, lang = 'zh') {
  const L = normalizeLang(lang)
  const q = asText(question).replace(/\s+/g, ' ').trim().slice(0, MAX_QUESTION)

  if (!q) {
    return {
      ok: true,
      answer: { lang: L, text: NOTE.empty[L], source: 'none', refs: [] },
      unresolved: false
    }
  }

  // 个人数据：不检索、不回答，直接记一条未收录
  if (PRIVATE_RE.test(q)) {
    repo.addQaLog(q, L, 'none')
    repo.bumpUnresolved(q, L)
    return {
      ok: true,
      answer: { lang: L, text: NOTE.private[L], source: 'none', refs: [] },
      unresolved: true
    }
  }

  // ---- 1. 红线 ----
  const entries = repo.listKbAll()
  const kbHit = findKbHit(q, entries)
  const verdict = guard.check({ question: q, lang: L, hasVettedAnswer: Boolean(kbHit) })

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
        guard: verdict.reason_code,
        refusal: verdict.refusal
      },
      // 红线问题不写 unresolved：它不是「知识库漏了」，是产品主动不回答
      unresolved: false,
      guard: verdict.refusal
    }
  }

  // ---- 2. 知识库 ----
  if (kbHit) {
    const entry = kbHit.entry
    const body = pick(entry, 'body', L)
    const title = pick(entry, 'title', L)
    /* 官网原文：条目没配链接就是 null（前端只在有 url 时才渲染链接） */
    const url = safeSourceUrl(entry.source_url)
    const urlLabel = url ? asText(entry.source_label) || '学校官网' : null
    repo.addQaLog(q, L, 'kb')
    return {
      ok: true,
      answer: {
        lang: L,
        text: body || title,
        source: 'kb',
        refs: [{ title, excerpt: excerpt(body || title), url, url_label: urlLabel }]
      },
      unresolved: false,
      topScore: kbHit.score
    }
  }

  // ---- 3. 文档片段 ----
  const chunks = rag.retrieve(q, { limit: 3 })
  if (chunks.length) {
    const first = chunks[0]
    repo.addQaLog(q, L, 'doc')
    return {
      ok: true,
      answer: {
        lang: L,
        text: asText(first.text).trim(),
        source: 'doc',
        refs: chunks.map((c) => ({
          title: `${c.filename}${Number.isFinite(c.idx) ? ` #${Number(c.idx) + 1}` : ''}`,
          excerpt: excerpt(c.text),
          url: null,
          url_label: null
        }))
      },
      unresolved: false
    }
  }

  // ---- 4. 未收录 ----
  repo.addQaLog(q, L, 'none')
  const row = repo.bumpUnresolved(q, L)
  return {
    ok: true,
    answer: { lang: L, text: NOTE.unknown[L], source: 'none', refs: [] },
    unresolved: true,
    unresolved_count: Number(row?.count || 1)
  }
}

export default answer

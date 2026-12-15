/* 学生问答台（#/ask）—— 公开页面，不需要登录。
 *
 * 结构（自上而下）：
 *   1. 问答台（主角）：标题 → 输入框 + 发送 → 4 个示例 chips → 对话滚动区
 *   2. 入学待办（次要，可折叠）：3 / 8 进度 + 勾选框（POST /api/qa/tasks/progress）
 *   3. 底部一行「查看通知」→ #/s/<最近一份通知 id>，拿不到就整行不渲染
 *
 * 接口按 docs/merge-contract.md §3 直接 fetch（lib/api.js 冻结，不加 QA 方法）；
 * 学生身份 = localStorage 里的 lm.student_id（没有就生成 8 位串，不需要登录）。
 * 类名一律以 .lm-ask 开头，样式在 ../styles/student-ask.css。
 * 地图入口：本页没有任何地图入口（契约 §6）。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../styles/student-ask.css'

const SID_KEY = 'lm.student_id'
const NOTICE_KEY = 'lm.lastNotice'
const LANG_KEY = 'lm.lang'
const ASK_TIMEOUT_MS = 30000
const MAX_Q = 300
const NOTE_MS = 4000
/* 知识库卡片摘要：一行，最多 60 字（点开抽屉才看全文） */
const KB_SUMMARY_MAX = 60

/* 示例问题：点击直接发出去。英文刻意压短，390px 下两枚一行放得下。 */
const EXAMPLES = [
  { zh: '居留许可怎么延期？', en: 'Renew residence permit?' },
  { zh: '体检去哪里？', en: 'Where is the health check?' },
  { zh: '报到要带哪些材料？', en: 'What to bring?' },
  { zh: '校园卡丢了怎么办？', en: 'Lost campus card?' }
]

const SOURCES = {
  kb: { zh: '资料库 · 条目', en: 'Library · Entry', cls: 'kb' },
  doc: { zh: '资料库 · 文档', en: 'Library · File', cls: 'doc' },
  none: { zh: '未收录', en: 'Not covered', cls: 'none' }
}

function fmtBytesAsk(n) {
  const v = Number(n) || 0
  if (!v) return ''
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  return `${(v / 1024 / 1024).toFixed(1)} MB`
}

function ResultCard({ item, lang = 'zh' }) {
  const [expanded, setExpanded] = useState(false)
  const isEn = lang === 'en'
  /* 正文语言由 answer.lang 决定（服务端已按它挑好 text）；
     这里再做一层兜底，绝不写死中文正文。 */
  const body = String(
    (isEn ? item.text_en || item.text : item.text_zh || item.text) || ''
  ).trim()
  const isLong = body.length > 260
  const shown = isLong && !expanded ? `${body.slice(0, 260)}…` : body
  const isDoc = item.kind === 'doc'
  const imgs = Array.isArray(item.images) ? item.images.filter((x) => x && x.url) : []

  return (
    <li className="lm-ask__resitem">
      <div className="lm-ask__reshead">
        <span className={`lm-ask__restag ${isDoc ? 'is-doc' : 'is-entry'}`}>
          {isDoc ? '原文件片段 / File' : '资料条目 / Entry'}
        </span>
        {item.title ? <span className="lm-ask__restitle">{item.title}</span> : null}
      </div>
      {item.title_alt ? <p className="lm-ask__resalt">{item.title_alt}</p> : null}
      {shown ? <p className="lm-ask__restext">{shown}</p> : null}
      {isLong ? (
        <button
          type="button"
          className="lm-ask__more"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded ? '收起 / Less' : '展开全文 / Read more'}
        </button>
      ) : null}
      {imgs.length ? (
        <div className="lm-ask__resimgs">
          {imgs.map((img, idx) => (
            <a
              key={img.id || `${img.url}-${idx}`}
              className="lm-ask__resimg"
              href={img.url}
              target="_blank"
              rel="noopener noreferrer"
              title={img.filename || '图片'}
            >
              <img src={img.url} alt={img.filename || 'Illustration'} />
            </a>
          ))}
        </div>
      ) : null}
      {item.url ? (
        <div className="lm-ask__reslinks">
          <a
            className="lm-ask__ref-link"
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            {isDoc ? '打开原文件 / Open file' : '查看官网原文 / Official link'}
            <span className="lm-ask__ref-link-arrow" aria-hidden="true">
              ↗
            </span>
          </a>
          {isDoc ? (
            <a
              className="lm-ask__ref-link is-dl"
              href={`${item.url}${item.url.includes('?') ? '&' : '?'}download=1`}
            >
              下载 / Save
            </a>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

const ERRORS = {
  net: { zh: '网络断了，问题没发出去', en: 'Network error — question not sent' },
  timeout: { zh: '等太久了，还没查到答案', en: 'Timed out — no answer yet' },
  http: { zh: '服务暂时不可用', en: 'Service unavailable' },
  bad: { zh: '服务返回了看不懂的内容', en: 'Unexpected response' }
}

/* ---------- 本机身份 / 语言 / 通知 ---------- */

function savedLang() {
  try {
    const s = String(localStorage.getItem(LANG_KEY) || '').toLowerCase()
    return s === 'zh' || s === 'en' ? s : ''
  } catch {
    return ''
  }
}

function pickLang() {
  try {
    const saved = String(localStorage.getItem(LANG_KEY) || '').toLowerCase()
    if (saved === 'zh' || saved === 'en') return saved
  } catch {
    /* 隐私模式下 localStorage 会抛，忽略 */
  }
  const nav = typeof navigator !== 'undefined' ? String(navigator.language || '') : ''
  if (/^zh/i.test(nav)) return 'zh'
  return nav ? 'en' : 'zh'
}

/* 8 位随机串：只是本机的匿名学生令牌，不是学号。
   故意不生成 8 位纯数字——StudentApp 用 /^\d{8}$/ 判断「这已经是学号了」，
   纯数字会让它把随机串当成真学号去认领回执。 */
const ID_ALPHABET = '23456789abcdefghjkmnpqrstuvwxyz'
let sidCache = ''

function makeSid() {
  const bytes = new Uint8Array(8)
  let ok = false
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(bytes)
      ok = true
    }
  } catch {
    ok = false
  }
  if (!ok) for (let i = 0; i < 8; i += 1) bytes[i] = Math.floor(Math.random() * 256)
  let out = ''
  for (let i = 0; i < 8; i += 1) out += ID_ALPHABET[bytes[i] % ID_ALPHABET.length]
  return out
}

/* 已有 lm.student_id 就沿用（例如扫码带进来的真学号），没有才生成并落盘。
   模块级缓存保证隐私模式（写不进去）下本次会话也稳定。 */
function ensureSid() {
  if (sidCache) return sidCache
  let saved = ''
  try {
    saved = String(localStorage.getItem(SID_KEY) || '').trim()
  } catch {
    saved = ''
  }
  if (saved) {
    sidCache = saved
    return sidCache
  }
  sidCache = makeSid()
  try {
    localStorage.setItem(SID_KEY, sidCache)
  } catch {
    /* 写不进去就只活这一次 */
  }
  return sidCache
}

/* main.jsx 在学生看过卡片后写 lm.lastNotice；没有就隐藏底部链接 */
function latestNoticeId() {
  try {
    const v = String(localStorage.getItem(NOTICE_KEY) || '').trim()
    return /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : ''
  } catch {
    return ''
  }
}

/* ---------- 请求 ---------- */

function makeError(kind, detail) {
  const e = new Error(String(kind || 'http'))
  e.kind = kind
  e.detail = detail || ''
  return e
}

function kindOf(e) {
  const k = e && e.kind
  return k && ERRORS[k] ? k : 'http'
}

async function requestJSON(path, { method = 'GET', body, timeout = 0 } = {}) {
  const canAbort = typeof AbortController === 'function'
  const ctrl = canAbort ? new AbortController() : null
  const timer = timeout && ctrl ? setTimeout(() => ctrl.abort(), timeout) : null
  let res
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined
    })
  } catch (e) {
    if (timer) clearTimeout(timer)
    throw makeError(e && e.name === 'AbortError' ? 'timeout' : 'net')
  }
  if (timer) clearTimeout(timer)

  let raw = ''
  try {
    raw = await res.text()
  } catch {
    throw makeError('net')
  }
  let data = {}
  if (raw) {
    try {
      data = JSON.parse(raw)
    } catch {
      throw makeError('bad')
    }
  }
  if (!res.ok) {
    const err = makeError('http', data && data.error && data.error.message ? data.error.message : '')
    err.status = res.status
    throw err
  }
  return data
}

/* ---------- 数据整形 ---------- */

function normalizeTasks(data) {
  const list = data && Array.isArray(data.tasks) ? data.tasks : []
  const out = []
  for (const t of list) {
    if (!t || t.id === undefined || t.id === null) continue
    const id = String(t.id)
    if (!id) continue
    out.push({
      id,
      title_zh: String(t.title_zh || '').trim(),
      title_en: String(t.title_en || '').trim(),
      due_at: String(t.due_at || '').trim()
    })
  }
  return out
}

/* due_at 可能是 '2026-12-31' 也可能是完整 ISO：日期部分按本地日历取，
   避免 UTC 零点在东八区以外被算成前一天。 */
function fmtDue(iso, lang) {
  const s = String(iso || '').trim()
  if (!s) return ''
  let d = null
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  if (m) d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  else d = new Date(s)
  if (!d || Number.isNaN(d.getTime())) return ''
  try {
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-CN', {
      month: 'short',
      day: 'numeric'
    }).format(d)
  } catch {
    return s.slice(0, 10)
  }
}

/* 知识库条目的当前语言：有就用自己的，没有就回退另一种（和 pipeline 一致） */
function pickZhEn(zh, en, lang) {
  const z = String(zh || '').trim()
  const e = String(en || '').trim()
  return lang === 'en' ? e || z : z || e
}

/* 卡片摘要：压掉换行，最多 max 字，超了加省略号（CSS 再做单行省略） */
function oneLine(text, max = KB_SUMMARY_MAX) {
  const t = String(text || '').replace(/\s+/g, ' ').trim()
  if (!t) return ''
  return t.length > max ? `${t.slice(0, max)}…` : t
}

/* 外链只认 http(s)，和 pipeline 的 safeSourceUrl 同一条红线 */
function safeHttpUrl(value) {
  const s = String(value || '').trim()
  return /^https?:\/\//i.test(s) ? s : ''
}

/* 未收录时给一句「换个问法」的建议：拿示例问题里下一条，别跟刚才那条重复 */
function suggestFor(question) {
  const q = String(question || '')
  const hit = EXAMPLES.findIndex((ex) => ex.zh === q || ex.en === q)
  return EXAMPLES[hit >= 0 ? (hit + 1) % EXAMPLES.length : 0]
}

/* ---------- 小零件 ---------- */

function IconSend({ size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 12h15" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  )
}

function IconCheck({ size = 15 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 12.5l5 5L20 6.5" />
    </svg>
  )
}

function IconChevron({ size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      className="lm-ask__chev"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

/* 空态里的小气泡：只是装饰，语义都在文字上 */
function IconBubble({ size = 22 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 11.6c0 4.6-4 8.3-9 8.3a10 10 0 0 1-3.6-.7L3.2 21l1.8-4.5A8 8 0 0 1 3 11.6C3 7 7 3.3 12 3.3s9 3.7 9 8.3z" />
      <path d="M9.7 9.1a2.4 2.4 0 1 1 3.5 2.2c-.8.4-1.2 1-1.2 1.9v.3" />
      <path d="M12 16.7h.01" />
    </svg>
  )
}

/* 抽屉右上角的关闭：44×44 命中区，图标视觉 18 */
function IconClose({ size = 18 }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </svg>
  )
}

/* ---------- 页面 ---------- */

export default function StudentAsk() {
  const [lang, setLang] = useState(() => pickLang())
  /* 手动切过语言后，答案语言以开关为准（不再按提问语言自动判定） */
  const [langLocked, setLangLocked] = useState(() => Boolean(savedLang()))
  const changeLang = useCallback((next) => {
    const l = next === 'en' ? 'en' : 'zh'
    try {
      localStorage.setItem(LANG_KEY, l)
    } catch {
      /* 隐私模式写不进去就只在本页生效 */
    }
    setLang(l)
    setLangLocked(true)
  }, [])
  const [sid] = useState(() => ensureSid())
  const [noticeId, setNoticeId] = useState(() => latestNoticeId())
  /* 公开接口优先；本地缓存只是兜底，保证第一次进站的学生也能看到「查看通知」 */
  useEffect(() => {
    let alive = true
    ;(async () => {
      try {
        const r = await fetch('/api/public/latest-notice', { headers: { Accept: 'application/json' } })
        if (!r.ok) return
        const j = await r.json()
        const id = String((j && j.notice && j.notice.id) || '')
        if (alive && /^[A-Za-z0-9_-]{1,64}$/.test(id)) setNoticeId(id)
      } catch {
        /* 拿不到就沿用本地缓存 */
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const [draft, setDraft] = useState('')
  const [turns, setTurns] = useState([])
  const [busy, setBusy] = useState(false)

  const [tasks, setTasks] = useState([])
  const [taskState, setTaskState] = useState('loading') // loading | ready | error
  const [taskError, setTaskError] = useState('net')
  const [done, setDone] = useState(() => new Set())
  const [pending, setPending] = useState(() => new Set())
  const [progressOk, setProgressOk] = useState(true)
  const [note, setNote] = useState('') // '' | 'sync' | 'save'
  const [open, setOpen] = useState(true)
  const [tasksVisible, setTasksVisible] = useState(true)

  /* 辅导员可在问答台关闭学生端的「入学待办」 */
  useEffect(() => {
    let alive = true
    fetch('/api/qa/tasks', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (alive && d && typeof d.visible === 'boolean') setTasksVisible(d.visible)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  const [docs, setDocs] = useState([])
  const [docsState, setDocsState] = useState('loading') // loading | ready | error
  const [docsOpen, setDocsOpen] = useState(true)

  /* 可浏览的知识库：条目列表 + 点开后的底部抽屉 */
  const [kbEntries, setKbEntries] = useState([])
  const [kbState, setKbState] = useState('loading') // loading | ready | error
  const [kbOpen, setKbOpen] = useState(true)
  const [kbPicked, setKbPicked] = useState(null)

  const inputRef = useRef(null)
  const threadRef = useRef(null)
  const kbCloseRef = useRef(null)
  const atBottomRef = useRef(true)
  const composingRef = useRef(false)
  const busyRef = useRef(false)
  const mountedRef = useRef(true)
  const seqRef = useRef(0)
  const noteTimerRef = useRef(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (noteTimerRef.current) clearTimeout(noteTimerRef.current)
    }
  }, [])

  const flashNote = useCallback((key) => {
    setNote(key)
    if (noteTimerRef.current) clearTimeout(noteTimerRef.current)
    noteTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setNote('')
    }, NOTE_MS)
  }, [])

  /* ---------- 对话 ---------- */

  const patchTurn = useCallback((id, patch) => {
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...patch } : t)))
  }, [])

  const ask = useCallback(
    async (raw, turnId) => {
      const question = String(raw || '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_Q)
      if (!question || busyRef.current) return

      const seq = (seqRef.current += 1)
      const id = turnId || 'b' + seq
      busyRef.current = true
      setBusy(true)
      atBottomRef.current = true

      if (turnId) {
        patchTurn(turnId, {
          status: 'pending',
          text: '',
          source: '',
          refs: [],
          unresolved: false,
          error: '',
          suggestion: ''
        })
      } else {
        setTurns((prev) =>
          prev.concat([
            { id: 'u' + seq, role: 'me', text: question },
            {
              id,
              role: 'bot',
              question,
              status: 'pending',
              text: '',
              source: '',
              refs: [],
              unresolved: false,
              error: '',
              suggestion: ''
            }
          ])
        )
      }

      try {
        const data = await requestJSON('/api/qa/ask', {
          method: 'POST',
          body: { question, lang, force_lang: langLocked },
          timeout: ASK_TIMEOUT_MS
        })
        if (!mountedRef.current) return

        const answer = data && data.answer && typeof data.answer === 'object' ? data.answer : {}
        const text = String(answer.text || '').trim()
        /* 作答语言由服务端按「提问语言」判定；卡片正文按它渲染 */
        const answerLang = String(answer.lang || '').toLowerCase() === 'en' ? 'en' : 'zh'
        let source =
          answer.source === 'kb' || answer.source === 'doc' || answer.source === 'none'
            ? answer.source
            : ''
        if (!source) source = text ? 'kb' : 'none'
        if (!text && source !== 'none') source = 'none'

        const refs = (Array.isArray(answer.refs) ? answer.refs : [])
          .filter((r) => r && (r.title || r.excerpt))
          .slice(0, 5)
          .map((r) => ({
            title: String(r.title || ''),
            excerpt: String(r.excerpt || ''),
            /* 官网原文：只认 http(s) 或站内原文件 /api/qa/documents/... */
            url:
              /^https?:\/\//i.test(String(r.url || '')) || String(r.url || '').startsWith('/api/')
                ? String(r.url)
                : '',
            url_label: String(r.url_label || '').trim()
          }))

        const results = (Array.isArray(answer.results) ? answer.results : [])
          .filter((r) => r && (r.title || r.text))
          .map((r) => ({
            id: String(r.id || ''),
            kind: r.kind === 'doc' ? 'doc' : 'entry',
            title: String(r.title || ''),
            title_alt: String(r.title_alt || ''),
            text: String(r.text || ''),
            url:
              /^https?:\/\//i.test(String(r.url || '')) || String(r.url || '').startsWith('/api/')
                ? String(r.url)
                : '',
            url_label: String(r.url_label || '').trim(),
            images: Array.isArray(r.images) ? r.images : []
          }))

        const unresolved = Boolean(data && data.unresolved) || source === 'none'
        patchTurn(id, {
          status: 'done',
          lang: answerLang,
          text,
          source,
          refs,
          results,
          unresolved,
          error: '',
          suggestion: unresolved ? suggestFor(question) : ''
        })
      } catch (e) {
        if (!mountedRef.current) return
        patchTurn(id, { status: 'error', error: kindOf(e), text: '', source: '', refs: [] })
      } finally {
        if (mountedRef.current) setBusy(false)
        busyRef.current = false
      }
    },
    [lang, patchTurn]
  )

  const onSubmit = useCallback(
    (e) => {
      e.preventDefault()
      if (composingRef.current) return
      const q = draft
      if (!q.trim() || busyRef.current) return
      setDraft('')
      ask(q)
      inputRef.current?.focus()
    },
    [ask, draft]
  )

  /* 「换个问法」：只把建议填进输入框，不自动发出去，学生还能改 */
  const useSuggestion = useCallback((ex) => {
    const text = lang === 'en' ? ex.en : ex.zh
    setDraft(text)
    const el = inputRef.current
    if (el) {
      el.focus()
      try {
        el.setSelectionRange(text.length, text.length)
      } catch {
        /* 个别浏览器 input 类型不支持，忽略 */
      }
    }
  }, [lang])

  /* 新消息来了才贴底；学生往上翻着看时不打断 */
  useEffect(() => {
    const el = threadRef.current
    if (!el) return
    if (!atBottomRef.current) return
    el.scrollTop = el.scrollHeight
  }, [turns, busy])

  const onThreadScroll = useCallback(() => {
    const el = threadRef.current
    if (!el) return
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 96
  }, [])

  /* ---------- 入学待办 ---------- */

  const loadTasks = useCallback(async () => {
    setTaskState('loading')
    setNote('')
    const [tRes, pRes] = await Promise.allSettled([
      requestJSON('/api/qa/tasks'),
      requestJSON('/api/qa/tasks/progress?student_id=' + encodeURIComponent(sid))
    ])
    if (!mountedRef.current) return

    if (tRes.status !== 'fulfilled') {
      setTaskError(kindOf(tRes.reason))
      setTaskState('error')
      return
    }
    const list = normalizeTasks(tRes.value)
    setTasks(list)
    setTaskState('ready')

    if (pRes.status === 'fulfilled') {
      const ids = pRes.value && Array.isArray(pRes.value.done) ? pRes.value.done : []
      setDone(new Set(ids.map(String)))
      setProgressOk(true)
    } else if (list.length) {
      /* 待办拿到了但进度没同步上：照常可勾，只是先按「全未完成」显示，
         计数改成「— / 8」——别假装学生一条都没做 */
      setProgressOk(false)
      flashNote('sync')
    }
  }, [sid, flashNote])

  const loadDocs = useCallback(async () => {
    setDocsState('loading')
    try {
      const data = await requestJSON('/api/qa/public/documents')
      if (!mountedRef.current) return
      const list = data && Array.isArray(data.documents) ? data.documents : []
      setDocs(list.filter((d) => d && d.id && d.filename))
      setDocsState('ready')
    } catch {
      if (!mountedRef.current) return
      setDocsState('error')
    }
  }, [])

  /* 知识库：公开接口，不用登录；只取契约给的 8 个字段 */
  const loadLibrary = useCallback(async () => {
    setKbState('loading')
    try {
      const data = await requestJSON('/api/qa/public/library')
      if (!mountedRef.current) return
      const list = data && Array.isArray(data.entries) ? data.entries : []
      setKbEntries(
        list
          .filter((e) => e && e.id && (String(e.title_zh || '').trim() || String(e.title_en || '').trim()))
          .map((e) => ({
            id: String(e.id),
            title_zh: String(e.title_zh || '').trim(),
            title_en: String(e.title_en || '').trim(),
            body_zh: String(e.body_zh || ''),
            body_en: String(e.body_en || ''),
            source_url: safeHttpUrl(e.source_url),
            source_label: String(e.source_label || '').trim(),
            updated_at: String(e.updated_at || '').trim()
          }))
      )
      setKbState('ready')
    } catch {
      if (!mountedRef.current) return
      setKbState('error')
    }
  }, [])

  const closeKb = useCallback(() => setKbPicked(null), [])

  useEffect(() => {
    loadTasks()
    loadDocs()
    loadLibrary()
  }, [loadTasks, loadDocs, loadLibrary])

  /* 抽屉打开时：Esc 关闭 + 锁住页面滚动 + 焦点落在关闭按钮上 */
  useEffect(() => {
    if (!kbPicked) return undefined
    const onKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'Esc') setKbPicked(null)
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeyDown)
    if (kbCloseRef.current) kbCloseRef.current.focus()
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = prevOverflow
    }
  }, [kbPicked])

  const toggleTask = useCallback(
    async (taskId) => {
      if (!taskId || pending.has(taskId)) return
      const before = done.has(taskId)
      const next = new Set(done)
      if (before) next.delete(taskId)
      else next.add(taskId)
      setDone(next)
      setPending((prev) => {
        const s = new Set(prev)
        s.add(taskId)
        return s
      })
      try {
        await requestJSON('/api/qa/tasks/progress', {
          method: 'POST',
          body: { student_id: sid, task_id: taskId, done: !before }
        })
      } catch {
        if (!mountedRef.current) return
        setDone((prev) => {
          const s = new Set(prev)
          if (before) s.add(taskId)
          else s.delete(taskId)
          return s
        })
        flashNote('save')
      } finally {
        if (mountedRef.current) {
          setPending((prev) => {
            const s = new Set(prev)
            s.delete(taskId)
            return s
          })
        }
      }
    },
    [done, pending, sid, flashNote]
  )

  const total = tasks.length
  const doneCount = useMemo(
    () => tasks.reduce((n, t) => n + (done.has(t.id) ? 1 : 0), 0),
    [tasks, done]
  )
  const pct = total ? Math.round((doneCount / total) * 100) : 0

  /* 计数只有「待办和进度都拿到了」才敢报 3 / 8；否则如实说「未知」 */
  const countKnown = taskState === 'ready' && total > 0 && progressOk
  const countText =
    taskState === 'loading'
      ? '…'
      : countKnown
        ? doneCount + ' / ' + total
        : total
          ? '— / ' + total
          : '—'

  /* 抽屉内容：当前语言优先，另一种语言只当小字副标题 */
  const kbPickedTitle = kbPicked ? pickZhEn(kbPicked.title_zh, kbPicked.title_en, lang) : ''
  const kbPickedAlt = kbPicked ? (lang === 'en' ? kbPicked.title_zh : kbPicked.title_en) : ''
  const kbPickedBody = kbPicked ? pickZhEn(kbPicked.body_zh, kbPicked.body_en, lang) : ''
  const kbPickedWhen = kbPicked ? fmtDue(kbPicked.updated_at, lang) : ''

  /* ---------- 渲染 ---------- */

  return (
    <div className="lm-root lm-ask">
      <main className="lm-ask__page">
        <header className="lm-ask__hero">
          <p className="lm-ask__eyebrow">LastMile × Swufe30</p>
          <h1 className="lm-ask__title">{lang === 'en' ? 'Ask anything' : '有问必答'}</h1>
          <p className="lm-ask__subtitle">{lang === 'en' ? 'Campus life, answered' : '校园生活，有问题就来问'}</p>
          <div className="lm-ask__langsw" role="group" aria-label={lang === 'en' ? 'Language' : '界面语言'}>
            <button type="button" className={`lm-ask__langbtn${lang === 'zh' ? ' is-on' : ''}`} aria-pressed={lang === 'zh'} onClick={() => changeLang('zh')}>中文</button>
            <button type="button" className={`lm-ask__langbtn${lang === 'en' ? ' is-on' : ''}`} aria-pressed={lang === 'en'} onClick={() => changeLang('en')}>EN</button>
          </div>
</header>

        {/* ---------- 1. 问答台 ---------- */}
        <section className="lm-ask__desk" aria-label="问答台 / Ask desk">
          <form className="lm-ask__composer" onSubmit={onSubmit} aria-busy={busy ? 'true' : undefined}>
            <label className="lm-ask__sr" htmlFor="lm-ask-q">
              输入你的问题 / Type your question
            </label>
            <input
              id="lm-ask-q"
              ref={inputRef}
              className="lm-ask__input"
              type="text"
              value={draft}
              maxLength={MAX_Q}
              autoComplete="off"
              enterKeyHint="send"
              placeholder="问点什么都行 / Ask me"
              onChange={(e) => setDraft(e.target.value)}
              onCompositionStart={() => {
                composingRef.current = true
              }}
              onCompositionEnd={() => {
                composingRef.current = false
              }}
            />
            <button className="lm-ask__send" type="submit" disabled={!draft.trim() || busy}>
              <IconSend />
              <span className="lm-ask__send-zh">发送</span>
              <span className="lm-ask__send-en">Send</span>
            </button>
          </form>

          <div className="lm-ask__chips" role="group" aria-label="示例问题 / Example questions">
            {EXAMPLES.map((ex) => (
              <button
                key={ex.zh}
                type="button"
                className="lm-ask__chip"
                disabled={busy}
                onClick={() => ask(lang === 'en' ? ex.en : ex.zh)}
                aria-label={ex.zh + ' / ' + ex.en}
              >
                <span className="lm-ask__chip-zh">{lang === 'en' ? ex.en : ex.zh}</span>
                <span className="lm-ask__chip-en">{lang === 'en' ? ex.zh : ex.en}</span>
              </button>
            ))}
          </div>

          <div
            className="lm-ask__thread"
            ref={threadRef}
            onScroll={onThreadScroll}
            role="log"
            aria-live="polite"
            aria-label="对话 / Conversation"
          >
            {turns.length === 0 ? (
              <div className="lm-ask__empty">
                <span className="lm-ask__empty-mark" aria-hidden="true">
                  <IconBubble />
                </span>
                <p className="lm-ask__empty-title">问点什么吧</p>
                <p className="lm-ask__empty-en">Ask away — or tap an example above.</p>
                
              </div>
            ) : null}

            {turns.map((turn) =>
              turn.role === 'me' ? (
                <div className="lm-ask__row lm-ask__row--me" key={turn.id}>
                  <p className="lm-ask__bubble">{turn.text}</p>
                </div>
              ) : (
                <div className="lm-ask__row lm-ask__row--bot" key={turn.id}>
                  <article
                    className={
                      'lm-ask__card' +
                      (turn.status === 'error' ? ' lm-ask__card--error' : '') +
                      (turn.status === 'done' && turn.source === 'none' ? ' lm-ask__card--miss' : '')
                    }
                    aria-busy={turn.status === 'pending' ? 'true' : undefined}
                  >
                    {turn.status === 'pending' ? (
                      <p className="lm-ask__typing">
                        <span className="lm-ask__dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span className="lm-ask__typing-zh">正在查答案…</span>
                        <span className="lm-ask__typing-en">Searching</span>
                      </p>
                    ) : null}

                    {turn.status === 'error' ? (
                      <>
                        <p className="lm-ask__err-zh">{ERRORS[turn.error || 'http'].zh}</p>
                        <p className="lm-ask__err-en">{ERRORS[turn.error || 'http'].en}</p>
                        <button
                          type="button"
                          className="lm-ask__retry"
                          onClick={() => ask(turn.question, turn.id)}
                          disabled={busy}
                        >
                          重试<span className="lm-ask__retry-en">Retry</span>
                        </button>
                      </>
                    ) : null}

                    {turn.status === 'done' ? (
                      <>
                        <div className="lm-ask__card-top">
                          <span
                            className={
                              'lm-ask__badge lm-ask__badge--' +
                              (SOURCES[turn.source] || SOURCES.none).cls
                            }
                          >
                            <i className="lm-ask__dot" aria-hidden="true" />
                            {(SOURCES[turn.source] || SOURCES.none).zh}
                            <span className="lm-ask__badge-en">
                              {(SOURCES[turn.source] || SOURCES.none).en}
                            </span>
                          </span>
                          {turn.results && turn.results.length > 1 ? (
                            <span className="lm-ask__matchcount">
                              共 {turn.results.length} 条结果 · {turn.results.length} matches
                            </span>
                          ) : null}
                        </div>

                        {turn.results && turn.results.length ? (
                          <ul className="lm-ask__results" aria-label="检索结果 / Results">
                            {turn.results.map((item, idx) => (
                              <ResultCard key={item.id || String(idx)} item={item} lang={turn.lang || 'zh'} />
                            ))}
                          </ul>
                        ) : (
                          <>
                            {turn.text ? <p className="lm-ask__answer">{turn.text}</p> : null}

                            {turn.refs && turn.refs.length ? (
                              <ul className="lm-ask__refs" aria-label="依据 / Sources">
                                {turn.refs.map((ref, i) => (
                                  <li className="lm-ask__ref" key={String(i)}>
                                    {ref.title ? <span className="lm-ask__ref-title">{ref.title}</span> : null}
                                    {ref.excerpt ? (
                                      <span className="lm-ask__ref-text">{ref.excerpt}</span>
                                    ) : null}
                                    {ref.url ? (
                                      <a
                                        className="lm-ask__ref-link"
                                        href={ref.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={ref.url_label || '学校官网'}
                                      >
                                        查看官网原文
                                        <span className="lm-ask__ref-link-arrow" aria-hidden="true">
                                          ↗
                                        </span>
                                      </a>
                                    ) : null}
                                  </li>
                                ))}
                              </ul>
                            ) : null}
                          </>
                        )}

                        {turn.unresolved ? (
                          <div className="lm-ask__miss">
                            <p className="lm-ask__miss-zh">这个问题还没被收录，已反馈给老师。</p>
                            <p className="lm-ask__miss-en">
                              Not covered yet — sent to your counselor.
                            </p>
                            <button
                              type="button"
                              className="lm-ask__again"
                              onClick={() => useSuggestion(turn.suggestion || EXAMPLES[0])}
                            >
                              换个问法<span className="lm-ask__again-en">Rephrase</span>
                            </button>
                            <p className="lm-ask__again-hint">
                              「{lang === 'en' ? (turn.suggestion || EXAMPLES[0]).en : (turn.suggestion || EXAMPLES[0]).zh}」
                            </p>
                          </div>
                        ) : null}
                      </>
                    ) : null}
                  </article>
                </div>
              )
            )}
          </div>
        </section>

        {/* ---------- 2. 知识库（可浏览；点卡片看全文） ---------- */}
        <section className={'lm-ask__kb' + (kbOpen ? ' is-open' : '')} aria-label="知识库 / Knowledge base">
          <h2 className="lm-ask__sr">知识库 / Knowledge base</h2>
          <button
            type="button"
            className="lm-ask__kb-head"
            aria-expanded={kbOpen}
            onClick={() => setKbOpen((v) => !v)}
          >
            <span className="lm-ask__kb-titles">
              <span className="lm-ask__kb-zh">{lang === 'en' ? 'Knowledge base' : '知识库'}</span>
              <span className="lm-ask__kb-en">{lang === 'en' ? '知识库' : 'Knowledge base'}</span>
            </span>
            <span className="lm-ask__count">
              {kbState === 'loading' ? '…' : kbEntries.length ? `${kbEntries.length} 条` : '0'}
            </span>
            <IconChevron />
          </button>

          {kbOpen ? (
            <div className="lm-ask__kb-body">
              {kbState === 'loading' ? (
                <div className="lm-ask__sk" aria-hidden="true">
                  <span className="lm-ask__sk-row" />
                  <span className="lm-ask__sk-row" />
                  <span className="lm-ask__sk-row" />
                </div>
              ) : null}

              {kbState === 'error' ? (
                <div className="lm-ask__tasks-state">
                  <p className="lm-ask__tasks-err">知识库没加载出来。</p>
                  <p className="lm-ask__tasks-err-en">Could not load the library.</p>
                  <button type="button" className="lm-ask__retry" onClick={loadLibrary}>
                    重试<span className="lm-ask__retry-en">Retry</span>
                  </button>
                </div>
              ) : null}

              {kbState === 'ready' && !kbEntries.length ? (
                <p className="lm-ask__tasks-empty">
                  老师还没补充知识库条目。
                  <span className="lm-ask__tasks-empty-en">No entries yet.</span>
                </p>
              ) : null}

              {kbState === 'ready' && kbEntries.length ? (
                <ul className="lm-ask__kblist" aria-label="知识库条目 / Library entries">
                  {kbEntries.map((entry) => {
                    const title = pickZhEn(entry.title_zh, entry.title_en, lang)
                    const summary = oneLine(pickZhEn(entry.body_zh, entry.body_en, lang))
                    return (
                      <li className="lm-ask__kbitem" key={entry.id}>
                        <button
                          type="button"
                          className="lm-ask__kbc"
                          onClick={() => setKbPicked(entry)}
                          aria-haspopup="dialog"
                          aria-label={title + (summary ? '：' + summary : '')}
                        >
                          <span className="lm-ask__kbtitle">{title}</span>
                          {summary ? <span className="lm-ask__kbsum">{summary}</span> : null}
                        </button>
                      </li>
                    )
                  })}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* ---------- 3. 资料库原文件（全部公开文件） ---------- */}
        <section className={'lm-ask__tasks lm-ask__docs' + (docsOpen ? ' is-open' : '')}>
          <h2 className="lm-ask__sr">资料原文件 / Library files</h2>
          <button
            type="button"
            className="lm-ask__tasks-head"
            aria-expanded={docsOpen}
            onClick={() => setDocsOpen((v) => !v)}
          >
            <span className="lm-ask__tasks-titles">
              <span className="lm-ask__tasks-zh">{lang === 'en' ? 'Uploaded library files' : '资料原文件'}</span>
              <span className="lm-ask__tasks-en">{lang === 'en' ? '资料原文件' : 'Uploaded library files'}</span>
            </span>
            <span className="lm-ask__count">
              {docsState === 'loading' ? '…' : docs.length ? `${docs.length} 份` : '0'}
            </span>
            <IconChevron />
          </button>

          {docsOpen ? (
            <div className="lm-ask__tasks-body">
              {docsState === 'loading' ? (
                <div className="lm-ask__sk" aria-hidden="true">
                  <span className="lm-ask__sk-row" />
                </div>
              ) : docsState === 'error' ? (
                <div className="lm-ask__tasks-state">
                  <p className="lm-ask__tasks-err">资料列表没加载出来。</p>
                  <button type="button" className="lm-ask__retry" onClick={loadDocs}>
                    重试<span className="lm-ask__retry-en">Retry</span>
                  </button>
                </div>
              ) : !docs.length ? (
                <p className="lm-ask__tasks-empty">
                  老师还没上传原文件。<span className="lm-ask__tasks-empty-en">No files uploaded yet.</span>
                </p>
              ) : (
                <ul className="lm-ask__doclist">
                  {docs.map((d) => (
                    <li className="lm-ask__docrow" key={d.id}>
                      <div className="lm-ask__docmain">
                        {d.url ? (
                          <a
                            className="lm-ask__docname"
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {d.filename}
                          </a>
                        ) : (
                          <span className="lm-ask__docname">{d.filename}</span>
                        )}
                        <span className="lm-ask__docmeta">{fmtBytesAsk(d.bytes)}</span>
                      </div>
                      {d.url ? (
                        <div className="lm-ask__docacts">
                          <a
                            className="lm-ask__docbtn"
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            打开 / Open
                          </a>
                          <a className="lm-ask__docbtn is-dl" href={`${d.url}?download=1`}>
                            下载 / Save
                          </a>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>

        {/* ---------- 4. 入学待办 ---------- */}
        <section className={'lm-ask__tasks' + (open ? ' is-open' : '') + (tasksVisible ? ' is-lead' : ' is-hidden')}>
          <h2 className="lm-ask__sr">入学待办 / Onboarding checklist</h2>
          <button
            type="button"
            className="lm-ask__tasks-head"
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            <span className="lm-ask__tasks-titles">
              <span className="lm-ask__tasks-zh">{lang === 'en' ? 'Onboarding checklist' : '入学待办'}</span>
              <span className="lm-ask__tasks-en">{lang === 'en' ? '入学待办' : 'Onboarding checklist'}</span>
            </span>
            <span className="lm-ask__count" aria-label={countKnown ? '已完成 ' + doneCount + ' / ' + total : '进度未知'}>
              {countText}
            </span>
            <IconChevron />
          </button>

          {countKnown ? (
            <div className="lm-ask__bar" aria-hidden="true">
              <span className="lm-ask__bar-fill" style={{ width: pct + '%' }} />
            </div>
          ) : null}

          {open ? (
            <div className="lm-ask__tasks-body">
              {taskState === 'loading' ? (
                <div className="lm-ask__sk" aria-hidden="true">
                  <span className="lm-ask__sk-row" />
                  <span className="lm-ask__sk-row" />
                  <span className="lm-ask__sk-row" />
                </div>
              ) : null}

              {taskState === 'error' ? (
                <div className="lm-ask__tasks-state">
                  <p className="lm-ask__tasks-err">{ERRORS[taskError].zh}，待办没加载出来。</p>
                  <p className="lm-ask__tasks-err-en">{ERRORS[taskError].en}</p>
                  <button type="button" className="lm-ask__retry" onClick={loadTasks}>
                    重试<span className="lm-ask__retry-en">Retry</span>
                  </button>
                </div>
              ) : null}

              {taskState === 'ready' && !total ? (
                <p className="lm-ask__tasks-empty">
                  老师还没发布待办。<span className="lm-ask__tasks-empty-en">Nothing here yet.</span>
                </p>
              ) : null}

              {taskState === 'ready' && total ? (
                <ul className="lm-ask__list">
                  {tasks.map((t) => {
                    const isDone = done.has(t.id)
                    const isPending = pending.has(t.id)
                    const zh = t.title_zh || t.title_en
                    const en = t.title_zh ? t.title_en : ''
                    const mainTitle = pickZhEn(t.title_zh, t.title_en, lang)
                    const altTitle = lang === 'en' ? zh : en
                    const dueZh = fmtDue(t.due_at, 'zh')
                    const dueEn = fmtDue(t.due_at, 'en')
                    const mainDue = lang === 'en' ? dueEn || dueZh : dueZh || dueEn
                    const altDue = lang === 'en' ? '' : dueEn
                    return (
                      <li
                        className={
                          'lm-ask__task' +
                          (isDone ? ' is-done' : '') +
                          (isPending ? ' is-pending' : '')
                        }
                        key={t.id}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isDone}
                          aria-label={
                            (lang === 'en' ? (isDone ? 'Uncheck: ' : 'Check: ') : isDone ? '取消：' : '勾选：') +
                            mainTitle
                          }
                          className="lm-ask__tick"
                          onClick={() => toggleTask(t.id)}
                          disabled={isPending}
                        >
                          <span className={'lm-ask__box' + (isDone ? ' is-on' : '')}>
                            {isDone ? <IconCheck /> : null}
                          </span>
                        </button>
                        <div className="lm-ask__task-body">
                          <p className="lm-ask__task-title">{mainTitle}</p>
                          {altTitle && altTitle !== mainTitle ? (
                            <p className="lm-ask__task-title-en">{altTitle}</p>
                          ) : null}
                          {mainDue ? (
                            <p className="lm-ask__due">
                              {lang === 'en' ? 'Due ' : '截止 '}
                              {mainDue}
                              {altDue ? <span className="lm-ask__due-en"> · {altDue}</span> : null}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              ) : null}

              {note ? (
                <p className="lm-ask__note" role="status">
                  {note === 'save'
                    ? '没保存上，再点一下试试 / Could not save — tap again'
                    : '进度没同步上，勾选仍会计数 / Progress not synced'}
                </p>
              ) : null}
            </div>
          ) : null}
        </section>

        {/* ---------- 5. 底部小链接 ---------- */}
        
      </main>

      {/* ---------- 知识库条目抽屉（底部弹窗，最高 85dvh，内部滚动） ---------- */}
      {kbPicked ? (
        <div
          className="lm-ask__kbmask"
          role="presentation"
          onClick={closeKb}
        >
          <div
            className="lm-ask__kbsheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="lm-ask-kb-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="lm-ask__kbsheet-head">
              <h2 className="lm-ask__kbtitle" id="lm-ask-kb-title">
                {kbPickedTitle}
              </h2>
              <button
                ref={kbCloseRef}
                type="button"
                className="lm-ask__kbclose"
                onClick={closeKb}
                aria-label="关闭 / Close"
              >
                <IconClose />
              </button>
            </div>
            <div className="lm-ask__kbsheet-body">
              {kbPickedAlt ? <p className="lm-ask__kbalt">{kbPickedAlt}</p> : null}
              {kbPickedBody ? (
                <p className="lm-ask__kbtext">{kbPickedBody}</p>
              ) : (
                <p className="lm-ask__kbtext is-empty">这条还没有正文 / No details yet.</p>
              )}
              {kbPicked.source_url ? (
                <a
                  className="lm-ask__kblink"
                  href={kbPicked.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={kbPicked.source_label || '学校官网'}
                >
                  查看官网原文
                  <span className="lm-ask__kblink-en">Official source</span>
                  <span className="lm-ask__kblink-arrow" aria-hidden="true">
                    ↗
                  </span>
                </a>
              ) : null}
              {kbPickedWhen ? (
                <p className="lm-ask__kbmeta">
                  更新于 {kbPickedWhen}
                  <span className="lm-ask__kbmeta-en"> · Updated {kbPickedWhen}</span>
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

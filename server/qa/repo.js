/* QA 数据访问层（契约 docs/merge-contract.md §2 的 7 张表）
 *
 * 约定与 server/repo.js 一致：
 *   - prepared statement 按 SQL 文本缓存；
 *   - JSON 只在读出时 parse、写入时 stringify；
 *   - 时间由调用方给（ISO8601），repo 不自己编时间；
 *   - node:sqlite 不接受 undefined 绑定，统一过 nn()。
 */

import { getDb, nowIso, uid } from '../db.js'
import { removeUpload } from '../uploads.js'
import { scoreEntryFuzzy } from './search.js'

/* ---------- prepared statement 缓存 ---------- */

const stmtCache = new Map()

function q(text) {
  let s = stmtCache.get(text)
  if (!s) {
    s = getDb().prepare(text)
    stmtCache.set(text, s)
  }
  return s
}

const nn = (v) => (v === undefined ? null : v)
const plain = (row) => (row ? { ...row } : null)
const plainAll = (rows) => (rows || []).map((r) => ({ ...r }))

function parseJson(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'object') return value
  try {
    const out = JSON.parse(String(value))
    return out === null || out === undefined ? fallback : out
  } catch {
    return fallback
  }
}

/**
 * 官网原文链接只认 http:// 或 https://（挡住 javascript: / data: 这类注入）。
 * 不是合法 http(s) URL 一律返回 null —— 写入与读出都过这一道。
 */
export function safeSourceUrl(value) {
  const raw = String(value ?? '').trim()
  if (!raw || raw.length > 2000) return null
  if (!/^https?:\/\//i.test(raw)) return null
  try {
    const u = new URL(raw)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (!u.hostname) return null
    return u.href
  } catch {
    return null
  }
}

/** 链接文案：去掉首尾空白、压到 80 字；空串归一成 null */
export function cleanSourceLabel(value) {
  const s = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
  return s || null
}

export function cleanImages(raw) {
  const list = Array.isArray(raw) ? raw : parseJson(raw, [])
  if (!Array.isArray(list)) return []
  return list
    .filter((img) => img && typeof img === 'object' && typeof img.url === 'string' && img.url.startsWith('/api/files/'))
    .map((img) => ({
      id: String(img.id || ''),
      filename: String(img.filename || 'image'),
      url: String(img.url),
      mime: String(img.mime || ''),
      bytes: Number(img.bytes) || 0,
      storage_key: img.storage_key ? String(img.storage_key) : ''
    }))
    .slice(0, 12)
}

/** kb_entry 行 → 应用对象（tags/images 解析成数组，链接重新过一遍协议校验） */
export function mapKb(row) {
  if (!row) return null
  const e = { ...row }
  e.tags = parseJson(e.tags, [])
  if (!Array.isArray(e.tags)) e.tags = []
  e.source_url = safeSourceUrl(e.source_url)
  e.source_label = cleanSourceLabel(e.source_label)
  e.images = cleanImages(e.images)
  return e
}

/* =========================================================================
   kb_entry
   ========================================================================= */

/** 全部条目（检索用；排序固定，保证打分打平时结果稳定） */
function listKbAll() {
  return q('SELECT * FROM kb_entry ORDER BY created_at, id').all().map(mapKb)
}

/** 辅导员列表：q 在标题/正文里 LIKE 过滤；limit 默认 200 */
function listKb({ q: keyword = '', limit = 200 } = {}) {
  const kw = String(keyword ?? '').trim()
  const lim = Math.min(Math.max(Number(limit) || 200, 1), 500)
  if (kw) {
    const all = listKbAll()
    const kwLow = kw.toLowerCase()
    const scored = []
    for (const entry of all) {
      const text = [entry.title_zh, entry.title_en, entry.body_zh, entry.body_en, ...(entry.tags || [])]
        .join(' ')
        .toLowerCase()
      const hasSub = text.includes(kwLow)
      const fuzzy = scoreEntryFuzzy(kw, entry)
      const score = (hasSub ? 30 : 0) + fuzzy
      if (hasSub || fuzzy >= 4) scored.push({ entry, score })
    }
    scored.sort((a, b) => b.score - a.score)
    return { entries: scored.slice(0, lim).map((x) => x.entry), total: scored.length }
  }
  const rows = q('SELECT * FROM kb_entry ORDER BY updated_at DESC, id LIMIT ?').all(lim)
  const total = Number(q('SELECT COUNT(*) AS c FROM kb_entry').get()?.c || 0)
  return { entries: rows.map(mapKb), total }
}

function getKb(id) {
  return mapKb(q('SELECT * FROM kb_entry WHERE id = ?').get(String(id)))
}

function createKb(input = {}) {
  const now = input.created_at || nowIso()
  const id = String(input.id || uid('kb'))
  q(
    `INSERT INTO kb_entry
       (id, title_zh, title_en, body_zh, body_en, tags, source_url, source_label, images, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    id,
    nn(input.title_zh ?? ''),
    nn(input.title_en ?? ''),
    nn(input.body_zh ?? ''),
    nn(input.body_en ?? ''),
    JSON.stringify(Array.isArray(input.tags) ? input.tags : parseJson(input.tags, [])),
    safeSourceUrl(input.source_url),
    cleanSourceLabel(input.source_label),
    JSON.stringify(cleanImages(input.images)),
    now,
    now
  )
  return getKb(id)
}

function updateKb(id, patch = {}) {
  const cur = getKb(id)
  if (!cur) return null
  const next = {
    title_zh: patch.title_zh !== undefined ? String(patch.title_zh ?? '') : cur.title_zh,
    title_en: patch.title_en !== undefined ? String(patch.title_en ?? '') : cur.title_en,
    body_zh: patch.body_zh !== undefined ? String(patch.body_zh ?? '') : cur.body_zh,
    body_en: patch.body_en !== undefined ? String(patch.body_en ?? '') : cur.body_en,
    tags:
      patch.tags !== undefined
        ? JSON.stringify(Array.isArray(patch.tags) ? patch.tags : parseJson(patch.tags, []))
        : JSON.stringify(cur.tags || []),
    source_url: patch.source_url !== undefined ? safeSourceUrl(patch.source_url) : cur.source_url,
    source_label:
      patch.source_label !== undefined ? cleanSourceLabel(patch.source_label) : cur.source_label,
    images:
      patch.images !== undefined
        ? JSON.stringify(cleanImages(patch.images))
        : JSON.stringify(cur.images || [])
  }
  q(
    `UPDATE kb_entry
        SET title_zh = ?, title_en = ?, body_zh = ?, body_en = ?, tags = ?,
            source_url = ?, source_label = ?, images = ?, updated_at = ?
      WHERE id = ?`
  ).run(
    next.title_zh,
    next.title_en,
    next.body_zh,
    next.body_en,
    next.tags,
    next.source_url,
    next.source_label,
    next.images,
    nowIso(),
    String(id)
  )
  return getKb(id)
}

function deleteKb(id) {
  const cur = getKb(id)
  if (!cur) return false
  const r = q('DELETE FROM kb_entry WHERE id = ?').run(String(id))
  if (Number(r.changes || 0) > 0) {
    for (const img of cur.images || []) {
      if (img?.storage_key) removeUpload(img.storage_key)
    }
    return true
  }
  return false
}

/** 种子专用：同 id 已存在就跳过（幂等，不覆盖辅导员改过的内容） */
function kbExists(id) {
  return Boolean(q('SELECT 1 AS x FROM kb_entry WHERE id = ?').get(String(id)))
}

/* =========================================================================
   doc / doc_chunk
   ========================================================================= */

function listDocs() {
  return plainAll(q('SELECT * FROM doc ORDER BY uploaded_at DESC, id').all())
}

function getDoc(id) {
  return plain(q('SELECT * FROM doc WHERE id = ?').get(String(id)))
}

function createDoc(input = {}) {
  const id = String(input.id || uid('doc'))
  q(
    `INSERT INTO doc (id, filename, mime, bytes, status, text_len, storage_key, uploaded_at)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(
    id,
    nn(input.filename ?? ''),
    nn(input.mime ?? ''),
    Number(input.bytes) || 0,
    String(input.status || 'ready'),
    Number(input.text_len) || 0,
    nn(input.storage_key ?? null),
    input.uploaded_at || nowIso()
  )
  return getDoc(id)
}

function deleteDoc(id) {
  const docId = String(id)
  const doc = getDoc(docId)
  if (!doc) return false
  q('DELETE FROM doc_chunk WHERE doc_id = ?').run(docId) // 级联：先删分块
  q('DELETE FROM doc WHERE id = ?').run(docId)
  if (doc.storage_key) removeUpload(doc.storage_key)
  return true
}

function insertChunks(docId, chunks = []) {
  const ins = q('INSERT INTO doc_chunk (id, doc_id, idx, text) VALUES (?,?,?,?)')
  let n = 0
  chunks.forEach((text, i) => {
    const body = String(text ?? '').trim()
    if (!body) return
    ins.run(uid('chk'), String(docId), i, body)
    n++
  })
  return n
}

function listChunks(docId) {
  return plainAll(q('SELECT * FROM doc_chunk WHERE doc_id = ? ORDER BY idx').all(String(docId)))
}

/**
 * 文档分块的 LIKE 候选集：任一 term 命中就进候选（真正的打分在 rag.js 做）。
 * 只取 status = 'ready' 的文档。terms 为空返回空数组。
 */
function searchChunks(terms = [], limit = 400) {
  const list = [...new Set((terms || []).map((t) => String(t ?? '').trim()).filter((t) => t.length >= 2))].slice(
    0,
    24
  )
  if (!list.length) return []
  const where = list.map(() => 'c.text LIKE ?').join(' OR ')
  const args = list.map((t) => `%${t}%`)
  const lim = Math.min(Math.max(Number(limit) || 400, 1), 2000)
  return plainAll(
    q(
      `SELECT c.id AS chunk_id, c.doc_id, c.idx, c.text, d.filename
         FROM doc_chunk c JOIN doc d ON d.id = c.doc_id
        WHERE d.status = 'ready' AND (${where})
        ORDER BY c.doc_id, c.idx
        LIMIT ?`
    ).all(...args, lim)
  )
}

/** 模糊候选集：支持单字、前缀与文件名匹配，并带出 storage_key */
function searchChunksFuzzy(terms = [], limit = 600) {
  const list = [...new Set((terms || []).map((t) => String(t ?? '').trim()).filter((t) => t.length >= 1))].slice(
    0,
    28
  )
  if (!list.length) return []
  const where = list.map(() => '(c.text LIKE ? OR d.filename LIKE ?)').join(' OR ')
  const args = []
  for (const t of list) {
    args.push(`%${t}%`, `%${t}%`)
  }
  const lim = Math.min(Math.max(Number(limit) || 600, 1), 2000)
  return plainAll(
    q(
      `SELECT c.id AS chunk_id, c.doc_id, c.idx, c.text, d.filename, d.storage_key
         FROM doc_chunk c JOIN doc d ON d.id = c.doc_id
        WHERE d.status = 'ready' AND (${where})
        ORDER BY c.doc_id, c.idx
        LIMIT ?`
    ).all(...args, lim)
  )
}

/* =========================================================================
   unresolved
   ========================================================================= */

/** 同一问题（忽略大小写与首尾空白）+ 同一语言累加一次；没有就新建 open */
function bumpUnresolved(question, lang) {
  const text = String(question ?? '').trim().slice(0, 500)
  const l = String(lang ?? 'zh')
  const now = nowIso()
  const row = q(
    `SELECT * FROM unresolved
      WHERE lower(trim(question)) = lower(trim(?)) AND lang = ?
      ORDER BY last_at DESC LIMIT 1`
  ).get(text, l)

  if (row) {
    q('UPDATE unresolved SET count = count + 1, last_at = ?, status = ? WHERE id = ?').run(
      now,
      'open', // 之前被标成 resolved / ignored 的问题又被问了一次 → 重新打开
      row.id
    )
    return plain(q('SELECT * FROM unresolved WHERE id = ?').get(row.id))
  }

  const id = uid('unr')
  q(
    `INSERT INTO unresolved (id, question, lang, count, first_at, last_at, status)
     VALUES (?,?,?,1,?,?,?)`
  ).run(id, text, l, now, now, 'open')
  return plain(q('SELECT * FROM unresolved WHERE id = ?').get(id))
}

function getUnresolved(id) {
  return plain(q('SELECT * FROM unresolved WHERE id = ?').get(String(id)))
}

function listUnresolved(status = 'open', limit = 200) {
  const st = String(status ?? '').trim()
  const lim = Math.min(Math.max(Number(limit) || 200, 1), 500)
  if (st && st !== 'all') {
    return plainAll(
      q('SELECT * FROM unresolved WHERE status = ? ORDER BY count DESC, last_at DESC LIMIT ?').all(
        st,
        lim
      )
    )
  }
  return plainAll(q('SELECT * FROM unresolved ORDER BY count DESC, last_at DESC LIMIT ?').all(lim))
}

function setUnresolvedStatus(id, status) {
  const st = ['open', 'resolved', 'ignored'].includes(String(status)) ? String(status) : null
  if (!st) return false
  const r = q('UPDATE unresolved SET status = ? WHERE id = ?').run(st, String(id))
  return Number(r.changes || 0) > 0
}

/* =========================================================================
   qa_log
   ========================================================================= */

function addQaLog(question, lang, source) {
  q('INSERT INTO qa_log (id, question, lang, source, created_at) VALUES (?,?,?,?,?)').run(
    uid('qal'),
    String(question ?? '').slice(0, 500),
    String(lang ?? 'zh'),
    ['kb', 'doc', 'none'].includes(String(source)) ? String(source) : 'none',
    nowIso()
  )
}

/* =========================================================================
   task / task_progress
   ========================================================================= */

function mapTask(row) {
  if (!row) return null
  const t = { ...row }
  t.active = Number(t.active) === 1
  return t
}

function listTasks({ activeOnly = true } = {}) {
  const rows = activeOnly
    ? q('SELECT * FROM task WHERE active = 1 ORDER BY sort, id').all()
    : q('SELECT * FROM task ORDER BY sort, id').all()
  return rows.map(mapTask)
}

function getTask(id) {
  return mapTask(q('SELECT * FROM task WHERE id = ?').get(String(id)))
}

function upsertTask(input = {}) {
  const id = String(input.id || uid('tsk'))
  const now = input.created_at || nowIso()
  const existing = getTask(id)
  if (existing) {
    q(
      `UPDATE task SET title_zh = ?, title_en = ?, body_zh = ?, body_en = ?, due_at = ?, sort = ?, active = ?
        WHERE id = ?`
    ).run(
      nn(input.title_zh ?? existing.title_zh),
      nn(input.title_en ?? existing.title_en),
      nn(input.body_zh ?? existing.body_zh),
      nn(input.body_en ?? existing.body_en),
      input.due_at !== undefined ? nn(input.due_at) : nn(existing.due_at),
      input.sort !== undefined ? Number(input.sort) || 0 : Number(existing.sort) || 0,
      input.active !== undefined ? (input.active ? 1 : 0) : existing.active ? 1 : 0,
      id
    )
  } else {
    q(
      `INSERT INTO task (id, title_zh, title_en, body_zh, body_en, due_at, sort, active, created_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      id,
      nn(input.title_zh ?? ''),
      nn(input.title_en ?? ''),
      nn(input.body_zh ?? ''),
      nn(input.body_en ?? ''),
      nn(input.due_at ?? null),
      Number(input.sort) || 0,
      input.active === false ? 0 : 1,
      now
    )
  }
  return getTask(id)
}

function deleteTask(id) {
  q('DELETE FROM task_progress WHERE task_id = ?').run(String(id))
  const r = q('DELETE FROM task WHERE id = ?').run(String(id))
  return Number(r.changes || 0) > 0
}

function listProgress(studentId) {
  return plainAll(
    q('SELECT task_id, done_at FROM task_progress WHERE student_id = ? ORDER BY done_at').all(
      String(studentId)
    )
  )
}

function setProgress(studentId, taskId, done) {
  const sid = String(studentId)
  const tid = String(taskId)
  if (done) {
    q(
      `INSERT INTO task_progress (student_id, task_id, done_at) VALUES (?,?,?)
       ON CONFLICT(student_id, task_id) DO UPDATE SET done_at = excluded.done_at`
    ).run(sid, tid, nowIso())
  } else {
    q('DELETE FROM task_progress WHERE student_id = ? AND task_id = ?').run(sid, tid)
  }
}

export const repo = {
  // kb
  listKbAll,
  listKb,
  getKb,
  createKb,
  updateKb,
  deleteKb,
  kbExists,
  // doc
  listDocs,
  getDoc,
  createDoc,
  deleteDoc,
  insertChunks,
  listChunks,
  searchChunks,
  searchChunksFuzzy,
  // unresolved
  bumpUnresolved,
  getUnresolved,
  listUnresolved,
  setUnresolvedStatus,
  // log
  addQaLog,
  // task
  listTasks,
  getTask,
  upsertTask,
  deleteTask,
  listProgress,
  setProgress
}

export default repo

/* /api/qa/* —— SWUFE30 问答台的 HTTP 层（契约 §3）
 *
 * 鉴权：辅导员接口一律复用 server/api.js 里已有的 requireCounselor
 * （x-counselor-user + x-counselor-key，走同一套限速与登录态），这个文件不自己判密码。
 * 学生接口（ask / tasks / tasks/progress）公开，但只吐契约列出的字段：
 * 知识库正文只在 ask 的 refs 里以片段形式出现，条目 id / tags / 文档 id 都不出这个门。
 */

import express, { Router } from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { repo, safeSourceUrl } from './repo.js'
import * as pipeline from './pipeline.js'
import * as library from './library.js'
import { seedQa } from './seed.js'
import { saveUpload, sendStoredFile, resolveUploadPath, UploadError } from '../uploads.js'
import { getSetting, setSetting } from '../settings.js'

/** 学生端是否展示「入学待办」：默认展示，辅导员可在问答台关闭 */
function tasksVisible() {
  return getSetting('qa_tasks_visible') !== '0'
}

/** 转义，避免文件名/正文里的尖括号破坏预览页 */
const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

/** 条目没配链接文案时的兜底（契约 v3.1：官网原文链接） */
const DEFAULT_SOURCE_LABEL = '学校官网'

/* 失败统一出口：HTTP 4xx/5xx + {error:{code,message}}（与 server/api.js 同一个形状） */
function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } })
}

/** async 路由包装（Express 4 不自动 catch） */
const wrap = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next)
    if (out && typeof out.catch === 'function') out.catch(next)
  } catch (e) {
    next(e)
  }
}

const str = (v) => (v === null || v === undefined ? '' : String(v))
const asText = (v) => str(v).trim()

/** multipart 原始体：读多了/读坏了都翻成人话（不让 413 冒英文给前端） */
const rawUpload = express.raw({ type: 'multipart/form-data', limit: '26mb' })
function uploadBody(req, res, next) {
  rawUpload(req, res, (err) => {
    if (!err) return next()
    if (err.type === 'entity.too.large' || err.status === 413) {
      return fail(res, 413, 'FILE_TOO_LARGE', '文件最多 25 MB，请拆分或压缩后再传。')
    }
    return fail(res, 400, 'INVALID_BODY', '上传内容读不出来，请重新选择文件再传。')
  })
}

/** 学生端任务视图：只给契约 §3.2 列出的七个字段（active / created_at 这些内部列不出门） */
const taskView = (t) => ({
  id: t.id,
  title_zh: str(t.title_zh),
  title_en: str(t.title_en),
  body_zh: str(t.body_zh),
  body_en: str(t.body_en),
  due_at: t.due_at || null,
  sort: Number(t.sort) || 0
})

/** 辅导员端条目视图 */
const entryView = (e) => ({
  id: e.id,
  title_zh: str(e.title_zh),
  title_en: str(e.title_en),
  body_zh: str(e.body_zh),
  body_en: str(e.body_en),
  tags: Array.isArray(e.tags) ? e.tags : [],
  /* 链接已经过 repo 的协议校验；没配就是 null */
  source_url: e.source_url || null,
  source_label: e.source_label || null,
  images: Array.isArray(e.images) ? e.images : [],
  updated_at: e.updated_at || null
})

const docView = (d) => ({
  id: d.id,
  filename: d.filename,
  mime: d.mime,
  bytes: Number(d.bytes) || 0,
  status: d.status,
  text_len: Number(d.text_len) || 0,
  has_file: Boolean(d.storage_key),
  url: d.storage_key ? `/api/qa/documents/${encodeURIComponent(d.id)}/preview` : null,
  uploaded_at: d.uploaded_at
})

/**
 * @param {{requireCounselor: Function}} deps 复用 server/api.js 的鉴权中间件
 */
export function createQaRouter({ requireCounselor } = {}) {
  if (typeof requireCounselor !== 'function') {
    throw new TypeError('createQaRouter: 需要传入 requireCounselor 中间件')
  }

  // 空库/老库首次挂载时补种子（幂等；有数据就什么都不做）
  try {
    seedQa()
  } catch (e) {
    console.error('[qa] 种子写入失败（服务继续）：', e?.message || e)
  }

  const r = Router()

  /* =======================================================================
     学生接口（公开）
     ======================================================================= */

  /** 提问：红线 → 知识库 → 文档 → 未收录 */
  r.post(
    '/ask',
    wrap((req, res) => {
      const question = asText(req.body?.question)
      if (!question) return fail(res, 400, 'INVALID_BODY', 'question 不能为空')
      if (question.length > pipeline.MAX_QUESTION) {
        return fail(res, 400, 'QUESTION_TOO_LONG', `问题最多 ${pipeline.MAX_QUESTION} 字，请精简一下。`)
      }

      const out = pipeline.answer(question, req.body?.lang, { forceLang: Boolean(req.body?.force_lang) })
      res.json({
        ok: true,
        answer: out.answer,
        unresolved: Boolean(out.unresolved)
      })
    })
  )

  /** 入学待办清单（active=1，按 sort） */
  r.get(
    '/tasks',
    wrap((req, res) => {
      const tasks = repo.listTasks({ activeOnly: true }).map(taskView)
      res.json({ tasks, visible: tasksVisible() })
    })
  )

  /** 辅导员：学生端展示开关（目前只有入学待办） */
  r.get(
    '/settings',
    requireCounselor,
    wrap((req, res) => {
      res.json({ tasks_visible: tasksVisible() })
    })
  )

  r.patch(
    '/settings',
    requireCounselor,
    wrap((req, res) => {
      if (req.body && 'tasks_visible' in req.body) {
        setSetting('qa_tasks_visible', req.body.tasks_visible ? '1' : '0')
      }
      res.json({ ok: true, tasks_visible: tasksVisible() })
    })
  )

  /** 学生端公开：老师上传的资料原文件列表 */
  r.get(
    '/public/documents',
    wrap((req, res) => {
      const docs = repo
        .listDocs()
        .filter((d) => d.status === 'ready')
        .map((d) => ({
          id: d.id,
          filename: d.filename,
          mime: d.mime,
          bytes: Number(d.bytes) || 0,
          text_len: Number(d.text_len) || 0,
          has_file: Boolean(d.storage_key),
          url: d.storage_key ? `/api/qa/documents/${encodeURIComponent(d.id)}/preview` : null,
          uploaded_at: d.uploaded_at
        }))
      res.json({ documents: docs })
    })
  )

  /**
   * 学生端公开：可浏览的知识库。
   * 条目只吐契约列出的 8 个字段（tags / images / created_at 一律不出这个门）；
   * 文档沿用 /public/documents 的同一套字段与预览 URL。
   */
  r.get(
    '/public/library',
    wrap((req, res) => {
      const { entries } = repo.listKb({ limit: 500 })
      res.json({
        entries: entries.map((e) => ({
          id: e.id,
          title_zh: str(e.title_zh),
          title_en: str(e.title_en),
          body_zh: str(e.body_zh),
          body_en: str(e.body_en),
          source_url: e.source_url || null,
          source_label: e.source_label || null,
          updated_at: e.updated_at || null
        })),
        documents: repo
          .listDocs()
          .filter((d) => d.status === 'ready')
          .map((d) => ({
            id: d.id,
            filename: d.filename,
            mime: d.mime,
            bytes: Number(d.bytes) || 0,
            url: d.storage_key ? `/api/qa/documents/${encodeURIComponent(d.id)}/preview` : null
          }))
      })
    })
  )

  /** 在线预览：DOCX 转成 HTML（浏览器不认 Word），其余走内联让浏览器原生渲染 */
  r.get(
    '/documents/:id/preview',
    wrap(async (req, res) => {
      const doc = repo.getDoc(req.params.id)
      if (!doc || !doc.storage_key) {
        return fail(res, 404, 'FILE_NOT_FOUND', '这份原文件不存在（可能是升级前上传的旧资料，建议重新上传一次）')
      }
      const ext = path.extname(String(doc.filename || doc.storage_key || '')).toLowerCase()
      const mime = String(doc.mime || '').toLowerCase()
      const asDocx = ext === '.docx' || mime.includes('wordprocessingml')
      if (!asDocx) {
        const INLINE = ['.pdf', '.txt', '.md', '.csv', '.json', '.log', '.png', '.jpg', '.jpeg', '.gif', '.webp']
        if (INLINE.includes(ext)) {
          return sendStoredFile(res, {
            storageKey: doc.storage_key,
            downloadName: doc.filename,
            mime: doc.mime,
            forceDownload: false
          })
        }
        // 没有扩展名 / 少见扩展名：按内容判断，别直接丢给下载
        try {
          const buf = fs.readFileSync(resolveUploadPath(doc.storage_key))
          const isZip = buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b // PK → 可能是 docx/xlsx
          if (isZip) {
            const mod = await import('mammoth')
            const m = mod.default && mod.default.convertToHtml ? mod.default : mod
            const out = await m.convertToHtml({ buffer: buf })
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            return res.send(
              '<!doctype html><html lang="zh"><head><meta charset="utf-8">' +
                '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
                esc(doc.filename) +
                '</title><style>body{margin:0;padding:28px 20px;background:#0b1220;color:#e8eef8;' +
                'font:15px/1.75 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC",sans-serif}' +
                'article{max-width:760px;margin:0 auto}h1,h2,h3{line-height:1.35;margin:1.4em 0 .6em}' +
                'table{border-collapse:collapse;width:100%}td,th{border:1px solid rgba(255,255,255,.14);' +
                'padding:8px 10px;text-align:left}img{max-width:100%;height:auto}</style></head>' +
                '<body><article>' +
                (out?.value || '<p>（这份文档没有可显示的正文）</p>') +
                '</article></body></html>'
            )
          }
          const text = buf.toString('utf8')
          if (!text.includes('\u0000')) {
            res.setHeader('Content-Type', 'text/html; charset=utf-8')
            res.setHeader('Cache-Control', 'no-store')
            return res.send(
              '<!doctype html><html lang="zh"><head><meta charset="utf-8">' +
                '<meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
                esc(doc.filename) +
                '</title><style>body{margin:0;padding:24px;background:#0b1220;color:#e8eef8;' +
                'font:14.5px/1.8 -apple-system,BlinkMacSystemFont,"PingFang SC",monospace}' +
                'pre{white-space:pre-wrap;word-break:break-word;max-width:900px;margin:0 auto}' +
                '</style></head><body><pre>' +
                esc(text) +
                '</pre></body></html>'
            )
          }
        } catch {
          /* 读不出来就退回原文件路由 */
        }
        return sendStoredFile(res, {
          storageKey: doc.storage_key,
          downloadName: doc.filename,
          mime: doc.mime,
          forceDownload: false
        })
      }
      let body = ''
      try {
        const mod = await import('mammoth')
        const m = mod.default && mod.default.convertToHtml ? mod.default : mod
        const buf = fs.readFileSync(resolveUploadPath(doc.storage_key))
        const out = await m.convertToHtml({ buffer: buf })
        body = out?.value || ''
      } catch (e) {
        return fail(res, 415, 'PREVIEW_FAILED', `这份 Word 预览不了：${e?.message || e}`)
      }
      res.setHeader('Content-Type', 'text/html; charset=utf-8')
      res.setHeader('Cache-Control', 'no-store')
      return res.send(
        '<!doctype html><html lang="zh"><head><meta charset="utf-8">' +
          '<meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<title>' +
          esc(doc.filename) +
          '</title><style>' +
          'body{margin:0;padding:28px 20px;background:#0b1220;color:#e8eef8;' +
          'font:15px/1.75 -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif}' +
          'article{max-width:760px;margin:0 auto}' +
          'h1,h2,h3{line-height:1.35;margin:1.4em 0 .6em}h1{font-size:22px}h2{font-size:18px}h3{font-size:16px}' +
          'p{margin:.7em 0}ul,ol{padding-left:1.4em}table{border-collapse:collapse;width:100%;margin:1em 0}' +
          'td,th{border:1px solid rgba(255,255,255,.14);padding:8px 10px;text-align:left}' +
          'img{max-width:100%;height:auto}a{color:#3ddc97}' +
          '</style></head><body><article>' +
          body +
          '</article></body></html>'
      )
    })
  )

  /** 学生端与辅导员端共用：在线打开或下载已上传的资料原文件 */
  r.get(
    '/documents/:id/file',
    wrap((req, res) => {
      const doc = repo.getDoc(req.params.id)
      if (!doc || !doc.storage_key) {
        return fail(res, 404, 'FILE_NOT_FOUND', '这份原文件不存在（可能是升级前上传的旧资料，建议重新上传一次）')
      }
      const forceDownload = req.query.download === '1' || req.query.download === 'true'
      return sendStoredFile(res, {
        storageKey: doc.storage_key,
        downloadName: doc.filename,
        mime: doc.mime,
        forceDownload
      })
    })
  )

  /** 某个学生勾了哪些 */
  r.get(
    '/tasks/progress',
    wrap((req, res) => {
      const studentId = asText(req.query.student_id).slice(0, 64)
      if (!studentId) return fail(res, 400, 'INVALID_BODY', '缺少 student_id')
      const rows = repo.listProgress(studentId)
      res.json({ done: rows.map((x) => x.task_id) })
    })
  )

  /** 勾选 / 取消勾选 */
  r.post(
    '/tasks/progress',
    wrap((req, res) => {
      const studentId = asText(req.body?.student_id).slice(0, 64)
      const taskId = asText(req.body?.task_id).slice(0, 64)
      if (!studentId) return fail(res, 400, 'INVALID_BODY', '缺少 student_id')
      if (!taskId) return fail(res, 400, 'INVALID_BODY', '缺少 task_id')
      if (!repo.getTask(taskId)) return fail(res, 404, 'NOT_FOUND', '这个待办不在清单里（可能已经被辅导员删掉）')

      repo.setProgress(studentId, taskId, Boolean(req.body?.done))
      res.json({ ok: true })
    })
  )

  /* =======================================================================
     辅导员接口（复用 requireCounselor）
     ======================================================================= */

  /** 整份清单替换：id 有就更新、没有就新建；这次没给的旧任务会被删掉 */
  r.put(
    '/tasks',
    requireCounselor,
    wrap((req, res) => {
      const list = Array.isArray(req.body?.tasks) ? req.body.tasks : null
      if (!list) return fail(res, 400, 'INVALID_BODY', 'tasks 必须是数组')
      if (!list.length) {
        return fail(res, 400, 'INVALID_BODY', 'tasks 不能为空；要隐藏某一条请给它 active:false')
      }

      const cleaned = []
      for (const [i, raw] of list.entries()) {
        if (!raw || typeof raw !== 'object') {
          return fail(res, 400, 'INVALID_BODY', `第 ${i + 1} 条不是对象`)
        }
        const titleZh = asText(raw.title_zh)
        const titleEn = asText(raw.title_en)
        if (!titleZh && !titleEn) {
          return fail(res, 400, 'INVALID_BODY', `第 ${i + 1} 条既没有 title_zh 也没有 title_en`)
        }
        cleaned.push({
          id: asText(raw.id) || null,
          title_zh: titleZh,
          title_en: titleEn,
          body_zh: asText(raw.body_zh),
          body_en: asText(raw.body_en),
          due_at: asText(raw.due_at) || null,
          sort: Number.isFinite(Number(raw.sort)) ? Number(raw.sort) : i,
          active: raw.active === undefined ? true : Boolean(raw.active)
        })
      }

      const keep = new Set()
      const saved = []
      for (const t of cleaned) {
        const row = repo.upsertTask(t)
        keep.add(row.id)
        saved.push(row)
      }
      for (const old of repo.listTasks({ activeOnly: false })) {
        if (!keep.has(old.id)) repo.deleteTask(old.id)
      }

      console.log(`[qa] ${req.staff?.name || '辅导员'} 更新入学待办清单：${saved.length} 条`)
      res.json({ ok: true, tasks: repo.listTasks({ activeOnly: true }).map(taskView) })
    })
  )

  /** 从入学指引里抽清单草稿（只返回草稿，不落库） */
  r.post(
    '/tasks/extract',
    requireCounselor,
    wrap((req, res) => {
      const docId = asText(req.body?.doc_id)
      if (!docId) return fail(res, 400, 'INVALID_BODY', '缺少 doc_id')
      const doc = repo.getDoc(docId)
      if (!doc) return fail(res, 404, 'NOT_FOUND', '没有这份文档')

      const tasks = library.tasksFromDoc(docId)
      if (!tasks.length) {
        return res.json({
          tasks: [],
          note: '这份文档里没抽到像「待办」的条目，可以手动在清单里加。'
        })
      }
      res.json({ tasks, doc: { id: doc.id, filename: doc.filename } })
    })
  )

  /* ---------------- 知识库 ---------------- */

  r.get(
    '/kb',
    requireCounselor,
    wrap((req, res) => {
      const { entries, total } = repo.listKb({
        q: asText(req.query.q),
        limit: Number(req.query.limit) || 200
      })
      res.json({ total, entries: entries.map(entryView) })
    })
  )

  r.post(
    '/kb',
    requireCounselor,
    wrap((req, res) => {
      const body = req.body || {}
      const titleZh = asText(body.title_zh)
      const titleEn = asText(body.title_en)
      if (!titleZh && !titleEn) {
        return fail(res, 400, 'INVALID_BODY', 'title_zh 和 title_en 至少要填一个')
      }
      const sourceUrl = safeSourceUrl(body.source_url)
      const entry = repo.createKb({
        title_zh: titleZh,
        title_en: titleEn,
        body_zh: asText(body.body_zh),
        body_en: asText(body.body_en),
        tags: Array.isArray(body.tags) ? body.tags : [],
        /* 只收 http(s)：javascript: 之类在这里就被抹成 null */
        source_url: sourceUrl,
        source_label: asText(body.source_label) || (sourceUrl ? DEFAULT_SOURCE_LABEL : null),
        images: Array.isArray(body.images) ? body.images : []
      })
      console.log(`[qa] ${req.staff?.name || '辅导员'} 新增知识库条目 ${entry.id}：${titleZh || titleEn}`)
      res.json({ entry: entryView(entry) })
    })
  )

  r.patch(
    '/kb/:id',
    requireCounselor,
    wrap((req, res) => {
      const cur = repo.getKb(req.params.id)
      if (!cur) return fail(res, 404, 'NOT_FOUND', '没有这条知识库条目')

      const body = req.body || {}
      const patch = {}
      for (const k of ['title_zh', 'title_en', 'body_zh', 'body_en']) {
        if (body[k] !== undefined) patch[k] = asText(body[k])
      }
      if (body.tags !== undefined) {
        patch.tags = Array.isArray(body.tags)
          ? body.tags.map((v) => asText(v)).filter(Boolean)
          : str(body.tags)
              .split(',')
              .map((v) => v.trim())
              .filter(Boolean)
      }
      /* 官网链接：给了就重新校验（非法协议 = 清空），没给就不动 */
      if (body.source_url !== undefined) {
        patch.source_url = safeSourceUrl(body.source_url)
        if (patch.source_url && body.source_label === undefined && !cur.source_label) {
          patch.source_label = DEFAULT_SOURCE_LABEL
        }
      }
      if (body.source_label !== undefined) patch.source_label = asText(body.source_label)
      if (body.images !== undefined) patch.images = Array.isArray(body.images) ? body.images : []
      const next = repo.updateKb(cur.id, patch)
      console.log(`[qa] ${req.staff?.name || '辅导员'} 修改知识库条目 ${cur.id}`)
      res.json({ entry: entryView(next) })
    })
  )

  r.delete(
    '/kb/:id',
    requireCounselor,
    wrap((req, res) => {
      const ok = repo.deleteKb(req.params.id)
      if (!ok) return fail(res, 404, 'NOT_FOUND', '没有这条知识库条目')
      console.log(`[qa] ${req.staff?.name || '辅导员'} 删除知识库条目 ${req.params.id}`)
      res.json({ ok: true })
    })
  )

  /* ---------------- 文档 ---------------- */

  r.get(
    '/documents',
    requireCounselor,
    wrap((req, res) => {
      res.json({ documents: repo.listDocs().map(docView) })
    })
  )

  /** 上传：multipart 的 file 字段；.txt / .md / .pdf / .docx */
  r.post(
    '/documents',
    requireCounselor,
    uploadBody,
    wrap(async (req, res) => {
      const contentType = req.get('content-type') || ''
      const boundary = library.boundaryOf(contentType)
      if (!Buffer.isBuffer(req.body) || !boundary) {
        return fail(res, 400, 'INVALID_BODY', '请用 multipart/form-data 上传，文件字段名是 file。')
      }

      const { files } = library.parseMultipart(req.body, boundary)
      const file = files.find((f) => f.field === 'file') || files[0]
      if (!file || !file.data?.length) {
        return fail(res, 400, 'NO_FILE', '没有收到文件；请选择文件后重试（字段名 file）。')
      }

      try {
        const { document, chunks } = await library.ingest({
          filename: file.filename,
          data: file.data,
          mime: file.contentType
        })
        res.json({ document: { ...docView(document), chunks } })
      } catch (e) {
        if (e instanceof library.ParseError || e?.name === 'ParseError') {
          return fail(res, 400, 'PARSE_FAILED', e.message)
        }
        console.error('[qa] 文档入库失败：', e?.stack || e)
        return fail(res, 400, 'PARSE_FAILED', '文件解析失败，请检查格式后重试。')
      }
    })
  )

  r.delete(
    '/documents/:id',
    requireCounselor,
    wrap((req, res) => {
      const doc = repo.getDoc(req.params.id)
      if (!doc) return fail(res, 404, 'NOT_FOUND', '没有这份文档')
      repo.deleteDoc(doc.id) // 级联删 doc_chunk
      console.log(`[qa] ${req.staff?.name || '辅导员'} 删除文档 ${doc.filename}（含分块）`)
      res.json({ ok: true })
    })
  )

  /** 上传条目配图：multipart 的 file 字段 */
  r.post(
    '/images',
    requireCounselor,
    uploadBody,
    wrap((req, res) => {
      const contentType = req.get('content-type') || ''
      const boundary = library.boundaryOf(contentType)
      if (!Buffer.isBuffer(req.body) || !boundary) {
        return fail(res, 400, 'INVALID_BODY', '请用 multipart/form-data 上传图片，字段名是 file。')
      }
      const { files } = library.parseMultipart(req.body, boundary)
      const file = files.find((f) => f.field === 'file') || files[0]
      if (!file || !file.data?.length) {
        return fail(res, 400, 'NO_FILE', '没有收到图片，请重新选择后再试。')
      }
      try {
        const image = saveUpload({
          bucket: 'images',
          filename: file.filename || 'image.png',
          mime: file.contentType,
          data: file.data
        })
        res.json({ image })
      } catch (e) {
        if (e instanceof UploadError || e?.name === 'UploadError') {
          return fail(res, e.status || 400, e.code || 'UPLOAD_INVALID', e.message)
        }
        return fail(res, 400, 'UPLOAD_INVALID', '图片上传失败，请检查格式后重试。')
      }
    })
  )

  /* ---------------- 缺失问题 ---------------- */

  r.get(
    '/unanswered',
    requireCounselor,
    wrap((req, res) => {
      const status = asText(req.query.status) || 'open'
      if (!['open', 'resolved', 'ignored', 'all'].includes(status)) {
        return fail(res, 400, 'INVALID_BODY', 'status 只能是 open / resolved / ignored / all')
      }
      const items = repo.listUnresolved(status).map((u) => ({
        id: u.id,
        question: u.question,
        lang: u.lang,
        count: Number(u.count) || 0,
        first_at: u.first_at,
        last_at: u.last_at,
        status: u.status
      }))
      res.json({ items })
    })
  )

  r.patch(
    '/unanswered/:id',
    requireCounselor,
    wrap((req, res) => {
      const status = asText(req.body?.status)
      if (!['resolved', 'ignored'].includes(status)) {
        return fail(res, 400, 'INVALID_BODY', 'status 只能是 resolved 或 ignored')
      }
      if (!repo.getUnresolved(req.params.id)) return fail(res, 404, 'NOT_FOUND', '没有这条记录')
      repo.setUnresolvedStatus(req.params.id, status)
      res.json({ ok: true })
    })
  )

  /** 一键转知识库：把问题变成条目草稿，并把这条未收录置 resolved */
  r.post(
    '/unanswered/:id/to-kb',
    requireCounselor,
    wrap((req, res) => {
      const row = repo.getUnresolved(req.params.id)
      if (!row) return fail(res, 404, 'NOT_FOUND', '没有这条记录')

      const body = req.body || {}
      const question = str(row.question)
      const isEn = row.lang === 'en'
      const titleZh = asText(body.title_zh) || (isEn ? '' : question)
      const titleEn = asText(body.title_en) || (isEn ? question : '')
      const bodyZh = asText(body.body_zh)
      const bodyEn = asText(body.body_en)
      if (!titleZh && !titleEn) {
        return fail(res, 400, 'INVALID_BODY', 'title_zh 和 title_en 至少要填一个')
      }

      const entry = repo.createKb({
        title_zh: titleZh,
        title_en: titleEn,
        // 没给正文就先用问题当草稿正文，避免出现「有条目但答不出来」的空壳
        body_zh: bodyZh || (isEn ? '' : question),
        body_en: bodyEn || (isEn ? question : ''),
        tags: Array.isArray(body.tags) ? body.tags : [],
        images: Array.isArray(body.images) ? body.images : []
      })
      repo.setUnresolvedStatus(row.id, 'resolved')
      console.log(`[qa] ${req.staff?.name || '辅导员'} 把未收录问题转成知识库条目 ${entry.id}`)
      res.json({ entry: entryView(entry) })
    })
  )

  return r
}

export default createQaRouter

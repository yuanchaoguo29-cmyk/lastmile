/* 文档入库 —— server/library.py 的 Node 版
 *
 * 契约只要求四种格式：.txt / .md / .pdf / .docx，所以这里比 Python 版（还支持 xlsx、
 * 图片、图文指引）窄：只抽纯文本，切块进 doc_chunk，其余一律 400 + 人话。
 * pdfjs-dist 与 mammoth 都是纯 JS，按需动态 import（启动时不付这份代价）。
 * 解析失败抛 ParseError，路由层把它翻成 400（永远不会 500）。
 */

import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { repo } from './repo.js'
import { saveUpload, UploadError } from '../uploads.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..', '..')

/** 上传上限 25 MB（与 Python 版一致） */
export const MAX_BYTES = 25 * 1024 * 1024

/** 只认这四种 */
export const SUPPORTED = {
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

/** 解析失败：message 是给学生/辅导员看的原话，路由层直接 400 返回 */
export class ParseError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ParseError'
    this.status = 400
    this.code = 'PARSE_FAILED'
  }
}

const asText = (v) => (v === null || v === undefined ? '' : String(v))

/* =========================================================================
   一、抽文本
   ========================================================================= */

/** 文本文件：UTF-8（带不带 BOM 都行）。二进制内容直接拒绝，别把乱码灌进知识库。 */
function textFromBuffer(buf) {
  const raw = buf.toString('utf8')
  const text = raw.replace(/^\uFEFF/, '')
  const bad = (text.match(/\u0000/g) || []).length
  if (bad > 0) throw new ParseError('这个文件不是纯文本（里面有二进制内容），请另存为 .txt 或 .docx 再传。')
  const replacements = (text.match(/\uFFFD/g) || []).length
  if (text.length > 0 && replacements / text.length > 0.05) {
    throw new ParseError('这个文件看起来不是 UTF-8 文本，请另存为 UTF-8 编码的 .txt 再传。')
  }
  return text
}

/** PDF：逐页取文字层。扫描件（没有文字层）明确报错，不要返回一堆空片段。 */
async function textFromPdf(buf) {
  let pdfjs
  try {
    pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  } catch (e) {
    throw new ParseError(`PDF 解析组件没有装好（${e?.message || e}），请先运行 npm install pdfjs-dist。`)
  }

  // pdfjs 只认正斜杠结尾的路径（Windows 的反斜杠会被判成非法 factory url）
  const standardFontDataUrl = `${path.join(ROOT, 'node_modules', 'pdfjs-dist', 'standard_fonts').replace(/\\/g, '/')}/`

  let doc
  try {
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf),
      useSystemFonts: false,
      isEvalSupported: false,
      standardFontDataUrl
    }).promise
  } catch (e) {
    throw new ParseError(`这个 PDF 打不开（可能已损坏或加了密码）：${e?.message || e}`)
  }

  try {
    if (doc.numPages > 200) throw new ParseError(`这个 PDF 有 ${doc.numPages} 页，最多支持 200 页。`)
    const parts = []
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p)
      const content = await page.getTextContent()
      const line = content.items
        .map((it) => asText(it?.str))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (line) parts.push(line)
      page.cleanup?.()
    }
    return parts.join('\n')
  } finally {
    try {
      await doc.destroy()
    } catch {}
  }
}

/** DOCX：mammoth 只取纯文本（不保留样式，也不需要图片） */
async function textFromDocx(buf) {
  let mammoth
  try {
    mammoth = await import('mammoth')
  } catch (e) {
    throw new ParseError(`Word 解析组件没有装好（${e?.message || e}），请先运行 npm install mammoth。`)
  }
  try {
    const mod = mammoth.default && mammoth.default.extractRawText ? mammoth.default : mammoth
    const out = await mod.extractRawText({ buffer: buf })
    return asText(out?.value)
  } catch (e) {
    throw new ParseError(`这个 Word 文件解析失败（可能已损坏）：${e?.message || e}`)
  }
}

/** 统一入口：文件名 + 二进制 → 纯文本 */
export async function extractText({ filename, data }) {
  const name = path.basename(String(filename || '').replace(/\\/g, '/'))
  const ext = path.extname(name).toLowerCase()
  if (!SUPPORTED[ext]) {
    throw new ParseError(
      `不支持这种文件（${ext || '没有扩展名'}）。只支持 ${Object.keys(SUPPORTED).join(' / ')}。`
    )
  }
  if (!data || !data.length) throw new ParseError('文件是空的，换一个再传。')
  if (data.length > MAX_BYTES) throw new ParseError('文件最多 25 MB，请拆分或压缩后再传。')

  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data)
  if (ext === '.pdf') return { text: (await textFromPdf(buf)).trim(), mime: SUPPORTED[ext], ext }
  if (ext === '.docx') return { text: (await textFromDocx(buf)).trim(), mime: SUPPORTED[ext], ext }
  return { text: textFromBuffer(buf).trim(), mime: SUPPORTED[ext], ext }
}

/* =========================================================================
   二、切块
   ========================================================================= */

/**
 * 按段落切块：约 700 字一块，单段过长再按句号切。
 * 只用换行与标点，不引入分词器（契约原话：「中文分词别过度设计」）。
 */
export function chunkText(text, { size = 700 } = {}) {
  const src = asText(text).replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
  if (!src) return []

  const blocks = []
  for (const para of src.split(/\n\s*\n/)) {
    const p = para.trim()
    if (!p) continue
    if (p.length <= size) {
      blocks.push(p)
      continue
    }
    // 超长段落：按句末标点切，再按长度硬切兜底
    let buf = ''
    for (const sentence of p.split(/(?<=[。！？!?；;.])/)) {
      if ((buf + sentence).length > size && buf) {
        blocks.push(buf.trim())
        buf = ''
      }
      buf += sentence
    }
    if (buf.trim()) blocks.push(buf.trim())
  }

  // 合并相邻小块，避免一堆 20 字的碎片
  const chunks = []
  let cur = ''
  for (const b of blocks) {
    if (cur && (cur + '\n\n' + b).length > size) {
      chunks.push(cur)
      cur = b
    } else {
      cur = cur ? `${cur}\n\n${b}` : b
    }
  }
  if (cur) chunks.push(cur)
  return chunks.filter((c) => c.trim().length >= 2)
}

/* =========================================================================
   三、入库
   ========================================================================= */

/**
 * 上传并入库：写 doc + doc_chunk，返回 {document, chunks}。
 * 任何解析失败都是 ParseError（路由层 400），不会写半条脏数据。
 */
export async function ingest({ filename, data, mime }) {
  const name = path.basename(String(filename || '').replace(/\\/g, '/')) || 'document.txt'
  const { text, mime: detected } = await extractText({ filename: name, data })

  if (!text.trim()) {
    throw new ParseError(
      '这个文件里没有可读取的文字（扫描版 PDF / 纯图片常见）。请换成文字版，或先转成 .docx / .txt。'
    )
  }

  const chunks = chunkText(text)
  if (!chunks.length) throw new ParseError('这个文件没有可用的正文内容。')

  let saved
  try {
    saved = saveUpload({ bucket: 'docs', filename: name, mime: String(mime || detected), data })
  } catch (e) {
    if (e instanceof UploadError || e?.name === 'UploadError') {
      throw new ParseError(e.message)
    }
    throw e
  }

  const document = repo.createDoc({
    id: saved.id,
    filename: name,
    mime: String(mime || detected),
    bytes: data.length,
    status: 'ready',
    text_len: text.length,
    storage_key: saved.storage_key
  })

  try {
    repo.insertChunks(document.id, chunks)
  } catch (e) {
    // 切块写失败就把 doc 一起撤掉，不留「有元数据、没内容」的空文档
    repo.deleteDoc(document.id)
    throw e
  }

  console.log(
    `[qa] 文档入库 ${name}（${data.length} 字节 → ${text.length} 字 / ${chunks.length} 块，doc=${document.id}）`
  )
  return { document: repo.getDoc(document.id), chunks: chunks.length }
}

/* =========================================================================
   四、从入学指引里抽「待办清单」草稿（POST /api/qa/tasks/extract）
   ========================================================================= */

const ITEM_START = /^\s*(?:\d+[.、)）]|[一二三四五六七八九十]+[、.)）]|[-*•·])\s*/
const CJK = /[\u4e00-\u9fa5]/

/** 从一行里捞日期，返回 ISO（+08:00 当日 17:00）或 null */
export function dueFromLine(line) {
  const s = asText(line)
  let m = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(s)
  let y
  let mo
  let d
  if (m) {
    y = Number(m[1])
    mo = Number(m[2])
    d = Number(m[3])
  } else {
    m = /(\d{1,2})\s*月\s*(\d{1,2})\s*日/.exec(s)
    if (!m) return null
    y = new Date().getFullYear()
    mo = Number(m[1])
    d = Number(m[2])
  }
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null
  const pad = (n) => String(n).padStart(2, '0')
  return `${y}-${pad(mo)}-${pad(d)}T17:00:00+08:00`
}

const TASK_HINT = /截止|之前|前完成|办理|提交|携带|材料|报到|注册|体检|缴费|申请|激活|登记|领取|预约|须|需/

/**
 * 从文档分块里抽「入学待办清单」草稿。
 * 只返回草稿，不落库（契约 §3.2）；辅导员在 QaDesk 里改完再 PUT /api/qa/tasks。
 */
export function tasksFromDoc(docId) {
  const chunks = repo.listChunks(docId)
  if (!chunks.length) return []

  const out = []
  const seen = new Set()
  for (const chunk of chunks) {
    const lines = asText(chunk.text).split(/\n+/)
    for (const raw of lines) {
      const line = asText(raw).replace(ITEM_START, '').trim()
      if (line.length < 4 || line.length > 160) continue
      const looksLikeItem = ITEM_START.test(raw) || TASK_HINT.test(line)
      if (!looksLikeItem) continue
      if (!CJK.test(line) && !/[a-z]{3,}/i.test(line)) continue

      const key = line.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)

      const isZh = CJK.test(line)
      out.push({
        title_zh: isZh ? line.slice(0, 80) : '',
        title_en: isZh ? '' : line.slice(0, 80),
        body_zh: isZh ? line : '',
        body_en: isZh ? '' : line,
        due_at: dueFromLine(line),
        sort: out.length
      })
      if (out.length >= 20) return out
    }
  }
  return out
}

/* =========================================================================
   五、multipart/form-data 解析（只处理单文件 + 少量文本字段）
   express 没有内置 multipart，契约只允许装 pdfjs-dist / mammoth，
   所以这里手写一份最小解析：边界扫描 + 头部解析，够用且没有原生依赖。
   ========================================================================= */

const CRLF = Buffer.from('\r\n\r\n')

/** 从 Content-Type 里取 boundary */
export function boundaryOf(contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(String(contentType || ''))
  return m ? (m[1] || m[2] || '').trim() : ''
}

/**
 * @param {Buffer} buf 原始请求体
 * @param {string} boundary Content-Type 里的 boundary
 * @returns {{fields: Record<string,string>, files: {field:string, filename:string, contentType:string, data:Buffer}[]}}
 */
export function parseMultipart(buf, boundary) {
  const fields = {}
  const files = []
  if (!Buffer.isBuffer(buf) || !buf.length || !boundary) return { fields, files }

  const delim = Buffer.from(`--${boundary}`)
  let pos = buf.indexOf(delim)

  while (pos !== -1) {
    pos += delim.length
    // 结束标记：--boundary--
    if (buf[pos] === 0x2d && buf[pos + 1] === 0x2d) break
    if (buf[pos] === 0x0d && buf[pos + 1] === 0x0a) pos += 2
    else if (buf[pos] === 0x0a) pos += 1

    const next = buf.indexOf(delim, pos)
    if (next === -1) break
    let end = next
    // 去掉分隔符前多余的 CRLF
    if (buf[end - 2] === 0x0d && buf[end - 1] === 0x0a) end -= 2
    else if (buf[end - 1] === 0x0a) end -= 1

    const part = buf.subarray(pos, end)
    const headerEnd = part.indexOf(CRLF)
    if (headerEnd === -1) {
      pos = next
      continue
    }

    const headerText = part.subarray(0, headerEnd).toString('utf8')
    const body = part.subarray(headerEnd + CRLF.length)
    const nameM = /name="([^"]*)"/i.exec(headerText)
    const fileStarM = /filename\*=(?:UTF-8''|utf-8'')([^;\r\n]+)/i.exec(headerText)
    const fileM = /filename="([^"]*)"/i.exec(headerText)
    const typeM = /content-type:\s*([^\r\n]+)/i.exec(headerText)
    const field = nameM ? nameM[1] : ''

    let parsedFilename = ''
    if (fileStarM) {
      try {
        parsedFilename = decodeURIComponent(fileStarM[1].trim().replace(/^"|"$/g, ''))
      } catch {
        parsedFilename = fileStarM[1]
      }
    } else if (fileM) {
      parsedFilename = fileM[1]
    }

    if (fileM || fileStarM) {
      files.push({
        field,
        filename: parsedFilename,
        contentType: typeM ? typeM[1].trim() : '',
        data: Buffer.from(body)
      })
    } else if (field) {
      fields[field] = body.toString('utf8')
    }

    pos = next
  }

  return { fields, files }
}

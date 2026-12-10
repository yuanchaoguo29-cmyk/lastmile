/* 本地文件存储与安全读取 —— 零外部依赖
 *
 * 所有上传文件落在 data/uploads/<bucket>/<id><ext>（与 DB_PATH 同级，
 * 备份 data/ 或挂载 /app/data 卷时一起落盘）。
 * 磁盘文件名只用 id + 安全小写扩展名，避免中文路径/跨平台编码/目录穿越问题；
 * 原始文件名保存在数据库元数据里，下载时通过 RFC 5987 filename* 还原。
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { uid } from './db.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const DATA_DIR = path.join(ROOT, 'data')
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'lastmile.db')
export const UPLOAD_ROOT = path.resolve(path.dirname(path.resolve(DB_PATH)), 'uploads')

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const MAX_FILE_BYTES = 25 * 1024 * 1024

export const MIME_BY_EXT = {
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

export const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp'])
export const DOC_EXTS = new Set(['.txt', '.md', '.pdf', '.docx'])
export const NOTICE_EXTS = new Set(Object.keys(MIME_BY_EXT))
export const INLINE_SAFE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.txt', '.md'])

export class UploadError extends Error {
  constructor(message, status = 400, code = 'UPLOAD_INVALID') {
    super(message)
    this.name = 'UploadError'
    this.status = status
    this.code = code
  }
}

export function cleanFilename(raw, fallback = 'file') {
  const base = path.basename(String(raw ?? '').replace(/\\/g, '/')).replace(/[\r\n\0<>:"/\\|?*]+/g, '_').trim()
  return (base || fallback).slice(0, 180)
}

function allowedSetFor(bucket) {
  if (bucket === 'images') return { exts: IMAGE_EXTS, maxBytes: MAX_IMAGE_BYTES, label: 'PNG / JPG / WEBP / GIF 图片' }
  if (bucket === 'docs') return { exts: DOC_EXTS, maxBytes: MAX_FILE_BYTES, label: '.txt / .md / .pdf / .docx' }
  if (bucket === 'notices') return { exts: NOTICE_EXTS, maxBytes: MAX_FILE_BYTES, label: 'PDF / Word / Excel / PPT / 图片 / TXT / ZIP' }
  throw new UploadError('未知存储分类', 400, 'INVALID_BUCKET')
}

/** 校验并落盘，返回元信息（不含绝对路径） */
export function saveUpload({ bucket, id, filename, mime, data }) {
  const rule = allowedSetFor(bucket)
  const displayName = cleanFilename(filename, bucket === 'images' ? 'image.png' : 'document')
  const ext = path.extname(displayName).toLowerCase()

  if (!ext || !rule.exts.has(ext)) {
    throw new UploadError(`不支持这种文件格式（${ext || '无扩展名'}），请上传 ${rule.label}。`)
  }
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data || [])
  if (!buf.length) {
    throw new UploadError('文件是空的，请重新选择后再传。')
  }
  if (buf.length > rule.maxBytes) {
    const mb = Math.round(rule.maxBytes / 1024 / 1024)
    throw new UploadError(`文件太大，最多支持 ${mb} MB。`, 413, 'FILE_TOO_LARGE')
  }

  const fileId = id ? String(id).replace(/[^a-zA-Z0-9_-]/g, '') : uid(bucket === 'images' ? 'img' : 'att')
  const storedName = `${fileId}${ext}`
  const bucketDir = path.join(UPLOAD_ROOT, bucket)
  fs.mkdirSync(bucketDir, { recursive: true })
  const absPath = path.join(bucketDir, storedName)
  fs.writeFileSync(absPath, buf)

  const storageKey = `${bucket}/${storedName}`
  const resolvedMime = MIME_BY_EXT[ext] || String(mime || 'application/octet-stream')

  return {
    id: fileId,
    filename: displayName,
    mime: resolvedMime,
    bytes: buf.length,
    storage_key: storageKey,
    url: `/api/files/${bucket}/${storedName}`
  }
}

/** 根据 storage_key 解析磁盘绝对路径（防目录穿越） */
export function resolveUploadPath(storageKey) {
  const rel = String(storageKey || '').replace(/\\/g, '/').replace(/^\/+/, '')
  const parts = rel.split('/').filter(Boolean)
  if (parts.length !== 2) return null
  const [bucket, name] = parts
  if (!['docs', 'images', 'notices'].includes(bucket)) return null
  if (!/^[a-zA-Z0-9_-]+\.[a-z0-9]+$/i.test(name)) return null
  const abs = path.resolve(UPLOAD_ROOT, bucket, name)
  if (!abs.startsWith(UPLOAD_ROOT + path.sep)) return null
  return abs
}

export function removeUpload(storageKey) {
  const abs = resolveUploadPath(storageKey)
  if (!abs) return false
  try {
    fs.unlinkSync(abs)
    return true
  } catch {
    return false
  }
}

/** 构造 RFC 5987 Content-Disposition，兼容中文与英文文件名 */
export function sendStoredFile(res, { storageKey, downloadName, mime, forceDownload = false }) {
  const abs = resolveUploadPath(storageKey)
  if (!abs || !fs.existsSync(abs)) {
    return res.status(404).json({ error: { code: 'FILE_NOT_FOUND', message: '文件不存在或已被删除' } })
  }
  const ext = path.extname(abs).toLowerCase()
  const contentType = MIME_BY_EXT[ext] || mime || 'application/octet-stream'
  const safeName = cleanFilename(downloadName || path.basename(abs))
  const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_') || `file${ext}`
  const encodedName = encodeURIComponent(safeName)
  const dispositionType = !forceDownload && INLINE_SAFE_EXTS.has(ext) ? 'inline' : 'attachment'

  res.setHeader('Content-Type', contentType)
  res.setHeader('Content-Disposition', `${dispositionType}; filename="${asciiFallback}"; filename*=UTF-8''${encodedName}`)
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
  res.setHeader('Cache-Control', 'public, max-age=3600')
  return res.sendFile(abs)
}

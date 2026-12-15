/* 辅导员问答台（#/c/ask）：知识库 / 资料库 / 待解决，Tab 1 下面挂着折叠的入学待办清单。
   数据只走 /api/qa/*，鉴权沿用 x-counselor-user + x-counselor-key（localStorage 里那份）。
   通用零件复用 ui.jsx（Btn / Eyebrow / Empty / Skel / Bar / LangTag）和 counselor.css；
   本页自有样式全在 styles/qa-desk.css，前缀 lm-qa-*。
   后端按 docs/merge-contract.md 的字段返回；这里每个响应都兜一层空数组 / 空串，缺字段不白屏。 */

import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import {
  errText,
  fmtDateTime,
  fmtRel,
  fromLocalInput,
  isAuthError,
  toLocalInput
} from './helpers.js'
import { Bar, Btn, Empty, ErrBar, Eyebrow, LangTag, Skel } from './ui.jsx'
import NavTabs from './NavTabs.jsx'
import WeChatHint from './WeChatHint.jsx'
import '../styles/qa-desk.css'

const KEY_LS = 'lm.counselor_key'
const USER_LS = 'lm.counselor_user'

const AUTH_TEXT = '账号或密钥失效，回工作站重新登录后再进来'

/* ---------- 取数 ---------- */

function lsGet(key) {
  try {
    return localStorage.getItem(key) || ''
  } catch {
    return ''
  }
}

/* 中文用户名进不了 HTTP 头：和 lib/api.js 一样先 percent-encode，服务端再还原 */
function encUser(v) {
  try {
    return encodeURIComponent(String(v || '').trim())
  } catch {
    return ''
  }
}

async function req(path, { method = 'GET', body } = {}) {
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const key = lsGet(KEY_LS)
  if (key) headers['x-counselor-key'] = key
  const user = encUser(lsGet(USER_LS))
  if (user) headers['x-counselor-user'] = user

  let res
  try {
    res = await fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  } catch {
    throw new Error('连不上服务器，检查后端是否在运行')
  }

  const text = await res.text()
  let data = {}
  if (text) {
    try {
      data = JSON.parse(text)
    } catch {
      throw new Error('服务器返回了非 JSON 内容：' + text.slice(0, 120))
    }
  }
  if (!res.ok) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`)
    err.status = res.status
    err.code = data?.error?.code || ''
    throw err
  }
  return data
}

/* 上传走 XHR：fetch 没有上传进度事件。返回 { document } 那个响应体。 */
function uploadDoc(file, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData()
    fd.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/qa/documents')
    const headers = {}
    const key = lsGet(KEY_LS)
    if (key) headers['x-counselor-key'] = key
    const user = encUser(lsGet(USER_LS))
    if (user) headers['x-counselor-user'] = user
    Object.keys(headers).forEach((k) => xhr.setRequestHeader(k, headers[k]))

    xhr.upload.onprogress = (e) => {
      if (onProgress && e.lengthComputable && e.total > 0) {
        onProgress(Math.min(99, Math.round((e.loaded / e.total) * 100)))
      }
    }
    xhr.onload = () => {
      let data = {}
      try {
        data = JSON.parse(xhr.responseText || '{}')
      } catch {
        /* 非 JSON 的错误页：下面按状态码兜底 */
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data)
        return
      }
      const err = new Error(data?.error?.message || `HTTP ${xhr.status}`)
      err.status = xhr.status
      err.code = data?.error?.code || ''
      reject(err)
    }
    xhr.onerror = () => reject(new Error('上传中断，检查网络或后端是否在运行'))
    xhr.send(fd)
  })
}

function uploadImage(file) {
  return new Promise((resolve, reject) => {
    const fd = new FormData()
    fd.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/qa/images')
    const key = lsGet(KEY_LS)
    if (key) xhr.setRequestHeader('x-counselor-key', key)
    const user = encUser(lsGet(USER_LS))
    if (user) xhr.setRequestHeader('x-counselor-user', user)

    xhr.onload = () => {
      let data = {}
      try {
        data = JSON.parse(xhr.responseText || '{}')
      } catch {}
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data)
        return
      }
      const err = new Error(data?.error?.message || `HTTP ${xhr.status}`)
      err.status = xhr.status
      err.code = data?.error?.code || ''
      reject(err)
    }
    xhr.onerror = () => reject(new Error('图片上传中断，检查网络或后端是否在运行'))
    xhr.send(fd)
  })
}

/* 一个路径一次请求：path 变了或 reload() 了就重取。
   err 已经翻成人话，auth 为真时页面给一个「回工作站」的出口。 */
function useGet(path) {
  const [state, setState] = useState({ data: null, loading: true, err: '', auth: false })
  const [n, setN] = useState(0)

  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true, err: '', auth: false }))
    req(path)
      .then((data) => {
        if (alive) setState({ data, loading: false, err: '', auth: false })
      })
      .catch((e) => {
        if (!alive) return
        const auth = isAuthError(e)
        setState((s) => ({
          data: s.data,
          loading: false,
          err: auth ? AUTH_TEXT : errText(e),
          auth
        }))
      })
    return () => {
      alive = false
    }
  }, [path, n])

  return { ...state, reload: () => setN((x) => x + 1) }
}

/* ---------- 小工具 ---------- */

const str = (v) => (v === null || v === undefined ? '' : String(v))

function listOf(data, key) {
  if (Array.isArray(data)) return data
  const v = data && typeof data === 'object' ? data[key] : null
  return Array.isArray(v) ? v : []
}

/* 正文前 60 字，折掉换行和多余空格 */
function preview(text, n = 60) {
  const flat = str(text).replace(/\s+/g, ' ').trim()
  return flat.length > n ? `${flat.slice(0, n)}…` : flat
}

function bytesText(n) {
  const v = Number(n) || 0
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  return `${(v / 1024 / 1024).toFixed(1)} MB`
}

function authErrText(e) {
  return isAuthError(e) ? AUTH_TEXT : errText(e)
}

const EMPTY_FORM = {
  title_zh: '',
  title_en: '',
  body_zh: '',
  body_en: '',
  source_url: '',
  images: []
}

/* 标题 + 正文各至少一种语言，才允许保存 */
function formReady(f) {
  const title = str(f?.title_zh || f?.title_en).trim()
  const body = str(f?.body_zh || f?.body_en).trim()
  return Boolean(title && body)
}

function normImages(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((x) => x && typeof x === 'object' && typeof x.url === 'string' && x.url)
    .map((x) => ({
      id: str(x.id),
      filename: str(x.filename) || '图片',
      url: str(x.url),
      mime: str(x.mime),
      bytes: Number(x.bytes) || 0,
      storage_key: str(x.storage_key)
    }))
}

function normEntry(e) {
  const o = e && typeof e === 'object' ? e : {}
  return {
    id: str(o.id),
    title_zh: str(o.title_zh || o.title),
    title_en: str(o.title_en),
    body_zh: str(o.body_zh || o.body),
    body_en: str(o.body_en),
    source_url: str(o.source_url),
    source_label: str(o.source_label),
    images: normImages(o.images),
    updated_at: str(o.updated_at || o.created_at)
  }
}

function normDoc(d) {
  const o = d && typeof d === 'object' ? d : {}
  return {
    id: str(o.id),
    filename: str(o.filename) || '未命名文件',
    mime: str(o.mime),
    bytes: Number(o.bytes) || 0,
    status: str(o.status),
    text_len: Number(o.text_len) || 0,
    has_file: Boolean(o.has_file),
    url: str(o.url),
    uploaded_at: str(o.uploaded_at)
  }
}

function normItem(it) {
  const o = it && typeof it === 'object' ? it : {}
  return {
    id: str(o.id),
    question: str(o.question),
    lang: str(o.lang) || 'zh',
    count: Number(o.count) || 1,
    first_at: str(o.first_at),
    last_at: str(o.last_at),
    status: str(o.status)
  }
}

function normTask(t) {
  const o = t && typeof t === 'object' ? t : {}
  return {
    id: str(o.id),
    title_zh: str(o.title_zh),
    title_en: str(o.title_en),
    body_zh: str(o.body_zh),
    body_en: str(o.body_en),
    due_at: str(o.due_at),
    sort: Number(o.sort) || 0
  }
}

/* ---------- 通用零件 ---------- */

function LoadErr({ err, auth, onRetry }) {
  if (!err) return null
  return (
    <div className="lm-qa-loaderr">
      <ErrBar message={err} onRetry={onRetry} />
      {auth ? (
        <a className="lm-counselor-btn is-ghost is-sm" href="#/c">
          回工作站
        </a>
      ) : null}
    </div>
  )
}

function Field({ id, label, value, onChange, rows = 0, placeholder }) {
  return (
    <div className="lm-qa-field">
      <label className="lm-qa-label" htmlFor={id}>
        {label}
      </label>
      {rows > 0 ? (
        <textarea
          id={id}
          className="lm-counselor-textarea lm-qa-ta"
          rows={rows}
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          className="lm-counselor-input"
          value={value}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}

/* 四语字段：知识库编辑器与「转成知识库」弹窗共用 */
function KbFields({ value, onChange, idPrefix = 'lm-qa-kb' }) {
  const set = (k, v) => onChange({ ...value, [k]: v })
  return (
    <>
      <Field
        id={`${idPrefix}-tzh`}
        label="标题 · 中文"
        value={value.title_zh}
        placeholder="如：居留许可什么时候办"
        onChange={(v) => set('title_zh', v)}
      />
      <Field
        id={`${idPrefix}-ten`}
        label="标题 · ENGLISH"
        value={value.title_en}
        placeholder="When to apply for the residence permit"
        onChange={(v) => set('title_en', v)}
      />
      <Field
        id={`${idPrefix}-bzh`}
        label="正文 · 中文"
        rows={5}
        value={value.body_zh}
        placeholder="写标准答案，学生一问就直接用这段"
        onChange={(v) => set('body_zh', v)}
      />
      <Field
        id={`${idPrefix}-ben`}
        label="正文 · ENGLISH"
        rows={5}
        value={value.body_en}
        placeholder="English answer（可留空）"
        onChange={(v) => set('body_en', v)}
      />
    </>
  )
}

function GlobeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.6" />
      <path
        d="M3 12h18M12 3c2.6 2.9 2.6 15.1 0 18M12 3c-2.6 2.9-2.6 15.1 0 18"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  )
}

function DocState({ doc }) {
  const s = str(doc.status).toLowerCase()
  const map = {
    ready: ['ok', '可检索'],
    done: ['ok', '可检索'],
    ok: ['ok', '可检索'],
    processing: ['busy', '抽取中'],
    pending: ['busy', '待处理'],
    queued: ['busy', '排队中'],
    failed: ['bad', '抽取失败'],
    error: ['bad', '抽取失败']
  }
  const hit = map[s]
  const tone = hit ? hit[0] : doc.text_len > 0 ? 'ok' : 'busy'
  const label = hit ? hit[1] : doc.text_len > 0 ? '可检索' : '还没抽字'
  return <span className={`lm-qa-doctag is-${tone}`}>{label}</span>
}

/* 条目配图上传与预览（label + 视觉隐藏 input，兼容 iOS 相册与「文件」App） */
function ImagesEditor({ images, onChange }) {
  const inputId = useId()
  const list = normImages(images)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  async function onPick(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (!files.length) return
    setErr('')
    setBusy(true)
    let next = list.slice()
    try {
      for (const file of files) {
        if (!/\.(png|jpe?g|webp|gif)$/i.test(file.name) && !/^image\/(png|jpe?g|webp|gif)$/i.test(file.type)) {
          throw new Error('只支持 PNG / JPG / WEBP / GIF 图片')
        }
        const res = await uploadImage(file)
        if (res && res.image) {
          next = next.concat([res.image])
          onChange(next)
        }
      }
    } catch (e2) {
      setErr(authErrText(e2))
    } finally {
      setBusy(false)
    }
  }

  function remove(idx) {
    onChange(list.filter((_, i) => i !== idx))
  }

  return (
    <div className="lm-qa-field">
      <div className="lm-qa-imgbar">
        <span className="lm-qa-label">配图 · PNG/JPG/WEBP/GIF</span>
        <label htmlFor={inputId} className={`lm-counselor-btn is-sm${busy ? ' is-disabled' : ''}`}>
          {busy ? '上传中…' : '+ 上传图片'}
        </label>
        <input
          id={inputId}
          type="file"
          accept="image/*"
          multiple
          className="lm-qa-file"
          disabled={busy}
          onChange={onPick}
        />
      </div>
      {err ? <p className="lm-qa-formerr">{err}</p> : null}
      {list.length ? (
        <div className="lm-qa-imgs">
          {list.map((img, i) => (
            <div className="lm-qa-imgcard" key={img.id || `${img.url}-${i}`}>
              <a href={img.url} target="_blank" rel="noreferrer" title={img.filename}>
                <img src={img.url} alt={img.filename} />
              </a>
              <button
                type="button"
                className="lm-qa-imgdel"
                title="删掉这张图"
                aria-label={`删掉图片 ${img.filename}`}
                onClick={() => remove(i)}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/* ---------- 统一 Tab 1 · 资料库（手动条目 + 上传原文件 + 入学待办） ---------- */

function LibraryPane({ docs, docsLoading, docsErr, docsAuth, reloadDocs }) {
  const docInputId = useId()
  const [q, setQ] = useState('')
  const [dq, setDq] = useState('')
  const [sel, setSel] = useState(null) /* { id, mode:'create'|'edit', form, updated_at } */
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [formErr, setFormErr] = useState('')
  const [msg, setMsg] = useState('')
  const [up, setUp] = useState(null) /* { name, pct } */
  const [delDocId, setDelDocId] = useState('')

  /* 搜索防抖：停下 260ms 再打接口，别每敲一个字查一次 */
  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), q.trim() ? 260 : 0)
    return () => clearTimeout(t)
  }, [q])

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 5000)
    return () => clearTimeout(t)
  }, [msg])

  const { data, loading, err, auth, reload } = useGet(
    `/api/qa/kb?q=${encodeURIComponent(dq)}&limit=100`
  )
  const entries = useMemo(() => listOf(data, 'entries').map(normEntry), [data])
  const total = Number(data?.total) || entries.length

  /* 文档按搜索词在前端同步过滤（模糊包含字符即可） */
  const filteredDocs = useMemo(() => {
    const kw = dq.toLowerCase()
    if (!kw) return docs
    return docs.filter((d) => String(d.filename || '').toLowerCase().includes(kw))
  }, [docs, dq])

  function openCreate() {
    setSel({ id: '', mode: 'create', form: { ...EMPTY_FORM }, updated_at: '' })
    setFormErr('')
  }

  function openEdit(e) {
    setSel({
      id: e.id,
      mode: 'edit',
      updated_at: e.updated_at,
      form: {
        title_zh: e.title_zh,
        title_en: e.title_en,
        body_zh: e.body_zh,
        body_en: e.body_en,
        source_url: e.source_url || '',
        images: normImages(e.images)
      }
    })
    setFormErr('')
  }

  function closeSide() {
    setSel(null)
    setFormErr('')
  }

  async function save() {
    if (!sel || saving) return
    if (!formReady(sel.form)) {
      setFormErr('标题和正文至少各填一种语言')
      return
    }
    setSaving(true)
    setFormErr('')
    const body = {
      title_zh: sel.form.title_zh.trim(),
      title_en: sel.form.title_en.trim(),
      body_zh: sel.form.body_zh.trim(),
      body_en: sel.form.body_en.trim(),
      /* 空串 = 清掉链接；非 http(s) 的由服务端再抹一次 */
      source_url: str(sel.form.source_url).trim(),
      images: normImages(sel.form.images)
    }
    try {
      const out =
        sel.mode === 'create'
          ? await req('/api/qa/kb', { method: 'POST', body })
          : await req(`/api/qa/kb/${encodeURIComponent(sel.id)}`, { method: 'PATCH', body })
      const saved = normEntry(out && out.entry)
      if (sel.mode === 'create') {
        setQ('')
        setDq('')
      }
      setSel({
        id: saved.id || sel.id,
        mode: 'edit',
        updated_at: saved.updated_at,
        form: {
          title_zh: saved.title_zh || body.title_zh,
          title_en: saved.title_en || body.title_en,
          body_zh: saved.body_zh || body.body_zh,
          body_en: saved.body_en || body.body_en,
          source_url: saved.source_url,
          images: normImages(saved.images)
        }
      })
      setMsg(sel.mode === 'create' ? '已新建条目，学生端可立即检索' : '已保存')
      reload()
    } catch (e) {
      setFormErr(authErrText(e))
    } finally {
      setSaving(false)
    }
  }

  async function del() {
    if (!sel || sel.mode !== 'edit' || deleting) return
    if (!window.confirm('删掉这条资料条目？学生之后就搜不到了。')) return
    setDeleting(true)
    setFormErr('')
    try {
      await req(`/api/qa/kb/${encodeURIComponent(sel.id)}`, { method: 'DELETE' })
      closeSide()
      setMsg('已删除条目')
      reload()
    } catch (e) {
      setFormErr(authErrText(e))
    } finally {
      setDeleting(false)
    }
  }

  async function onPickDoc(e) {
    const file = e.target.files && e.target.files[0]
    e.target.value = ''
    if (!file) return
    if (!/\.(txt|md|pdf|docx)$/i.test(file.name)) {
      setMsg('只支持 .txt / .md / .pdf / .docx 文档')
      return
    }
    setMsg('')
    setUp({ name: file.name, pct: 0 })
    try {
      await uploadDoc(file, (pct) => setUp({ name: file.name, pct }))
      setUp(null)
      setMsg(`已上传并切分 ${file.name}（学生端也可直接查看原文件）`)
      reloadDocs()
    } catch (e2) {
      setUp(null)
      setMsg(authErrText(e2))
    }
  }

  async function onDeleteDoc(d) {
    if (delDocId) return
    if (!window.confirm(`删掉「${d.filename}」？原文件和切分片段会一起删掉。`)) return
    setDelDocId(d.id)
    try {
      await req(`/api/qa/documents/${encodeURIComponent(d.id)}`, { method: 'DELETE' })
      setMsg(`已删除 ${d.filename}`)
      reloadDocs()
    } catch (e) {
      setMsg(authErrText(e))
    } finally {
      setDelDocId('')
    }
  }

  return (
    <div className="lm-qa-pane">
      <div className="lm-qa-toolbar">
        <input
          className="lm-counselor-input lm-qa-search"
          type="search"
          value={q}
          placeholder="模糊搜条目标题、正文或已传文件，中英文都行"
          aria-label="搜索资料库"
          onChange={(e) => setQ(e.target.value)}
        />
        <Btn variant="primary" onClick={openCreate}>
          + 新建条目
        </Btn>
        <label
          htmlFor={docInputId}
          className={`lm-counselor-btn is-md${up ? ' is-disabled' : ''}`}
        >
          {up ? '上传中…' : '上传原文件'}
        </label>
        <input
          id={docInputId}
          type="file"
          className="lm-qa-file"
          disabled={Boolean(up)}
          onChange={onPickDoc}
        />
        <WeChatHint />
      </div>

      <div className="lm-qa-toolbar-note">
        <span className="lm-qa-hint">
          {dq
            ? `命中 ${entries.length} 条条目 / ${filteredDocs.length} 份文件`
            : `共 ${total} 条条目 · ${docs.length} 份文件 · 支持 .txt / .md / .pdf / .docx（自动切段，学生可见原文件；iPhone 请点「选取文件」→「浏览」）`}
        </span>
        {msg ? <span className="lm-qa-msg">{msg}</span> : null}
      </div>

      {up ? (
        <div className="lm-qa-upload">
          <div className="lm-qa-upload-head">
            <span className="lm-qa-upload-name">{up.name}</span>
            <span className="lm-qa-upload-pct">
              {up.pct >= 99 ? '保存原文件并抽取切段…' : `上传中 ${up.pct}%`}
            </span>
          </div>
          <Bar value={up.pct} total={100} />
        </div>
      ) : null}

      <LoadErr err={err || docsErr} auth={auth || docsAuth} onRetry={() => { reload(); reloadDocs() }} />

      {/* 条目与原文件：平级的左右两块 */}
      <div className="lm-qa-libgrid">
      {/* 手动条目 + 侧边编辑 */}
      <div className={`lm-qa-kb${sel ? ' is-split' : ''}`}>
        <div className="lm-qa-kb-main">
          {loading && !entries.length ? (
            <div className="lm-qa-skelwrap">
              <Skel rows={4} />
            </div>
          ) : entries.length ? (
            <div className="lm-qa-kblist">
              {entries.map((e, i) => (
                <button
                  type="button"
                  key={e.id || `kb-${i}`}
                  className={`lm-qa-kbrow${sel && sel.id && sel.id === e.id ? ' is-on' : ''}`}
                  onClick={() => openEdit(e)}
                >
                  <span className="lm-qa-kbrow-top">
                    <span className="lm-qa-kbrow-head">
                      <span className="lm-qa-kbrow-title">{e.title_zh || e.title_en || '（无标题）'}</span>
                      {e.images && e.images.length ? (
                        <span className="lm-qa-doctag is-ok" title={`含 ${e.images.length} 张配图`}>
                          图×{e.images.length}
                        </span>
                      ) : null}
                      {e.source_url ? (
                        <span
                          className="lm-qa-kbrow-link"
                          role="img"
                          aria-label="已配官网链接"
                          title={`已配官网链接：${e.source_url}`}
                        >
                          <GlobeIcon />
                        </span>
                      ) : null}
                    </span>
                    <span className="lm-qa-kbrow-time">{e.updated_at ? fmtDateTime(e.updated_at) : '—'}</span>
                  </span>
                  {e.title_zh && e.title_en ? (
                    <span className="lm-qa-kbrow-en">{e.title_en}</span>
                  ) : null}
                  <span className="lm-qa-kbrow-body">
                    {preview(e.body_zh || e.body_en) || '（正文为空）'}
                  </span>
                </button>
              ))}
            </div>
          ) : err ? null : (
            <Empty
              label="ENTRIES · EMPTY"
              title={dq ? `没搜到匹配「${dq}」的条目` : '还没有手动条目'}
              hint={
                dq
                  ? '换个词试试，或者直接新建一条。'
                  : '点「+ 新建条目」可写中英文解答并上传配图，学生提问会模糊检索命中。'
              }
              action={
                dq ? null : (
                  <Btn variant="primary" onClick={openCreate}>
                    新建第一条
                  </Btn>
                )
              }
            />
          )}
        </div>

        {sel ? (
          <aside className="lm-qa-side" aria-label="资料条目编辑">
            <div className="lm-qa-side-head">
              <Eyebrow>{sel.mode === 'create' ? 'NEW · 新建条目' : 'ENTRY · 编辑条目'}</Eyebrow>
              <button type="button" className="lm-qa-side-x" onClick={closeSide} aria-label="收起编辑器">
                ×
              </button>
            </div>

            <KbFields value={sel.form} onChange={(form) => setSel({ ...sel, form })} />

            <ImagesEditor
              images={sel.form.images}
              onChange={(images) => setSel({ ...sel, form: { ...sel.form, images } })}
            />

            <Field
              id="lm-qa-kb-src"
              label="官网链接 · 可空"
              value={str(sel.form.source_url)}
              placeholder="https://…（只接受 http / https）"
              onChange={(v) => setSel({ ...sel, form: { ...sel.form, source_url: v } })}
            />
            <p className="lm-qa-hint">
              填了链接，学生看到的回答卡片上会多一个「查看官网原文」；留空就不显示。
            </p>

            {formErr ? (
              <p className="lm-qa-formerr" role="alert">
                {formErr}
              </p>
            ) : null}

            <div className="lm-qa-side-foot">
              <Btn
                variant="primary"
                size="sm"
                onClick={save}
                disabled={saving || !formReady(sel.form)}
              >
                {saving ? '保存中…' : '保存'}
              </Btn>
              <Btn size="sm" onClick={closeSide} disabled={saving || deleting}>
                取消
              </Btn>
              {sel.mode === 'edit' ? (
                <Btn
                  size="sm"
                  className="lm-qa-danger"
                  onClick={del}
                  disabled={saving || deleting}
                >
                  {deleting ? '删除中…' : '删除'}
                </Btn>
              ) : null}
            </div>

            {sel.mode === 'edit' && sel.updated_at ? (
              <p className="lm-qa-hint">更新于 {fmtDateTime(sel.updated_at)}</p>
            ) : null}
          </aside>
        ) : null}
      </div>

      {/* 已上传原文件（自动切块 + 学生端可见） */}
      <section className="lm-qa-docssec" aria-label="已上传原文件">
        <div className="lm-qa-docssec-head">
          <span className="lm-counselor-eyebrow">FILES · 已上传原文件（学生端可直接打开/下载）</span>
          <span className="lm-qa-hint">{filteredDocs.length} 份</span>
        </div>

        {docsLoading && !docs.length ? (
          <div className="lm-qa-skelwrap">
            <Skel rows={3} />
          </div>
        ) : filteredDocs.length ? (
          <div className="lm-qa-kblist">
            {filteredDocs.map((d) => (
              <div key={d.id || d.filename} className="lm-qa-kbrow is-file">
                {d.url ? (
                  <a
                    className="lm-qa-kbrow-top"
                    href={d.url}
                    target="_blank"
                    rel="noreferrer"
                    title={`打开预览：${d.filename}`}
                  >
                    <span className="lm-qa-kbrow-head">
                      <span className="lm-qa-kbrow-title">{d.filename}</span>
                      <DocState doc={d} />
                    </span>
                    <span className="lm-qa-kbrow-time">{d.uploaded_at ? fmtDateTime(d.uploaded_at) : '—'}</span>
                  </a>
                ) : (
                  <span className="lm-qa-kbrow-top is-missing">
                    <span className="lm-qa-kbrow-head">
                      <span className="lm-qa-kbrow-title">{d.filename}</span>
                      <span className="lm-qa-doctag is-warn" title="这条记录没有保存原文件，无法预览或下载">
                        原文件缺失
                      </span>
                    </span>
                    <span className="lm-qa-kbrow-time">{d.uploaded_at ? fmtDateTime(d.uploaded_at) : '—'}</span>
                  </span>
                )}
                <span className="lm-qa-kbrow-body">
                  {bytesText(d.bytes)}
                  {d.text_len ? ` · 已抽取 ${d.text_len.toLocaleString('zh-CN')} 字` : ' · 未抽取文字'}
                  {d.url ? '' : ' · 请删掉这一条后重新上传'}
                </span>
                <span className="lm-qa-kbrow-actions">
                  <button
                    type="button"
                    className="lm-counselor-iconbtn is-mini is-danger"
                    title="删除这份文档"
                    aria-label={`删除 ${d.filename}`}
                    disabled={delDocId === d.id}
                    onClick={() => onDeleteDoc(d)}
                  >
                    {delDocId === d.id ? '…' : '×'}
                  </button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="lm-qa-hint">
            {dq
              ? `没有文件名包含「${dq}」的文件。`
              : '还没上传原文件。点右上角「上传原文件」，会自动切段参与检索，同时在学生端公开可见。'}
          </p>
        )}
      </section>
      </div>

      <TasksSection docs={docs} />
    </div>
  )
}

/* ---------- 入学待办清单（Tab 1 下方，折叠） ---------- */

let rowSeq = 0

function makeRow(t) {
  rowSeq += 1
  const o = t && typeof t === 'object' ? t : {}
  return {
    _k: rowSeq,
    id: str(o.id),
    title_zh: str(o.title_zh),
    title_en: str(o.title_en),
    body_zh: str(o.body_zh),
    body_en: str(o.body_en),
    dueLocal: toLocalInput(o.due_at)
  }
}

function TasksSection({ docs }) {
  const { data, loading, err, auth, reload } = useGet('/api/qa/tasks')
  const saved = useMemo(
    () => listOf(data, 'tasks').map(normTask).sort((a, b) => a.sort - b.sort),
    [data]
  )

  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState([])
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [docId, setDocId] = useState('')
  const [visible, setVisible] = useState(true)
  const [visBusy, setVisBusy] = useState(false)

  useEffect(() => {
    let alive = true
    req('/api/qa/settings')
      .then((d) => {
        if (alive && d && typeof d.tasks_visible === 'boolean') setVisible(d.tasks_visible)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  async function toggleVisible() {
    const next = !visible
    setVisBusy(true)
    try {
      const d = await req('/api/qa/settings', { method: 'PATCH', body: { tasks_visible: next } })
      setVisible(d && typeof d.tasks_visible === 'boolean' ? d.tasks_visible : next)
      setMsg(next ? '学生端已展示入学待办（置顶）' : '学生端已隐藏入学待办')
    } catch (e) {
      setMsg('没保存上：' + (e?.message || e))
    } finally {
      setVisBusy(false)
    }
  }
  const [extracting, setExtracting] = useState(false)

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 6000)
    return () => clearTimeout(t)
  }, [msg])

  function startEdit(list) {
    setRows((list || saved).map(makeRow))
    setEditing(true)
    setOpen(true)
    setMsg('')
  }

  function cancelEdit() {
    setEditing(false)
    setRows([])
    setMsg('')
  }

  function patchRow(k, key, val) {
    setRows((rs) => rs.map((r) => (r._k === k ? { ...r, [key]: val } : r)))
  }

  function addRow() {
    setRows((rs) => [...rs, makeRow({})])
  }

  function dropRow(k) {
    setRows((rs) => rs.filter((r) => r._k !== k))
  }

  async function save() {
    if (saving) return
    const tasks = rows
      .filter((r) => r.title_zh.trim() || r.title_en.trim())
      .map((r, i) => ({
        ...(r.id ? { id: r.id } : {}),
        title_zh: r.title_zh.trim(),
        title_en: r.title_en.trim(),
        /* 抽出来的说明文字原样带回，别在保存时丢掉 */
        body_zh: r.body_zh,
        body_en: r.body_en,
        due_at: r.dueLocal ? fromLocalInput(r.dueLocal) : null,
        sort: i
      }))
    if (!tasks.length) {
      setMsg('至少留一条待办')
      return
    }
    setSaving(true)
    setMsg('')
    try {
      await req('/api/qa/tasks', { method: 'PUT', body: { tasks } })
      setEditing(false)
      setRows([])
      setMsg(`已保存 ${tasks.length} 条，学生页同步生效`)
      reload()
    } catch (e) {
      setMsg(authErrText(e))
    } finally {
      setSaving(false)
    }
  }

  async function extract() {
    if (!docId || extracting) return
    if (editing && rows.length && !window.confirm('现在的草稿会被抽出结果覆盖，继续？')) return
    setExtracting(true)
    setMsg('')
    try {
      const out = await req('/api/qa/tasks/extract', {
        method: 'POST',
        body: { doc_id: docId }
      })
      const draft = listOf(out, 'tasks').map(makeRow)
      if (!draft.length) {
        setMsg('这份文档里没抽出待办，换一份再试')
        return
      }
      setRows(draft)
      setEditing(true)
      setOpen(true)
      setMsg(`抽出 ${draft.length} 条草稿，核对后点「保存清单」才生效`)
    } catch (e) {
      setMsg(authErrText(e))
    } finally {
      setExtracting(false)
    }
  }

  return (
    <section className="lm-qa-tasks" aria-label="入学待办清单">
      <div className="lm-qa-tasks-head">
        <button
          type="button"
          className="lm-qa-tasks-toggle"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          <span className="lm-qa-caret" aria-hidden="true">
            {open ? '▾' : '▸'}
          </span>
          {/* 按钮里只能放行内内容，所以这里用 span 复刻 Eyebrow 的样式 */}
          <span className="lm-counselor-eyebrow">TASKS · 入学待办清单</span>
        </button>
        <div className="lm-qa-tasks-headacts">
          <span className="lm-qa-hint">
            {editing ? '编辑中 · 未保存' : saved.length ? `${saved.length} 条` : '空'}
          </span>
          <label className="lm-qa-vis" title="关闭后学生端看不到入学待办">
            <input
              type="checkbox"
              checked={visible}
              disabled={visBusy}
              onChange={toggleVisible}
            />
            <span>学生端展示</span>
          </label>
          {editing ? null : (
            <Btn size="sm" onClick={() => startEdit(saved)}>
              编辑
            </Btn>
          )}
        </div>
      </div>

      {open ? (
        <div className="lm-qa-tasks-body">
          <LoadErr err={err} auth={auth} onRetry={reload} />

          <div className="lm-qa-extract">
            <select
              className="lm-counselor-input lm-qa-select"
              value={docId}
              aria-label="选择入学指引文档"
              onChange={(e) => setDocId(e.target.value)}
            >
              <option value="">选一份已上传的入学指引</option>
              {docs.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.filename}
                </option>
              ))}
            </select>
            <Btn
              variant="amber"
              size="sm"
              onClick={extract}
              disabled={!docId || extracting}
            >
              {extracting ? '抽取中…' : '从入学指引自动生成'}
            </Btn>
            {msg ? <span className="lm-qa-msg">{msg}</span> : null}
          </div>

          {editing ? (
            <div className="lm-qa-taskedit">
              {rows.map((r, i) => (
                <div className="lm-qa-taskrow is-edit" key={r._k}>
                  <span className="lm-qa-taskno">{i + 1}</span>
                  <div className="lm-qa-taskfields">
                    <input
                      className="lm-counselor-input"
                      value={r.title_zh}
                      placeholder="中文标题（至少填一种）"
                      aria-label={`第 ${i + 1} 条中文标题`}
                      onChange={(e) => patchRow(r._k, 'title_zh', e.target.value)}
                    />
                    <input
                      className="lm-counselor-input"
                      value={r.title_en}
                      placeholder="English title"
                      aria-label={`第 ${i + 1} 条英文标题`}
                      onChange={(e) => patchRow(r._k, 'title_en', e.target.value)}
                    />
                    <input
                      type="datetime-local"
                      className="lm-counselor-input is-date"
                      value={r.dueLocal}
                      aria-label={`第 ${i + 1} 条截止时间`}
                      onChange={(e) => patchRow(r._k, 'dueLocal', e.target.value)}
                    />
                  </div>
                  <button
                    type="button"
                    className="lm-counselor-iconbtn is-mini is-danger"
                    title="删掉这一行"
                    aria-label="删掉这一行"
                    onClick={() => dropRow(r._k)}
                  >
                    ×
                  </button>
                </div>
              ))}

              <div className="lm-qa-taskadd">
                <Btn size="sm" onClick={addRow}>
                  + 加一行
                </Btn>
              </div>

              <div className="lm-qa-tasks-foot">
                <span className="lm-qa-hint">截止时间可空；标题至少填中文或英文</span>
                <div className="lm-qa-tasks-footbtns">
                  <Btn size="sm" onClick={cancelEdit} disabled={saving}>
                    取消
                  </Btn>
                  <Btn variant="primary" size="sm" onClick={save} disabled={saving}>
                    {saving ? '保存中…' : '保存清单'}
                  </Btn>
                </div>
              </div>
            </div>
          ) : loading && !saved.length ? (
            <div className="lm-qa-skelwrap">
              <Skel rows={3} />
            </div>
          ) : saved.length ? (
            <ol className="lm-qa-tasklist">
              {saved.map((t, i) => (
                <li className="lm-qa-taskrow" key={t.id || `task-${i}`}>
                  <span className="lm-qa-taskno">{i + 1}</span>
                  <div className="lm-qa-taskmain">
                    <div className="lm-qa-tasktitle">{t.title_zh || t.title_en}</div>
                    {t.title_zh && t.title_en ? (
                      <div className="lm-qa-tasken">{t.title_en}</div>
                    ) : null}
                  </div>
                  <span className="lm-qa-taskdue">
                    {t.due_at ? fmtDateTime(t.due_at) : '未设截止'}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <Empty
              label="TASKS · EMPTY"
              title="清单还是空的"
              hint="可以从入学指引自动生成，也可以自己加几条。"
              action={
                <Btn variant="primary" size="sm" onClick={() => startEdit([])}>
                  开始编辑
                </Btn>
              }
            />
          )}
        </div>
      ) : null}
    </section>
  )
}

/* ---------- Tab 2 · 待解决 ---------- */

function draftFromQuestion(item) {
  /* 中文问题进中文标题，英文问题进英文标题，另一栏留空让人补 */
  const q = str(item.question).trim()
  if (item.lang === 'en') return { ...EMPTY_FORM, title_en: q }
  return { ...EMPTY_FORM, title_zh: q }
}

function ToKbDialog({ item, onClose, onDone }) {
  const [form, setForm] = useState(() => draftFromQuestion(item))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  /* Esc 关掉弹窗（保存中不响应，避免半截请求） */
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function submit() {
    if (busy) return
    if (!formReady(form)) {
      setErr('标题和正文至少各填一种语言')
      return
    }
    setBusy(true)
    setErr('')
    try {
      await req(`/api/qa/unanswered/${encodeURIComponent(item.id)}/to-kb`, {
        method: 'POST',
        body: {
          title_zh: form.title_zh.trim(),
          title_en: form.title_en.trim(),
          body_zh: form.body_zh.trim(),
          body_en: form.body_en.trim(),
          images: normImages(form.images)
        }
      })
      onDone()
    } catch (e) {
      setErr(authErrText(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="lm-counselor-modal" role="dialog" aria-modal="true" aria-label="转成资料库条目">
      <div className="lm-counselor-modal-box lm-qa-modal">
        <Eyebrow>TO LIBRARY · 转成资料库条目</Eyebrow>
        <h3 className="lm-counselor-modal-title">学生问的这条，补成标准答案</h3>
        <div className="lm-qa-quote">
          <LangTag lang={item.lang} />
          <span>{item.question}</span>
        </div>
        <p className="lm-counselor-modal-hint">标题已用问题填好，写清正文，保存后这条标为已解决。</p>

        <div className="lm-qa-modal-body">
          <KbFields value={form} onChange={setForm} idPrefix="lm-qa-tokb" />
          <ImagesEditor images={form.images} onChange={(images) => setForm({ ...form, images })} />
        </div>

        {err ? (
          <p className="lm-qa-formerr" role="alert">
            {err}
          </p>
        ) : null}

        <div className="lm-counselor-modal-actions">
          <Btn onClick={onClose} disabled={busy}>
            取消
          </Btn>
          <Btn variant="primary" onClick={submit} disabled={busy || !formReady(form)}>
            {busy ? '保存中…' : '保存并标记已解决'}
          </Btn>
        </div>
      </div>
    </div>
  )
}

function OpenPane({ items, loading, err, auth, reload }) {
  const [dialog, setDialog] = useState(null)
  const [busyId, setBusyId] = useState('')
  const [msg, setMsg] = useState('')

  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(''), 5000)
    return () => clearTimeout(t)
  }, [msg])

  async function ignore(it) {
    if (busyId) return
    if (!window.confirm('忽略这条？学生之后再问同一个问题会被重新记一次。')) return
    setBusyId(it.id)
    try {
      await req(`/api/qa/unanswered/${encodeURIComponent(it.id)}`, {
        method: 'PATCH',
        body: { status: 'ignored' }
      })
      setMsg('已忽略')
      reload()
    } catch (e) {
      setMsg(authErrText(e))
    } finally {
      setBusyId('')
    }
  }

  return (
    <div className="lm-qa-pane">
      <div className="lm-qa-toolbar is-split">
        <span className="lm-qa-hint">学生问了、知识库和资料库都没答上的问题，按次数降序</span>
        <Btn size="sm" onClick={reload}>
          刷新
        </Btn>
        {msg ? <span className="lm-qa-msg">{msg}</span> : null}
      </div>

      <LoadErr err={err} auth={auth} onRetry={reload} />

      {loading && !items.length ? (
        <div className="lm-qa-skelwrap">
          <Skel rows={4} />
        </div>
      ) : items.length ? (
        <ul className="lm-qa-unlist">
          {items.map((it) => (
            <li className="lm-qa-un" key={it.id}>
              <div className="lm-qa-un-main">
                <div className="lm-qa-un-q">{it.question}</div>
                <div className="lm-qa-un-meta">
                  <LangTag lang={it.lang} />
                  <span className="lm-qa-un-count">×{it.count}</span>
                  <span className="lm-qa-un-time">最近 {fmtRel(it.last_at)}</span>
                </div>
              </div>
              <div className="lm-qa-un-acts">
                <Btn variant="primary" size="sm" onClick={() => setDialog(it)}>
                  转成资料条目
                </Btn>
                <Btn size="sm" onClick={() => ignore(it)} disabled={busyId === it.id}>
                  {busyId === it.id ? '处理中…' : '忽略'}
                </Btn>
              </div>
            </li>
          ))}
        </ul>
      ) : err ? null : (
        <Empty
          label="OPEN · EMPTY"
          title="暂时没有待解决的问题"
          hint="学生问到知识库和资料库里都没有的问题时，会按次数排在这里。"
        />
      )}

      {dialog ? (
        <ToKbDialog
          item={dialog}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null)
            setMsg('已转成知识库条目')
            reload()
          }}
        />
      ) : null}
    </div>
  )
}

/* ---------- 页面 ---------- */

const TABS = [
  { key: 'lib', zh: '资料库', en: 'LIBRARY' },
  { key: 'open', zh: '待解决', en: 'OPEN' }
]

export default function QaDesk() {
  const [tab, setTab] = useState('lib')
  /* 第一次进哪个 tab 才挂哪个，之后一直留着，切回来不丢搜索词和草稿 */
  const [seen, setSeen] = useState({ lib: true })

  const docsQ = useGet('/api/qa/documents')
  const openQ = useGet('/api/qa/unanswered?status=open')

  const docs = useMemo(() => listOf(docsQ.data, 'documents').map(normDoc), [docsQ.data])
  const openItems = useMemo(
    () => listOf(openQ.data, 'items').map(normItem).sort((a, b) => b.count - a.count),
    [openQ.data]
  )

  const user = lsGet(USER_LS)

  function goTab(key) {
    setTab(key)
    setSeen((s) => (s[key] ? s : { ...s, [key]: true }))
  }

  return (
    <div className="lm-root lm-counselor lm-qa">
      <header className="lm-counselor-top">
        <div className="lm-counselor-top-in">
          {/* 和工作站同一套同级 nav：工作室 ｜ 问答台（当前） */}
          <div className="lm-counselor-top-left">
            <NavTabs page="ask" />
          </div>
          <div className="lm-qa-top-right">
            <span className="lm-qa-user" title="当前登录账号">
              <span className="lm-qa-user-dot" aria-hidden="true" />
              {user || '未登录'}
            </span>
          </div>
        </div>
      </header>

      <main className="lm-counselor-wrap lm-qa-wrap">
        <div className="lm-counselor-tabs lm-qa-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              type="button"
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`lm-counselor-tab${tab === t.key ? ' is-on' : ''}`}
              onClick={() => goTab(t.key)}
            >
              <span className="lm-counselor-tab-en">{t.en}</span>
              <span className="lm-counselor-tab-zh">{t.zh}</span>
              {t.key === 'open' && openItems.length ? (
                <span className="lm-counselor-tab-n">{openItems.length}</span>
              ) : null}
            </button>
          ))}
        </div>

        {seen.lib ? (
          <div className="lm-qa-pane" hidden={tab !== 'lib'}>
            <LibraryPane
              docs={docs}
              docsLoading={docsQ.loading}
              docsErr={docsQ.err}
              docsAuth={docsQ.auth}
              reloadDocs={docsQ.reload}
            />
          </div>
        ) : null}

        {seen.open ? (
          <div className="lm-qa-pane" hidden={tab !== 'open'}>
            <OpenPane
              items={openItems}
              loading={openQ.loading}
              err={openQ.err}
              auth={openQ.auth}
              reload={openQ.reload}
            />
          </div>
        ) : null}
      </main>
    </div>
  )
}

# 融合版契约 v1（LastMile × Swufe30）

> 冻结。所有 agent 只按本文件实现，不许各自发明字段。

## 0. 形态

**一个 Node 24 进程 + 一个 SQLite 文件 + 一个 React 前端**。原 SWUFE30 的 Python 全部不要，逻辑按本文搬到 Node。
**只保留 zh / en 两种语言**（原 ru/vi/th/id 全部移除）。

## 1. 路由（hash 路由，`web/src/main.jsx` 统一接线）

| 路径 | 页面 | 谁能看 |
|---|---|---|
| `#/` | **融合门户**：标题 `LastMile×Swufe30`，两个入口（辅导员 / 学生） | 公开 |
| `#/c` | 辅导员登录（沿用现有 LockScreen） | 公开 |
| `#/c` | 登录后 → 通知工作站（现有工作台） | 已登录 |
| `#/c/ask` | **辅导员问答台**（`web/src/counselor/QaDesk.jsx`） | 已登录 |
| `#/ask` | **学生问答台**（`web/src/student/StudentAsk.jsx`） | 公开 |
| `#/s/:id` | 学生通知卡片（现有，保留） | 公开 |

- 门户「辅导员入口」→ `#/c`；「学生入口」→ `#/ask`
- 工作站顶栏 logo 右边加「SWUFE30 问答台」→ `#/c/ask`

## 2. 数据表（v3，加进 `docs/schema.sql` 与 `server/db.js` 迁移）

```sql
kb_entry(id TEXT PK, title_zh, title_en, body_zh, body_en, tags, source_url, source_label, created_at, updated_at)
doc(id TEXT PK, filename, mime, bytes INTEGER, status, text_len INTEGER, uploaded_at)
doc_chunk(id TEXT PK, doc_id, idx INTEGER, text)
unresolved(id TEXT PK, question, lang, count INTEGER, first_at, last_at, status)  -- status: open|resolved|ignored
qa_log(id TEXT PK, question, lang, source, created_at)                            -- source: kb|doc|none
task(id TEXT PK, title_zh, title_en, body_zh, body_en, due_at, sort INTEGER, active INTEGER, created_at)
task_progress(student_id, task_id, done_at, PRIMARY KEY(student_id, task_id))
```

> v3.1 增补（`source_url` / `source_label`）：知识库条目的「官网原文链接」。
> `source_url` 只接受 `http://` / `https://`（其它协议一律当空，防 `javascript:` 注入）；
> `source_label` 是链接文案，默认 `学校官网`。老库由 `server/db.js` 的迁移自动补列。

## 3. 接口

### 3.1 学生问答（公开）
```
POST /api/qa/ask   { question, lang: "zh"|"en" }
→ { ok, answer: { lang, text, source: "kb"|"doc"|"none", refs: [{title, excerpt, url, url_label}] }, unresolved: bool }
```
- `refs[].url` / `refs[].url_label`：命中知识库条目时来自该条目的 `source_url` / `source_label`，没配就是 `null`（文档片段一律 `null`）
- 先过敏感词拦截（复用 `server/guard.js` 的红线逻辑，命中直接给「联系谁」）
- 再 `search.js` 打分；命中阈值 → 用 `kb_entry` 回答
- 否则 `rag.js` 在 `doc_chunk` 里检索；命中 → 用片段回答
- 都没有 → `source:"none"`，写入 `unresolved`（同一问题 +1 次），`unresolved:true`

### 3.2 入学待办清单
```
GET  /api/qa/tasks                       → { tasks: [{id,title_zh,title_en,body_zh,body_en,due_at,sort}] }   // active=1，按 sort
GET  /api/qa/tasks/progress?student_id=  → { done: ["task_id", ...] }
POST /api/qa/tasks/progress              { student_id, task_id, done: bool } → { ok }
PUT  /api/qa/tasks    (辅导员)            { tasks: [{id?,title_zh,title_en,body_zh,body_en,due_at,sort}] } → { ok, tasks }
POST /api/qa/tasks/extract (辅导员)       { doc_id } → { tasks: [...] }   // 从入学指引抽清单，只返回草稿，不落库
```

### 3.3 知识库
```
GET    /api/qa/kb?q=&limit=   (辅导员)  → { total, entries:[{id,title_zh,title_en,body_zh,body_en,source_url,source_label,updated_at}] }
POST   /api/qa/kb            (辅导员)  { title_zh,title_en,body_zh,body_en,tags?,source_url?,source_label? } → { entry }
PATCH  /api/qa/kb/:id        (辅导员)  同上字段部分更新 → { entry }
DELETE /api/qa/kb/:id        (辅导员)  → { ok }
```

### 3.4 文档
```
GET    /api/qa/documents        (辅导员) → { documents:[{id,filename,mime,bytes,status,text_len,uploaded_at}] }
POST   /api/qa/documents        (辅导员) multipart `file` → { document }   // 支持 .txt .md .pdf .docx
DELETE /api/qa/documents/:id    (辅导员) → { ok }   // 级联删 doc_chunk
```

### 3.5 缺失问题（学生问了知识库没有的）
```
GET   /api/qa/unanswered?status=open  (辅导员) → { items:[{id,question,lang,count,first_at,last_at,status}] }  // count 降序
PATCH /api/qa/unanswered/:id          (辅导员) { status:"resolved"|"ignored" } → { ok }
POST  /api/qa/unanswered/:id/to-kb    (辅导员) { title_zh?,title_en?,body_zh?,body_en? } → { entry }  // 一键转知识库并把该条置 resolved
```

鉴权：`x-counselor-user` + `x-counselor-key`（与现有完全一致，`counselor: true`）。

## 4. 文件归属（避免撞车）

| Agent | 独占文件 |
|---|---|
| **portal** | `web/src/portal/**`、`web/src/main.jsx`、`web/src/counselor/CounselorApp.jsx`、`web/src/lib/i18n.js`、`web/src/student/strings.js`、`web/src/styles/{portal,lock,counselor}.css` |
| **qa-server** | `server/qa/**`（新建）、`server/api.js`（只加挂载与 QA 路由）、`server/email.js` 不动、`docs/schema.sql`、`server/db.js`（只加迁移）、`server/seed.js`（只改语言与 QA 种子）、`package.json` |
| **qa-student** | `web/src/student/StudentAsk.jsx`（新建）、`web/src/styles/student-ask.css`（新建） |
| **qa-desk** | `web/src/counselor/QaDesk.jsx`（新建）、`web/src/styles/qa-desk.css`（新建） |

`web/src/main.jsx` 的 import 与路由**由 portal 统一写**，学生端/辅导员端两个页面文件由另两人提供，`export default` 组件名固定：
- `web/src/student/StudentAsk.jsx` → `export default function StudentAsk()`
- `web/src/counselor/QaDesk.jsx` → `export default function QaDesk()`

## 5. 文案与风格

- 界面文案中文为主，英文为辅（zh/en 两语）；**不要长段说明文字**，一句话说清功能即可
- 辅导员端沿用现有 LastMile 深色风格与 CSS 变量（`tokens.css`），不新造色
- 学生端沿用现有学生卡片的圆角/留白风格
- 所有新样式用 `lm-qa-*` / `lm-portal-*` / `lm-ask-*` 前缀

## 6. 明确删除

- 通知工作站首页那句小字：「抽要素 → 你核一遍 → 自动出小测和多语言 → 一个链接发群里，谁确认了自动记账。」**整行删除**
- 「锁定工作台」按钮文案改为 **「退出登录」**
- 地图功能（原 `places`/地图页）**全部移除**，不保留入口
- zh/en 之外的语言：语言切换器、翻译生成、miniprogram 文案一律只剩两种

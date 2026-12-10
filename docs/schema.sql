-- LastMile · 最后一公里 · SQLite schema (node:sqlite DatabaseSync)
-- 冻结版 v2。任何改动必须先改本文件与 docs/api.md。

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS notices (
  id             TEXT PRIMARY KEY,
  created_at     TEXT NOT NULL,                  -- ISO8601
  published_at   TEXT,
  status         TEXT NOT NULL DEFAULT 'draft',  -- draft | published | closed
  owner          TEXT,                           -- 谁发通知谁维护（显示名）
  owner_staff_id TEXT,                           -- 归属账号（数据隔离）
  target_ids     TEXT,                           -- JSON 数组：本次发给哪些学号；NULL = 名下全部
  raw_text       TEXT NOT NULL,
  sent_at        TEXT,                           -- 原通知发出日期，用于解析「下周三」
  kind           TEXT,                           -- residence_permit|visa|medical|exam|scholarship|safety|general
  title_zh       TEXT,
  deadline_at    TEXT,
  structured     TEXT NOT NULL,                  -- JSON: StructuredNotice
  quiz           TEXT,                           -- JSON: Quiz（含 answer_index，只在服务端）
  translations   TEXT,                           -- JSON: { lang: Translation }
  risk_flags     TEXT,                           -- JSON array
  attachments    TEXT                            -- JSON array: 通知附件列表
);

CREATE TABLE IF NOT EXISTS students (
  student_id     TEXT PRIMARY KEY,
  name           TEXT,
  name_en        TEXT,
  lang           TEXT DEFAULT 'en',              -- 母语偏好
  class_no       TEXT,
  cohort         TEXT,                           -- 2026
  is_demo        INTEGER NOT NULL DEFAULT 0,     -- 1 = 内置示例学生
  nationality    TEXT,                           -- 国籍
  email          TEXT,                           -- 收通知的邮箱
  degree         TEXT,                           -- 本科 / 硕士 / 博士
  grade          TEXT,                           -- 年级，如 2026 级
  owner_staff_id TEXT                            -- 哪个辅导员/助理导入并负责
);

-- owner = 总管（username 固定 'owner'，密码来自环境变量 COUNSELOR_KEY，不落这张表）
-- counselor = 辅导员（只看自己名下的学生与通知）
-- assistant = 助理（与所属辅导员同权，但只能由辅导员创建/删除）
-- 登录走 POST /api/auth/login { username, password }；密码只存 scrypt 派生结果 + 盐。
CREATE TABLE IF NOT EXISTS staff (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  username       TEXT,                           -- 登录账号名（允许中文），唯一
  pwd_hash       TEXT,                           -- scrypt(password, pwd_salt) 的 hex
  pwd_salt       TEXT,                           -- 16 字节随机盐的 hex
  access_key     TEXT NOT NULL DEFAULT '',       -- 旧版访问口令：保留只为兼容旧数据，不再参与登录
  role           TEXT NOT NULL DEFAULT 'assistant',
  active         INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL,
  last_seen_at   TEXT,
  parent_id      TEXT,                           -- 助理所属的辅导员
  email          TEXT,                           -- 绑定邮箱（发通知用）
  email_from     TEXT,                           -- 发件人显示名
  email_provider TEXT,                           -- resend | log
  email_api_key  TEXT                            -- 加密存储
);

CREATE TABLE IF NOT EXISTS receipts (
  id             TEXT PRIMARY KEY,
  notice_id      TEXT NOT NULL REFERENCES notices(id) ON DELETE CASCADE,
  student_id     TEXT NOT NULL,
  name           TEXT,
  lang           TEXT,
  first_seen_at  TEXT,
  quiz_passed_at TEXT,
  confirmed_at   TEXT,
  help_at        TEXT,
  help_message   TEXT,
  ua             TEXT,
  ip             TEXT,
  UNIQUE(notice_id, student_id)
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id          TEXT PRIMARY KEY,
  notice_id   TEXT NOT NULL,
  student_id  TEXT,
  choice      INTEGER,
  correct     INTEGER,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS refusals (
  id          TEXT PRIMARY KEY,
  notice_id   TEXT,
  student_id  TEXT,
  question    TEXT,
  reason_code TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id          TEXT PRIMARY KEY,
  notice_id   TEXT,
  student_id  TEXT,
  type        TEXT,
  payload     TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  k          TEXT PRIMARY KEY,
  v          TEXT,
  updated_at TEXT
);

-- ============================================================================
-- v3：SWUFE30 问答台（融合版契约 docs/merge-contract.md §2）
-- 表名/字段名与契约逐字一致；原 Python 版的 kb_entries / documents / doc_chunks /
-- unresolved_questions / tasks / progress 分散表全部收敛成下面 7 张。
-- ============================================================================

-- 知识库条目：标题 + 正文各 zh/en 一份；tags 是 JSON 数组（别名 + 关键词，供检索打分）
-- source_url 只存 http(s) 原文链接（服务端会校验，其它协议一律当空）；
-- source_label 是链接文案，默认「学校官网」
CREATE TABLE IF NOT EXISTS kb_entry (
  id           TEXT PRIMARY KEY,
  title_zh     TEXT,
  title_en     TEXT,
  body_zh      TEXT,
  body_en      TEXT,
  tags         TEXT,
  source_url   TEXT,
  source_label TEXT,
  images       TEXT,                           -- JSON array: 条目配图 [{id,filename,url,mime,bytes}]
  created_at   TEXT,
  updated_at   TEXT
);

-- 上传的文档：只存元数据与原文件存储键，正文在 doc_chunk（status=ready 才参与检索）
CREATE TABLE IF NOT EXISTS doc (
  id          TEXT PRIMARY KEY,
  filename    TEXT,
  mime        TEXT,
  bytes       INTEGER,
  status      TEXT,
  text_len    INTEGER,
  storage_key TEXT,
  uploaded_at TEXT
);

-- 文档分块：LIKE / 分词打分都在这张表上做（Node 侧不上 FTS5）
CREATE TABLE IF NOT EXISTS doc_chunk (
  id     TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  idx    INTEGER,
  text   TEXT
);

-- 未收录的问题：同问题累加 count；status: open | resolved | ignored
CREATE TABLE IF NOT EXISTS unresolved (
  id       TEXT PRIMARY KEY,
  question TEXT,
  lang     TEXT,
  count    INTEGER,
  first_at TEXT,
  last_at  TEXT,
  status   TEXT
);

-- 问答日志：source 只有 kb | doc | none 三种
CREATE TABLE IF NOT EXISTS qa_log (
  id         TEXT PRIMARY KEY,
  question   TEXT,
  lang       TEXT,
  source     TEXT,
  created_at TEXT
);

-- 入学待办清单（active=1 才展示，按 sort 升序）
CREATE TABLE IF NOT EXISTS task (
  id         TEXT PRIMARY KEY,
  title_zh   TEXT,
  title_en   TEXT,
  body_zh    TEXT,
  body_en    TEXT,
  due_at     TEXT,
  sort       INTEGER,
  active     INTEGER,
  created_at TEXT
);

-- 学生勾选进度：一个学生一个任务最多一行
CREATE TABLE IF NOT EXISTS task_progress (
  student_id TEXT,
  task_id    TEXT,
  done_at    TEXT,
  PRIMARY KEY (student_id, task_id)
);

CREATE INDEX IF NOT EXISTS idx_doc_chunk_doc     ON doc_chunk(doc_id);
CREATE INDEX IF NOT EXISTS idx_unresolved_status ON unresolved(status, count);
CREATE INDEX IF NOT EXISTS idx_qa_log_created    ON qa_log(created_at);
CREATE INDEX IF NOT EXISTS idx_task_sort         ON task(active, sort);

CREATE INDEX IF NOT EXISTS idx_receipts_notice ON receipts(notice_id);
CREATE INDEX IF NOT EXISTS idx_events_notice   ON events(notice_id);
CREATE INDEX IF NOT EXISTS idx_refusals_notice ON refusals(notice_id);
CREATE INDEX IF NOT EXISTS idx_notices_status  ON notices(status, created_at);
CREATE INDEX IF NOT EXISTS idx_students_owner  ON students(owner_staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_parent    ON staff(parent_id);
-- 账号名唯一（NULL 不算重复：owner 的邮箱配置行与老数据可以留空）
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_username ON staff(username)

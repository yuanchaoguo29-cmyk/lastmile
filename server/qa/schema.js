/* QA 表结构（契约 docs/merge-contract.md §2 的 v3 表）
 *
 * 这里只放 DDL，不放逻辑：docs/schema.sql 里有一份同样内容的可读版本，
 * server/db.js 在启动时把这段 DDL 再执行一次（CREATE ... IF NOT EXISTS 可重入），
 * 保证老库升级后一定拿到这七张表——只建表，不删列、不动老数据。
 */

export const QA_DDL = `
CREATE TABLE IF NOT EXISTS kb_entry (
  id           TEXT PRIMARY KEY,
  title_zh     TEXT,
  title_en     TEXT,
  body_zh      TEXT,
  body_en      TEXT,
  tags         TEXT,                                -- JSON 数组（别名 + 关键词）
  source_url   TEXT,                                -- 官网原文链接，只接受 http(s)
  source_label TEXT,                                -- 链接文案，如「学校官网」
  images       TEXT,                                -- JSON 数组：配图
  created_at   TEXT,
  updated_at   TEXT
);

CREATE TABLE IF NOT EXISTS doc (
  id          TEXT PRIMARY KEY,
  filename    TEXT,
  mime        TEXT,
  bytes       INTEGER,
  status      TEXT,                                 -- ready | failed
  text_len    INTEGER,
  storage_key TEXT,                                 -- 原文件在 data/uploads/ 下的相对路径
  uploaded_at TEXT
);

CREATE TABLE IF NOT EXISTS doc_chunk (
  id     TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  idx    INTEGER,
  text   TEXT
);

CREATE TABLE IF NOT EXISTS unresolved (
  id       TEXT PRIMARY KEY,
  question TEXT,
  lang     TEXT,
  count    INTEGER,
  first_at TEXT,
  last_at  TEXT,
  status   TEXT                                     -- open | resolved | ignored
);

CREATE TABLE IF NOT EXISTS qa_log (
  id         TEXT PRIMARY KEY,
  question   TEXT,
  lang       TEXT,
  source     TEXT,                                  -- kb | doc | none
  created_at TEXT
);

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

CREATE TABLE IF NOT EXISTS task_progress (
  student_id TEXT,
  task_id    TEXT,
  done_at    TEXT,
  PRIMARY KEY (student_id, task_id)
);

CREATE INDEX IF NOT EXISTS idx_doc_chunk_doc      ON doc_chunk(doc_id);
CREATE INDEX IF NOT EXISTS idx_unresolved_status  ON unresolved(status, count);
CREATE INDEX IF NOT EXISTS idx_qa_log_created     ON qa_log(created_at);
CREATE INDEX IF NOT EXISTS idx_task_sort          ON task(active, sort);
`

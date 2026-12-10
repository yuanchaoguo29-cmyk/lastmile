# 交接文档 · LastMile × Swufe30 融合门户

> 最后更新：2026-12-10 · 对应提交 `5640ede`
> 一句话：**一个把「中文行政通知」变成「留学生看得懂、能确认、有记录」的工作台，外加一个能自建知识库的入学问答台。**

---

## 1. 交付物在哪

| 东西 | 位置 |
|---|---|
| 代码仓库（公开） | https://github.com/yuanchaoguo29-cmyk/lastmile |
| 本地工程 | `C:\HONOR Share\DSH\lastmile` |
| 推仓库用的精简副本 | `_publish\`（只含可公开内容；`.env`、令牌、隧道脚本都在外面） |
| 示例花名册（拆分版） | 根目录 `示例花名册.csv`、`示例花名册-{1-博士,2-硕士,3-本科}.csv` |
| 另一个独立项目 | https://github.com/yuanchaoguo29-cmyk/swufe30-campus-assistant（早期 Python 版，仅存档） |

**不要提交的东西**：`.env`（含真实 Key）、`令牌.txt`（GitHub token）、`data/`（数据库）、`node_modules/`。

---

## 2. 三条入口与账号

| 入口 | 地址 | 说明 |
|---|---|---|
| 融合门户 | `/#/` | 辅导员 / 学生两个入口 |
| 辅导员工作站 | `/#/c` | 通知、回执、看板、催办、花名册 |
| 辅导员问答台 | `/#/c/ask` | 知识库 / 资料库 / 待解决 |
| 学生问答台 | `/#/ask` | 问答优先，入学待办其次 |
| 学生通知卡片 | `/#/s/:id` | 扫码进入，**不用登录** |

**账号体系（一套账密通吃两个功能）**

| 角色 | 账号 | 密码 | 权限 |
|---|---|---|---|
| 总管 | `owner` | `12345678`（来自 `COUNSELOR_KEY`） | 看全部；建/删辅导员 |
| 辅导员 | 建号时自填（可中文） | 初始 `123456` | 只看自己名下的学生与通知；建/删助理 |
| 助理 | 同辅导员 | 初始 `123456` | 与所属辅导员同权，不能建号 |
| 学生 | 学号 | 无 | 公开访问 |

> 密码用 scrypt 加盐哈希存储，**忘记只能重置成 123456**，查不回原密码。

---

## 3. 架构（一句话：一个进程、一个库、一个前端）

```
浏览器 ──HTTPS──> nginx ──> Node 24 (Express)  :3000
                              ├─ /api/*        业务接口
                              ├─ /api/qa/*     问答台（原 Python 逻辑已改写为 JS）
                              └─ 静态 public/   React 构建产物
                                   └─ SQLite  data/lastmile.db
```

**为什么不是微服务**：300 学生 + 6 老师的量，单进程完全够；SQLite 免运维，备份就是一个文件。

**依赖清单**（全部纯 JS，无原生编译）：`express`、`qrcode`、`react`、`react-dom`、`nodemailer`、`pdfjs-dist`、`mammoth`。

---

## 4. 目录地图

```
server/
  index.js        入口：静态托管 + SPA 回退 + 安全响应头
  api.js          所有业务路由（约 2800 行，按功能分块）
  repo.js         SQL 全部集中在这里（换数据库只改这一个文件）
  db.js           schema 执行 + 增量迁移（ALTER TABLE 只加列）
  crypto.js       AES-256-GCM 加密、scrypt 口令、脱敏、常量时间比较
  auth 相关       在 api.js 内：requireCounselor / requireOwner / 限速
  guard.js        合规红线（签证/居留/医疗/心理/安全）
  ai.js           DeepSeek 调用（解析 / 翻译 / 小测 / 催办文案）
  settings.js     运行时可改配置（DB 优先于 .env）
  seed.js         3 份示例通知 + 120 人示例名单
  qa/             问答台：search / rag / pipeline / library / repo / routes / seed / content
web/src/
  portal/         融合门户
  counselor/      工作站（NoticeList/NoticeDetail/Dashboard/Nudge/Roster/QaDesk/Settings…）
  student/        学生端（StudentApp 通知卡片、StudentAsk 问答台）
  lib/api.js      前端唯一数据通道
  lib/i18n.js     zh / en 两语（只保留两种）
docs/             schema.sql、api.md、merge-contract.md、本文件
scripts/          dev / smoke（71 项断言）/ shot（截图）/ make-icons
```

---

## 5. 本地跑起来

```bash
cd "C:\HONOR Share\DSH\lastmile"
npm ci
cp .env.example .env        # 按需填 Key
npm run build               # 前端 → public/
npm start                   # http://localhost:3000
```

其他脚本：`npm run dev`（前后端同时起）、`npm run reset`（清库重灌种子）、`npm run seed`。

**自检**：

```bash
node scripts/smoke.mjs      # 期望 PASS 71 / FAIL 0
```

> 没有可用的 DeepSeek Key 时，第 12 项翻译会显示 SKIP 并计为通过——这是设计好的降级，不是故障。

---

## 6. 部署到学校服务器

**环境**：Ubuntu 22.04+、Node 24、nginx、2 核 4G（下限 2 核 2G）、40–60 GB 磁盘。

```bash
# 1. 依赖与构建
npm ci --omit=dev          # 运行依赖
npm ci && npm run build    # 构建前端（需要 devDependencies）
rm -rf node_modules && npm ci --omit=dev

# 2. 环境变量（/srv/lastmile/.env）
PORT=3000
COUNSELOR_KEY=<强口令，别用默认>
SECRET_KEY=<openssl rand -hex 32>      # 不设的话密钥落在 data/.secret
DB_PATH=/srv/lastmile/data/lastmile.db
DEEPSEEK_API_KEY=<新 Key>
PUBLIC_BASE_URL=https://notice.xxx.edu.cn
```

**systemd**（注意 `Restart=always`、`EnvironmentFile`；**worker 只开 1 个**，SQLite 是单写者）：

```ini
[Service]
WorkingDirectory=/srv/lastmile
EnvironmentFile=/srv/lastmile/.env
ExecStart=/usr/bin/node server/index.js
Restart=always
User=app
```

**nginx**：`client_max_body_size 20m`（资料上传），HTTPS 用学校 CA 或 Let's Encrypt，HTTP 301 跳转。

**防火墙**：只开 22 / 80 / 443，**3000 不对公网**。

**Docker 方式**（仓库已带）：`Dockerfile` 是 `node:24-alpine` 多阶段；`railway.json` 只是 Railway 用的健康检查配置，学校服务器可忽略。

---

## 7. 数据与备份

| 表 | 内容 |
|---|---|
| `notices` / `receipts` / `quiz_attempts` | 通知、回执、小测 |
| `students` | 花名册（学号/姓名/国籍/邮箱/学历/年级/归属辅导员） |
| `staff` | 辅导员与助理（用户名、口令哈希、发件邮箱配置） |
| `kb_entry` / `doc` / `doc_chunk` | 问答台知识库与资料 |
| `task` / `task_progress` | 入学待办与学生进度 |
| `unresolved` / `qa_log` | 未收录问题、问答审计 |
| `settings` | 运行时配置（API Key 密文） |

**备份**：一个文件 + 上传目录。

```bash
0 2 * * * tar czf /backup/$(date +\%F).tgz /srv/lastmile/data
```

---

## 8. 几个关键设计决策（改之前先看理由）

1. **合规红线 fail-closed**
   签证 / 居留 / 看病体检 / 心理 / 安全五类，只给官方入口和联系人，绝不给判断。
   模型挂掉时退到关键词规则层（`心情/压力/崩溃` 这些口语词也收了），**宁可多拒**。
   代价：`住宿登记怎么办？` 这类会被误拦——因为「怎么办」是求建议措辞。

2. **问答台不用大模型**
   关键词打分 + LIKE 检索 + 知识库命中，全程本地、零 API 成本、不会编答案。
   DeepSeek 只用于**通知解析和翻译**。

3. **官网链接靠人工确认，不自动匹配**
   命中知识库时，若该条目配了 `source_url` 才显示「查看官网原文」。
   自动匹配会引用错页面，比不给链接更糟。现已填 3 条（图书馆 / 融合门户 / 国际教育学院），其余 23 条留空等老师补。

4. **API Key 加密落库**
   AES-256-GCM，主密钥来自 `SECRET_KEY`；数据库被拷走也拿不到明文。
   接口只返回 `sk-p…WXYZ` 这种掩码 + 指纹，**没有任何接口能回显明文**。

5. **口令 scrypt 哈希 + 常量时间比较 + 登录限速**
   同 IP 5 分钟错 10 次锁 5 分钟。

6. **只保留中英双语**
   `ru/vi/th/id` 已从代码、种子、界面里全部删除。老链接 `?lang=ru` 会自动回落英文。

---

## 9. 已知限制（真实清单，别惊讶）

| 限制 | 影响 | 建议 |
|---|---|---|
| 学生端**不验证身份** | 知道别人学号就能替他点「已确认」 | 如需严格，加「学号 + 护照后四位」校验 |
| SQLite 单写者 | 不能多进程/多实例 | 单实例部署；要扩容换 Postgres（`repo.js` 是唯一出口） |
| 问答检索是 LIKE 打分 | 文档上千份会变慢 | 届时上 SQLite FTS5 或倒排索引 |
| 待办「从入学指引自动生成」是启发式 | 抽取质量一般，可能漏行 | 只出草稿，老师必须核对后保存 |
| 邮件逐封串行发送 | 120 人约 1–2 分钟 | 量大时加并发池 |
| Railway 封禁出站 SMTP | 云上只能用 Resend | 学校服务器不受此限 |
| `.env` 里的 DeepSeek Key 已失效（401） | 翻译/解析走降级 | **交接后第一件事就是换新 Key** |
| 示例名单 120 人无邮箱 | 发送邮件会全被 skipped | 导入真实名单时带上 email 列 |

---

## 10. 下一步建议（按优先级）

1. **换 Key、改口令、设 `SECRET_KEY`** —— 上线前必做
2. **配 SMTP**（学校邮件服务器 465/587），发一封测试信确认能收到
3. **导入真实花名册**（学号合规则：首位 5/2/1 = 本科/硕士/博士，第 2-3 位 = 级数）
4. **给知识库补 `source_url`** —— 老师点几条就够，成本很低、体验提升明显
5. 学生身份校验（护照后四位），堵住回执代点
6. 若文档量上来，换 FTS5

---

## 11. 交接清单（要拿什么）

- [ ] GitHub 仓库权限（当前在 `yuanchaoguo29-cmyk` 名下，需转移或加协作者）
- [ ] 服务器 SSH + 部署目录
- [ ] 域名 + 证书（`notice.xxx.edu.cn`）
- [ ] DeepSeek 账号与 Key（按量计费，注意额度）
- [ ] 学校 SMTP 账号（发件邮箱 + 授权码）
- [ ] 谁负责维护知识库内容（这是持续工作，不是一次性的）

---

## 12. 常见故障排查

| 现象 | 先看什么 |
|---|---|
| 页面 502 | 进程没起来：`systemctl status`，多半是 Node 版本 < 24（`node:sqlite` 需要 24） |
| 页面 503「前端还没构建」 | `npm run build` 没跑，`public/index.html` 不存在 |
| 登录一直 401 | 账号名对不上；总管是 `owner` 不是中文名 |
| 提示密码错误次数太多 | 触发了 IP 限速，等 5 分钟 |
| 设置面板说 Key「无法解密」 | `SECRET_KEY` 变过，重新填一次 Key |
| 二维码打不开 | `PUBLIC_BASE_URL` 配错，或域名没解析 |
| 邮件全 skipped | 学生没有 `email`；先导名单或单条补 |
| 数据每次重启就没了 | `DB_PATH` 指向了容器临时目录，挂卷或用绝对路径 |

---

## 13. 一句话总结给接手的人

> 这套东西的价值不在技术栈，而在三个约束：**学生不用登录也能确认**、**五类敏感问题绝不代答**、**每个功能都能降级但不会挂**。改之前请先守住这三条。

/* 融合门户 —— 公开首页，只做一件事：把人分流到辅导员端或学生端。
   不读任何数据、不发请求，深色底 + tokens.css 变量，两张大卡片。 */

import React from 'react'

const ENTRIES = [
  {
    key: 'counselor',
    href: '#/c',
    kicker: 'COUNSELOR',
    title: '辅导员入口',
    desc: '发通知、看回执、管知识库'
  },
  {
    key: 'student',
    href: '#/ask',
    kicker: 'STUDENT',
    title: '学生入口',
    desc: '问问题、看待办'
  }
]

export default function Portal() {
  return (
    <div className="lm-portal">
      <main className="lm-portal-in">
        <header className="lm-portal-head">
          <p className="lm-portal-brand">
            <span className="lm-portal-mark" aria-hidden="true">
              ✓
            </span>
            <span className="lm-portal-brand-name">最后一公里 · LastMile</span>
          </p>

          <h1 className="lm-portal-title">
            LastMile<span className="lm-portal-x">×</span>Swufe30
          </h1>
          <p className="lm-portal-sub">留学生通知签收 · 入学问答</p>
        </header>

        <nav className="lm-portal-entries" aria-label="选择入口">
          {ENTRIES.map((e) => (
            <a key={e.key} className={'lm-portal-card is-' + e.key} href={e.href}>
              <span className="lm-portal-card-kicker">{e.kicker}</span>
              <span className="lm-portal-card-title">{e.title}</span>
              <span className="lm-portal-card-desc">{e.desc}</span>
              <span className="lm-portal-card-go" aria-hidden="true">
                进入 →
              </span>
            </a>
          ))}
        </nav>
      </main>
    </div>
  )
}

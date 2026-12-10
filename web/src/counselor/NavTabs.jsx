/* 辅导员端顶栏的「同级导航」：工作站 / 问答台共用。
 *
 * 两个 nav 项是同一条 <a> 的两个兄弟，共用 .lm-nav-item 这一套 class：
 * 字号、内边距、命中区高度完全一致（min-height 40px），当前页用薄荷色下划线标出。
 * 工作站（#/c）那侧写作品牌 LastMile；问答台（#/c/ask）那侧写作「工作室」，
 * 避免同一页顶栏出现两个「问答台」。
 * ≤520px 只把品牌缩成 LM，问答台保持文字、不隐藏、不缩成图标。
 */

import React from 'react'

export default function NavTabs({ page = 'home' }) {
  const atHome = page !== 'ask'

  return (
    <nav className="lm-nav" aria-label="工作站导航">
      <a
        className={`lm-nav-item${atHome ? ' is-current' : ''}`}
        href="#/c"
        aria-current={atHome ? 'page' : undefined}
      >
        {atHome ? (
          <>
            <span className="lm-nav-label lm-nav-brand-full">LastMile</span>
            <span className="lm-nav-label lm-nav-brand-mini">LM</span>
          </>
        ) : (
          <span className="lm-nav-label">工作室</span>
        )}
      </a>

      <a
        className={`lm-nav-item${atHome ? '' : ' is-current'}`}
        href="#/c/ask"
        aria-current={atHome ? undefined : 'page'}
      >
        <span className="lm-nav-label">问答台</span>
      </a>
    </nav>
  )
}

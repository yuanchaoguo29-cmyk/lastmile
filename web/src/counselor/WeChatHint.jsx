/* 微信内置浏览器的文件选择提示。
 *
 * 事实：微信内置浏览器只允许从相册/拍照选图，拿不到系统「文件」App；
 * 老师从微信聊天里收到的名单，文件在微信沙盒里，系统文件选择器根本看不到。
 * 这不是代码能绕过的限制，只能引导用户「在浏览器中打开」。
 *
 * 只在内置浏览器里渲染，桌面/普通浏览器完全无感。
 */

import React, { useMemo, useState } from 'react'
import '../styles/wechat-hint.css'

function detect() {
  if (typeof navigator === 'undefined') return null
  const ua = String(navigator.userAgent || '')
  if (/MicroMessenger/i.test(ua)) return 'wechat'
  if (/QQ\/|QQBrowser/i.test(ua) && /MQQBrowser/i.test(ua)) return 'qq'
  return null
}

export default function WeChatHint({ kind = 'file' }) {
  const app = useMemo(detect, [])
  const [copied, setCopied] = useState(false)
  if (!app) return null

  const label = app === 'wechat' ? '微信' : 'QQ'
  const what = kind === 'roster' ? '花名册文件' : '系统里的文件'

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* 剪贴板不可用就只提示手动复制 */
    }
  }

  return (
    <div className="lm-wechat-hint" role="note">
      <div className="lm-wechat-hint__head">
        <span className="lm-wechat-hint__dot" aria-hidden="true" />
        <strong>{`在${label}里选不到${what}`}</strong>
      </div>
      <p className="lm-wechat-hint__body">
        {`${label}只允许选相册图片，看不到手机的「文件」。点右上角「···」→「在浏览器打开」，再从下面的按钮选文件。`}
      </p>
      <button type="button" className="lm-wechat-hint__btn" onClick={copy}>
        {copied ? '已复制链接' : '复制本页链接'}
      </button>
    </div>
  )
}

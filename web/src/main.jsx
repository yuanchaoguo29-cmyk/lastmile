import React, { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/tokens.css'
import './styles/app.css'
import './styles/student.css'
import './styles/counselor.css'
import './styles/lock.css'
import './styles/roster-panel.css'
import './styles/target-picker.css'
import './styles/staff-panel.css'
import './styles/account-panel.css'
import './styles/mail-dialog.css'
import './styles/portal.css'
import './styles/qa-desk.css'
import './styles/student-ask.css'
import Portal from './portal/Portal.jsx'
import CounselorApp from './counselor/CounselorApp.jsx'
import QaDesk from './counselor/QaDesk.jsx'
import StudentApp from './student/StudentApp.jsx'
import StudentAsk from './student/StudentAsk.jsx'
import { getCounselorKey, getCounselorUser } from './lib/api.js'

const LAST_KEY = 'lm.lastNotice'
const LANG_KEY = 'lm.lang'
/* 没有哈希时的落地页：融合门户 */
const HOME = '#/'

/* 从主屏幕图标打开（manifest 的 start_url 是 /?pwa=1）时，
   直接回到学生上次看的那份通知，而不是一个空白入口。 */
function bootRedirect() {
  try {
    const u = new URL(location.href)
    if (u.searchParams.get('pwa') !== '1') return
    const h = location.hash
    if (h && h !== '#/' && h !== '#') return
    const last = localStorage.getItem(LAST_KEY)
    if (last) {
      history.replaceState(null, '', `${u.pathname}#/s/${last}`)
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    }
  } catch {
    /* 隐私模式下 localStorage 会抛，忽略 */
  }
}
bootRedirect()

/* 语言只留 zh / en，默认 en：老链接、老缓存里的 ru/vi/th/id 一律清掉，
   否则学生会带着一个已经不存在的语种去请求翻译。 */
function bootLang() {
  try {
    const cur = localStorage.getItem(LANG_KEY)
    if (cur !== 'zh' && cur !== 'en') localStorage.setItem(LANG_KEY, 'en')
  } catch {
    /* 隐私模式下写不进去，各页面自己退回 en */
  }
}
bootLang()

function useRoute() {
  const [hash, setHash] = useState(() => location.hash || HOME)
  useEffect(() => {
    const on = () => setHash(location.hash || HOME)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

/* #/c/ask 要已登录：localStorage 里有账号 + 密钥才放行，否则退回 #/c 的门口。
   读的是 api.js 的同一对键（lm.counselor_user / lm.counselor_key），不另起一套。 */
function QaDeskGate() {
  const [allowed] = useState(() => Boolean(getCounselorUser() && getCounselorKey()))
  useEffect(() => {
    if (!allowed) location.replace('#/c')
  }, [allowed])
  if (!allowed) return null
  return <QaDesk />
}

function App() {
  const hash = useRoute()
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean)
  const isStudent = parts[0] === 's' && Boolean(parts[1])

  /* 记住学生最近看的那份通知，给「添加到主屏幕」用 */
  useEffect(() => {
    if (!isStudent) return
    try {
      localStorage.setItem(LAST_KEY, parts[1])
    } catch {}
  }, [isStudent, parts[1]])

  if (isStudent) {
    return <StudentApp id={parts[1]} sub={parts[2] || null} />
  }
  if (parts[0] === 'ask') {
    return <StudentAsk />
  }
  if (parts[0] === 'c') {
    /* #/c/ask 是辅导员问答台；注意别把它当成通知 id 丢给 CounselorApp */
    if (parts[1] === 'ask') return <QaDeskGate />
    return <CounselorApp id={parts[1] || null} />
  }
  return <Portal />
}

createRoot(document.getElementById('root')).render(<App />)

/* PWA：只在生产构建里注册，开发时（vite dev）不注册以免缓存干扰 */
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}

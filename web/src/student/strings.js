/* 学生端补充文案。
   lib/i18n.js 只覆盖主界面词汇；报错、倒计时单位、身份层等它没有的键放在这里兜底。
   查找顺序：i18n 优先 → 本表 → 英文 → 键名。
   只有 zh / en 两种语言（契约 §0），不再保留 ru/vi/th/id。 */

import { t } from '../lib/i18n.js'

const EXTRAS = {
  en: {
    retry: 'Try again',
    errNetTitle: 'Cannot reach the server',
    errNetBody: 'The network is slow or the service is down. Check your connection and try again.',
    errNotFoundTitle: 'This notice does not exist',
    errNotFoundBody: 'The link may have expired. Ask your teacher for a new QR code.',
    errGenericTitle: 'Something went wrong',
    errGenericBody: 'Please try again. If it keeps failing, tell your teacher.',
    langSlowTitle: 'This language is not ready',
    langSlowBody: 'The page still shows the previous language. Tap that language again to retry.',
    remainingDH: '{d}d {h}h left',
    remainingDays: '{d}d left',
    remainingHours: '{h}h left',
    remainingMinutes: '{m} min left',
    overdueNote: 'The deadline has passed. Contact your teacher now.',
    submitting: 'Submitting…',
    submittedAt: 'Submitted at',
    seeNotice: 'See the notice',
    hideNotice: 'Hide the notice',
    calReady: 'Calendar file downloaded',
    idTitle: 'Confirm who you are',
    idHint: 'Enter your 8-digit student ID so your teacher knows this receipt is yours.',
    idInvalid: 'The student ID is 8 digits',
    idUnknown: 'This student ID is not on the list. Check it and try again.',
    idChecking: 'Checking…',
    idContinue: 'Continue',
    idCancel: 'Cancel',
    idSkip: 'Submit without checking my ID',
    fontDown: 'Smaller text',
    fontUp: 'Bigger text',
    langLabel: 'Language',
    helpEmpty: 'Write one sentence about what is hard for you.',
    helpKeep: 'You can still confirm later.',
    progressAria: 'Class progress: {c} of {r} confirmed',
    quizAria: 'Answer option {n}',
    quizPick: 'Choose one answer',
    quizPassed: 'You got it',
    submitError: 'The receipt was not sent. Please try again.',
    fixId: 'Use a different student ID',
    officialLinks: 'Official links',
    officialContacts: 'Contacts',
    legendNotice: 'Notice',
    legendQuiz: 'Answer',
    legendAction: 'Confirm',
    attachmentsTitle: 'Attachments',
    openFile: 'Open',
    downloadFile: 'Download'
  },
  zh: {
    retry: '重试',
    errNetTitle: '连不上服务器',
    errNetBody: '网络不稳或服务未启动。检查网络后再试一次。',
    errNotFoundTitle: '这份通知不存在',
    errNotFoundBody: '链接可能已失效，请找老师要新的二维码。',
    errGenericTitle: '出了点问题',
    errGenericBody: '请再试一次。如果一直失败，请告诉老师。',
    langSlowTitle: '这个语言还没准备好',
    langSlowBody: '页面先显示原来的语言。可以再点一次那个语言重试。',
    remainingDH: '还剩 {d} 天 {h} 小时',
    remainingDays: '还剩 {d} 天',
    remainingHours: '还剩 {h} 小时',
    remainingMinutes: '还剩 {m} 分钟',
    overdueNote: '截止时间已过，请立刻联系老师。',
    submitting: '提交中…',
    submittedAt: '提交时间',
    seeNotice: '看通知原文',
    hideNotice: '收起原文',
    calReady: '日历文件已下载',
    idTitle: '确认你的身份',
    idHint: '输入 8 位学号，老师才知道这份回执是谁提交的。',
    idInvalid: '学号是 8 位数字',
    idUnknown: '名单里没有这个学号，检查一下再试。',
    idChecking: '正在核对…',
    idContinue: '继续',
    idCancel: '取消',
    idSkip: '不核对学号，仍然提交',
    fontDown: '字号调小',
    fontUp: '字号调大',
    langLabel: '语言',
    helpEmpty: '用一句话写下你哪里困难。',
    helpKeep: '之后仍然可以确认。',
    progressAria: '本班进度：{r} 人中 {c} 人已确认',
    quizAria: '选项 {n}',
    quizPick: '选一个答案',
    quizPassed: '答对了',
    submitError: '回执没能提交，请再试一次。',
    fixId: '换一个学号',
    officialLinks: '官方网站',
    officialContacts: '联系电话',
    legendNotice: '通知',
    legendQuiz: '答题',
    legendAction: '确认',
    attachmentsTitle: '通知附件',
    openFile: '打开',
    downloadFile: '下载'
  }
}

/* 曾经给 api.md 里 my/fr 补过标签；语言只剩 zh / en 后这里留空，
   但保留导出，parts.jsx 还在 import 它（避免动到不属于本 agent 的文件）。 */
export const LANG_LABEL_EXTRA = {}

/* 取一条界面文案：先问 i18n，再问本表，最后退回英文。
   vars 支持 {d} / {c} 这类占位符。 */
export function makeTr(lang) {
  const code = EXTRAS[lang] ? lang : 'en'
  const pack = EXTRAS[code]
  const fallback = EXTRAS.en
  return function tr(key, vars) {
    const fromI18n = t(lang, key)
    let text = fromI18n && fromI18n !== key ? fromI18n : pack[key] ?? fallback[key] ?? key
    if (vars) {
      for (const k of Object.keys(vars)) {
        text = text.split('{' + k + '}').join(String(vars[k]))
      }
    }
    return text
  }
}

/* 说给朗读引擎听的完整文本：一句话结论 + 全部行动项。
   句尾标点先去掉再拼，避免出现「..」这种双句号。 */
export function speechText(notice) {
  if (!notice) return ''
  const trimTail = (s) => String(s || '').trim().replace(/[.。!！?？;；]+$/, '')
  const one = trimTail(notice.one_line || notice.title)
  const actions = Array.isArray(notice.actions) ? notice.actions : []
  const lines = actions
    .slice()
    .sort((a, b) => (Number(a?.order) || 0) - (Number(b?.order) || 0))
    .map((a, i) => {
      const text = trimTail(a?.text)
      return text ? `${Number(a?.order) || i + 1}. ${text}` : ''
    })
    .filter(Boolean)
  return [one, ...lines].filter(Boolean).join('. ')
}

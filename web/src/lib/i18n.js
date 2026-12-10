/* 学生端界面文案（不含通知正文）。
   顺序固定：en 在前、zh 在后；只有这两种语言。
   t() 在缺键时先看 EXTRA，再退回英文，最后退回键名。 */

export const DEFAULT_LANG = 'en'

export const LANGS = ['zh', 'en']

export const LANG_LABEL = {
  zh: '中文',
  en: 'English'
}

/* 只认 zh / en：老链接、老缓存里的 ru/vi/th/id 一律落到默认语言 */
export function normLang(v) {
  return v === 'zh' ? 'zh' : DEFAULT_LANG
}

const en = {
  appName: 'LastMile',
  tagline: 'Your notice, explained.',
  what: 'What this is',
  do: 'What you must do',
  deadline: 'Deadline',
  place: 'Where',
  bring: 'Bring',
  listen: 'Listen',
  stop: 'Stop',
  addCalendar: 'Add to calendar',
  understand: 'I understand, I will do it',
  needHelp: 'I need help',
  helpTitle: 'What is hard for you?',
  helpPlaceholder: 'For example: my passport is being renewed',
  helpSend: 'Send, my teacher will contact me',
  confirmedTitle: 'Receipt submitted',
  confirmedBody: 'Your counselor has received your confirmation.',
  helpDoneTitle: 'Your difficulty is recorded',
  helpDoneBody: 'Your counselor will contact you soon.',
  classProgress: 'students confirmed',
  quizTitle: 'Check: did you understand?',
  quizCorrect: 'Correct',
  quizWrong: 'Look at the original again',
  quizRetry: 'Try again',
  officialTitle: 'For this kind of question, use the official channel',
  officialNote: 'We do not answer visa, residence, medical, mental health or safety questions.',
  seeOriginal: 'See original Chinese',
  yourId: 'Student ID',
  yourName: 'Name',
  loading: 'Loading',
  daysLeft: 'left',
  overdue: 'Overdue',
  back: 'Back'
}

const zh = {
  appName: '最后一公里',
  tagline: '这份通知，讲清楚了。',
  what: '这件事是什么',
  do: '你需要做什么',
  deadline: '截止时间',
  place: '地点',
  bring: '要带的材料',
  listen: '朗读',
  stop: '停止',
  addCalendar: '加入日历',
  understand: '我已知晓，会按时完成',
  needHelp: '我有困难，需要帮助',
  helpTitle: '哪里困难？',
  helpPlaceholder: '例如：我的护照正在补办',
  helpSend: '提交，等老师联系我',
  confirmedTitle: '回执已提交',
  confirmedBody: '辅导员已收到你的确认。',
  helpDoneTitle: '已记录你的困难',
  helpDoneBody: '辅导员会尽快联系你。',
  classProgress: '人已确认',
  quizTitle: '确认你已看懂',
  quizCorrect: '答对了',
  quizWrong: '再看一遍原文',
  quizRetry: '再答一次',
  officialTitle: '这类问题请找官方渠道',
  officialNote: '本工具不回答签证、居留、体检、心理、安全问题。',
  seeOriginal: '看中文原文',
  yourId: '学号',
  yourName: '姓名',
  loading: '加载中',
  daysLeft: '还剩',
  overdue: '已过期',
  back: '返回'
}

const TABLE = { en, zh }

/* 后加的键集中放这里，避免动上面两个大对象 */
const EXTRA = {
  en: { langPending: 'Translating…', langUnavailable: 'Not available in this language yet' },
  zh: { langPending: '翻译中…', langUnavailable: '这份通知还没有这个语言的版本' }
}

export function t(lang, key) {
  const pack = TABLE[lang] || TABLE[DEFAULT_LANG]
  /* 不认识的语种不查 EXTRA[lang]，直接落到英文，免得再留一份 ru/vi 文案 */
  const extra = TABLE[lang] ? EXTRA[lang] : EXTRA[DEFAULT_LANG]
  return pack[key] ?? extra?.[key] ?? EXTRA[DEFAULT_LANG][key] ?? TABLE[DEFAULT_LANG][key] ?? key
}

export function makeT(lang) {
  return (key) => t(lang, key)
}

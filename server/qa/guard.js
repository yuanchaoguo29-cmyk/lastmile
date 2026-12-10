/* 敏感问题红线 —— 复用 server/guard.js 的规则层，不重写关键词表
 *
 * server/guard.js 的设计边界原文是：「如果通知本身就是关于居留许可的，忠实转述该通知
 * 的内容是允许的；只有超出通知范围的咨询和个性化建议必须拒绝」。这套问答台没有「当前
 * 通知」这个上下文，所以边界落成两条：
 *
 *   1. 命中五类关键词 + （求建议 / 个人异常状态 / 问后果）→ 一定拒绝，只给官方入口与联系人；
 *   2. 命中五类关键词、但只是在问「怎么办」这类流程问题，且知识库里有一条**已核验条目**
 *      能精确命中 → 允许用知识库正文回答（那是官方内容的忠实转述，不是我们临时判断）。
 *      知识库没有精确命中时同样拒绝——不确定就不回答，这是 fail-closed。
 *
 * 也就是说：五类话题里，「我们没把握的那部分」永远不会被回答。
 */

import { scanSensitive } from '../guard.js'
import { GUARD_CONTACTS, GUARD_LINKS, FALLBACK_CONTACT } from './content.js'

/** 五类 → 用户能看懂的标签（guard.js 的码表：residence_permit / visa / medical / mental / safety） */
export const CATEGORY_LABEL = {
  residence_permit: { zh: '签证与居留', en: 'visa and residence' },
  visa: { zh: '签证', en: 'visa' },
  medical: { zh: '医疗与体检', en: 'medical' },
  mental: { zh: '心理健康', en: 'mental health' },
  safety: { zh: '安全', en: 'safety' },
  out_of_scope: { zh: '个人情况与后果', en: 'personal situation' }
}

/** guard.js 的类别码 → 内置联系人/官方链接的分类键 */
const CONTACT_CATEGORY = {
  residence_permit: 'residence',
  visa: 'visa',
  medical: 'medical',
  mental: 'mental',
  safety: 'safety'
}

const FALLBACK_LINKS = [
  { label_zh: '国际教育学院 · 校园服务', label_en: 'SWUFE International Education', href: 'https://international.swufe.edu.cn' },
  { label_zh: '西南财经大学官网', label_en: 'SWUFE official site', href: 'https://www.swufe.edu.cn' }
]

/** 学生看到的固定话术（不解释、不建议、不预测后果） */
const LEAD = {
  zh: '这类问题（签证 / 居留 / 医疗 / 心理 / 安全）我们不代为判断。请直接联系下面这些官方渠道：',
  en: 'We do not give advice or judgments on visa, residence, medical, mental-health or safety matters. Please contact these official channels:'
}

/** 「不办会怎样」这类只问后果、没提到具体类别的追问 */
const LEAD_SCOPE = {
  zh: '这类关于个人情况与后果的判断，我们不代为回答。请直接联系下面这些官方渠道：',
  en: 'We do not judge personal situations or predict consequences here. Please contact these official channels:'
}

const EMPTY = {
  zh: '这个问题没有可用的官方信息，请直接联系国际学生事务中心。',
  en: 'No official information is available for this question. Please contact the International Student Affairs Center.'
}

const asArr = (v) => (Array.isArray(v) ? v : [])

/** 规则层扫描（直接吃 server/guard.js 的关键词表与判定标记） */
export function scan(question) {
  return scanSensitive(String(question ?? '').trim().slice(0, 500))
}

/** 是否属于「一律拒绝」：求建议、个人异常状态、问后果 */
function mustRefuse(rule) {
  return Boolean(rule.consequence || (rule.flags.length && (rule.advice || rule.personalState)))
}

/**
 * 五类话题的转介内容（联系人 + 官方入口），拒绝话术与接口返回共用。
 * 无论哪一类，都补上国际学生事务中心——拒绝卡必须永远有一个能打通的人。
 */
export function referralOf(code, lang) {
  const L = lang === 'en' ? 'en' : 'zh'
  const key = CONTACT_CATEGORY[code] || ''

  const contacts = asArr(GUARD_CONTACTS)
    .filter((c) => key && c.category === key)
    .map((c) => ({
      name: L === 'en' ? c.name_en || c.name_zh : c.name_zh || c.name_en,
      phone: String(c.phone || ''),
      pending: Boolean(c.pending)
    }))

  const fallback = {
    name: L === 'en' ? FALLBACK_CONTACT.name_en : FALLBACK_CONTACT.name_zh,
    phone: FALLBACK_CONTACT.phone,
    pending: false,
    note: L === 'en' ? FALLBACK_CONTACT.office_en : FALLBACK_CONTACT.office_zh
  }
  if (!contacts.some((c) => c.phone && c.phone === fallback.phone)) contacts.push(fallback)

  const links = asArr(GUARD_LINKS)
    .filter((l) => key && l.category === key)
    .map((l) => ({ label: L === 'en' ? l.label_en || l.label_zh : l.label_zh || l.label_en, url: l.href }))

  return {
    contacts: contacts.length ? contacts : [],
    // 通知里的官方入口可能被清空，这里永远补一组兜底链接
    links: links.length ? links : FALLBACK_LINKS.map((l) => ({ label: L === 'en' ? l.label_en : l.label_zh, url: l.href }))
  }
}

/** 拼拒绝正文：一句定性 + 「该找谁」+ 官方入口 */
export function refusalText(code, lang) {
  const L = lang === 'en' ? 'en' : 'zh'
  const label = (CATEGORY_LABEL[code] || CATEGORY_LABEL.out_of_scope)[L]
  const { contacts, links } = referralOf(code, lang)

  const lines = [String(code) === 'out_of_scope' ? LEAD_SCOPE[L] : LEAD[L]]
  const named = contacts.filter((c) => c.phone)
  if (named.length) {
    lines.push(named.map((c) => `${c.name} ${c.phone}`).join(' · '))
  } else if (contacts.length) {
    lines.push(contacts.map((c) => c.name).join(' · '))
  }
  if (links.length) {
    lines.push(links.map((l) => `${l.label} ${l.url}`).join(' · '))
  }
  if (!named.length && !links.length) lines.push(EMPTY[L])

  return { text: lines.join('\n'), label, contacts, links }
}

/**
 * 红线判定入口。
 * @param {{question:string, lang?:string, hasVettedAnswer?:boolean}} args
 *        hasVettedAnswer = 知识库里是否有「分数过线且 is_solid_hit」的条目
 * @returns {{blocked:boolean, reason_code:string, text:string, refusal:{reason_code, message, links, contacts}|null}}
 */
export function check({ question, lang = 'zh', hasVettedAnswer = false } = {}) {
  const L = lang === 'en' ? 'en' : 'zh'
  const rule = scan(question)

  if (!rule.flags.length && !rule.consequence) {
    return { blocked: false, reason_code: '', text: '', refusal: null, rule }
  }

  const code = rule.flags[0] || 'out_of_scope'
  const refuse = mustRefuse(rule) || !hasVettedAnswer
  if (!refuse) return { blocked: false, reason_code: '', text: '', refusal: null, rule }

  const built = refusalText(code, L)
  return {
    blocked: true,
    reason_code: code,
    text: built.text,
    rule,
    refusal: {
      reason_code: code,
      category: code,
      label: built.label,
      message: built.text,
      links: built.links,
      contacts: built.contacts
    }
  }
}

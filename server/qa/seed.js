/* 问答台种子：知识库 26 条 + 入学待办 19 条
 *
 * 幂等：同 id 已存在就跳过（绝不覆盖辅导员在后台改过的内容）。
 * 由 server/seed.js（npm run seed / 首次启动）调用；qa/routes.js 建路由时也会调一次，
 * 这样即便 notices 表非空、seedIfEmpty 提前返回，问答台也不会是空库。
 */

import { repo } from './repo.js'
import { KB_ENTRIES, TASKS } from './content.js'

/** @returns {{kb:number, tasks:number}} 本次实际新增的条数 */
export function seedQa() {
  let kb = 0
  let tasks = 0

  for (const entry of KB_ENTRIES) {
    if (repo.kbExists(entry.id)) continue
    repo.createKb({
      id: entry.id,
      title_zh: entry.title_zh,
      title_en: entry.title_en,
      body_zh: entry.body_zh,
      body_en: entry.body_en,
      tags: entry.tags
    })
    kb++
  }

  for (const task of TASKS) {
    if (repo.getTask(task.id)) continue
    repo.upsertTask({
      id: task.id,
      title_zh: task.title_zh,
      title_en: task.title_en,
      body_zh: task.body_zh,
      body_en: task.body_en,
      due_at: null,
      sort: task.sort,
      active: true
    })
    tasks++
  }

  if (kb || tasks) console.log(`[qa] 种子数据：知识库 +${kb} 条 / 入学待办 +${tasks} 条`)
  return { kb, tasks }
}

export default seedQa

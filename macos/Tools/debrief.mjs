import { elapsedSeconds, objectiveMet, pilotOrder, sideTask } from './nativeRules/campaign.mjs'
import { rescuePrice } from './nativeRules/hangar.mjs'

export function debrief(g,hangar) {
  const m=g.mission, won=g.status==='won'
  const pilot=pilotOrder(m,g.mode,g)
  const task=g.survival || g.practice ? null : sideTask(g)
  const result=g.sideAward ? '　+60' : won ? (task?.met ? '　✓' : '　未达成') : ''
  const sideReport=g.practice ? (g.dailyAward ? '每日试飞 +100　·　' : '')+'练习不计战役进度' :
    task ? '支线　'+task.text+result+(g.dailyAward ? '　每日 +100' : '') : ''
  const medals=won && !m.side && !g.practice
  return {
    seconds:won ? elapsedSeconds(g.time) : Math.floor(g.time),
    wave:g.survival?.wave || 0,
    best:g.survival ? Math.max(g.score,hangar.best) : 0,
    sideReport,sideMet:!!task?.met,
    progress:!g.survival && !m.side && pilot.progress || '',
    pilot:medals ? (g.rescued && pilot.progress ? '已救援' : pilot.label) : '',
    condition:medals ? m.action+' ≥ '+m.quota+(m.breachQuota ? ' · 破甲 '+g.breaches+'/'+m.breachQuota : '') : '',
    pilotMet:medals && pilot.met,
    objectiveMet:medals && objectiveMet(g),
    rescueCost:g.status==='lost' && !g.survival && !g.practice && !g.rescued ? rescuePrice : 0
  }
}

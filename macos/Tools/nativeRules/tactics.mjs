import { activePorts,interceptOrders } from './assault.mjs'
import { specialLabels } from './interdiction.mjs'

// Each entry is a mission-clock cue, independent of the standard formation stream.
export const encounters = [
  [[19,'cache'],[41,'spotter']],
  [[21,'relay'],[38,'cache']],
  [[16,'cache'],[32,'scramble']],
  [[15,'spotter'],[30,'bracket']],
  [[17,'relay'],[33,'line'],[51,'cache']],
  [[15,'scramble'],[36,'line'],[55,'switch']],
  [[12,'relay'],[29,'spotter'],[44,'scramble']],
  [[17,'cache'],[32,'bracket'],[49,'scramble']],
  [[14,'spotter'],[35,'line'],[54,'cache']],
  [[12,'relay'],[33,'spotter'],[51,'bracket']],
  [[14,'storm'],[37,'storm'],[56,'relay'],[65,'storm']],
  [[15,'cache'],[33,'line'],[48,'spotter']],
  [[13,'scramble'],[35,'cache'],[53,'bracket']],
  [[16,'line'],[36,'spotter'],[47,'scramble'],[62,'line']],
  [[13,'relay'],[38,'line'],[49,'spotter'],[65,'relay']],
  [[12,'scramble'],[34,'relay'],[46,'bracket'],[59,'scramble']],
  [[13,'line'],[26,'relay'],[40,'bracket'],[57,'spotter'],[69,'line']],
  [[12,'spotter'],[26,'scramble'],[37,'spotter'],[53,'line'],[64,'spotter']],
  [[13,'scramble'],[25,'line'],[41,'relay'],[57,'bracket'],[71,'scramble']],
  [[16,'relay'],[28,'spotter'],[39,'scramble'],[54,'cache'],[68,'bracket']],
  [[13,'cache'],[25,'scramble'],[42,'line'],[54,'fork'],[64,'bracket'],[75,'line']],
  [[11,'scramble'],[24,'line'],[34,'spotter'],[46,'bracket'],[59,'scramble'],[71,'spotter'],[82,'line']]
]

// Route-specific flank attacks, with extra passes in veteran sorties.
const sweeps = [
  [[11,30,48,54],[6,66]],
  [[6,12,30,46],[51]], [[8,24,43,52],[37]], [[22,37,45],[8,52]],
  [[12,26,44,58],[6]], [[8,24,46],[30,63]], [[21,37,50],[6]],
  [[9,24,41],[56]], [[25,45,61],[8,20]], [[22,28,42,59],[6,17]],
  [[25,47],[7,31]], [[9,25,41,57],[20]], [[23,44,61],[6,29]],
  [[25,42,55],[8,31]], [[7,22,44,57],[30]], [[22,40,53],[6,28]],
  [[19,33,49,63],[7]], [[19,32,45,59],[6]], [[19,33,49,64],[6]],
  [[22,34,47,61],[8]], [[19,33,48,70],[7]], [[17,29,40,52,65],[6,76]]
]

// Second strikes keyed to existing route cues. A pilot can cut the whole
// sequence short by downing the marked source before its first deadline.
// Each pair lists standard links followed by additional veteran links.
const replies = [
  [{41:'sweep',48:'line'}, {30:'sweep'}],
  [{21:'sweep',30:'line',46:'sweep'}, {12:'line'}],
  [{24:'line',32:'sweep',43:'sweep'}, {52:'bracket'}],
  [{15:'sweep',30:'sweep',45:'line'}, {22:'bracket'}],
  [{17:'sweep',33:'sweep',44:'bracket'}, {26:'line'}],
  [{15:'line',36:'sweep'}, {46:'line'}],
  [{12:'sweep',37:'line'}, {29:'bracket'}],
  [{24:'line',32:'sweep',49:'sweep'}, {41:'bracket'}],
  [{14:'sweep',35:'sweep',45:'bracket'}, {61:'line'}],
  [{33:'sweep',51:'sweep'}, {42:'line'}],
  [{25:'storm',37:'sweep',56:'storm',65:'sweep'}, {47:'storm'}],
  [{33:'sweep',48:'line'}, {57:'bracket'}],
  [{13:'line',53:'sweep'}, {44:'bracket'}],
  [{16:'sweep',36:'line',47:'sweep',62:'sweep'}, {25:'bracket',55:'line'}],
  [{38:'sweep',49:'line',65:'bracket'}, {57:'line'}],
  [{34:'sweep',46:'sweep',59:'line'}, {40:'bracket'}],
  [{13:'sweep',40:'sweep',57:'bracket',69:'sweep'}, {49:'line'}],
  [{37:'bracket',53:'sweep',64:'line'}, {26:'bracket'}],
  [{25:'sweep',41:'line',57:'sweep',71:'bracket'}, {49:'line'}],
  [{28:'sweep',47:'line',68:'sweep'}, {61:'bracket'}],
  [{25:'line',42:'sweep',64:'sweep',75:'bracket'}, {48:'line'}],
  [{34:'sweep',46:'sweep',59:'bracket',71:'line',82:'sweep'}, {52:'line',65:'bracket'}]
]

export function withSweeps(mission,mode) {
  if(mode==='training') return mission
  const [normal,extra]=sweeps[mission.id-1]
  const veteran=mode==='veteran' || mode==='ace'
  const times=veteran ? normal.concat(extra) : normal
  const encounters=mission.encounters.concat(times.map(at=>[at,'sweep'])).sort((a,b)=>a[0]-b[0])
  const [base,elite]=replies[mission.id-1]
  return {...mission,encounters:encounters.map(cue=>{
    const reply=base[cue[0]] || (veteran && elite[cue[0]])
    return reply ? [...cue,reply] : cue
  })}
}

export const calls = {
  switch:'信号站 · 轰炸使列车减速',fork:'优先击毁 · 油库或电台',
  cache:'补给机 · 击落取补给',relay:'指挥机 · 击落压制炮火',
  scramble:'呼叫增援 · 拦截领机',spotter:'引导机 · 击落或避开红圈',
  storm:'雷暴 · 离开落雷区',bracket:'夹击 · 避开三处爆点',line:'纵向炮击 · 横移脱离',
  sweep:'侧翼横扫 · 上下避开'
}

const sourceKinds=['cache','relay','scramble','spotter','fork','switch']
const tau=2*Math.PI

function mark(g,kind,spawn) {
  if(kind==='switch' || kind==='fork') {
    const x=Math.min(g.width*.29,294)
    return spawn(g,'depot',-x,-32,{D:g.distance+432,armored:kind==='switch'})
  }
  const side=g.nextEncounter%2 ? -1 : 1
  const heavy=kind==='cache' || kind==='relay'
  const source=spawn(g,heavy?'bomber':'fighter',side*Math.min(g.width*.22,302),-38,{
    speed:heavy ? 94 : 131, launched:-side, cooldown:6, angle:0
  })
  return source
}

function lock(g,kind) {
  const {x,y}=g.player
  const r=44+g.pressure*13
  if(kind==='sweep') return [{x,y,rx:Infinity,ry:33}]
  if(kind==='line') return [{x,y,rx:r*.77,ry:Infinity}]
  if(kind==='spotter') return [{x,y,rx:r*1.5,ry:r*1.5}]
  if(kind==='storm' || kind==='bracket') {
    const d=kind==='storm' ? 161 : 128
    return [-1,0,1].map(i=>({x:x+d*i,y:y+(kind==='storm' ? i*92 : -Math.abs(i)*46),rx:r,ry:r}))
  }
  return []
}

export function announce(g,text) {
  g.notice={text,until:g.time+1.35}
}

function intercept(g,t) {
  const {source,kind}=t
  g.interruptions++
  if(t.supply) {
    interceptOrders(g,t)
    announce(g,g.battleReport)
  } else if(kind==='switch') {
    g.diverted=true
    announce(g,'信号中断 · 专列减速')
  } else if(kind==='fork') {
    g.sabotage=source.hp<=0 ? 'fuel' : 'radio'
    announce(g,g.sabotage==='fuel' ? '油库摧毁 · 首领减速' : '电台摧毁 · 首领射击减慢')
  } else if(kind==='cache') {
    const item=g.player.hp<g.player.maxHp?'repair':'bomb'
    g.pickups.push({id:g.nextId++,kind:item,x:source.x,y:source.y})
    announce(g,item==='repair'?'补给落下 · 维修':'补给落下 · 炸弹')
  } else if(kind==='relay') {
    g.suppressedUntil=g.time+4
    announce(g,'指挥机击落 · 地面停火 4 秒')
  } else announce(g,kind==='spotter'?'引导中断':'增援被截断')
  g.tactic=null
}

function discharge(g,t,spawn,hurt,fireSweep) {
  if(t.kind==='sweep') {
    fireSweep(g,t)
    t.fired=true
    return
  }
  if(t.kind==='scramble') {
    for(const side of [-1,1]) {
      spawn(g,'fighter',side*Math.min(360,g.width*.28),-40,{
        launched:-side,speed:194,cooldown:.95
      })
    }
    announce(g,'增援抵达 · 注意两翼')
  }
  for(const a of t.zones) {
    if(((g.player.x-a.x)/a.rx)**2+((g.player.y-a.y)/a.ry)**2<=1) hurt(g)
    g.events.push({type:'explode',x:a.x,y:a.y,size:a.rx*.94,kind:'flak'})
  }
  t.fired=true
}

// Called after weapon impacts so a last-second interception cancels the strike.
export function updateTactics(g,spawn,hurt,fireSweep) {
  if(g.survival || g.status!=='playing') return
  const cue=g.mission.encounters[g.nextEncounter]
  const finale=g.mission.id===22
  const flank=g.mode!=='training' && ['tank','train','fort','ship','carrier'].includes(g.mission.bossType)
  const boss=g.bossSpawned && g.enemies.find(e=>e.kind==='boss')
  // The last wing battery guides the strafing run until the marked lane fires.
  const strafe=boss && !flank && !finale && g.mode!=='training' && boss.mounts.some(m=>m.hp>0)
  const newPhase=boss && (finale || flank || strafe) && boss.phase>(g.lastStrikePhase || 1) && !g.tactic && !g.lock && !g.counter
  const prior=g.tactic
  const reply=prior?.fired && prior.reply && g.time-prior.start>prior.delay+.31 ? prior.reply : null
  if(newPhase || reply || (!g.bossSpawned && cue && g.time>=cue[0])) {
    const kind=newPhase ? (flank ? 'sweep' : 'line') : reply || cue[1]
    if(newPhase) g.lastStrikePhase=boss.phase
    else if(!reply) g.nextEncounter++
    const source=sourceKinds.includes(kind) ? mark(g,kind,spawn) : null
    const other=kind==='fork' ? spawn(g,'depot',-source.x,-32,{D:source.D}) : null
    const decision=g.assault && !newPhase && !reply && cue[0]===g.mission.orderAt
    const warning=g.assault && g.aircraft.code==='D-09' ? .3 : 0
    const delay=source?.D ? 6 : (decision ? 3.8 : source ? 2.85 : 1.45)-g.pressure*.32+(g.mode==='training' ? .62 : g.elite ? -.16 : 0)+warning
    if(newPhase && !finale) boss.cooldown=Math.max(boss.cooldown,(delay+.2)*g.bossCadence)
    g.tactic={kind,source,other,start:g.time,delay,zones:lock(g,kind),fired:false}
    if(decision) {
      const sign=Math.sign(source.x)
      source.hp=source.maxHp=g.elite ? 7 : 5
      g.tactic.supply=spawn(g,'bomber',-source.x,-38,{speed:92,launched:sign,cooldown:6,hp:6,maxHp:6})
      g.tactic.label=sign<0 ? '左截援 · 右夺空投' : '左夺空投 · 右截援'
    }
    if(newPhase && strafe) g.tactic.strafe=true
    if(reply) g.tactic.follow=true
    else if(!newPhase && cue[2]) g.tactic.reply=cue[2]
    if(kind==='sweep') {
      const direction=g.nextEncounter%2 ? 1 : -1
      g.tactic.directions=g.mission.naval ? [-1,1] : [reply ? -direction : direction]
    }
    g.events.push({type:'signal',x:source?.x ?? g.player.x,y:source?.y ?? g.player.y})
  }
  const t=g.tactic
  if(!t) return
  const elapsed=g.time-t.start
  if(t.fired) {
    if(elapsed>t.delay+.31) g.tactic=null
  } else if(t.strafe && !strafe) {
    g.tactic=null
    g.interruptions++
    announce(g,'侧翼火力摧毁 · 扫射中断')
  } else if(t.source?.hp<=0 || t.other?.hp<=0 || t.supply?.hp<=0) intercept(g,t)
  else if(elapsed>=t.delay) {
    if(t.supply) {
      g.orderResult='miss'
      g.battleReport='截击未果 · 首领火力完整'
      announce(g,g.battleReport)
    }
    discharge(g,t,spawn,hurt,fireSweep)
  }
}

// Keep earned benefits readable while the radio is busy with a lock or sweep.
export function objectiveStatus(g) {
  if (g.survival || g.mode==='training') return ''
  if (g.reserveBomb) return '首领战备用弹 ×1'
  if (g.time<g.jammedUntil) return '编队停火 '+Math.ceil(g.jammedUntil-g.time)+' 秒'
  if (g.time<g.suppressedUntil) {
    return (g.mission.naval ? '舰炮' : '地面')+'停火 '+Math.ceil(g.suppressedUntil-g.time)+' 秒'
  }
  if (g.bossSpawned) return ''
  const {jamInterval,objective}=g.mission
  if (jamInterval) {
    const left=jamInterval-g.progress%jamInterval
    return '再'+(objective==='score' ? '得 '+left+' 分' : '击落 '+left+' 架')+'压制'
  }
  if (objective==='escort' && g.progress) return '首轮延迟 ×'+g.progress
  return ''
}

// The new batteries can already fire while directly under the route strip.
export function clearApproach(g) {
  for (const e of g.enemies) {
    if ((e.role || e.kind==='boat') && e.y>=-25 && e.y<170 && Math.abs(e.x)<g.width*.18+35) return true
  }
  return false
}

export function tacticLabel(g) {
  if(g.interdiction) return specialLabels[g.interdiction.source.role]
  if(g.nextFlak>g.time && g.shots.some(s=>s.fuse)) return '高射炮空爆 · 飞离引信圈'
  if(g.counter) return activePorts(g).length ? g.mission.gambit+' · 脱离锁定点' : '反击受阻 · 集中火力'
  if(g.tactic?.supply && !g.tactic.fired) return g.mission.operation+' · '+g.tactic.label
  if(g.tactic?.strafe && !g.tactic.fired) {
    if (g.mission.bossType==='disc') return '纵向扫射 · 横移或摧毁节点'
    if (g.mission.bossType==='airship') return '纵向扫射 · 横移或摧毁引擎'
    return '纵向扫射 · 横移或拆除翼炮'
  }
  if(g.tactic && !g.tactic.fired) {
    const prefix=g.tactic.reply ? '连击 1/2　' : g.tactic.follow ? '连击 2/2　' : ''
    return prefix+calls[g.tactic.kind]
  }
  if(g.lock?.source.role==='roofRocket') return '屋顶火箭锁定 · 横移或击落导弹'
  if(g.lock?.source.variant==='launcher') return '导弹锁定 · 横移或击落导弹'
  if(g.lock?.source.bossType==='mech') return '炮臂锁定 · 横移或拆除炮臂'
  if(g.lock) return g.lock.source.mounts ? '炮位锁定 · 横移或拆炮' : '重炮锁定 · 横移避开'
  let hint=''
  for (const e of g.enemies || []) {
    if (e.roofBroken || e.y<30 || e.y>520) continue
    if (e.roofBroken===false && g.time<g.suppressedUntil) continue
    if (e.kind==='boss' && !g.survival) {
      if (e.bossType==='airship' && e.volley%2===1 && e.cooldown<.8*g.bossCadence && e.mounts.some(m=>m.hp)) return '舷侧导弹 · 迎击或横移'
      if (e.age<5 && (g.mission.id!==16 || e.volley<2)) {
        hint=e.mounts.some(m=>m.hp) ? g.mission.bossHint : '两侧已拆除 · 集火中央'
      }
      if (e.bossType==='disc' && e.pulseSide && e.mounts[e.pulseSide<0 ? 0 : 1].hp && e.cooldown<.75*g.bossCadence) {
        return e.pulseSide<0 ? '左侧节点蓄能 · 击破可停火' : '右侧节点蓄能 · 击破可停火'
      }
      if (e.bossType==='mech' && e.phase===3) return '核心暴露 · 留意交叉火力'
    }
    if (e.jet) return e.jet.active ? '喷火封锁 · 脱离火线' : g.assault ? '窗口喷火 · 横移或投弹摧毁' : '喷火阵地 · 横移或投弹摧毁'
    if (e.variant==='railEngine') hint='装甲列车 · 击毁机车可截停炮车'
    else if (e.role==='heavy') hint='双联重炮 · 趁转移时轰炸'
    if (e.role==='cutter') hint='高速截击艇 · 避开第二轮点射'
    if (e.role==='flanker' && !e.volley) hint='两翼夹击 · 留意后发快弹'
    if (e.role==='interceptor' && g.escorts.length) hint='敌机切入航线 · 优先掩护友机'
    if (e.variant==='vacantMG')hint='步兵接近空炮位 · 提前拦截'
    if (e.role==='longGun') return '远程重炮 · 摧毁可减慢首领支援'
    if (e.role==='twinMG') hint=e.phase===1 ? '步兵接管炮位 · 注意侧射' : e.bankSide ? '岸防机枪 · 注意侧射' : e.roofBroken===false ? '机枪楼 · 横移避开点射' : '双联防空机枪 · 横移避开点射'
    if (e.role==='column' && !e.volley) hint='火力编队 · 提防两翼夹射'
    if (!e.variant) continue
    if (e.variant==='submarine') {
      if (e.dive>=.7) return '潜艇已下潜 · 朝水下艇影投弹'
      if (e.diving) return '潜艇准备下潜 · 预留炸弹'
      if (e.dive>0) hint='潜艇上浮 · 恢复炮击'
    }
    if (e.variant==='rotor' && e.hovering && e.pods.some(p=>p.hp)) return '旋翼机悬停 · 击毁两侧炮舱'
    if (e.variant==='leader') return e.launched ? '母舰护卫 · 击落领机打散双机' : '交叉俯冲 · 击落领机打散编队'
    if (e.role==='roofRocket' && !e.volley) return '屋顶火箭 · 横移或投弹摧毁'
    if (e.variant==='launcher' && !e.volley) return '发射车就位 · 趁展开前摧毁'
  }
  if(g.notice?.until>g.time) return g.notice.text
  if(!hint && !g.survival && g.mode!=='training' && g.time<3.5) {
    const m=g.mission
    if(m.objective==='strike') return m.naval ? '轰炸盾标舰艇 · 压制舰炮' : '轰炸盾标据点 · 压制地面炮火'
    if(m.objective==='escort') return '护送友机 · 推迟首领首次开火'
    if(m.objective==='salvage') return '补给达标后 · 首领战增援一枚炸弹'
    return m.objective==='score' ? '每得 '+m.jamInterval+' 分 · 压制编队' : '每击落 '+m.jamInterval+' 架 · 压制编队'
  }
  return hint
}

function drawLock(c,g) {
  const {source,x,y,rise,start,delay,offsets}=g.lock
  const progress=Math.min(1,(g.time-start)/delay)
  const color=progress>.76 ? '#fff3bc' : '#ff9955'
  c.save()
  c.setLineDash([11,8])
  c.lineDashOffset=-g.time*90
  for(const offset of offsets) {
    c.beginPath()
    c.moveTo(source.x+offset,source.y+rise)
    c.lineTo(x,y)
    c.strokeStyle='#351627c9'
    c.lineWidth=4
    c.stroke()
    c.strokeStyle=color
    c.lineWidth=1.7
    c.stroke()
  }
  c.setLineDash([])
  c.translate(x,y)
  const r=18+17*(1-progress)
  c.beginPath()
  for(let i=0;i<4;i++) {
    c.rotate(tau/4)
    c.moveTo(r-5,0)
    c.lineTo(r+7,0)
    c.moveTo(r*Math.cos(.2),r*Math.sin(.2))
    c.arc(0,0,r,.2,tau/4-.2)
  }
  c.strokeStyle='#351627dc'
  c.lineWidth=5
  c.stroke()
  c.strokeStyle=color
  c.lineWidth=2.4
  c.stroke()
  c.restore()
}

function drawSweep(c,g,t,progress,fade) {
  const {y,ry}=t.zones[0]
  const edge=g.width/2
  const color=progress>.78 ? '#fff3bc' : '#ff9955'
  c.save()
  c.globalAlpha=fade
  c.translate(0,y)
  const band=c.createLinearGradient(0,-ry,0,ry)
  band.addColorStop(0,'#ff57224d')
  band.addColorStop(.5,'#ff472111')
  band.addColorStop(1,'#ff57224d')
  c.fillStyle=band
  c.fillRect(-edge,-ry,g.width,ry*2)
  c.lineWidth=2
  c.strokeStyle=color
  c.setLineDash([16,10])
  c.strokeRect(-edge-4,-ry,g.width+8,ry*2)
  c.setLineDash([])
  for(const dir of t.directions) {
    c.save()
    c.scale(dir,1)
    c.translate(-edge+12,0)
    c.beginPath()
    for(const py of [-19,0,19]) c.rect(0,py-4,8+13*progress,8)
    c.fillStyle=color
    c.strokeStyle='#401825'
    c.lineWidth=3
    c.stroke()
    c.fill()
    c.beginPath()
    for(let i=0;i<3;i++) {
      const x=32+i*20+progress*44
      c.moveTo(x,-12)
      c.lineTo(x+10,0)
      c.lineTo(x,12)
    }
    c.lineWidth=5
    c.stroke()
    c.strokeStyle=color
    c.lineWidth=2.5
    c.stroke()
    c.restore()
  }
  c.restore()
}

export function drawTactics(c,g) {
  if(g.lock) drawLock(c,g)
  const t=g.tactic
  if(!t) return
  const remaining=t.delay-(g.time-t.start)
  const progress=1-Math.max(0,remaining/t.delay)
  const fade=t.fired ? Math.max(0,1+remaining/.31) : 1
  if(t.kind==='sweep') return drawSweep(c,g,t,progress,fade)
  const signal=t.kind==='storm'?'#95ecff':'#ff8257'
  c.save()
  if(t.source && !t.fired) for(const e of t.other ? [t.source,t.other] : [t.source]) {
    const r=e.kind==='bomber'?53:34
    c.save()
    c.translate(e.x,e.y)
    c.rotate(g.time*.7)
    c.strokeStyle=t.kind==='cache'?'#86ffcb':'#ffd773'
    for(let i=0;i<4;i++){
      c.rotate(Math.PI/2)
      c.beginPath()
      c.arc(0,0,r,-.28,.28)
      c.lineWidth=5
      const color=c.strokeStyle
      c.strokeStyle='#091720d9'
      c.stroke()
      c.strokeStyle=color
      c.lineWidth=2.4
      c.stroke()
    }
    c.restore()
    if(t.other) {
      c.font='bold 16px sans-serif'
      c.textAlign='center'
      const name=e===t.source ? '油库 · 减速' : '电台 · 缓射'
      c.lineWidth=4
      c.strokeStyle='#07101a'
      c.strokeText(name,e.x,e.y-r-11)
      c.fillStyle='#ffe6aa'
      c.fillText(name,e.x,e.y-r-11)
    }
    c.fillStyle='#08151deb'
    c.fillRect(e.x-27,e.y+r+4,54,6)
    c.fillStyle='#ffca59'
    c.fillRect(e.x-26,e.y+r+5,52*(1-progress),4)
  }
  for(const a of t.zones) {
    if(a.ry===Infinity) {
      const band=c.createLinearGradient(a.x-a.rx,0,a.x+a.rx,0)
      band.addColorStop(0,'#ff69494f')
      band.addColorStop(.5,t.fired?'#fff4c8ef':'#ff47221a')
      band.addColorStop(1,'#ff69494f')
      c.globalAlpha=fade
      c.fillStyle=band
      c.fillRect(a.x-a.rx,0,2*a.rx,800)
      c.strokeStyle=signal
      c.lineWidth=2
      c.setLineDash([14,10])
      c.lineDashOffset=-g.time*54
      c.strokeRect(a.x-a.rx,-4,2*a.rx,808)
      c.setLineDash([])
    }
    if(t.kind==='storm' && t.fired) {
      c.beginPath()
      c.moveTo(a.x,a.y)
      for(let i=1;i<18;i++) c.lineTo(a.x+i*4+Math.sin(i*47+a.x)*22,a.y-i*48)
      c.strokeStyle='#94dfff'
      c.globalAlpha=fade*.57
      c.lineWidth=11
      c.stroke()
      c.strokeStyle='#fff'
      c.lineWidth=3
      c.globalAlpha=fade
      c.stroke()
    }
    c.globalAlpha=fade
    c.beginPath()
    c.arc(a.x,a.y,a.rx,0,tau)
    c.fillStyle=t.kind==='storm'?'#438bfe45':'#ff51292f'
    c.fill()
    c.lineWidth=4
    c.strokeStyle='#301e1bd9'
    c.stroke()
    c.lineWidth=1.5
    c.strokeStyle=signal
    c.stroke()
    c.beginPath()
    c.arc(a.x,a.y,a.rx+4,-tau*.25,tau*(progress-.25))
    c.lineWidth=3
    c.strokeStyle='#fff1bb'
    c.stroke()
  }
  c.restore()
}

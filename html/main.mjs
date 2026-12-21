import { objectiveStatus, tacticLabel, clearApproach } from './tactics.mjs'
import { missions, sectorAt, chapters, pilotOrder, objectiveMet, recordVictory, elapsedSeconds, ordnance, dailyFlight, sideTask, awardSortie, sideMission, unlocked, nextMission, flightAccess } from './campaign.mjs'
import { previews } from './previews.mjs'
import coast from './coast.png'
import { loadSurface } from './land-cover.mjs'
import { fleet, modules, prices, readHangar, equipment, trialEquipment, upgrade, settle, paints, supports, supportPrices, upgradeSupport, rescue, rescuePrice } from './hangar.mjs'
import { createGame, createSurvival, difficulties, flightDelta, step } from './combat.mjs'
import { createView } from './view.mjs'
import { effects } from './effects.mjs'
import { soundtrack } from './soundtrack.mjs'
import { createSound } from './sound.mjs'

const el = id => document.getElementById(id)
const stage = el('stage')
const combat = el('combat')
const input = {x:0,y:650,bomb:false,mouse:false,axisX:0,axisY:0}
let cursorX=0,cursorY=0,stageRect
function holdPosition() {
  input.touch=input.mouse=false
  input.axisX=input.axisY=0
  if (!g) return
  input.x=g.player.x
  input.y=g.player.y
}
function aimMouse(rect) {
  if (cursorX<rect.left || cursorX>rect.right || cursorY<rect.top || cursorY>rect.bottom) return holdPosition()
  input.x=(cursorX-rect.left)/rect.width*width-width/2
  input.y=(cursorY-rect.top)/rect.height*800
  input.mouse=true
}
const fx = effects(el('fx'))
const sound = createSound()
let g, view, width, drag, ending = 0, departure = 0
let mode = 'home', last = 0, menuTime = 0, dirty = true
const directions = new Set()

const prefs={quality:'auto',hand:'right',shake:'full',musicVolume:'1',effectsVolume:'0.8'}
let lastMusicVolume=prefs.musicVolume
const saveKey = 'eagle-strike.campaign.1'
const logbooks = {standard:{}, training:{}, veteran:{}}
const checkpoints={standard:1,training:1,veteran:1}
let difficulty='standard'
let records=logbooks.standard
for (const [key,item] of Object.entries(difficulties)) {
  el('difficulty').add(new Option('战役 · '+item.label,key))
}
let persistent = true
let hangar=readHangar()
let selected = missions[0], sideRoute=false
try {
  const data = JSON.parse(localStorage.getItem(saveKey))
  if (data?.records && typeof data.records === 'object') {
    if (Array.from(el('musicVolume').options).some(o=>o.value===data.lastMusicVolume && o.value!=='0')) {
      lastMusicVolume=data.lastMusicVolume
    }
    for (const key of Object.keys(prefs)) {
      if (Array.from(el(key).options).some(o=>o.value===data.prefs?.[key])) prefs[key]=data.prefs[key]
    }
    for (const [key,book] of Object.entries(logbooks)) {
      const saved=key==='standard' ? data.records : data[key]
      for (const m of missions) {
        const best=saved?.[m.id]
        if (best && [1,2,3].includes(best.stars) && Number.isFinite(best.score) &&
          Number.isFinite(best.seconds) && best.seconds>0) book[m.id]=best
      }
    }
    hangar=readHangar(data.hangar,Object.values(logbooks.standard).reduce((sum,r)=>sum+r.stars,0))
    if (Object.hasOwn(logbooks,data.difficulty)) difficulty=data.difficulty
    records=logbooks[difficulty]
    for (const key of Object.keys(checkpoints)) {
      // Legacy files have one shared position. Preserve it until each
      // difficulty saves its own flight, then load only that checkpoint.
      const id=data.checkpoints?.[key] ?? data.next
      if (Number.isInteger(id) && missions[id-1]) checkpoints[key]=id
    }
    selected=missions[checkpoints[difficulty]-1]
  }
} catch {
  persistent = false
}

function checkpoint() {
  const m=missions[checkpoints[difficulty]-1]
  return unlocked(m,records) ? m : nextMission(records)
}
selected=checkpoint()
const linked = missions.find(m=>location.hash==='#mission-'+m.code)
if (linked) selected = linked

const totalStars = () => Object.values(records).reduce((n,r)=>n+r.stars,0)
const completed = () => Object.keys(records).length
function summary() {
  return completed()+' / '+missions.length+' 已通关　★ '+totalStars()+' / '+missions.length*3+(persistent ? '' : ' · 仅本次')
}
let resumeId=checkpoint().id
function save(next=resumeId) {
  resumeId=next
  checkpoints[difficulty]=next
  try {
    localStorage.setItem(saveKey,JSON.stringify({next,checkpoints,records:logbooks.standard,training:logbooks.training,veteran:logbooks.veteran,difficulty,hangar,prefs,lastMusicVolume}))
    persistent = true
  } catch {
    persistent = false
  }
}
el('difficulty').onchange=()=>{
  difficulty=el('difficulty').value
  records=logbooks[difficulty]
  selected=checkpoint()
  resumeId=selected.id
  save()
  home()
}
function home() {
  sideRoute=false
  if (flightAccess(selected,records,difficulty)==='locked') selected=nextMission(records)
  el('difficulty').value=difficulty
  const m = selected
  view.setAircraft(hangar.active,hangar.paints[hangar.active])
  view.select(m)
  el('equipped').textContent=fleet[hangar.active].name+' · '+hangar.parts+' 零件'
  el('best').textContent=hangar.wave ? '最高 '+hangar.wave+' 波 · '+hangar.best : '每五波挑战首领'
  el('mission').querySelector('b').textContent = 'MISSION '+m.code
  el('mission').querySelector('span').textContent = m.title
  el('home').querySelector('p').textContent = '飞越'+m.sectors[0]+'，'+m.order+'。'
  el('summary').textContent = summary()
  el('start').querySelector('span').textContent = !unlocked(m,records) ? '自由练习' : records[m.id] ? '再度出击' : '开始出击'
  fx.reset()
  show('home')
}


let preview=0, yaw=0, elevation=.49, zoom=1, turning=null
const wingShapes=[
  'M0-14L27-8 31-3 30 1 0 4Z',
  'M0-11L22-4 24 0 17 2 0 3Z',
  'M0-12L12-7 23-9 31-4 29 1 13 3 0 1Z',
  'M0-14L28-9 30 3 0 4Z M17-16h3v18h-3Z',
  'M0-14L33-6 34 0 0 3Z M9-17h5l2 22h-9Z',
  'M0-13L32-1 29 5 0 3Z M11-9h4l-2 28h-3Z M0 12h18v5H0Z'
]
fleet.forEach((plane,id)=>{
  const tab=document.createElement('button')
  tab.role='tab'
  tab.onclick=()=>previewPlane(id)
  const wing=wingShapes[id]
  tab.innerHTML='<svg viewBox="-36 -23 72 46" aria-hidden="true"><path d="'+wing+'"/><path transform="scale(-1 1)" d="'+wing+'"/><path d="M-4-15Q0-26 4-15L2 12 11 15 10 18 2 17 0 21-2 17-10 18-11 15-2 12Z"/><path fill="'+plane.paint+'" d="M-21-6h5v6h-5zm37 0h5v6h-5z"/></svg>'+plane.name
  el('fleet').append(tab)
})
modules.forEach((item,index)=>{
  const button=document.createElement('button')
  button.onclick=()=>{
    if (!upgrade(hangar,preview,index)) return
    save()
    refreshStats()
    el('earnTip').textContent=item.label+'已升至 '+hangar.levels[preview][index]+' 级　·　已保存'
    if (!persistent) el('earnTip').textContent='存储不可用，本次升级仅本次生效'
  }
  el('tuning').append(button)
})

let weaponPage=false,returnMap=false,refitSurvival=false
const armSymbols=[
  'M12 3l5 10 4 2v3l-8-2v4l2 2H9l2-2v-4l-8 2v-3l4-2zM3 4v5M21 4v5',
  'M4 19h16M7 19v-3a5 5 0 0 1 10 0v3M14 11l6-8M11 11l6-9M5 8l2 2',
  'M5 19L20 4M4 15l-2 7 7-2M11 5l1 3M17 12l3 1M9 11l4 4',
  'M12 2c2 7-6 6-4 11-3-1-3-3-3-3-6 14 17 17 15 2-1-3-3-5-5-6 1 4-1 5-1 5s1-6-2-9z'
]
paints.forEach((name,i)=>{
  const button=document.createElement('button')
  button.textContent=name
  button.onclick=()=>{
    hangar.paints[preview]=i
    view.setAircraft(preview,i)
    dirty=true
    save()
    refreshStats()
  }
  el('paint').append(button)
})
supports.forEach(({id},i)=>{
  const row=document.createElement('div')
  row.innerHTML='<button class="mount"><svg viewBox="0 0 24 24"><path d="'+armSymbols[i]+'"/></svg><span><strong></strong><small></small></span></button><button class="rank"><span></span><small class="interval"></small></button>'
  row.firstChild.onclick=()=>{
    hangar.mounted[preview]=hangar.mounted[preview]===id ? '' : id
    save()
    refreshStats()
  }
  row.lastChild.onclick=()=>{
    if (!upgradeSupport(hangar,i)) return
    save()
    refreshStats()
  }
  el('ordnance').append(row)
})
function workshop(weapons) {
  weaponPage=weapons
  el('frameTab').setAttribute('aria-pressed',!weapons)
  el('weaponTab').setAttribute('aria-pressed',weapons)
  el('tuning').hidden=weapons
  el('ordnance').hidden=!weapons
  refreshStats()
}
el('frameTab').onclick=()=>workshop(false)
el('weaponTab').onclick=()=>workshop(true)
function refreshKit(plane) {
  Array.from(el('paint').children).forEach((btn,i)=>btn.setAttribute('aria-pressed',plane.livery===i))
  const active=supports.find(s=>s.id===plane.support)
  el('weaponTab').textContent=active ? '支援 · '+active.name : '支援装备'
  supports.forEach(({id,name,note,stat},i)=>{
    const row=el('ordnance').children[i]
    const level=hangar.ranks[i]
    const price=supportPrices[level]
    row.firstChild.setAttribute('aria-pressed',plane.support===id)
    row.querySelector('strong').textContent=name+'　Lv.'+level
    row.querySelector('small').textContent=note
    row.querySelector('.interval').textContent=price ? stat[level-1].split(' ')[0]+' → '+stat[level] : stat[level-1]
    row.lastChild.firstChild.textContent=price ? '升级　'+price : '已满级'
    row.lastChild.disabled=!price || price>hangar.parts
    row.lastChild.ariaLabel=name+(price ? ' 升级需 '+price+' 零件，射击间隔降至 '+stat[level] : ' 已满级')
  })
  if (weaponPage) {
    el('earnTip').textContent=active ? '间隔 '+active.stat[plane.supportLevel-1]+' · 再点卸下 · 升级全机型共享' : '点选一种自动支援 · 单机独立挂载，升级全机型共享'
  }
  el('equip').textContent=preview!==hangar.active ? '装备 '+plane.name : returnMap ? '返回航线' : '返回基地'
  if (!refitSurvival && selected.assignment.kind==='solo' && active && !hangar.side[selected.id-1]) {
    el('earnTip').textContent='本关支线要求不挂支援 · 点选已挂装备即可卸下'
  }
  el('flyNow').textContent=refitSurvival ? '生存出击　›' : selected.code+'　'+launchLabel(selected)+'　›'
  el('flyNow').disabled=!refitSurvival && flightAccess(selected,records,difficulty)==='locked'
}

function refreshStats() {
  const plane=equipment(hangar,preview)
  el('parts').textContent='零件　'+hangar.parts.toLocaleString('zh-CN')
  el('designation').textContent=plane.code+'　/　'+plane.role
  el('aircraft').textContent=plane.name
  el('specialty').textContent=[
    '双联机枪，装甲与机动均衡。','短翼轻装，快速变向拦截编队。','折翼舰载机，携带更多炸弹。','双联机枪连射，机鼻重炮隔轮开火。','双发动机与加厚装甲，适合持久战。','双尾夜战机，武器强化持续 14 秒。'
  ][preview]
  modules.forEach(({key,label,unit,step},i)=>{
    const button=el('tuning').children[i]
    const level=hangar.levels[preview][i]
    const price=prices[level]
    const marks=prices.map((_,n)=>n<level ? '<b class="on"></b>' : '<b></b>').join('')
    const value=plane[key]+(price ? ' → '+(plane[key]+step) : '')+' '+unit
    button.innerHTML='<strong>'+label+'<i>'+marks+'</i></strong><span>'+value+'</span><em>'+(price ? '升级　'+price : '已满级')+'</em>'
    button.disabled=!price || price>hangar.parts
    button.ariaLabel=label+' '+level+'级，'+(price ? '升级需 '+price+' 零件' : '已满级')
  })
  el('earnTip').textContent=hangar.parts<prices[0] ? '零件不足 · 完成战役或生存挑战可获得零件' :
    '升级仅作用于本机 · 每 150 分获得 1 零件，通关另奖 80'
  refreshKit(plane)
  if (!persistent) el('earnTip').textContent='浏览器存储不可用，本次更改仅本次生效'
}

function previewPlane(id) {
  preview=id
  dirty=true
  resetCamera()
  view.setAircraft(id,hangar.paints[id])
  Array.from(el('fleet').children).forEach((tab,i)=>{
    tab.setAttribute('aria-selected',i===id)
    tab.tabIndex=i===id ? 0 : -1
  })
  refreshStats()
}
function openHangar() {
  returnMap=mode==='map'
  refitSurvival=!!g?.survival
  fx.reset()
  show('hangar')
  previewPlane(hangar.active)
  workshop(false)
}
el('garage').onclick=el('refit').onclick=el('prepare').onclick=openHangar
el('return').onclick=()=>returnMap ? map() : home()
function equipPlane() {
  hangar.active=preview
  save()
}
el('equip').onclick=()=>{
  equipPlane()
  el('return').click()
}
el('flyNow').onclick=()=>{
  equipPlane()
  start(refitSurvival)
}
const turntable=el('turntable')
function resetCamera() {
  yaw=0
  elevation=.49
  zoom=1
  dirty=true
}
turntable.ondblclick=resetCamera
turntable.onwheel=e=>{
  e.preventDefault()
  const amount=e.deltaY*(e.deltaMode===1 ? 16 : e.deltaMode===2 ? turntable.clientHeight : 1)
  zoom=Math.max(.88,Math.min(1.46,zoom*Math.exp(-amount*.0018)))
  dirty=true
}
turntable.onpointerdown=e=>{
  if (e.button!==0) return
  turntable.setPointerCapture(e.pointerId)
  turning={id:e.pointerId,x:e.clientX,y:e.clientY,yaw,elevation}
}
turntable.onpointermove=e=>{
  if (turning?.id!==e.pointerId) return
  elevation=Math.max(.13,Math.min(1.23,turning.elevation+(e.clientY-turning.y)*1.65/turntable.clientHeight))
  yaw=turning.yaw+(e.clientX-turning.x)*6/turntable.clientWidth
  dirty=true
}
turntable.onlostpointercapture=()=>{turning=null}

let previewStart=null

function mixAudio() {
  sound.mix(Number(prefs.musicVolume),Number(prefs.effectsVolume))
}

function musicButton() {
  const on=prefs.musicVolume!=='0'
  if (on) lastMusicVolume=prefs.musicVolume
  const button=el('sound')
  button.title=button.ariaLabel=on ? '关闭背景音乐' : '开启背景音乐'
  el('musicSlash').style.display=on ? 'none' : ''
}

function previewLabel() {
  const active=previewStart!==null
  const button=el('previewTrack')
  button.setAttribute('aria-pressed',active)
  button.disabled=prefs.musicVolume==='0'
  if (button.disabled) {
    button.textContent='音乐已关闭 · 主页开启'
    return
  }
  button.textContent=(active ? 'Ⅱ  停止' : '▶  试听')+'　'+soundtrack[selected.id-1].title
}

el('previewTrack').onclick=()=>{
  if (previewStart!==null) {
    previewStart=null
    sound.pause(true)
  } else {
    if (!sound.enable(true)) {
      el('previewTrack').textContent='音频不可用'
      return
    }
    sound.theme(selected.chapter,selected)
    sound.mix(Number(prefs.musicVolume),0)
    sound.pause(false)
    previewStart=performance.now()
  }
  previewLabel()
}

let dayShown
function launchLabel(m) {
  const access=flightAccess(m,records,difficulty)
  if (access==='locked') return '尚未解锁'
  if (access==='practice') return '自由练习'
  return sideRoute ? '支线出击' : '开始出击'
}
function dailyBrief(m,daily=dailyFlight()) {
  dayShown=daily.day
  const today=m.id===daily.id
  const claimed=hangar.daily>=daily.day
  el('daily').textContent='每日 '+missions[daily.id-1].code+(claimed ? ' ✓' : ' +100')
  el('briefNumber').textContent=difficulties[difficulty].label+'   /   '+m.code+(sideRoute ? '  /  独立支线' : today && !claimed ? '  /  今日试飞 +100' : '')
  const trial=el('trial')
  trial.hidden=!today || sideRoute
  if (today) {
    const item=supports[daily.day%supports.length]
    trial.textContent='试飞 · '+item.name+' Lv.'+item.stat.length
    trial.title='使用今日支援装备出击，不改变机库配置'+(m.assignment.kind==='solo' ? '。试飞不满足无支援支线' : '')
  }
}

function brief(m) {
  selected = m
  if (sideRoute) m=sideMission(m,difficulty)
  if (previewStart!==null) {
    previewStart=performance.now()
    sound.theme(m.chapter,m)
  }
  previewLabel()
  el('destination').style.backgroundImage = previews[m.id-1] ? 'url('+previews[m.id-1]+')' : 'none'
  dailyBrief(m)
  const best=!sideRoute && records[m.id]
  el('personalBest').hidden=!best
  el('personalBest').textContent=best ? '最高 '+best.score.toLocaleString('zh-CN')+' 分　·　最快 '+best.seconds+' 秒' : ''
  el('briefName').textContent = m.title
  el('itinerary').textContent = m.sectors.join('　›　')
  const pilot=pilotOrder(m,difficulty)
  el('briefOrder').textContent = m.order+' · '+(m.breachQuota ? '投弹破甲' : ordnance[m.cargo[0]])+(pilot.progress ? ' · 无救援' : '')
  el('briefBonus').textContent = '★ '+m.action+' ≥ '+m.quota+(m.breachQuota ? '（含破甲 '+m.breachQuota+'）' : '')+' · '+pilot.label
  const {hint,kind}=m.assignment
  const armed=kind==='solo' && hangar.mounted[hangar.active]
  el('briefExtra').textContent='支线　'+hint+(hangar.side[m.id-1] ? '　✓ 已领' : armed ? '　请先卸下支援' : '　+60 零件')
  if (sideRoute) {
    el('briefOrder').textContent='航程 '+m.duration+' 秒　·　'+m.order
    el('briefBonus').textContent='◇ '+hint+(hangar.side[m.id-1] ? '　✓ 已领' : '　+60 零件')
    el('briefExtra').textContent=(armed ? '本次自动卸下支援 · ' : '')+'不改变主线进度 · 奖励与主线支线目标共享'
  }
  const access=flightAccess(m,records,difficulty)
  if (access!=='open') {
    el('briefExtra').textContent='先通关主线 '+missions[m.id-2].code+' 解锁 · '+(access==='locked' ? '训练档可练习' : '练习不计星与奖励')
    if (sideRoute) el('briefBonus').textContent='◇ '+hint
  }
  el('deploy').disabled=access==='locked'
  el('deploy').firstChild.nodeValue=launchLabel(m)
  const arm=supports.find(s=>s.id===hangar.mounted[hangar.active])
  el('prepare').textContent=fleet[hangar.active].name+' · '+(arm?.name || '整备')+'　›'
  for (const tab of el('chapters').children) tab.setAttribute('aria-current',tab.dataset.chapter===String(m.chapter))
  for (const row of el('missions').children) row.setAttribute('aria-current',row.dataset.id===String(m.id))
}

function chapter(index, current) {
  const list = missions.filter(m=>m.chapter===index)
  el('missions').replaceChildren()
  const path=[]
  el('topo').style.backgroundImage='url('+previews[list[Math.floor(list.length/2)].id-1]+')'
  for (const [i,m] of list.entries()) {
    const record=records[m.id]
    const row=document.createElement('button')
    row.dataset.id=m.id
    const flip=(i+index)%2===1
    const x=flip ? 69-i*2 : 30+i*2
    const y=100-(i+.5)*100/list.length
    row.style.left=x+'%'
    row.style.top=y+'%'
    row.classList.toggle('flip',flip)
    const count=record?.stars || 0
    const access=flightAccess(m,records,difficulty)
    const badge=access==='locked' ? '未解锁' : access==='practice' ? '仅练习' :
      sideRoute ? hangar.side[m.id-1] ? '✓ 已达成' : '◇ 支线' : '★'.repeat(count)+'☆'.repeat(3-count)
    row.innerHTML='<b>'+m.code+'</b><span><strong>'+m.title+'</strong><i>'+badge+'</i></span>'
    row.onclick=()=>brief(m)
    el('missions').append(row)
    path.push([x,y])
  }
  el('routeLine').querySelector('path').setAttribute('d','M'+path.map(point=>point.join(' ')).join(' L'))
  brief(current || list.find(m=>!records[m.id]) || list[0])
}

chapters.forEach((name,index)=>{
  const tab = document.createElement('button')
  tab.dataset.chapter = index
  tab.textContent = name
  tab.onclick = () => chapter(index)
  el('chapters').append(tab)
})

el('daily').onclick=()=>{
  sideRoute=false
  const mission=missions[dailyFlight().id-1]
  selectRoute(mission)
}
function selectRoute(m) {
  el('campaignTab').setAttribute('aria-pressed',!sideRoute)
  el('sideTab').setAttribute('aria-pressed',sideRoute)
  el('advance').hidden=completed()===missions.length
  el('advance').textContent='前往 '+nextMission(records).code+' ›'
  el('totals').textContent = difficulties[difficulty].label+'　'+(sideRoute ? hangar.side.filter(Boolean).length+' / 22 支线已达成' : summary())
  chapter(m.chapter,m)
}
el('campaignTab').onclick=()=>{sideRoute=false;selectRoute(selected)}
el('sideTab').onclick=()=>{sideRoute=true;selectRoute(selected)}
el('advance').onclick=()=>{sideRoute=false;selectRoute(nextMission(records))}
function map() {
  selectRoute(selected)
  fx.reset()
  show('map')
  el('missions').querySelector('[aria-current=true]').focus({preventScroll:true})
}

function resize() {
  stageRect=stage.getBoundingClientRect()
  const w = stage.clientWidth, h = stage.clientHeight
  width = Math.max(380,Math.min(1600,800*w/h))
  if (g) g.width = width
  if (input.mouse) aimMouse(stageRect)
  view.resize(width,w,h)
  // A changing 3D budget should never soften the reticle or reset the HUD.
  const fxLimit = prefs.quality==='high' ? 2880 : prefs.quality==='native' ? 1920 : 2048
  const ratio = Math.min(window.devicePixelRatio,2,fxLimit/Math.max(w,h))
  const overlay=el('fx')
  if (overlay.width!==Math.round(w*ratio)) overlay.width=Math.round(w*ratio)
  if (overlay.height!==Math.round(h*ratio)) overlay.height=Math.round(h*ratio)
  dirty = true
}

function show(next) {
  if (mode!=='launch' || next!=='playing') {
    drag = null
    directions.clear()
    holdPosition()
  }
  if (prefs.quality==='auto' && (next==='home' || next==='hangar' || next==='map') && g) {
    view.setQuality('auto')
    resize()
  }
  if (next!=='map') previewStart=null
  mode = next
  input.bomb = false
  el('home').hidden = mode !== 'home'
  el('campaign').hidden = mode !== 'map'
  el('hangar').hidden = mode!=='hangar'
  settings(false)
  el('options').hidden=mode!=='home'
  el('difficulty').hidden=mode!=='home'
  el('tools').hidden = mode==='map' || mode==='hangar'
  el('fx').hidden = mode==='hangar'
  combat.hidden = mode!=='playing' && mode!=='launch'
  combat.style.opacity=mode==='launch' ? '0' : ''
  el('bomb').hidden=mode==='launch'
  el('pause').hidden = mode !== 'playing'
  if (mode==='playing') hud()
  const dialog = el('dialog')
  dialog.hidden = !['paused','won','lost'].includes(next)
  if (!dialog.hidden) {
    const paused = mode === 'paused'
    const m = g.mission
    const won = next === 'won'
    const survival=g.survival
    if (!paused) {
      if (g.practice) g.reward=0
      else settle(hangar,g)
      if (won) awardSortie(hangar,g,g.daily)
      if (won) recordVictory(records,g)
      save(won && !m.side && !g.practice ? nextMission(records).id : resumeId)
    } else if (survival) {
      hangar.best=Math.max(hangar.best,g.score)
      hangar.wave=Math.max(hangar.wave,survival.wave)
      save()
    }
    el('rescue').hidden=next!=='lost' || !!survival || g.practice || !!g.rescued
    el('rescue').disabled=hangar.parts<rescuePrice
    el('refit').hidden=paused
    const side=survival ? null : sideTask(g)
    const result=g.sideAward ? '　+60' : won ? (side?.met ? '　✓' : '　未达成') : ''
    el('sideReport').textContent=side ? '支线　'+side.text+result+(g.dailyAward ? '　每日 +100' : '') : ''
    if (g.practice) el('sideReport').textContent=(g.dailyAward ? '每日试飞 +100　·　' : '')+'练习不计战役进度'
    el('reward').hidden=paused
    el('reward').textContent=paused ? '' : '零件 +'+(g.reward+(g.bonus || 0))+'　·　库存 '+hangar.parts
    if (!persistent) el('reward').textContent+='　·　仅本次'
    const cleared = completed()===missions.length
    el('debrief').textContent = survival ? '生存模式　/　第 '+survival.wave+' 波　·　最高分 '+hangar.best : (m.side ? '支线 · ' : g.practice ? '练习 · ' : '')+(difficulty==='standard' ? '' : difficulties[difficulty].label+' · ')+m.code+'　/　'+m.title+(won && !m.side && !g.practice ? '　·　'+summary() : '')
    dialog.querySelector('h2').textContent = paused ? '任务暂停' : survival ? '生存结算' : !won ? '任务失败' :
      g.practice ? '练习完成' : m.side ? side.met ? '支线达成' : '支线目标未达成' :
        cleared ? '全战役通关' : m.id===missions.length ? '终战告捷' : '任务完成'
    el('retry').hidden = !won
    el('condition').textContent = m.action+' ≥ '+m.quota+(m.breachQuota ? ' · 破甲 '+g.breaches+'/'+m.breachQuota : '')
    const seconds=won ? elapsedSeconds(g.time) : Math.floor(g.time)
    el('report').textContent = '得分 ' + g.score + '　·　摧毁 ' + g.kills + '　·　用时 ' + seconds + ' 秒'
    const flight=pilotOrder(m,g.mode,g)
    if (!survival && !m.side && flight.progress) {
      const stat=document.createElement('span')
      stat.style.whiteSpace='nowrap'
      stat.textContent=' · '+flight.progress
      el('report').append(stat)
    }
    const medals = el('medals')
    medals.hidden = !won || g.practice || !!m.side
    if (!medals.hidden) {
      const pilot=pilotOrder(m,g.mode,g)
      el('pilot').textContent=g.rescued && pilot.progress ? '已救援' : pilot.label
      const earned = [true, pilot.met, objectiveMet(g)]
      Array.from(medals.children).forEach((item,i) => {
        item.classList.toggle('earned',earned[i])
        item.querySelector('b').textContent = earned[i] ? '★' : '☆'
      })
    }
    el('again').textContent = paused ? '继续飞行' : !won ? '再次出击' :
      m.side ? '返回支线' : g.practice ? '返回战役' : m.id < missions.length ? '下一关　›' : '返回战役'
  }
  if (mode==='home' || mode==='map' || mode==='hangar') g = null
  sound.pause(mode === 'paused' || !g)
  last = performance.now()
  dirty = true
}

function start(survival=false,trial=false) {
  const mission=survival ? missions[0] : sideRoute ? sideMission(selected,difficulty) : selected
  const daily=dailyFlight()
  if (trial && (mission.side || daily.id!==mission.id || daily.day!==dayShown)) return map()
  const access=flightAccess(mission,records,difficulty)
  if (!trial && !survival && access==='locked') return map()
  const plane=trial ? trialEquipment(hangar,daily.day) : equipment(hangar)
  if (mission.side && mission.assignment.kind==='solo') plane.support=''
  view.setAircraft(hangar.active,hangar.paints[hangar.active])
  view.select(mission,survival)
  g=survival ? createSurvival(width,plane) : createGame(width,mission.id,plane,difficulty,mission)
  g.practice=!survival && (trial || access==='practice')
  g.daily=daily
  g.trial=trial
  el('health').innerHTML='<i></i>'.repeat(g.player.maxHp)
  const track=el('track')
  for (const tick of track.querySelectorAll('i')) tick.remove()
  if (!survival) for (const [at] of g.mission.encounters) {
    const tick=document.createElement('i')
    tick.style.left=100*at/mission.duration+'%'
    track.append(tick)
  }
  if (!survival && !mission.side && !g.practice) save(mission.id)
  ending = 0
  fx.reset()
  sound.enable(true)
  mixAudio()
  sound.theme(survival ? 5 : mission.chapter,mission)
  departure = ['home','map','hangar'].includes(mode) ? 1 : 0
  show(departure ? 'launch' : 'playing')
}
function pause() {
  if (mode === 'playing' || mode === 'launch') {
    departure = 0
    show('paused')
  }
}
function settings(open) {
  el('settings').hidden=!open
  el('options').setAttribute('aria-expanded',open)
}
el('options').onclick=()=>settings(el('settings').hidden)
el('doneSettings').onclick=()=>settings(false)
for (const key of Object.keys(prefs)) {
  el(key).value=prefs[key]
  el(key).onchange=()=>{
    prefs[key]=el(key).value
    if (key==='musicVolume') musicButton()
    if (key==='musicVolume' || key==='effectsVolume') mixAudio()
    if (key==='quality') {
      view.setQuality(prefs.quality)
      resize()
    }
    save()
  }
}
el('rescue').onclick=()=>{
  if (mode!=='lost' || !rescue(hangar,g)) return
  save()
  ending=0
  fx.reset()
  sound.theme(g.mission.chapter,g.mission)
  show('playing')
}

el('survive').onclick=()=>start(true)
el('start').onclick=()=>start()
el('pause').onclick = pause
el('again').onclick = () => {
  if (mode==='paused') return show('playing')
  if (mode==='won') {
    if (g.practice) selected=nextMission(records)
    if (g.practice || g.mission.side) return map()
    if (selected.id===missions.length) return map()
    selected = missions[selected.id]
    return start()
  }
  start(!!g.survival,g.trial)
}
el('retry').onclick=()=>start(false,g.trial)
el('back').onclick = home
el('choose').onclick = map
el('closeMap').onclick = home
el('deploy').onclick=()=>start()
el('trial').onclick=()=>start(false,true)
el('reselect').onclick = map
musicButton()
el('sound').onclick = () => {
  const volume=el('musicVolume')
  volume.value=prefs.musicVolume==='0' ? lastMusicVolume : '0'
  volume.onchange()
}
el('full').hidden = !document.fullscreenEnabled
el('full').onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
}
document.onfullscreenchange = () => {
  el('full').ariaLabel = document.fullscreenElement ? '退出全屏' : '全屏'
}
function drop() {
  if (mode === 'playing') input.bomb = true
}
el('bomb').onpointerdown = e => {
  e.stopPropagation()
  if (e.button===0) drop()
}
el('bomb').onclick = e => { if (e.detail === 0) drop() }
combat.onpointerdown = e => {
  if (e.pointerType === 'mouse') {
    if (e.button === 0) drop()
    return
  }
  if (!drag) {
    combat.setPointerCapture(e.pointerId)
    holdPosition()
    input.touch=true
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY}
  }
}
combat.onlostpointercapture = e => {
  if (drag?.id === e.pointerId) {
    drag=null
    holdPosition()
  }
}
combat.onpointerleave=e=>{
  if(e.pointerType==='mouse' && input.mouse) holdPosition()
}
combat.onpointermove = e => {
  if ((mode!=='playing' && mode!=='launch') || e.target.closest('button')) return
  const rect = stageRect
  if (e.pointerType === 'mouse') {
    if (directions.size || drag) return
    cursorX=e.clientX
    cursorY=e.clientY
    aimMouse(rect)
  } else if (drag?.id === e.pointerId) {
    const limit=width/2-47
    const dx=(e.clientX-drag.x)*width/rect.width*1.22
    const dy=(e.clientY-drag.y)*800/rect.height*1.22
    input.x=Math.max(-limit,Math.min(limit,input.x+dx))
    input.y=Math.max(50,Math.min(748,input.y+dy))
    drag.x=e.clientX
    drag.y=e.clientY
  }
}
window.onkeydown = e => {
  if (e.repeat) return
  if (mode==='home' && e.code==='Escape') settings(false)
  if (mode==='hangar' && e.code==='Escape') return el('return').click()
  if (mode==='map' && e.code==='Escape') return home()
  if (mode==='hangar' && (e.code==='ArrowLeft' || e.code==='ArrowRight')) {
    e.preventDefault()
    previewPlane((preview+(e.code==='ArrowRight' ? 1 : -1)+fleet.length)%fleet.length)
    el('fleet').children[preview].focus()
    return
  }
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (mode === 'paused') show('playing')
    else pause()
  }
  if (mode!=='playing' && mode!=='launch') return
  if (e.code === 'Space') {
    e.preventDefault()
    drop()
  }
  if (e.key.startsWith('Arrow')) {
    holdPosition()
    directions.add(e.key)
    e.preventDefault()
  }
}
window.onkeyup = e => {
  if (directions.delete(e.key) && !directions.size) holdPosition()
}
window.onblur = pause
document.onvisibilitychange = () => {
  if (document.hidden) pause()
  else if (mode==='map') dailyBrief(selected)
}

let previousPilot, previousHealth
let bossPanelRight=false
function hud() {
  const p=g.player
  const score = String(g.score).padStart(7,'0')
  if (el('score').textContent !== score) el('score').textContent = score
  if (p!==previousPilot || previousHealth!==p.hp) {
    previousPilot=p
    previousHealth=p.hp
    const health=el('health')
    Array.from(health.children).forEach((node,i) => node.classList.toggle('empty',i>=p.hp))
    health.classList.toggle('critical',p.hp<=2)
  }
  const count = el('bomb').querySelector('span')
  if (count.textContent !== '× ' + p.bombs) count.textContent = '× ' + p.bombs
  const left=prefs.hand==='left'
  el('bomb').classList.toggle('left',left)
  el('bomb').classList.toggle('overlap',p.y>642 && (left ? -p.x : p.x)>width/2-146)
  const unavailable = !p.bombs || !!g.bombs.length
  if (el('bomb').disabled !== unavailable) el('bomb').disabled = unavailable
  const boss = g.enemies.find(e => e.kind === 'boss')
  const m=g.mission
  const phase=m.sectors[sectorAt(m,g.time)]
  const s=g.survival
  const label = s ? '第 '+s.wave+' 波　'+(s.defeated ? '击破' : s.name)+(boss ? ' '+Math.ceil(100*boss.hp/boss.maxHp)+'%' : '') : boss ? m.boss+'　'+Math.ceil(boss.hp/boss.maxHp*100)+'%' :
    g.time >= m.duration-3 ? '警戒　'+m.boss : m.code+'　'+phase
  const power=el('power')
  const armored=g.enemies.some(e=>e.armored && e.y>10 && e.y<720)
  const effect=armored && p.weapon!=='c' ? (p.bombs ? '盾标出现 ✓ 时投弹破甲' : '盾标目标 · 需炸弹或穿甲炮') : p.power>0 ? ordnance[p.weapon]+'　'+Math.ceil(p.power)+' s' :
    g.pickups.some(item=>item.kind==='power') ? '拾取蓝色武器箱' : ''
  if (power.textContent!==effect) power.textContent=effect
  const challenge=el('challenge')
  const pilot=pilotOrder(m,g.mode,g)
  const benefit=objectiveStatus(g)
  const countText = s ? '生存　'+Math.floor(g.time)+' 秒' : '★ '+m.action+' '+Math.min(g.progress,m.quota)+'/'+m.quota+
    (m.breachQuota ? '  破甲 '+g.breaches+'/'+m.breachQuota : '')+(benefit ? '　'+benefit : '')
  if (challenge.textContent !== countText) challenge.textContent = countText
  const taskText=s ? '' : m.side ? '◇ '+sideTask(g).text : g.practice ? '练习 · 不计进度' :
    [pilot.progress ? '★ '+pilot.progress : '',hangar.side[m.id-1] ? '' : '◇ '+sideTask(g).text].filter(Boolean).join('　')
  if (el('task').textContent!==taskText) el('task').textContent=taskText
  challenge.classList.toggle('done',!s && objectiveMet(g))
  const call=tacticLabel(g)
  // Give the gun brackets and the incoming silhouette a clear approach.
  // Switch flanks only after the target has crossed the central corridor.
  if (!boss || boss.x>130) bossPanelRight=false
  else if (boss.x < -130) bossPanelRight=true
  const route=el('route')
  const incoming=!boss && clearApproach(g)
  route.classList.toggle('battery',!!boss || incoming)
  route.classList.toggle('right',bossPanelRight || incoming)
  const sector=el('sector')
  if (sector.textContent!==label) sector.textContent=label
  if (el('radio').textContent!==call) el('radio').textContent=call
  el('track').classList.toggle('boss',!!boss)
  el('track').classList.toggle('final',!!boss && m.id===22)
  const progress=boss ? boss.hp/boss.maxHp : s ? (g.time-s.start)/(s.until-s.start) : g.time/m.duration
  el('bar').style.transform='scaleX('+Math.max(0,Math.min(1,progress)).toFixed(4)+')'
}

let nextDayCheck=0
function frame(now) {
  // Leave the last sortie preview on screen while another window is active.
  if (mode==='home' && !dirty && (!document.hasFocus() || now-last<31)) {
    requestAnimationFrame(frame)
    return
  }
  let dt = Math.min(.12,Math.max(0,(now-last)/1000))
  last = now
  if (mode==='hangar') {
    if (dirty) view.renderHangar(menuTime,dt,yaw,elevation,zoom)
    dirty=false
    requestAnimationFrame(frame)
    return
  }
  if (mode==='map') {
    if (now>=nextDayCheck) {
      const daily=dailyFlight()
      if (daily.day!==dayShown) dailyBrief(selected,daily)
      nextDayCheck=now+1000
    }
    if (previewStart!==null) sound.score((now-previewStart)/1000,false,true)
  }
  if (mode === 'home') menuTime += dt
  else if (mode === 'launch') {
    sound.engine(0,g)
    sound.score(.94*(1-departure),false)
    departure = Math.max(0,departure-dt/.94)
    menuTime += dt
    if (!departure) {
      show('playing')
    }
  } else if (mode === 'playing') {
    if (directions.size) {
      const dir = name => Number(directions.has('Arrow'+name))
      input.axisX=dir('Right')-dir('Left')
      input.axisY=dir('Down')-dir('Up')
      input.x=g.player.x
      input.y=g.player.y
    }
    if (view.adjustQuality(dt)) resize()
    dt=flightDelta(g,dt)
    const boss = g.bossSpawned
    step(g,dt,input)
    input.bomb = false
    sound.engine(g.player.bank,g)
    sound.score(g.time,g.bossSpawned)
    if (g.bossSpawned && !boss) sound.play('boss')
    for (const e of g.events) {
      if (e.type === 'blast' || e.type === 'crash') e.ground = view.onLand(e.x,e.y,g.distance)
      fx.trigger(e)
      const rubble=view.flash(e,g.distance)
      if (rubble?.length) {
        const hit=rubble[0]
        if (hit.partial) fx.trigger({...hit,type:'hit'})
        else fx.collapse(rubble)
        sound.play(hit.partial ? 'hit' : 'chain',hit.size,hit,g)
      }
      sound.play(e.type,e.size,e,g)
    }
    hud()
    if (g.status !== 'playing') show('ending')
  } else if (mode === 'ending') {
    ending += dt
    if (ending > (g.status === 'won' ? 1.7 : 1.05)) show(g.status)
  } else if (!dirty) {
    requestAnimationFrame(frame)
    return
  }
  const offset = fx.advance(dt,g?.distance)*(prefs.shake==='off' ? 0 : prefs.shake==='light' ? .33 : 1)
  const t = g ? g.time+ending : menuTime
  view.render(g,t,offset,dt,departure,menuTime)
  fx.draw(departure ? null : g,t,dt,width,offset)
  dirty = false
  requestAnimationFrame(frame)
}
loadSurface(coast).then(() => {
  view = createView(el('world'))
  fx.bind(view.renderer)
  view.setQuality(prefs.quality)
  resize()
  window.addEventListener('resize',resize)
  home()
  frame(performance.now())
  el('survive').disabled=el('garage').disabled=false
  el('choose').disabled = false
  el('start').disabled = false
}).catch(err => {
  el('start').querySelector('span').textContent = '无法启动'
  el('home').querySelector('p').textContent = '请使用支持 WebGL 2 的浏览器并开启硬件加速。'
  console.error(err)
})

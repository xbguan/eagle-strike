import {onLand} from './world/shore.mjs'
import {debrief} from './debrief.mjs'
import { visualBank } from './nativeRules/motion.mjs'
import { warnings } from './warnings.mjs'
import { soundtrack } from './nativeRules/soundtrack.mjs'
import { createGame,createSurvival,step,flightDelta,inBlastZone,attackTarget,fortressScale,unitModel,enableAssault,skipToBoss } from './nativeRules/combat.mjs'
import { chapters,missions,sectorAt,flightAccess,nextMission,sideMission,sideTask,pilotOrder,recordVictory,awardSortie,ratings,dailyFlight,ordnance,objectiveMet } from './nativeRules/campaign.mjs'
import { readHangar,fleet,equipment,modules,prices,paints,upgrade,upgradeSupport,supports,supportPrices,settle,rescue,trialEquipment } from './nativeRules/hangar.mjs'
import { tacticLabel,objectiveStatus,clearApproach,withSweeps } from './nativeRules/tactics.mjs'

const modes=['training','standard','veteran','ace']
let book,hangar,g,mode,records,preview
function use(index){
  if(!Number.isInteger(index)||!modes[index])index=1
  mode=modes[index] || 'standard'
  book.mode=index
  records=book[mode]??={}
}
export function load(raw){
  try {book=JSON.parse(raw||'{}')} catch {book={}}
  if(!book||typeof book!=='object'||Array.isArray(book))book={}
  if(!Number.isInteger(book.mode)||!modes[book.mode])book.mode=1
  for(const key of modes){
    const clean={}
    for(const m of missions){
      const record=book[key]?.[m.id]
      if(record&&[1,2,3].includes(record.stars)&&Number.isFinite(record.score)&&Number.isFinite(record.seconds)&&record.seconds>0)clean[m.id]=record
    }
    book[key]=clean
  }
  if(!book.checkpoints||typeof book.checkpoints!=='object'||Array.isArray(book.checkpoints))book.checkpoints={}
  hangar=book.hangar=readHangar(book.hangar)
  preview=hangar.active
  use(book.mode??1)
  return menu()
}
export function save(){return JSON.stringify(book)}
export function pauseReport(){return JSON.stringify(debrief(g,hangar))}
function menu(){
  const id=preview,plane=equipment(hangar,id)
  const resume=missions[book.checkpoints[mode]-1]
  const daily=dailyFlight(),trial=supports[daily.day%supports.length]
  const mount=supports.find(s=>s.id===hangar.mounted[id])
  const jobs=missions.map(m=>{
    const branch=sideMission(m,mode),pilot=pilotOrder(m,mode)
    const honours=records[m.id]?.honours
    return {
    chapter:m.chapter,score:records[m.id]?.score||0,seconds:records[m.id]?.seconds||0,
    operation:m.operation,gambit:m.gambit,tactic:m.intel,
    medals:honours?.medals || 0,chain:honours?.chain || 0,valor:honours?.valor || 0,
    sideDuration:branch.duration,sideOrder:branch.order,sideTitle:branch.title,
    sideRoute:branch.sectors.join('   ›   '),sideMarks:branch.encounters.map(([at])=>at/branch.duration),
    armed:branch.assignment.kind==='solo'&&!!mount,track:soundtrack[m.id-1].title,
    intel:m.order+' · '+(m.breachQuota?'投弹破甲':ordnance[m.cargo[0]])+(pilot.progress?' · 无救援':''),
    bonus:'★ '+m.action+' ≥ '+m.quota+(m.breachQuota?'（含破甲 '+m.breachQuota+'）':'')+' · '+pilot.label,
    bossModel:bosses[m.bossType]||m.bossType,intro:m.sectors[0],marks:withSweeps(m,mode).encounters.map(([at])=>at/m.duration),id:m.id,title:m.title,theme:m.theme,duration:m.duration,naval:m.naval,
    route:m.sectors.join('   ›   '),order:m.order,boss:m.boss,
    goal:m.action+' '+m.quota+'   ·   '+pilotOrder(m,mode).label,
    side:m.assignment.hint,branchHint:branch.assignment.hint,access:flightAccess(m,records,mode),
    stars:records[m.id]?.stars||0,cleared:!!hangar.side[m.id-1]
    }
  })
  return JSON.stringify({
    paints,names:fleet.map(f=>f.name),equipped:hangar.active,wave:hangar.wave,chapters,mount:mount?.name||'整备',claimed:hangar.daily>=daily.day,trial:'试飞 · '+trial.name+' Lv.'+trial.stat.length,
    jobs,checkpoint:resume&&flightAccess(resume,records,mode)==="open"?resume.id:nextMission(records).id,index:book.mode,next:nextMission(records).id,parts:hangar.parts,
    daily:daily.id,day:daily.day,best:hangar.best,active:id,plane,paint:paints[plane.livery],count:fleet.length,
    mods:modules.map(({label,key,unit,step},i)=>{
      const level=hangar.levels[id][i],price=prices[level]||0
      return {name:label,level,value:plane[key]+(price?' → '+(plane[key]+step):'')+' '+unit,price}
    }),
    supports:supports.map(({id,name,stat,note},i)=>{
      const level=hangar.ranks[i],price=supportPrices[level]||0
      const interval=price?stat[level-1].split(' ')[0]+' → '+stat[level]:stat[level-1]
      return {name,note,interval,level,value:'Lv.'+level,mounted:plane.support===id,price}
    })
  })
}
export function change(action,n){
  const id=preview
  if(action===1)use(n)
  if(action===2&&fleet[n])preview=n
  if(action===3)upgrade(hangar,id,n)
  if(action===4&&paints[n])hangar.paints[id]=n
  if(action===5)hangar.mounted[id]=hangar.mounted[id]===supports[n].id?'':supports[n].id
  if(action===6)upgradeSupport(hangar,n)
  if(action===7)hangar.active=preview
  if(action===8&&g?.survival){
    hangar.best=Math.max(hangar.best,g.score)
    hangar.wave=Math.max(hangar.wave,g.survival.wave)
  }
  return menu()
}
export function start(id,route,width){
  if(!Number.isInteger(route)||route<0||route>5)throw Error('Invalid route')
  const survival=route===2,trial=route===3,daily=dailyFlight()
  const m=missions[(survival?1:trial?daily.id:id)-1]
  const mission=route===1?sideMission(m,mode):m
  const access=flightAccess(mission,records,mode)
  if(!trial&&!survival&&access==='locked') throw Error('Locked route')
  const plane=trial?trialEquipment(hangar,daily.day):equipment(hangar)
  if(mission.side&&mission.assignment.kind==='solo')plane.support=''
  g=survival?createSurvival(width,plane):createGame(width,mission.id,plane,mode,mission)
  g.practice=!survival&&(trial||access==='practice'||route===5)
  if(route===5)skipToBoss(g)
  else if(!g.practice&&!survival&&!mission.side&&(route===4||mode==='ace'))enableAssault(g)
  g.daily=daily
  g.trial=trial
  if((!route||route===4)&&!g.practice)book.checkpoints[mode]=m.id
  return frame()
}
function finish(){
  if(g.practice)g.reward=0
  else settle(hangar,g)
  if(g.status==='won'){
    awardSortie(hangar,g,g.daily)
    const previous=records[g.mission.id]?.honours
    recordVictory(records,g)
    if(!g.practice&&!g.mission.side&&!g.survival){
      const flags=[g.hits===0,g.spent===0,g.disabled>=2,g.precision>=2,g.graze>=5,g.assault&&!g.rescued]
      const medals=flags.reduce((mask,earned,i)=>earned?mask|(1<<i):mask,0)
      g.newMedals=medals&~(previous?.medals||0)
      records[g.mission.id].honours={
        medals:medals|(previous?.medals||0),
        chain:Math.max(previous?.chain||0,g.bestChain||0),
        valor:Math.max(previous?.valor||0,g.valor||0)
      }
    }
    if(!g.practice&&!g.mission.side)book.checkpoints[mode]=nextMission(records).id
  }
}
export function recover(){
  if(!g.practice&&rescue(hangar,g)){
    g.events.length=0
    g.player.renderBank=g.player.renderX=0
  }
  return frame()
}
export function tick(dt,x,y,bomb,axisX,axisY,mouse){
  if(g.status==='playing'){
    dt=flightDelta(g,Math.min(.12,Math.max(0,dt)))
    step(g,dt,{x,y,bomb:!!bomb,mouse:!!mouse,axisX,axisY})
    visualBank(g.player,dt)
    for(const e of g.events){
      if(e.type==='blast'||e.type==='crash')e.ground=onLand(g.mission,e.x,e.y,g.distance)
      if(e.type==='salvo'&&(e.kind==='boat'||e.kind==='fort')&&e.source){
        const unit=g.enemies.find(u=>u.id===e.source)
        if(unit?.role==='cutter'){
          const yaw=unit.aimAngle??unit.angle
          e.x=unit.x+14*(Math.sin(unit.angle)+Math.sin(yaw))
          e.y=unit.y+12.12436*(Math.cos(unit.angle)+Math.cos(yaw))-6
        }else if(unit?.role==='convoy'&&unit.firedSide!=null){
          // Only the flash follows the final pose after multiple physics steps.
          const s=Math.sin(unit.aimAngle),c=Math.cos(unit.aimAngle)
          e.x=unit.x+57.75*s+unit.firedSide*c
          e.y=unit.y+(57.75*c-unit.firedSide*s-4)*Math.sqrt(.75)-14.15
        }
      }
    }
    if(g.status!=='playing')finish()
  }
  return frame(dt)
}
const bosses={plane:'boss',tank:'heavy-tank',fort:'heavy-fort'}
function actor(e){
  const rack=e.mounts||e.pods
  const boss=e.kind==='boss'
  const model=boss?bosses[e.bossType]||e.bossType:e.kind==='escort'?'player':unitModel(e)
  // Match the raised bridge deck in the valley, including survival laps.
  const ground=g.mission.id===1&&e.D%10240===3990?29:25
  const altitude=boss?(['ship','carrier'].includes(e.bossType)?2:['plane','wing','airship','disc'].includes(e.bossType)?141:25):e.kind==='boat'?1:e.D!=null?ground:e.kind==='escort'?113:128-58*(e.plunge||0)
  const dy=g.player.y-e.y
  let charge,aim
  if(boss&&e.y>35)charge=1-e.cooldown/(.52*g.bossCadence)
  else if(e.kind==='infantry'){
    if(g.time>=g.suppressedUntil && !g.lock && !g.tactic && dy>=135 && e.y>=36)charge=e.cooldown/(g.elite?.42:.56)
  }else if(e.pods&&e.y>35&&dy>95){
    charge=1-e.cooldown/(.48*g.cadence)
    if(charge>0)aim=attackTarget(g,e)
  }else if(e.variant==='launcher'&&!e.roofBroken){
    if(g.lock?.source===e)charge=(g.time-g.lock.start)/g.lock.delay
  }else if(e.D!=null&&e.kind!=='depot'&&g.time>=g.suppressedUntil&&e.cooldown>0&&
           (dy>95||g.pressure>=.27&&dy< -185&&e.y<735))charge=1-e.cooldown/(.38*g.cadence)
  if(boss && e.sight){
    charge=Math.max(charge||0,1-(e.nextBeat-g.time)/.36)
    aim=e.sight
  }
  if(e.signal){
    charge=e.signal
    aim={x:e.markX,y:e.markY}
  }
  return {id:e.id,model,kind:e.kind,plunge:e.plunge,chapel:model==='burner'&&g.mission.id===17,
    bank:e.slot!=null && (e.kind!=='fighter'||e.variant==='rotor') && e.fall==null?-.3*e.angle:undefined,
    jet:e.jet||undefined,
    charge:!e.roofBroken&&charge>0?Math.min(1,charge):0,aimX:aim?.x,aimY:aim?.y,cargo:!!e.cargo,
    roofBroken:!!e.roofBroken,suppressed:!!e.roofBroken||e.D!=null&&g.time<g.suppressedUntil,
    arming:e.variant==='launcher'&&!e.roofBroken&&(!e.volley||e.role==='roofRocket'&&!e.fired)&&g.time>=g.suppressedUntil,
    span:rack?rack[1].offset*(boss?fortressScale(g.width):1):0,port:rack?.[0].hp,starboard:rack?.[1].hp,
    capacity:rack?.[0].maxHp,pulseSide:e.pulseSide,missiles:boss&&(e.bossType==='airship'||g.mission.id===21)&&e.volley%2===1,
    aimAngle:e.aimAngle??e.angle,driveSpeed:e.driveSpeed||0,sortieAge:e.flight?e.age:0,
    hp:Math.ceil(e.hp),maxHp:e.maxHp,broken:!!e.broken,x:e.x,y:e.y,altitude,angle:e.angle,phase:e.phase,flash:e.flash,deploy:e.deploy,fired:!!e.fired,dive:e.dive,
    spin:e.spin,drift:e.drift,grounded:e.fall>0?onLand(g.mission,e.x,e.y,g.distance):e.D!=null,fall:e.fall,armored:!!e.armored,lock:!!((e.armored||e.D!=null||e.mounts)&&g.player.bombs&&!g.bombs.length&&inBlastZone(g,e)),left:rack?.[0]?.hp!==0,right:rack?.[1]?.hp!==0}
}
// The Metal player reads the active prefix synchronously, before the next step.
// Unrecognised types or larger waves take the complete JSON route.
const tags=['','r','c','shell','flak','heavy','missile','lock','tracer','burst','sweep','follow','arc','wing','tail','m','b','p','s','l','f','a','g','h','w','v','t','d','x','u','z','fuse','pod']
let projectiles
export function shotBuffer(){
  return projectiles??=new Float32Array(1024*10)
}
export function shotNames(){return JSON.stringify({names:tags})}
function writeShots(shots){
  if(!projectiles||shots.length*10>projectiles.length)return false
  let k=0
  for(const s of shots){
    const w=tags.indexOf(s.weapon||''),p=tags.indexOf(s.pattern||'')
    if(w<0||p<0)return false
    projectiles[k++]=s.x;projectiles[k++]=s.y
    projectiles[k++]=s.vx;projectiles[k++]=s.vy
    projectiles[k++]=w;projectiles[k++]=p;projectiles[k++]=s.enemy?1:0
    projectiles[k++]=s.turn||0;projectiles[k++]=s.turnTime||0;projectiles[k++]=s.age||0
  }
  return true
}
function frame(advance=0){
  const m=g.mission,p=g.player,s=g.survival,b=g.enemies.find(e=>e.kind==='boss')
  const units=g.enemies.concat(g.falling,g.escorts).map(actor)
  g.wingmen.forEach((w,i)=>units.push({id:-i-2,model:'wingman',kind:'wingman',x:w.x,y:w.y,angle:-w.bank*.46,bank:-w.bank,altitude:143,left:true,right:true}))
  const sec=sectorAt(m,g.time)
  const percent=b?'　'+Math.ceil(100*b.hp/b.maxHp)+'%':''
  const phase=s?'第 '+s.wave+' 波　'+(s.defeated?'击破':s.name)+percent:b?m.boss+percent:g.time>=m.duration-3?'警戒　'+m.boss:m.code+'　'+m.sectors[sec]
  const benefit=objectiveStatus(g)
  const pilot=pilotOrder(m,g.mode,g)
  const task=s?'':m.side?'◇ '+sideTask(g).text:g.practice?'练习 · 不计进度':
    [pilot.progress?'★ '+pilot.progress:'',hangar.side[m.id-1]?'':'◇ '+sideTask(g).text].filter(Boolean).join('　')
  const goal=s?'生存　'+Math.floor(g.time)+' 秒':'★ '+m.action+' '+Math.min(g.progress,m.quota)+'/'+m.quota+
    (m.breachQuota?'   破甲 '+g.breaches+'/'+m.breachQuota:'')+(benefit?'　'+benefit:'')
  const armored=g.enemies.some(e=>e.armored&&e.y>10&&e.y<720)
  const power=armored&&p.weapon!=='c'?(p.bombs?'盾标出现 ✓ 时投弹破甲':'普通弹微伤 · 请用穿甲炮'):
    p.power>0?ordnance[p.weapon]+'  '+Math.ceil(p.power)+'s':g.pickups.some(item=>item.kind==='power')?'拾取蓝色武器箱':''
  const progress=b?b.hp/b.maxHp:s?(g.time-s.start)/(s.until-s.start):g.time/m.duration
  const packed=writeShots(g.shots)
  return JSON.stringify({advance,debrief:g.status==='playing'?undefined:debrief(g,hangar),status:g.status,time:g.time,score:g.score,kills:g.kills,distance:g.distance,player:p,units,warnings:warnings(g),events:g.events,
    chain:g.chain||0,bestChain:g.bestChain||0,graze:g.graze||0,precision:g.precision||0,valor:g.valor||0,
    newMedals:g.newMedals||0,assault:!!g.assault,battleReport:g.battleReport||'',orderResult:g.orderResult||'',sabotage:g.sabotage||'',diverted:!!g.diverted,
    shotCount:packed?g.shots.length:-1,shots:packed?undefined:g.shots.map(({x,y,vx,vy,weapon,pattern,enemy,turn,turnTime,age})=>({x,y,vx,vy,weapon,pattern,enemy:!!enemy,turn,turnTime,age})),
    support:g.support||{},recovery:g.difficulty.recovery,bombs:g.bombs,pickups:g.pickups,boss:!!b,stage:b?.phase||0,sector:sec,phase,goal,progress,
    task,power,goalMet:!s&&objectiveMet(g),message:tacticLabel(g)||'',incoming:!b&&clearApproach(g),
    stars:s?0:ratings(g),reward:(g.reward||0)+(g.bonus||0),practice:g.practice,rescue:g.status==='lost'&&!s&&!g.rescued&&!g.practice&&hangar.parts>=80})
}

import {onLand} from '../world/shore.mjs'

// Only assault routes opt in. Preserve the ordinary flight, cargo slots,
// shield quotas and ground lanes at the replacement sites.
const divers={3:4,8:8,19:2,22:14}
const minelayers={8:10,19:8}
const stations={15:1155,18:1794,21:3697,22:4867}
const hides={2:2932,14:4598}
const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v))

export function specialFlight(id,wave) {
  if(divers[id]===wave) return 'diver'
  if(minelayers[id]===wave) return 'minelayer'
}

export function specialSite(id,base,e) {
  if(e.armored) return
  if(stations[id]===base && e.kind==='depot') {
    e.role='rangefinder'
    e.hp=e.maxHp=9
  }
  if(hides[id]===base && e.kind==='fort') {
    e.role='ambush'
    e.deploy=0
  }
}

function capacity(g) {
  let left=g.mode==='training' ? 9 : g.elite ? 20 : 16
  for(const shot of g.shots) if(shot.enemy && --left===0) return 0
  return left
}

function coverGun(g,e,delay) {
  // Use a single nearby live emplacement. Neither launchers, burst weapons
  // nor armored objectives surrender their scripted attack to the station.
  for(const gun of g.enemies) {
    if(gun.kind!=='fort' && gun.kind!=='tank') continue
    if(!gun.hp || gun.armored || gun.role || gun.variant || gun.y<36) continue
    if(Math.abs(gun.D-e.D)>500 || gun.y+95*delay>g.player.y-112) continue
    return gun
  }
}

const mineOffset=104,layerSpeed=99
function planDrop(g,e,c) {
  // The line is fixed when the alert appears. Test the water under both
  // hulls at release, allowing for one tick of scroll past the fuse time.
  const distance=g.distance+95*c.delay
  const heading=clamp(Math.atan2(c.x-e.x,c.y-e.y),-.9,.9)
  const limit=g.width/2-mineOffset-44
  c.entryX=e.x
  c.entryY=e.y
  c.y=e.y+layerSpeed*c.delay
  c.x=clamp(e.x+Math.sin(heading)*layerSpeed*c.delay,-limit,limit)
  const wet=()=>{
    for(const side of [-1,1]) {
      const x=c.x+side*mineOffset
      for(const dx of [-23,0,23]) for(const dy of [-38,0,38]) {
        if(onLand(g.mission,x+dx,c.y+dy,distance))return false
      }
    }
    return true
  }
  // Slide the pair toward the shipping lane without narrowing the escape gap.
  while(!wet()) {
    if(c.x===0)return false
    c.x-=clamp(c.x,-12,12)
  }
  return true
}

function acquire(g,e) {
  if(g.interdiction || g.lock || g.tactic || g.counter || g.bossSpawned || e.fired || g.flakUntil>g.time) return
  const ground=e.D!=null
  if(ground && g.time<g.suppressedUntil) return
  if(e.y<46 || e.y>(ground ? 545 : 215)) return
  const delay=(g.mode==='training'?1.38:g.elite?.95:1.12)+(g.aircraft.code==='D-09'?.3:0)
  const next=g.mission.encounters[g.nextEncounter]
  if(next && next[0]-g.time<delay+.37) return
  const gun=e.role==='rangefinder' ? coverGun(g,e,delay) : e
  if(!gun || (gun===e && e.y+delay*(ground?95:152)>g.player.y-125)) return
  const cue={source:e,gun,x:g.player.x,y:g.player.y,start:g.time,next:g.time+delay,delay}
  if(e.role==='minelayer' && !planDrop(g,e,cue))return
  g.interdiction=cue
  e.markX=cue.x
  e.markY=cue.y
  g.events.push({type:'sight',kind:e.kind,x:e.x,y:e.y,size:0})
}

export function approachSpecial(g,e,dt) {
  if(e.role==='rangefinder' || e.role==='ambush') {
    acquire(g,e)
    const target=g.interdiction?.source===e ? g.interdiction : null
    if(e.role==='rangefinder') {
      e.aimAngle=target ? Math.atan2(target.x-e.x,target.y-e.y) : Math.sin(e.age*1.63)*.88
    } else {
      if(target || e.y>370) e.deploy=Math.min(1,e.deploy+dt/.62)
      e.aimAngle=Math.atan2((target?.x??g.player.x)-e.x,(target?.y??g.player.y)-e.y)
    }
    return
  }
  const layer=e.role==='minelayer'
  if(e.age<=dt) e.x=Math.sign(e.centre||1)*Math.min(245,g.width*.19)
  acquire(g,e)
  const cue=g.interdiction
  const locked=cue?.source===e
  const phase=locked ? clamp((g.time-cue.start)/cue.delay,0,1) : 0
  if(layer && locked) {
    const dx=cue.x-cue.entryX,dy=cue.y-cue.entryY
    e.x=cue.entryX+dx*phase*phase*(3-2*phase)
    e.y=cue.entryY+dy*phase
    e.angle=Math.atan2(dx*6*phase*(1-phase),dy)
    return
  }
  if(layer && e.fired) {
    // Climb and bank across the shipping lane. Curving up-screen before
    // crossing the first mine keeps its fuse and gun sight unobstructed.
    e.departure=(e.departure||0)+dt
    const climb=Math.min(1,e.departure/.9)
    const ease=climb*climb*(3-2*climb)
    const heading=Math.sign(e.centre||1)*(1.93-.36*clamp((e.departure-1)/.7,0,1))
    e.angle+=clamp(heading-e.angle,-3.25*dt,3.25*dt)
    e.plunge=.47*(1-ease)
    const travel=layerSpeed*(1+.38*ease)*dt
    e.x+=Math.sin(e.angle)*travel
    e.y+=Math.cos(e.angle)*travel
    if(Math.abs(e.x)>g.width/2+120)e.y=895
    return
  }
  // Dip into the firing pass and pull out on the original heading. Once
  // the sight closes, moving the mouse cannot drag the marked point along.
  const goal=locked ? clamp(Math.atan2(cue.x-e.x,cue.y-e.y),-.9,.9) :
    e.fired ? Math.sign(e.centre||1)*.72 : -.29*Math.sign(e.centre||1)
  e.angle+=clamp(goal-e.angle,-dt*1.9,dt*1.9)
  const speed=layer ? layerSpeed : 118+phase*67+(e.fired ? 68 : 0)
  e.x=clamp(e.x+Math.sin(e.angle)*speed*dt,46-g.width/2,g.width/2-46)
  e.y+=speed*dt
  e.plunge=layer ? .47 : locked ? phase*phase*(3-2*phase) : Math.max(0,(e.plunge||0)-dt*1.28)
}

const mineRadius=74
export function driftMine(g,e) {
  e.deploy=Math.min(1,e.age/1.05)
  if(e.deploy<1 || e.fired || g.tactic || g.lock || g.interdiction || g.time<g.suppressedUntil || g.flakUntil>g.time) return
  if(e.y<314 && Math.hypot(g.player.x-e.x,g.player.y-e.y)>222) return
  const delay=g.elite ? .94 : 1.22
  const next=g.mission.encounters[g.nextEncounter]
  if(e.y>698 || next && next[0]-g.time<delay+.18) return
  const mines=g.enemies.filter(m=>m.role==='buoy' && m.hp && m.D===e.D)
  g.interdiction={source:e,gun:e,mines,start:g.time,next:g.time+delay,delay}
  for(const mine of mines) {
    mine.markX=mine.x
    mine.markY=mine.y+95*delay
  }
  g.events.push({type:'sight',kind:e.kind,x:e.x,y:e.y,size:0})
}

function release(g,c) {
  if(c.mines) for(const mine of c.mines) {
    mine.signal=0
    mine.fired=true
  }
  c.source.signal=0
  c.source.fired=true
  g.interdiction=null
}

// Resolve after bombs and player rounds so even the last frame can cancel
// a locked burst. Every linked gun spends its ordinary firing opportunity.
export function resolveInterdiction(g,fan,spawn,hurt,fireFort) {
  const c=g.interdiction
  const {source:e,gun}=c
  if((!c.mines && (!e.hp || !gun.hp)) || g.status!=='playing' || g.tactic || g.lock ||
      e.D!=null && g.time<g.suppressedUntil) {
    release(g,c)
    return
  }
  e.signal=clamp((g.time-c.start)/c.delay,.01,1)
  if(c.mines) {
    let armed=0
    for(const mine of c.mines) {
      if(!mine.hp) continue
      mine.signal=e.signal
      armed++
      if(g.time<c.next)continue
      if(Math.hypot(mine.markX-g.player.x,mine.markY-g.player.y)<=mineRadius) hurt(g,{weapon:'flak',pattern:'mine'})
      g.events.push({type:'explode',kind:'boat',ground:false,x:mine.markX,y:mine.markY,size:mineRadius})
      mine.hp=0
    }
    if(!armed || g.time>=c.next)release(g,c)
    return
  }
  if(g.time<c.next)return
  if(e.role==='minelayer') {
    for(const side of [-1,1]) spawn(g,'boat',c.x+side*mineOffset,c.y,{
      D:g.distance+400-c.y,role:'buoy',deploy:0,hp:2,maxHp:2
    })
  } else {
    const air=e.role==='diver'
    // Honour a committed ground warning even when an air wave has just
    // occupied the last free slot. Only one marked shot gets priority.
    const count=Math.min(air?2:3,Math.max(air?0:1,capacity(g)))
    if(count && Math.hypot(gun.x-g.player.x,gun.y-g.player.y)>132 && c.y>gun.y+86) {
      if(gun.kind==='fort') fireFort(g,gun,c,count)
      else fan(g,gun,gun.x,gun.y,count,air?275:227,air?.14:.23,Math.atan2(c.x-gun.x,c.y-gun.y),air?'burst':'lock')
      gun.volley++
      if(air && gun.volley===1) {
        c.next=g.time+.23
        return
      }
    }
    gun.cooldown=2.2
  }
  release(g,c)
}

export function specialWarning(c,add) {
  const {source:e,gun,x,y}=c
  if(c.mines) {
    for(const mine of c.mines) if(mine.hp) {
      add('zone',mine.markX,mine.markY,mineRadius,mineRadius)
      add('source',mine.x,mine.y,28,28)
    }
  } else if(e.role==='minelayer') {
    add('source',e.x,e.y,54,54)
    for(const side of [-1,1])add('lock',x+side*mineOffset,y,23,23)
  } else {
    add('source',e.x,e.y,e.role==='diver'?54:39,e.role==='diver'?54:39)
    add('ray',gun.x,gun.y,x-gun.x,y-gun.y)
    add('lock',x,y,28,28)
  }
}

export const specialLabels={
  diver:'俯冲攻击机 · 横移脱离航迹',
  minelayer:'布雷机 · 抢先击落阻止布雷',
  rangefinder:'测距站 · 击毁光源中断炮击',
  buoy:'浮雷引信 · 射爆或绕开红圈',
  ambush:'伪装炮位 · 趁掀网时摧毁'
}

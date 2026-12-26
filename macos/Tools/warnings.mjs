import { activePorts,counterAim } from './nativeRules/assault.mjs'
import { specialWarning } from './nativeRules/interdiction.mjs'

// Keep the simulation's infinite lane radii and live unit references out of JSON.
export function warnings(g) {
  const marks=[]
  const {lock,tactic:t,time}=g
  const fuse=g.assault&&g.nextFlak>time&&g.shots.find(s=>s.fuse)
  if(!lock && !t && !g.counter && !g.interdiction && !fuse) return marks
  let progress=0,opacity=1
  function add(kind,x,y,rx,ry) {
    if(opacity>0 && Number.isFinite(x) && Number.isFinite(y) &&
      Number.isFinite(rx) && Number.isFinite(ry) && Number.isFinite(progress)) {
      marks.push({kind,x,y,rx,ry,progress,opacity})
    }
  }
  if(fuse) {
    progress=fuse.age/fuse.fuse
    add('fuse',fuse.aimX,fuse.aimY,fuse.radius,fuse.radius)
    progress=0
  }
  if(g.interdiction) {
    progress=g.interdiction.source.signal
    specialWarning(g.interdiction,add)
    progress=0
  }
  if(g.counter) {
    const c=g.counter
    progress=Math.min(1,Math.max(0,1-(c.next-time)/c.delay))
    let lastX
    for(const side of activePorts(g)) {
      const x=c.boss.x+side*c.span,y=c.boss.y+c.rise
      const aim=counterAim(g,side)
      add('ray',x,y,aim-x,c.y-y)
      if(aim!==lastX) add('lock',aim,c.y,26,26)
      lastX=aim
    }
    progress=0
  }
  if(lock?.source) {
    progress=Math.min(1,Math.max(0,(time-lock.start)/lock.delay))
    // A ray stores the muzzle position and its displacement to the locked point.
    for(const offset of lock.offsets || []) {
      const x=lock.source.x+offset,y=lock.source.y+lock.rise
      add('ray',x,y,lock.x-x,lock.y-y)
    }
    const r=18+17*(1-progress)
    add('lock',lock.x,lock.y,r,r)
  }
  if(!t) return marks
  const remaining=t.delay-(time-t.start)
  progress=Math.min(1,Math.max(0,1-remaining/t.delay))
  if(t.fired) opacity=Math.min(1,1+remaining/.31)
  if(t.source && !t.fired) {
    const r=t.source.kind==='bomber'?53:34
    add(t.kind==='cache'&&!t.supply?'cache':t.other?'fuel':'source',t.source.x,t.source.y,r,r)
    if(t.supply) add('cache',t.supply.x,t.supply.y,53,53)
    if(t.other) add('radio',t.other.x,t.other.y,34,34)
  }
  for(const a of t.zones || []) {
    if(t.kind==='sweep') {
      const edge=g.width/2
      add('sweep',0,a.y,edge,a.ry)
      for(const dir of t.directions || []) add('arrow',dir*(12-edge),a.y,dir,a.ry)
    } else {
      if(a.ry===Infinity) add('line',a.x,400,a.rx,400)
      add(t.kind==='storm'?'storm':'zone',a.x,a.y,a.rx,a.ry===Infinity?a.rx:a.ry)
    }
  }
  return marks
}

export function fly(f) {
  const p=f.player
  const boss=f.enemies.find(e=>e.kind==='boss')
  let x=0, y=645, bomb=false
  const limit=f.width/2-47
  if (boss) {
    const mount=boss.mounts.find(m=>m.hp>0)
    x=boss.x+(mount ? mount.offset*Math.min(1,f.width*.73/360) : 0)
    y=540
    bomb=boss.age>3 && f.bombLocks.includes(boss.id) && (!mount || boss.age>8)
  } else {
    const cargo=f.pickups.filter(e=>e.y>425 && e.y<745).sort((a,b)=>b.y-a.y)[0]
    const tank=f.enemies.find(e=>e.armored && e.y>30 && e.y<540)
    const target=f.enemies.filter(e=>!e.armored && e.y>-15 && e.y<545)
      .sort((a,b)=>(!!b.cargo-!!a.cargo)*600+b.y-a.y)[0]
    if (target) x=target.x
    if (cargo) { x=cargo.x; y=Math.max(530,cargo.y) }
    if (tank && p.bombs) {
      x=tank.x
      bomb=tank.y>210 && f.bombLocks.includes(tank.id)
    }
  }
  const warning=f.tactic
  if(warning && !warning.fired && warning.source && warning.source.y>20 && !boss){
    const target=warning.source
    if(target.D!=null){
      x=target.x
      y=600
      bomb=target.armored && target.y>180 && f.bombLocks.includes(target.id)
    } else if (target.kind==='fighter' && !bomb && !f.pickups.some(e=>e.y>500 && e.y<715)) {
      x=target.x+target.speed*Math.sin(target.angle)*.4
    }
  }
  const bullets=f.shots.filter(s=>s.enemy && Math.abs(s.y-p.y)<185)
  const planes=f.enemies.filter(e=>e.D==null && e.kind!=='boss' && Math.abs(e.y-p.y)<155)
  let best=Infinity, goal
  for (const dx of [0,34,-34,69,-69,115,-115,175,-175]) {
    for(const dy of [0,-48,48,93]) {
      const a=Math.min(limit,Math.max(-limit,x+dx)), b=Math.min(748,y+dy)
      let cost=Math.abs(dx)*1.5+Math.abs(dy)+Math.abs(a-p.x)*.2
      if (p.invuln<.33) {
        if(warning && !warning.fired) for (const zone of warning.zones) {
          if(((a-zone.x)/(zone.rx+16))**2+((b-zone.y)/(zone.ry+16))**2<1) cost+=470
        }
        for (const s of bullets) {
          const t=Math.max(0,Math.min(.34,((a-s.x)*s.vx+(b-s.y)*s.vy)/(s.vx*s.vx+s.vy*s.vy)))
          const d=(s.x+s.vx*t-a)**2+(s.y+s.vy*t-b)**2
          if (d<1400) cost+=(1400-d)*.7
        }
        for (const e of planes) if (Math.abs(e.x-a)<54 && e.y-b<44 && b-e.y<96) cost+=700
      }
      if(cost<best) { goal={x:a,y:b,bomb}; best=cost }
    }
  }
  return goal
}
export function elite(f) {
  const p=f.player, m=f.mission
  const boss=f.enemies.find(e=>e.kind==='boss')
  const warning=f.tactic && !f.tactic.fired ? f.tactic : null
  const limit=f.width/2-47
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
  const speed=f.aircraft.speed/100
  let x=0, y=650, bomb=false
  if(boss) {
    const mount=boss.mounts.find(m=>m.hp>0)
    const lead=clamp((p.y-boss.y-25)/950,0,.6)
    x=boss.x+(mount ? mount.offset*Math.min(1,f.width*.73/360) : 0)+boss.angle*2650*lead
    y=555
    bomb=boss.age>3 && f.bombLocks.includes(boss.id) && (!mount || boss.age>9)
  } else {
    const pick=f.pickups.filter(s=>s.y>460 && s.y<740).sort((a,b)=>b.y-a.y)[0]
    const target=f.enemies.filter(e=>!e.armored && e.y>0 && e.y<510)
      .sort((a,b)=>b.y-a.y+(!!b.cargo-!!a.cargo)*190)[0]
    if(target) x=target.x
    if(warning?.source?.y>15 && warning.source.D==null) {
      const e=warning.source
      x=e.x+Math.sin(e.angle)*e.speed*.32
    }
    if(pick) {
      x=pick.x
      y=clamp(pick.y,535,695)
    }
    const plate=f.enemies.find(e=>e.armored && e.y>75 && e.y<490)
    if(plate && p.bombs && (f.breaches<m.breachQuota || warning?.kind==='switch')) {
      x=plate.x
      y=610
      bomb=plate.y>174 && f.bombLocks.includes(plate.id)
    }
    const ally=f.escorts[0]
    if(ally && f.progress<m.quota && ally.hp<3 && p.bombs===f.aircraft.bombs) {
      x=ally.x
      bomb=true
    }
  }
  x=clamp(x,-limit,limit)
  const threats=[]
  for(const s of f.shots) {
    if(!s.enemy || Math.abs(s.y-p.y)>355 || Math.abs(s.x-p.x)>550) continue
    threats.push({x:s.x,y:s.y,vx:s.vx,vy:s.vy,r:15})
  }
  for(const e of f.enemies) {
    if(e.D!=null || e===boss || Math.abs(e.y-p.y)>290 || Math.abs(e.x-p.x)>420) continue
    const vx=clamp(Math.tan(e.angle),-2,2)*e.speed
    threats.push({x:e.x,y:e.y,vx,vy:e.speed,r:e.kind==='bomber'?55:36})
  }
  if(p.invuln>.38 || (!threats.length && !warning?.zones.length)) return {x,y,bomb}
  const response=1-Math.exp(-56*speed/60)
  const travel=2700*speed/60
  let best=Infinity, goal
  // Estimate where the pointer can actually take the plane within this input interval.
  const candidates=[x,p.x,p.x+53,p.x-53,p.x+112,p.x-112,p.x+180,p.x-180]
  for(const col of candidates) for(const row of [y,p.y,p.y+58,p.y-58,p.y+116,p.y-116]) {
    const tx=clamp(col,-limit,limit), ty=clamp(row,440,741)
    const dx=tx-p.x, dy=ty-p.y
    const distance=Math.sqrt(dx*dx+dy*dy)||1
    let cost=Math.min(400,Math.abs(tx-x))*.73+Math.abs(ty-y)*.34+distance*.08
    if(cost>=best) continue
    let fraction=0, lastX=p.x, lastY=p.y, lastTime=0
    for(let i=1;i<=9 && cost<best;i++) {
      const t=i<=6 ? i/60 : .1+(i-6)*.085
      fraction+=Math.min((1-fraction)*response,travel/distance)
      const ax=p.x+dx*fraction, ay=p.y+dy*fraction
      if(t>=p.invuln) {
        const weight=i<=6 ? 1 : i===7 ? .35 : .1
        const impact=warning && warning.delay-(f.time-warning.start)
        if(warning?.zones.length && (i===6 || (lastTime<impact && impact<=t))) for(const z of warning.zones) {
          const d=((ax-z.x)/(z.rx+18))**2+((ay-z.y)/(z.ry+18))**2
          if(d<1) cost+=(impact<=t ? 12000 : 950)*(1-d)
        }
        for(const s of threats) {
          const rx=lastX-s.x-s.vx*lastTime, ry=lastY-s.y-s.vy*lastTime
          const vx=ax-lastX-s.vx*(t-lastTime), vy=ay-lastY-s.vy*(t-lastTime)
          const u=clamp(-(rx*vx+ry*vy)/(vx*vx+vy*vy||1),0,1)
          const d=(rx+vx*u)**2+(ry+vy*u)**2
          if(d>(s.r+19)**2) continue
          if(d<s.r*s.r) cost+=weight*1800
          cost+=weight*5*(s.r+19-Math.sqrt(d))
        }
      }
      lastX=ax
      lastY=ay
      lastTime=t
    }
    if(cost<best) {best=cost;goal={x:tx,y:ty,bomb}}
  }
  return goal
}

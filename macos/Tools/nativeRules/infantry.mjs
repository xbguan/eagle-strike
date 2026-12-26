import { posts } from './infantrySites.mjs'

const depth=Math.sqrt(.75)
const col=p=>p%13-6
const row=p=>Math.floor(p/13)-4
const centre=58
const offsets=[-1,1,-13,13,-14,-12,12,14]
const open=(site,p)=>!!(site[2+Math.floor(p/13)] & (1<<(p%13)))

// One flood per arrival, never per frame. Diagonal moves need both corners
// open. Reserve the innermost cells for the soldier taking the gun.
function approach(site,side,width){
  const queue=[centre],from=new Int16Array(117).fill(-1)
  from[centre]=centre
  let start=centre,best=0
  for(let i=0;i<queue.length;i++){
    const p=queue[i]
    const score=side*(col(p)||row(p)*.2)+Math.abs(row(p))*.68
    if(score>best){start=p;best=score}
    for(const d of offsets){
      const q=p+d
      if(from[q]!==-1 || !open(site,q) || Math.abs(col(p)-col(q))>1)continue
      if(Math.abs(site[0]+col(q)*20)>width/2-16)continue
      if(col(q)!==col(p) && row(q)!==row(p) &&
         (!open(site,p+col(q)-col(p)) || !open(site,q+col(p)-col(q))))continue
      queue.push(q)
      from[q]=p
    }
  }
  const path=[]
  for(let p=start;p!==centre;p=from[p])path.push(p)
  path.push(centre)
  return path.slice(-8)
}

export function deployInfantry(g,spawn){
  const site=posts[g.mission.id-1]?.[g.nextSquad]
  if(!site || site[1]>g.distance+480)return
  g.nextSquad++
  const [x,D]=site
  if(Math.abs(x)>g.width/2-52)return
  const gun=spawn(g,'fort',x,400+g.distance-D,{D,variant:'vacantMG',phase:0,hp:7,maxHp:7,cooldown:0})
  for(const side of [-1,1]){
    const path=approach(site,side,g.width)
    if(path.length<4)continue
    const p=path[0],z=D-row(p)*20*depth
    const soldier=spawn(g,'infantry',x+col(p)*20,400+g.distance-z,{
      D:z,gun,path,node:0,target:Math.max(1,path.length-4),cooldown:0
    })
    if(!gun.runner)gun.runner=soldier.id
  }
}

function fire(g,e,fan){
  const p=g.player
  if(g.time<g.suppressedUntil || g.lock || g.tactic || p.y-e.y<135 || e.y<36)return
  let incoming=0
  for(const shot of g.shots)if(shot.enemy && ++incoming>=(g.elite?18:16))return
  const x=e.x+18*Math.sin(e.angle),y=e.y+18*depth*Math.cos(e.angle)-9
  fan(g,e,x,y,g.mode==='ace'?2:1,g.elite?244:208,.115,Math.atan2(p.x-x,p.y-y),'burst','tracer')
  e.volley++
}

export function moveInfantry(g,e,dt,fan){
  const {gun,path}=e
  e.driveSpeed=0
  if(e.y<6)return
  const vacant=gun.hp>0 && gun.variant==='vacantMG'
  if(e.target===path.length-1 && !vacant)e.target=0
  if(e.node===e.target){
    if(vacant && e.node===path.length-1){
      gun.variant=null
      gun.role='twinMG'
      gun.bankSide=Math.sign(gun.x)
      gun.barrel=-1
      gun.phase=1
      gun.cooldown=.74*g.cadence
      e.hp=0
      return
    }
    e.angle=Math.atan2(g.player.x-e.x,(g.player.y-e.y+9)/depth)
    e.cooldown+=dt
    if(e.cooldown<(g.elite?.42:.56))return
    fire(g,e,fan)
    e.cooldown=0
    if(vacant && gun.runner===e.id)e.target=path.length-1
    else e.target=e.node===0?Math.max(1,path.length-4):0
    return
  }
  const next=e.node+Math.sign(e.target-e.node)
  const x=gun.x+col(path[next])*20,z=gun.D-row(path[next])*20*depth
  const dx=x-e.x,dz=(e.D-z)/depth
  const length=Math.hypot(dx,dz)
  const travel=Math.min(length,dt*(g.elite?63:54))
  e.angle=Math.atan2(dx,dz)
  e.driveSpeed=travel/dt
  if(travel>=length){
    e.node=next
    e.x=x
    e.D=z
  }else{
    e.x+=dx*travel/length
    e.D-=dz*depth*travel/length
  }
  e.y=400+g.distance-e.D
}

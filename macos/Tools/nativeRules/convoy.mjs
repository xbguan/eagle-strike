import {announce} from './tactics.mjs'

// Replace three unmarked sites, never the mission's breach targets. Distances
// are in the same route coordinates as the normal batteries (screen y = 400
// + distance - D). Both trains use the middle site's crossing.
const crossings={
  6:{first:1981,D:2324,last:2379,direction:1},
  15:{first:3203,D:3640,last:3965,direction:-1}
}
const spacing=82
const crossingTime=10.3
const brakingTime=.65

export function deployConvoy(g,base,spawn) {
  const rail=crossings[g.mission.id]
  if(!rail || !g.assault || g.practice || g.mission.side || g.survival) return false
  if(base!==rail.D) return base===rail.first || base===rail.last
  const edge=Math.min(488,g.width*.5-52)
  const driveLength=Math.max(1,edge*2-spacing*2)
  const driveX=rail.direction*driveLength
  const stops=[Infinity,Infinity,Infinity]
  for(let car=0;car<3;car++) {
    const x=rail.direction*((2-car)*spacing-edge)
    const hp=car ? 10+Math.round(g.pressure*7) : g.elite ? 12 : 9
    spawn(g,car?'fort':'depot',x,400+g.distance-base,{
      D:base,role:'convoy',variant:car?'railGun':'railEngine',hp,maxHp:hp,
      scoreAs:car && g.mission.id===6 ? 'tank' : undefined,
      convoy:stops,car,stopX:x,driveX,driveY:0,driveAt:0,driveLength,
      cooldown:car===1 ? 2.6 : 3.8
    })
  }
  return true
}

// drive() and the bomb reticle must predict exactly the same braking curve.
export function convoyProgress(e,age) {
  const stop=e.convoy[e.car]
  if(age<=stop) return Math.min(1,age/crossingTime)
  const t=Math.min(1,(age-stop)/brakingTime)
  return Math.min(1,(stop+brakingTime*t*(1-t*.5))/crossingTime)
}

// A severed coupling leaves only the cars behind it coasting. Their turrets
// remain independent targets and keep their ordinary warnings and fire limits.
export function stopConvoy(g,e) {
  let braking=false
  for(let i=e.car+1;i<3;i++) {
    if(e.convoy[i]!==Infinity) continue
    e.convoy[i]=e.age
    braking=true
  }
  if(!braking || g.interdiction || g.tactic || g.lock || g.notice?.until>g.time) return
  announce(g,e.car?'车钩断开 · 尾炮车制动':'机车摧毁 · 炮车制动')
}

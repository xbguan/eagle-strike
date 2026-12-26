import { deployInfantry,moveInfantry } from './infantry.mjs'
import { deployFront,manPost,battery } from './frontline.mjs'
import { announce, updateTactics, withSweeps } from './tactics.mjs'
import { fleet } from './hangar.mjs'
import { missions } from './campaign.mjs'
import { beginCounter,fireCounter,valorForKill } from './assault.mjs'
import { specialFlight,specialSite,approachSpecial,driftMine,resolveInterdiction } from './interdiction.mjs'
import { deployConvoy,convoyProgress,stopConvoy } from './convoy.mjs'
export { enableAssault,skipToBoss } from './assault.mjs'
export { targets } from './valley-targets.mjs'

const specs = {
  infantry: { hp: 1, rx: 11, ry: 13, score: 50 },
  fighter: { hp: 3, rx: 32, ry: 25, score: 100 },
  bomber: { hp: 12, rx: 51, ry: 38, score: 300 },
  tank: { hp: 5, rx: 26, ry: 25, score: 200 },
  boat: { hp: 7, rx: 23, ry: 36, score: 250 },
  fort: { hp: 10, rx: 38, ry: 36, score: 400 },
  depot: { hp: 4, rx: 33, ry: 29, score: 150 },
  boss: { hp: 220, rx: 178, ry: 32, score: 5000 }
}

// Entry time, formation centre, number of planes, horizontal sweep, bomber lead.
const valleyWaves = [
  [0.4, 0, 3, 0], [4, -0.6, 3, 0.72], [8, 0.56, 3, -0.66],
  [13, 0.2, 3, -0.35, true], [18, -0.1, 5, 0.1], [22, -0.6, 3, 1.1],
  [26, 0.48, 3, -0.2, true], [31, 0.65, 3, -1.2], [34, -0.6, 3, 1.05],
  [39, 0, 5, 0, true], [44, 0.5, 3, -0.85], [47, -0.6, 3, 1.1],
  [51, -0.4, 3, 0.35, true], [55, 0.1, 5, -0.18], [59, 0.5, 3, -0.9],
  [63, -0.35, 3, 0.65, true], [67, 0.67, 3, -1.18], [70, -0.55, 3, 1.05],
  [74, 0, 5, 0, true]
]

// Each route mixes V flights, crossing echelons, snaking columns, split
// formations and escorted bombers. Mirror the return formation each cycle.
const patrols = [
  null, 'VXSVB', 'SLRXBV', 'BXVRV', 'RSCVBX', 'LXRBCVS', 'SVBCX',
  'XCBSRV', 'LXBRSC', 'BCVXBS', 'RLSXCB', 'SVXBCX', 'CVLSBX',
  'XBRCBS', 'RBCXLBV', 'BXCSVB', 'CXBSRLB', 'RXLSXC', 'VSBCXB',
  'CBBXRS', 'XLVBCRS', 'BSCRXLBC'
]

function flightPlan(mission) {
  if (mission.id === 1) return mission.side ? valleyWaves.filter(([time])=>time<mission.duration-5) : valleyWaves
  const pattern = patrols[mission.id-1]
  const flights = []
  for (let n=0, time=.5; time<mission.duration-5; n++) {
    const path = pattern[n%pattern.length]
    const side = (mission.id+n%pattern.length+Math.floor(n/pattern.length))%2 ? 1 : -1
    const count = path==='C' || path==='S' || (path==='V' && n>1) ? 5 : 3
    const entry = {V:0, X:.69, S:.44, C:0, B:.27, L:-.82, R:.82}[path]
    flights.push([time, side*entry, count, -side*entry*1.65, path==='B', path])
    time += (path==='B' ? 5 : 4.1) + (n*mission.id%5)*.14 - mission.id*.033
  }
  return flights
}

export const difficulties = {
  training: {label:'训练', durability:.8, velocity:.76, recovery:2.8, cadence:.8},
  standard: {label:'标准', durability:1, velocity:1.08, recovery:1.8, cadence:1.10},
  veteran: {label:'精英', durability:1.25, velocity:1.25, recovery:1.34, cadence:1.31},
  ace: {label:'王牌', durability:1.29, velocity:1.44, recovery:1.05, cadence:1.53}
}

// A quieter entry follows each chapter finale. Training and survival keep their own pacing.
const pressure = [
  0,.08,.14,.24, .19,.27,.35, .3,.36,.4,.5,
  .43,.5,.6, .54,.62,.68,.77, .71,.8,.88,1
]

const supports = {
  wing: {interval:[.32,.26,.2], damage:[1,1,1]},
  tail: {interval:[.26,.21,.18], damage:[2,2,3]},
  laser: {interval:[1.5,1.25,1], damage:[5,6,7]},
  flame: {interval:[.16,.13,.1], damage:[2,2,2], range:[154,180,206]}
}

export function createGame(width = 1200, missionId = 1, aircraft=fleet[0], mode='standard', mission=missions[missionId-1]) {
  if (!mission) throw new RangeError('Unknown mission')
  const weapon=aircraft.support
  const spec=supports[weapon]
  const level=(aircraft.supportLevel || 1)-1
  const elite=mode==='veteran' || mode==='ace'
  return {
    support:spec && {weapon, cooldown:0, interval:spec.interval[level], damage:spec.damage[level], range:spec.range?.[level]},
    wingmen:weapon==='wing' ? [-1,1].map(side=>({x:side*90,y:688,bank:0})) : [],
    elite, pressure:mode==='training' ? 0 : pressure[missionId-1]*(elite ? 1.16 : 1),
    difficulty:difficulties[mode], aircraft, mission:mission.side ? mission : withSweeps(mission,mode), waves: flightPlan(mission), progress: 0, breaches: 0, escorts: [], nextEscort: 0,
    width, status: 'playing', time: 0, pendingTime: 0, distance: 0, kills: 0, score: 0,
    player: { x: 0, y: 650, hp: aircraft.armor, maxHp: aircraft.armor, bank: 0, weapon: '', power: 0, auxiliary: 0, invuln: 0, bombs: aircraft.bombs, cooldown: 0, volley:0 },
    enemies: [], falling: [], shots: [], bombs: [], pickups: [], events: [],
    nextSquad:0,nextPatrol:0,nextBank:0,nextLamp:0,nextEncounter:0, interruptions:0, suppressedUntil:0, tactic:null, lock:null,
    mode, hits:0, disabled:0, spent:0, strafeAt:.0625, nextId: 1, nextWave: 0, nextTarget: 0, nextDrop: 11, dropIndex: 0, bossSpawned: false
  }
}

const clamp = (v, a, b) => Math.max(a, Math.min(v, b))
export const bombDelay=.48
export const bombRadius=220
export const bombTarget = y => Math.max(32,y-300)
export const fortressScale = width => Math.min(1, width * .73 / 360)

function emit(g, type, pos, size) {
  g.events.push({ type, x: pos.x, y: pos.y, size })
}

function spawn(g, kind, x, y, params) {
  const armor = kind==='fort' || kind==='boat' || kind==='bomber'
  const hp = specs[kind].hp + (armor ? Math.round(g.pressure*7) : 0)
  g.enemies.push({
    id: g.nextId++, kind, x, y, hp, maxHp: hp, angle: 0, flash: 0,
    age: 0, cooldown: 1.65, volley: 0, ...params
  })
  return g.enemies[g.enemies.length-1]
}

export function createSurvival(width,aircraft) {
  const g=createGame(width,1,aircraft)
  g.mission=missions[0]
  g.survival={wave:0,until:0,lap:0}
  nextWave(g)
  return g
}

function nextWave(g) {
  const s=g.survival
  s.wave++
  s.boss=s.wave%5===0
  s.defeated=false
  s.start=g.time
  s.level=Math.min(14,s.wave-1)
  s.until=s.boss ? Infinity : g.time+21-s.level*.38
  s.name=s.boss ? (s.wave%10 ? '重型轰炸机' : '双尾截击机') :
    ['前哨编队','交叉拦截','机群突防','轰炸编队'][(s.wave-1)%5]
  g.waves=[]
  g.nextWave=0
  if (!s.boss) {
    const sequence=patrols[1+(s.wave*7)%21]
    const count=4+Math.floor(s.level/5)
    for (let i=0;i<count;i++) {
      const path=sequence[i%sequence.length]
      const side=(s.wave+i)%2 ? 1 : -1
      const x=path==='V' ? 0 : .61*side
      const heavy=path==='B' || (s.wave%5===4 && i%2===0)
      g.waves.push([s.start+.6+i*(s.until-s.start-4)/count,x,
        i%2 || heavy ? 3 : 5,-x*1.6,heavy,path])
    }
  }
}

// Replace existing flights (zero-based index) and unarmored targets (route distance).
// Keep the original number of enemies, objective targets and supply drops.
export const specialUnits = {
  2:{rotor:4}, 3:{leader:3,column:7}, 4:{leader:6,heavy:1533}, 5:{rotor:4,flame:2052,heavy:3716,column:6},
  6:{launcher:1526,leader:8,flame:3517,heavy:4240}, 7:{leader:4,rotor:7}, 8:{rotor:2,submarine:771,column:4},
  9:{leader:7,column:6}, 10:{rotor:6,leader:9,submarine:2207,column:3}, 11:{rotor:5,leader:9,column:6},
  12:{launcher:2933,leader:11,flame:1783,heavy:3697,column:8}, 13:{leader:5,rotor:10,submarine:2314,column:8},
  14:{rotor:4,launcher:3525,flame:3925,heavy:1726,column:6}, 15:{launcher:2056,leader:10,rotor:15,flame:2411,heavy:4697,column:7},
  16:{leader:1,rotor:11,column:7}, 17:{rotor:6,leader:1,launcher:5001,flame:2943,heavy:4729,column:4},
  18:{leader:4,launcher:4000,flame:4324,heavy:1522,column:7}, 19:{leader:4,rotor:11,submarine:3023,column:10},
  20:{launcher:1515,rotor:13,leader:9,flame:3379,heavy:2635,column:4}, 21:{rotor:3,leader:7,launcher:5926,flame:2270,heavy:4035,column:12},
  22:{leader:4,rotor:8,launcher:6726,flame:2660,heavy:1947,column:3}
}

// Selected unarmored gun pits cover the approaches between heavy batteries.
const twinSites={4:2549,5:2358,6:3092,12:2139,14:2807,15:1428,17:1865,18:2420,20:3063,21:2638,22:1527}
const roofSites=[12,15,17,18,20,21,22]
// Stay inside the existing navigable lanes and keep escorts clear of cargo slots.
const cutterSites={7:3973,8:2982,9:4085,10:3818,11:5082,13:3853,16:4157,19:5672}
const interceptWaves={2:9,7:5,11:12,16:11,20:7}
function deploy(g) {
  const s=g.survival
  if (s && g.time>=s.until) nextWave(g)
  const { mission, waves } = g
  const { targets, duration } = mission
  const units=s ? null : specialUnits[mission.id]
  const patrol=!s && !mission.side && g.mode!=='training'
  if(patrol && !g.practice && g.time<duration && g.nextTarget<targets.length){
    deployFront(g,spawn)
    deployInfantry(g,spawn)
  }
  const bossType=s ? (s.wave%10 ? 'plane' : 'wing') : mission.bossType
  if (s && g.nextTarget===targets.length) {
    g.nextTarget=0
    s.lap+=10240
  }
  while (targets[g.nextTarget]?.[0] <= g.distance + 480 - (s?.lap || 0)) {
    const [base, x, kind, armored] = targets[g.nextTarget++]
    if(g.assault && deployConvoy(g,base,spawn)) continue
    const D=base+(s?.lap || 0)
    const e=spawn(g, kind, x, 400 + g.distance - D, { D, armored, cooldown: 2.2 })
    if(g.assault || patrol && (mission.id===2 || mission.id===14)) specialSite(mission.id,base,e)
    if (units?.launcher===base && kind==='tank' && !armored) {
      e.variant='launcher'
      if(g.assault && roofSites.includes(mission.id)) e.role='roofRocket'
      e.deploy=0
    } else if (units?.submarine===base && kind==='boat' && !armored && g.mode!=='training') {
      e.variant='submarine'
    }
    if (patrol && kind==='boat' && !armored && !e.variant && cutterSites[mission.id]===base) {
      e.role='cutter'
    } else if (kind==='fort' && !armored && !s && (g.mode!=='training'||g.assault) && twinSites[mission.id]===base) {
      e.role='twinMG'
      e.barrel=-1
    } else if (units?.flame===base && kind==='depot' && !armored) {
      e.role='flame'
      e.jet=null
      // A reinforced roof survives a passing burst but not a direct bomb.
      e.hp=e.maxHp=26
    } else if (units?.heavy===base && kind==='tank' && !armored) {
      e.role='heavy'
      e.hp=e.maxHp=10+Math.round(g.pressure*4)
    }
    if(patrol)manPost(g,base,e)
    if((patrol || g.assault) && (e.role==='twinMG' || e.role==='flame' || e.role==='roofRocket')) e.roofBroken=false
    if ((kind==='tank' && e.role!=='roofRocket') || kind==='boat') planDrive(e,base)
  }
  if (waves[g.nextWave]?.[0] <= g.time) {
    const opening=!s && g.mode!=='training' && (mission.id<=3 ? g.nextWave>0 : g.nextWave<2 && g.mode==='standard')
    const column=units?.column===g.nextWave
    const rotor=units?.rotor===g.nextWave
    const raid=units?.leader===g.nextWave
    const special=g.assault && specialFlight(mission.id,g.nextWave)
    // Converge over the station approach and the last evacuation corridor.
    const pincer=patrol && ((mission.id===15 && g.elite && g.nextWave===9) ||
      (mission.id===22 && (g.nextWave===18 || g.nextWave===19)))
    const [, centre, count, sweep, heavy, path] = waves[g.nextWave++]
    const wing = (count - 1) / 2
    const slot = g.nextWave - 2
    const cargo = slot>=0 && slot%4===0 ? (s ? 'wrc'[(s.wave+slot)%3] : mission.cargo[slot/4]) : ''
    for (let i = -wing; i <= wing; i++) {
      const kind = (heavy || special) && !i ? 'bomber' : 'fighter'
      const offset = path==='S' ? (i+wing)*80 : path==='X' ? (wing+i)*52 : Math.abs(i)*58
      const e=spawn(g, kind, 0, -65-offset, {
        centre, sweep, wing, path, slot: i, cargo:i===0 ? cargo : '', speed: (heavy ? 128 : path==='S' ? 181 : 158)+(s?.level || 0)*2,
        cooldown: (opening ? 1.08 : 1.4) + Math.abs(i) * 0.52 + i * 0.12
      })
      if (special && !i) {
        e.role=special
      } else if (pincer && Math.abs(i)===1) {
        e.role='flanker'
        e.cooldown=i<0 ? 1.75 : 2.57
      } else if (patrol && i===1 && interceptWaves[mission.id]===g.nextWave-1) {
        e.role='interceptor'
        e.speed=183
        e.cooldown=1.85
      } else if (column) {
        e.role='column'
        e.cooldown=1.5+Math.abs(i)*.53+Math.sign(centre)*i*.17
      } else if (rotor && kind==='bomber') {
        e.variant='rotor'
        e.pods=[{offset:-34,hp:3},{offset:34,hp:3}]
        e.cooldown=2.05
      } else if (raid && path==='X') {
        e.variant=i ? 'wingman' : 'leader'
        e.flight=g.nextWave
        e.y=-65-Math.abs(i)*92
        if (!i) e.hp=e.maxHp=g.elite ? 6 : 4
      }
    }
  }
  if (mission.objective==='escort' && g.nextEscort<3 && g.time>=duration*(.04+g.nextEscort*.31)) {
    const side = g.nextEscort++ % 2 ? -1 : 1
    g.escorts.push({id:g.nextId++, kind:'escort', x:0, y:845, side, hp:3, maxHp:3, angle:0, flash:0})
  }
  if (!g.bossSpawned && (s ? s.boss && !s.defeated : g.time >= duration)) {
    let hp = s ? 215+s.level*14 : Math.round((specs.boss.hp + (mission.id-1)*9 + mission.chapter*8)*g.difficulty.durability)
    const span = {plane:111,wing:87,train:119,fort:124,tank:100,ship:121,carrier:99,disc:102,airship:122,mech:108}[bossType]
    if(!s && !mission.side && mission.id>3 && g.mode!=='training')hp=Math.round(hp*(g.mode==='ace'?1.37:g.elite?1.29:1.28))
    // Give late flanks enough time to fire once against focused guns.
    // Damage to a battery still counts fully against the hull.
    const reinforced=!s && mission.id>6 && g.mode!=='training'
    const plating=bossType==='fort' ? 4 : 5
    const durability=reinforced ? 16+mission.chapter*plating+(g.elite ? 9 : 0) : 16
    const mounts = [-1,1].map(sign=>({offset:span*sign, hp:durability, maxHp:durability}))
    const drive=g.diverted || g.sabotage==='fuel' ? .58 : 1
    const scouts=mission.objective==='escort' && g.mode!=='training' ? g.progress : 0
    const cooldown=(mission.id===16 && reinforced ? 2.12 : 2.8)+.5*scouts
    spawn(g, 'boss', 0, -100, { bossType, drive, mounts, hp, maxHp:hp, phase:1, cooldown, raids:0 })
    g.bossSpawned = true
    if(g.assault) announce(g,(g.disrupted ? '已截援 · ' : '当心 · ')+mission.gambit)
    if (g.reserveBomb && !g.player.bombs) {
      g.player.bombs=1
      g.reserveBomb=false
      announce(g,'补给兑现 · 炸弹补充一枚')
    }
  }
  if (g.time >= g.nextDrop && (s || !g.pressure || g.time<duration-6)) {
    const index = g.dropIndex++
    const kind = index % 2 ? 'bomb' : 'repair'
    g.pickups.push({ id: g.nextId++, kind, x: [0.08, -0.12, 0, -0.16][index % 4] * Math.min(g.width, 1100), y: -30 })
    g.nextDrop += s ? 12+s.level*.6 : mission.objective==='salvage' ? 7 : mission.id===1 ? 12 : 10+g.pressure*3
  }
}

function escortFlight(g, dt) {
  for (const ally of g.escorts) {
    ally.y -= 86*dt
    ally.x = ally.side * Math.min(220, g.width*.26) * (.8 + .2*Math.sin(ally.y*.012))
    ally.flash = Math.max(0, ally.flash-dt)
  }
  if (g.escorts.length && g.escorts[0].y < -38) {
    g.escorts.shift()
    g.progress++
    if (g.mode!=='training') announce(g,'友机抵达 × '+g.progress+' · 首领首轮延迟')
  }
}

function shoot(g, x, y, vx, vy, enemy, weapon) {
  const shot={ id: g.nextId++, x, y, vx, vy, enemy, weapon }
  g.shots.push(shot)
  return shot
}

function fireAuxiliary(g,p) {
  if (p.weapon==='c') {
    shoot(g,p.x,p.y-38,0,-1120,false,'c')
    p.auxiliary += .32
  } else {
    const rocket = p.weapon==='r'
    for (const side of [-1,1]) {
      shoot(g,p.x+side*33,p.y-16,side*(rocket ? 63 : 175),rocket ? -575 : -860,false,p.weapon)
    }
    p.auxiliary += rocket ? .85 : .21
  }
}

function tailTarget(g,origin=g.player) {
  let best=Infinity, target
  for (const e of g.enemies) {
    if (e.hp<=0 || e.y<=g.player.y+24 || e.y>800) continue
    if (e.kind!=='fighter' && e.kind!=='bomber' && !airborne(e.bossType)) continue
    const distance=(e.x-origin.x)**2+(e.y-origin.y)**2
    if (distance<best) {
      best=distance
      target=e
    }
  }
  return target
}

const submerged = e => e.dive>=.7

function fireSupport(g,dt) {
  const {support:s,player:p}=g
  for (const [i,w] of g.wingmen.entries()) {
    const side=i ? 1 : -1
    const limit=g.width/2-23
    w.x=clamp(p.x+side*(90+4*Math.sin(g.time*3))-p.bank*24,-limit,limit)
    w.y=Math.min(779,p.y+38+side*p.bank*22+4*Math.sin(g.time*4+side))
    w.bank=p.bank*.85
  }
  s.cooldown-=dt
  if (s.cooldown>0) return
  if (s.weapon==='wing') {
    for (const w of g.wingmen) shoot(g,w.x,w.y-16,0,-880,false,'wing')
  } else if (s.weapon==='tail') {
    const target=tailTarget(g)
    if (!target) {
      s.cooldown=0
      return
    }
    shoot(g,p.x,p.y+24,0,960,false,'tail').target=target
  } else {
    const muzzle=p.y-30
    if (s.weapon==='laser') emit(g,'laser',{x:p.x,y:muzzle},s.damage)
    for (const e of g.enemies) {
      if (e.armored || submerged(e) || e.hp<=0 || e.y<0 || e.y>=p.y) continue
      const distance=clamp(muzzle-e.y,0,s.range ?? muzzle)
      const radius=s.range ? 6+distance*.25 : s.damage
      const hit={x:p.x,y:muzzle-distance,weapon:s.weapon}
      if (s.range) hit.x+=clamp(e.x-p.x,-radius,radius)
      if (!touches(g,e,hit,s.range ? 0 : radius)) continue
      impact(g,e,hit,s.damage)
      if (g.status!=='playing') break
    }
  }
  s.cooldown+=s.interval
}

function playerAction(g, dt, input) {
  const p = g.player
  const limit = g.width / 2 - 47
  const speed=g.aircraft.speed/100
  const {axisX=0,axisY=0}=input
  const keys=Math.hypot(axisX,axisY)
  const dx=keys ? axisX*43 : clamp(input.x ?? p.x,-limit,limit)-p.x
  const dy=keys ? axisY*43 : clamp(input.y ?? p.y,50,748)-p.y
  const response=input.mouse ? 56 : input.touch ? 32 : 17
  const velocity=input.mouse ? 2700 : input.touch ? 1750 : 1200
  const follow=keys ? 640*dt*speed/(43*keys) :
    Math.min(1-Math.exp(-response*dt*speed),velocity*dt*speed/(Math.hypot(dx,dy)||1))
  p.lastX=clamp(p.x,-limit,limit)
  p.lastY=p.y
  p.x=clamp(p.x+dx*follow,-limit,limit)
  p.y=clamp(p.y+dy*follow,50,748)
  p.bank += (clamp(dx / 140, -0.48, 0.48) - p.bank) * (1 - Math.exp(-12 * dt))
  p.invuln = Math.max(0, p.invuln - dt)
  if (p.power>0) {
    p.power=Math.max(0,p.power-dt)
    p.auxiliary-=dt
    if (!p.power) p.weapon=''
    else if (p.auxiliary<=0) fireAuxiliary(g,p)
  }
  p.cooldown -= dt
  if (p.cooldown <= 0) {
    for (const side of [-1, 1]) shoot(g, p.x + side * 17, p.y - 24, 0, -950, false)
    if (g.aircraft.heavy && p.volley++%2===0) shoot(g,p.x,p.y-36,0,-1050,false,g.assault?'c':'heavy')
    p.cooldown += (g.time<g.rapidUntil ? .72 : 1)/g.aircraft.gun
    emit(g, 'fire', p, 8)
  }
  if (g.assault && g.aircraft.code==='B-16' && g.support?.weapon!=='tail' && !(g.time<g.rearAt)) {
    const target=tailTarget(g)
    if(target) {
      const round=shoot(g,p.x,p.y+24,0,960,false,'tail')
      round.target=target
      round.damage=1
    }
    g.rearAt=g.time+(target ? .35 : .1)
  }
  if (g.time>=g.strafeAt) {
    g.strafeAt=Math.max(g.time,g.strafeAt+.125)
    if (p.y>=252) emit(g,'strafe',{x:p.x,y:p.y-252},12)
  }
  if (input.bomb && p.bombs > 0 && !g.bombs.length) {
    g.spent++
    if (g.bossSpawned && g.reserveBomb) {
      g.reserveBomb=false
      announce(g,'补给兑现 · 返还炸弹一枚')
    } else p.bombs--
    g.bombs.push({ id: g.nextId++, x: p.x, y: p.y, life: bombDelay, vy: (bombTarget(p.y)-p.y) / bombDelay })
    emit(g, 'bomb', p, 18)
  }
}

function fan(g, e, x, y, count, speed, spread, direction, pattern, ordnance, port) {
  // Ace alternates a fast front with a slower second line. Keep marked
  // salvos, missiles, sweeps and any short-range escape lane intact.
  const secondLine=!ordnance && g.mode==='ace' && !pattern && e.kind==='boss' && count>=3 &&
    e.volley%2===0 && y+205<g.player.y
  const battery=e.bossType || e.kind
  const aircraft=battery==='fighter' || battery==='plane' || battery==='wing'
  const weapon=ordnance || ((aircraft && count<4) || e.role==='twinMG' ? 'tracer' : count>=4 || battery==='fort' || battery==='bomber' ? 'flak' : 'shell')
  g.events.push({type:'salvo',source:e.id,kind:e.kind,weapon,x,y,heading:direction,pattern,battery:ordnance?true:undefined,port})
  speed*=g.survival ? 1+g.survival.level*.023 : g.difficulty.velocity*(1+.15*g.pressure)
  const main=!g.survival && !g.mission.side && g.mode!=='training'
  if(main && e.kind==='fighter' && !pattern && g.mission.id>=3 && g.mission.objective!=='escort' &&
     (g.mission.bossType!=='train' || g.time>40))speed*=1.12
  if(main && e.kind==='boss'){
    speed*=g.mode==='ace'?1.19:g.elite?1.14:1.24
  }
  for (let i = 0; i < count; i++) {
    const angle = direction + (i - (count - 1) / 2) * spread
    // An odd split fan leaves a brief crossing window before the centre round.
    const centre=pattern==='arc' && i===(count-1)/2
    const velocity=centre ? speed*.72 : speed
    const shot=shoot(g,x,y,Math.sin(angle)*velocity,Math.cos(angle)*velocity,true,weapon)
    shot.heading=angle
    shot.age=0
    if(main && e.kind==='boss'){
      shot.bossRound=true
      // Slow heavy shells have a distinct orange core. Tracers always cost one.
      if(weapon==='flak' || (g.mission.id>=4 && weapon==='shell'))shot.damage=2
    }
    if (pattern) shot.pattern=centre ? 'follow' : pattern
    if (pattern==='sweep') {
      shot.y+=(i-1)*19
      if (i!==1) shot.x-=Math.sign(shot.vx)*16
    }
    if (shot.pattern==='arc') {
      // Split away from the centre of the fan, then stay on the new course.
      shot.turn=Math.sign(angle-direction)*(.39-.2*Math.min(1,g.pressure))
      shot.turnTime=.86
    }
  }
  if(secondLine){
    for(const side of [-1,1]){
      const angle=direction+side*spread*(count%2 ? .55 : 1)
      const round=shoot(g,x,y,Math.sin(angle)*speed*.64,Math.cos(angle)*speed*.64,true,weapon)
      round.heading=angle
      round.age=0
      round.pattern='follow'
      if(main){
        round.bossRound=true
        if(weapon==='flak' || (g.mission.id>=4 && weapon==='shell'))round.damage=2
      }
    }
  }
}

function fireSweep(g,t) {
  const y=t.zones[0].y
  for (const dir of t.directions) {
    fan(g,t,dir*(12-g.width/2),y,3,740,0,dir*Math.PI/2,'sweep')
  }
}

function armed(e,x) {
  return !e.mounts || !x || e.mounts[x<0 ? 0 : 1].hp>0
}

function lockGuns(g,e,target) {
  if (g.lock || g.tactic || g.counter || g.interdiction || g.flakUntil>g.time || target.y<e.y+205) return false
  const offsets=e.mounts ? e.mounts.filter(m=>m.hp>0).map(m=>m.offset*fortressScale(g.width)) : [0]
  if (!offsets.length) return false
  if (e.volley%4>=2) offsets.reverse()
  const delay=g.mode==='training' ? .96 : g.elite ? .61 : .73
  g.lock={source:e,x:target.x,y:target.y,offsets,rise:e.mounts ? 39*fortressScale(g.width) : 0,start:g.time,delay}
  return true
}

// Resolve after player impacts so the last round into a marked gun can stop it.
function fireLockedGuns(g) {
  const lock=g.lock
  if (!lock) return
  const {source:e,offsets}=lock
  if (g.status!=='playing' || !e.hp || (e.D!=null && g.time<g.suppressedUntil)) {
    g.lock=null
    return
  }
  for (let i=offsets.length-1;i>=0;i--) {
    if (!armed(e,offsets[i])) offsets.splice(i,1)
  }
  if (offsets.length && lock.start===g.time) emit(g,'sight',e,0)
  if (offsets.length && g.time-lock.start>=lock.delay) {
    const x=e.x+offsets.shift(), y=e.y+lock.rise
    if (Math.hypot(x-g.player.x,y-g.player.y)>95) {
      const missile=e.variant==='launcher'
      if (missile) e.fired=true
      if (e.kind==='fort') fireFort(g,e,lock,1,true)
      else fan(g,e,x,y,1,missile ? 372 : 334,0,Math.atan2(lock.x-x,lock.y-y),missile ? 'missile' : 'lock')
    }
    lock.start=g.time
    lock.delay=.24
  }
  if (!offsets.length) g.lock=null
}

function barrage(g,e,target) {
  const hard = e.phase>=2
  const scale = fortressScale(g.width)
  const side = e.volley%2 ? 1 : -1
  const y = e.y+39*scale
  const bearing=x=>Math.atan2(target.x-e.x-x*scale,target.y-y)
  const aim=bearing(0)
  const campaign=!g.survival && g.mode!=='training'
  const elite=g.elite
  const assault=campaign && !g.mission.side
  const surface=assault && !airborne(e.bossType)
  const fire = (x, count, speed, spread, angle, pattern) => {
    if (!armed(e,x)) return
    const muzzle=e.x+x*scale
    if (surface && (muzzle-g.player.x)**2+(y-g.player.y)**2<=95**2) return
    fan(g,e,muzzle,y,count,speed,spread,angle,pattern)
  }
  const arc=side<0 ? 'arc' : undefined
  const id=g.mission.id
  const mech=e.bossType==='mech'
  // Aim once at release. A short lead catches a continuous strafe but
  // leaves the other exit free. Never lead escort or marked lock shots.
  const intercept=x=>Math.atan2(target.x+(target===g.player ? g.leadX : 0)-e.x-x*scale,target.y-y)
  const marked=mech ? e.volley%3===1 : side===(e.bossType==='train' ? 1 : -1)
  if (onGround(e.bossType) && marked && lockGuns(g,e,target)) {
    e.cooldown=(hard ? 1.22 : 1.60)+.48*g.bossCadence-.55*g.pressure
    return
  }
  // Below lock range the far battery can cover its partner's blind spot.
  // Use a slow shell, never a lock or a shot from a disabled mount.
  if (surface && elite && e.mounts && target===g.player && target.y<e.y+205) {
    const far=target.x<e.x ? 1 : 0
    const gun=e.mounts[far].hp ? e.mounts[far] : e.mounts[1-far]
    fire(gun.offset,1,176,0,bearing(gun.offset))
  }
  switch (e.bossType) {
    case 'disc': {
      // Alternate the active emitter. A lost node leaves its beat free of arcs.
      const node=side*102
      fire(node,hard ? 6 : 4,201,.23,bearing(node)-side*.35,'arc')
      fire(0,hard || assault ? 5 : 3,252,.23,aim+side*.23)
      break
    }
    case 'airship':
      fire(0,hard ? 7 : 5,194,.26,side*.18,arc)
      for (const dir of [-1,1]) {
        const x=dir*122
        if (side===1) fire(x,1,301,0,bearing(x),'missile')
        else fire(x,hard ? 3 : 2,215,.25,assault && dir===(e.volley%4 ? 1 : -1) ? intercept(x) : -dir*.32)
      }
      break
    case 'mech':
      // Aimed locks have their own warning beat. Once disarmed the core
      // still alternates split and aimed fire, then adds a slower crossing fan.
      for (const dir of [-1,1]) fire(dir*108,hard ? 4 : 3,215,.22,-dir*.34,arc)
      if (e.volley%3===0) fire(0,hard ? 6 : 4,199,.24,side*.19,'arc')
      else fire(0,hard ? 5 : 3,267,.23,aim)
      if (assault && e.volley%3===2) {
        const arm=side*108
        fire(arm,elite ? 3 : 1,289,.17,intercept(arm))
      }
      if (e.phase===3) fire(0,5,161,.32,-side*.28)
      break
    case 'tank':
      // Alternate tracked salvos and broad suppression.
      if (id===2 && campaign) {
        // The slow outer pair guards the exits after a tracked round.
        // Alternate with a split fan whose centre round arrives later.
        fire(0,elite ? 7 : 5,hard ? 268 : 236,elite ? .155 : .19,assault && hard ? intercept(0) : aim,arc)
        if (elite && hard && side===1) {
          for (const dir of [-1,1]) fire(100*dir,2,179,.24,bearing(100*dir)-dir*.29)
        }
      } else if (id===5) {
        for (const dir of [-1,1]) fire(100*dir,hard ? 4 : 3,196,.22,-dir*.31)
        if (assault && (armed(e,-1) || armed(e,1))) fire(0,hard || elite ? 3 : 1,259,.22,hard ? intercept(0) : aim)
        else if (hard || !armed(e,-1) && !armed(e,1)) fire(0,3,225,.26,assault ? aim : .11)
      } else if (id===12) {
        fire(0,(hard ? 4 : 2)+(assault ? 1 : 0),272,.26,aim)
        const x=e.volley%4<2 ? -100 : 100
        fire(x,hard ? 5 : 3,176,.28,-.003*x,'arc')
      } else if (id===21) {
        fire(0,(hard ? 6 : 4)+(assault ? 1 : 0),238,.22,assault ? intercept(0) : aim,'arc')
        for (const dir of [-1,1]) fire(100*dir,1,320,0,bearing(100*dir),'missile')
      } else if (side===1 || !armed(e,-1) && !armed(e,1)) fire(0,hard ? 5 : 3,282,.22,aim)
      else for (const dir of [-1,1]) fire(100*dir,hard ? 5 : 3,183,.25,dir*.39)
      break
    case 'train': {
      if (id===15) {
        for (const x of [-119,119]) fire(x,hard ? 4 : 3,213,.19,-x*.0024,'arc')
        fire(0,hard ? 3 : 2,256,.24,e.volley%4<2 ? .32 : -.32)
      } else for (const x of [-119,0,119]) fire(x,hard ? 3 : 2,220,.25,side*.24)
      const linked=assault && armed(e,-1) && armed(e,1)
      if (hard || linked) {
        fire(0,linked && elite && hard ? 3 : 1,310,.22,assault ? intercept(0) : aim)
      }
      break
    }
    case 'fort':
      // Towers fire in succession, leaving a corridor between fans.
      if (id===14) {
        for (const x of [-124,124]) fire(x,hard ? 5 : 3,233,.22,-x*.0035)
        if (assault) {
          const tower=e.volley%4<2 ? 124 : -124
          fire(tower,1,295,0,intercept(tower))
        }
      } else if (id===17) {
        const x=e.volley%4<2 ? -124 : 124
        fire(x,hard ? 6 : 4,236,.19,bearing(x),'arc')
        fire(0,3,222,.26,assault ? intercept(0) : aim,arc)
        if (assault && hard) fire(-x,1,286,0,bearing(-x))
      } else {
        fire(side*124,hard ? 9 : 6,191,.21,-.32*side)
        fire(-side*124,hard || assault ? 3 : 1,243,.24,bearing(-side*124))
      }
      break
    case 'ship':
      // On alternate broadsides the live batteries telegraph a fixed-lane
      // follow-up. Evasion and disabling either gun work during the wind-up.
      if (side===1 && (id===7 || id===13) && (elite || (assault && e.volley%4===1))) lockGuns(g,e,target)
      for (const x of [-121,121]) {
        if (id===9 && !arc) fire(x,hard ? 3 : 2,251,.27,bearing(x))
        else if (id===13) fire(x,hard ? 5 : 3,200,.18,assault && x*side>0 ? intercept(x) : side*x*.0026,arc)
        else if (id===19 && x*side>0) fire(x,hard ? 5 : 3,273,.21,bearing(x),arc)
        else fire(x,(hard ? 5 : 3)-(arc ? 1 : 0),218,.21,-x*.002+side*.13,arc)
        // The opposite battery covers the gap between crossing broadsides.
        if (assault && (id===9 || id===19) && x*side<0) fire(x,1,281,0,intercept(x))
      }
      break
    case 'carrier':
      // A deck gun covers the launch gap, never the launch itself.
      if (assault && e.volley%3===2) {
        const deck=-side*99
        fire(deck,elite ? 3 : 1,266,.18,intercept(deck))
      }
      if (id===10) {
        fire(0,hard ? 6 : 4,198,.25,aim,arc)
        fire(side*99,3,222,.21,-side*.42)
      } else if (id===16) {
        fire(0,hard ? 7 : 5,205,.25,side*.21,arc)
        if (hard) fire(-side*99,2,247,.24,bearing(-side*99))
      } else if (arc) fire(0,hard ? 10 : 6,175,.20,hard ? side*.19 : 0,arc)
      else fire(0,hard ? 11 : 7,175,.23,side*.19)
      if (e.volley%3===1) {
        for (const dir of [-1,1]) {
          if (!armed(e,dir)) continue
          const escort=spawn(g,'fighter',e.x+dir*92*scale,e.y,{speed:179, cooldown:.85, launched:dir})
          if (g.mission.id===16 && e.volley===1 && armed(e,-1) && armed(e,1)) {
            escort.variant=dir<0 ? 'leader' : 'wingman'
            escort.flight=-e.id
          }
        }
      }
      break
    case 'wing':
      fire(side*87,hard ? 6 : 4,248,.19,bearing(side*87)-side*.21,arc)
      fire(-side*87,hard ? 5 : 3,191,.23,side*.24)
      if (id===3 && campaign && (armed(e,-1) || armed(e,1))) {
        fire(0,elite ? 3 : 1,267,.19,assault && hard ? intercept(0) : aim)
      }
      if (id===11 && side===1 && (armed(e,-1) || armed(e,1))) fire(0,1,309,0,assault ? intercept(0) : aim)
      break
    default:
      fire(0,hard ? 6 : 4,216,.20,side*.23,arc)
      for (const dir of [-1,1]) fire(111*dir,hard ? 3 : 2,216,.20,side*.23+dir*.47)
      if (hard) fire(0,1,305,0,aim)
  }
  e.cooldown = (hard ? 1.23 : 1.62) - id*.009 - (e.phase===3 ? .12 : 0)
  if (hard && g.mode!=='training' && !g.survival) {
    // Fire in pairs or triplets, with time to re-centre after the last salvo.
    if (id===10 || id===15 || id===16 || mech) e.cooldown+=e.volley%3===2 ? .20 : -.15
    else if (id>=5) e.cooldown+=side===1 ? .09 : -.16
    if (g.elite) e.cooldown-=.04
  }
  // Keep distinct core patterns after both ports go down. The middle
  // of a split remains passable unless the slow follow-up is visible.
  if (!armed(e,-1) && !armed(e,1) && ['ship','wing','fort'].includes(e.bossType) && id!==17) {
    const pair=hard && g.pressure>=.4 && e.phase!==3
    if (id===3 && campaign) fire(0,elite ? 7 : 5,side===1 ? 257 : 208,elite ? .17 : .21,aim,arc)
    else if (id===3) fire(0,3,221,.24,aim+side*.19)
    else if (id===4) fire(0,3,206,.29,side*.28)
    else if (id===7) fire(0,3,211,.32,aim,arc)
    else if (id===9) fire(0,3,side>0 ? 263 : 217,.25,aim)
    else if (id===11) fire(0,3,242,.26,aim,arc)
    else if (id===13) fire(0,4,203,.20,side*.29,arc)
    else if (id===14) fire(0,3,245,.24,aim,arc)
    else if (pair && side===1) fire(0,4,206,.27,aim)
    else fire(0,3,pair ? 259 : 226,.27,aim,pair ? arc : undefined)
    // Keep the recovery beat in wall-clock time even at the faster gun rate.
    if (pair) e.cooldown+=side===1 ? .56*g.bossCadence : -.16
  }
}

export function attackTarget(g,e) {
  if(e.patrol || e.bankSide)return g.player
  const ally = g.escorts[0]
  if (e.role==='interceptor') return ally && ally.y>e.y+140 ? ally : g.player
  return ally && ally.y>e.y+70 && (e.id+e.volley)%3===0 ? ally : g.player
}

// Aim in the barrel's horizontal plane, then project the tip back to screen.
function muzzleSide(e,locked) {
  if (e.role==='twinMG') return e.barrel*4
  return (e.volley-(locked ? 1 : 0))%2 ? 5.5 : -5.5
}
function fortYaw(e,target,side) {
  const height=e.role==='twinMG' ? 20 : 28.3
  const x=target.x-e.x, z=(target.y-e.y+height*.5)/groundDepth+4
  return Math.atan2(x,z)-Math.asin(side/Math.max(60,Math.hypot(x,z)))
}

function fireFort(g,e,target,count,locked=false) {
  // A delayed lock already advanced the volley counter during acquisition.
  const side=muzzleSide(e,locked)
  const light=e.role==='twinMG'
  const reach=light ? 43 : e.role==='longGun' ? 78 : 57.75
  const yaw=e.aimAngle=fortYaw(e,target,side)
  const dx=Math.sin(yaw),dz=Math.cos(yaw)
  const x=e.x+reach*dx+side*dz
  const y=e.y+(reach*dz-side*dx-4)*groundDepth-(light ? 20 : 28.3)*.5
  if (Math.hypot(x-g.player.x,y-g.player.y)<=95) return
  if (e.role==='convoy') e.firedSide=side
  // Replace a battery volley with a single timed shell. The fuse is set
  // at the muzzle and cannot track the pilot or damage the ground.
  const delay=g.mode==='training'?1.52:g.elite?.91:1.16
  const timed=g.assault || e.bankSide || e.role==='longGun'
  const freeUntil=timed&&(g.mission.encounters[g.nextEncounter]?.[0]??g.mission.duration)
  if(timed && freeUntil>g.time+delay+.16 && !light && !locked && target===g.player && !g.interdiction &&
     !g.lock && !g.tactic && !g.counter && !g.bossSpawned && !e.sentFlak &&
     g.time>=(g.nextFlak||0) && target.y-y>150 && g.shots.length<45) {
    const round=shoot(g,x,y,(target.x-x)/delay,(target.y-y)/delay,true,'flak')
    round.pattern='fuse'
    round.age=0
    round.fuse=delay
    round.radius=e.role==='longGun'?92:g.elite?66:54
    round.aimX=target.x
    round.aimY=target.y
    round.heading=Math.atan2(round.vx,round.vy)
    e.sentFlak=true
    g.flakUntil=g.time+delay+.1
    g.nextFlak=g.time+delay+3
    g.events.push({type:'salvo',source:e.id,kind:e.kind,weapon:'flak',pattern:'fuse',x,y,heading:round.heading})
    return
  }
  if (light) e.barrel*=-1
  fan(g,e,x,y,count,light ? 310 : locked ? 334 : 210,.27,Math.atan2(target.x-x,target.y-y),light ? 'burst' : locked ? 'lock' : undefined)
}

function attack(g, e) {
  // Substitute an announced sequence for one regular salvo, then give the
  // pilot the normal recovery window. Never layer two lock telegraphs.
  if(g.assault && e.kind==='boss' && !g.tactic && !g.lock && e.volley%4===0 &&
     beginCounter(g,e,fortressScale(g.width))) {
    e.volley++
    return
  }
  const target = attackTarget(g,e)
  const aim = Math.atan2(target.x - e.x, target.y - e.y)
  if (e.role==='flanker') {
    const bearing=Math.atan2(target.x-e.slot*78-e.x,target.y-e.y)
    fan(g,e,e.x,e.y,3,e.slot<0 ? 210 : 267,.2,bearing)
    e.cooldown=e.volley ? 10 : 2.15
  } else if (e.role==='cutter') {
    // Fire in two beats while accelerating through the channel.
    fan(g,e,e.x,e.y,3,236,.24,aim)
    e.burst={x:target.x,y:target.y,next:g.time+.32,left:g.elite?2:1}
    e.cooldown=2.45
  } else if (e.role==='interceptor') {
    // The escort approaches at 86 units/s. Aim at its crossing point once.
    const arrival=Math.hypot(target.x-e.x,target.y-e.y)/(276*g.difficulty.velocity*(1+.15*g.pressure)+86)
    const y=target===g.player ? target.y : target.y-86*arrival
    fan(g,e,e.x,e.y,3,276,g.elite ? .14 : .21,Math.atan2(target.x-e.x,y-e.y))
    e.cooldown=2.35
  } else if (e.role==='twinMG') {
    // Commit to the original crossing point. The pilot can dodge the burst.
    if(e.roofBroken===false) {
      const left=g.mode==='training' ? 3 : g.mode==='ace' ? 6 : g.elite ? 5 : 4
      e.burst={x:target.x,y:target.y,next:g.time,left}
    } else {
      e.burst={x:target.x,y:target.y,next:g.time+.125,left:g.elite?4:3}
      fireFort(g,e,target,1)
    }
    e.cooldown=g.assault && g.elite ? (g.mode==='ace' ? 1.92 : 2.06) : 2.2
  } else if (e.role==='heavy') {
    // Project the siege model's two barrel tips from the rotated turret.
    e.aimAngle=aim
    const split=e.volley%2===1
    const dx=Math.sin(aim), dz=Math.cos(aim)
    const x0=e.x+2*Math.sin(e.angle)+47.25*dx
    const y0=e.y+(2*Math.cos(e.angle)+47.25*dz)*groundDepth-28.7*.5
    for (const side of [-1,1]) {
      const x=x0+dz*side*4.5, y=y0-dx*side*4.5*groundDepth
      if (split) fan(g,e,x,y,2,204,.19,aim+side*.18,'arc')
      else fan(g,e,x,y,1,294,0,aim+side*.044)
    }
    e.cooldown=2.35
  } else if (e.role==='column') {
    // The centre pins the current lane, the two wing guns bracket its exits.
    const direction=Math.atan2(target.x+e.slot*66-e.x,target.y-e.y)
    fan(g,e,e.x,e.y,e.slot ? 1 : 2,259,.19,direction,'burst')
    e.cooldown=2.25
  } else if (e.variant==='rotor') {
    for (const pod of e.pods) {
      if (!pod.hp) continue
      const x=e.x+pod.offset, y=e.y+12
      const wide=g.mode!=='training' && (e.volley%2 || g.pressure>=.54)
      fan(g,e,x,y,wide ? 2 : 1,224,.23,Math.atan2(target.x-x,target.y-y),'pod')
    }
    e.cooldown=1.8
  } else if (e.kind === 'boss' && (g.mission.id!==1 || e.bossType==='wing')) {
    barrage(g,e,target)
  } else if (e.kind === 'boss') {
    const hard = e.phase === 2
    const scale = fortressScale(g.width)
    const campaign=!g.survival && g.mode!=='training'
    const elite=g.elite
    if (e.volley % 2 === 0) {
      const tilt = e.volley % 4 ? 0.11 : -0.11
      if (g.survival) fan(g,e, e.x, e.y + 78*scale, hard ? 13 : 9, hard ? 235 : 195, 0.21, tilt)
      else if (campaign) {
        const y=e.y+78*scale
        const bearing=Math.atan2(target.x-e.x,target.y-y)
        fan(g,e,e.x,y,(hard ? 11 : 7)+(elite ? 2 : 0),hard ? 229 : 200,elite ? .165 : .2,bearing+tilt)
      }
      else fan(g,e, e.x, e.y + 78*scale, hard ? 11 : 7, hard ? 225 : 180, 0.24, tilt)
    } else {
      // The centre gun still fires after either wing is lost. Keep the
      // round on its initial bearing so a lateral dodge always works.
      if (campaign) {
        const y=e.y+78*scale
        const lead=hard && elite && target===g.player ? g.leadX : 0
        fan(g,e,e.x,y,elite ? 5 : 3,hard ? 278 : 244,.19,Math.atan2(target.x+lead-e.x,target.y-y))
      }
      for (const side of [-1, 1]) {
        if (!armed(e,side)) continue
        const x = e.x + side * 111 * scale
        const angle = Math.atan2(g.player.x - x, g.player.y - e.y - 42*scale)
        fan(g,e, x, e.y + 42*scale, hard ? 3 : 1, hard ? 310 : 265, 0.22, angle)
      }
    }
    e.cooldown = hard ? 1.02 : 1.45
  } else {
    const spread = e.kind === 'fort' || e.kind === 'bomber' || (e.kind==='boat' && e.volley%2===1)
    const fighter=e.kind==='fighter'
    const bracket=g.pressure>=.19 && (fighter ? !e.slot : e.volley%2===0)
    const count=spread ? (g.pressure>=.6 ? 5 : 3) : bracket ? 3 : 1
    const locked=e.armored && e.volley%2===0 && lockGuns(g,e,target)
    const arc=(e.kind==='boat' && spread) || (e.kind==='bomber' && e.volley%2===0)
    const crossing=g.mission.id===1 ? g.time>=20 && Math.abs(e.sweep)>1 :
      e.path==='X' || e.path==='S' || e.launched || g.elite
    const burst=fighter && !g.survival && g.mode!=='training' && !e.volley && crossing
    if (fighter && g.crossfire && e.volley===1 && target===g.player && target.y-e.y>190) {
      // On the return pass wingmen bracket opposite exits. The sight is
      // frozen at trigger time, so reversing direction beats the lead.
      const drift=Math.sign(e.slot || 0)*(54+32*g.pressure)
      const heading=Math.atan2(target.x+drift+g.leadX-e.x,target.y-e.y)
      fan(g,e,e.x,e.y,3,243,.18,heading)
    } else if (burst) {
      // Only the leader fires the long burst in dense opening formations.
      const covering=e.slot && g.opening
      const offset=g.crossfire && target===g.player ? g.leadX : 0
      e.burst={x:target.x+offset,y:target.y,next:g.time+.16,left:g.elite && !covering ? 2 : 1}
      fan(g,e,e.x,e.y,1,255,0,aim,'burst')
    } else if (!locked && arc) {
      const centre=g.pressure>=.27
      fan(g,e,e.x,e.y,centre ? count : count-1,210,centre ? .21 : .27,aim,'arc')
    } else if (!locked && e.kind==='fort') fireFort(g,e,target,count)
    else if (!locked) fan(g,e,e.x,e.y,count,spread ? 210 : 245,spread ? .27 : .18,aim)
    const pursuit=!g.survival && g.mode!=='training' && g.time>4 && g.mission.id<=3
    const reengage=g.crossfire || pursuit || g.pressure>=.27 || (burst && (g.elite || g.mission.id>=3))
    e.cooldown = fighter ? (reengage && !e.volley ? 1.95 : 10) : 2.2
  }
  e.volley++
  if (e.bossType==='disc') e.pulseSide=e.volley%2 ? 1 : -1
}

const onGround = type => type==='tank' || type==='train' || type==='fort' || type==='mech'
const airborne = type => type==='plane' || type==='wing' || type==='disc' || type==='airship'

function approach(g,e) {
  const type = e.bossType
  const range = Math.min(320, g.width/2 - 180*fortressScale(g.width) - 8)
  if (onGround(type)) {
    e.y = g.distance-g.mission.duration*95-110
    if (type==='mech') {
      const stride=e.age*.78*(e.drive ?? 1)
      e.x=Math.min(178,range)*Math.sin(stride)
      e.y=Math.min(150,95*e.age-110)+15*Math.sin(stride*2)
      e.angle=.045*Math.cos(stride)
    }
    if (type==='train') e.x = Math.min(range,194)*Math.sin(e.age*.53*(e.drive ?? 1))
    if (type==='tank') e.x = Math.min(range,112)*Math.sin(e.age*.4*(e.drive ?? 1))
  } else if (type==='disc') {
    const orbit=e.age*.69
    e.x=range*.85*Math.sin(orbit)
    e.y=Math.min(-100+113*e.age,166+65*Math.sin(orbit*2))
    e.angle=.048*Math.cos(orbit)
    e.pulseSide??=-1
  } else if (type==='airship') {
    // Blend into a list towards the damaged engine without teleporting.
    const drift=e.list ? clamp((e.age-e.listAt)/1.7,0,1) : 0
    e.x=range*((.83-.52*drift)*Math.sin(e.age*.43)+(e.list || 0)*.52*drift)
    e.y=Math.min(-100+110*e.age,151+20*Math.sin(e.age*.76))
    e.angle=.036*Math.cos(e.age*.43)+(e.list || 0)*.09*drift
  } else if (type==='ship' || type==='carrier') {
    e.x = Math.min(range,48)*Math.sin(e.age*.58)
    e.y = Math.min(-100+115*e.age,165+32*Math.sin(e.age*.8))
  } else {
    const rate = type==='wing' ? .74 : .56
    e.x = range * Math.sin(e.age*rate)
    e.angle = range*.00023*Math.cos(e.age*rate)
    const dive = type==='wing' ? 100*Math.max(0,Math.sin(e.age*1.45))**3 : 0
    e.y = Math.min(-100+115*e.age,158+22*Math.sin(e.age)+dive)
  }
}

// The emplacement stays at D. Drive along its cleared apron or down the shipping lane.
// Use the same progress curve when predicting where an unguided bomb will land.
const groundDepth=Math.cos(Math.PI/6)

// Preserve the existing combat class, ballistics, hit area and drops.
export function unitModel(e) {
  if(e.role==='lamp' || e.role==='longGun')return e.role
  if(e.bankSide && e.role==='twinMG')return 'fieldMG'
  if (e.role==='diver' || e.role==='rangefinder' || e.role==='cutter' || e.role==='roofRocket' ||
      e.role==='minelayer' || e.role==='buoy' || e.role==='ambush') return e.role
  if (e.role==='interceptor' || e.role==='flanker') return 'raider'
  if (e.role==='twinMG') return 'twinMG'
  if (e.role==='heavy') return 'siege'
  if (e.role==='flame') return 'burner'
  if (e.role==='column') return e.slot ? 'raider' : 'leader'
  if (e.variant) return e.variant==='wingman' ? 'raider' : e.variant
  if (e.kind==='fighter' && e.cargo) return 'courier'
  if (e.kind==='fort' && e.armored) return 'director'
  return e.kind
}
function planDrive(e,base) {
  const side=Math.sign(e.x) || (base%2 ? 1 : -1)
  e.stopX=e.x
  if (e.kind==='boat') {
    e.driveX=-side*20
    e.driveY=56
  } else if (e.variant==='launcher') {
    e.driveX=-side*(base===3525 ? 36 : base===2056 ? 48 : 60)
    e.driveY=0
  } else {
    // Compact streets in the valley and the west edge of the second village.
    const narrow=base===950 || base===2250
    e.driveX=-side*(narrow ? 20 : 48)
    e.stopX+=side*(narrow ? 10 : base===3583 ? -8 : 0)
    e.driveY=0
  }
  e.angle=Math.atan2(e.driveX,e.driveY/groundDepth)
  e.driveLength=Math.hypot(e.driveX,e.driveY/groundDepth)
  e.driveAt=driveProgress(e,0)
}
function smoothDrive(t) {
  return t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t)
}
function driveProgress(e,age) {
  if(e.convoy) return convoyProgress(e,age)
  if (e.role==='cutter') return smoothDrive((age-.9)/3.2)
  if (e.kind==='boat') return clamp((age-.1)/8,0,1)
  if (e.variant==='launcher') return smoothDrive(age/1.65)-1
  return (smoothDrive(age/1.45)+smoothDrive((age-2.85)/1.4)-1)*.5
}
function drive(g,e,dt) {
  const progress=driveProgress(e,e.age)
  e.driveSpeed=dt>0 ? (progress-e.driveAt)*e.driveLength/dt : 0
  e.driveAt=progress
  e.x=e.stopX+e.driveX*progress
  e.y+=e.driveY*progress
  if (e.kind==='tank' || e.role==='cutter') {
    const target=g.interdiction?.gun===e ? g.interdiction : g.lock?.source===e ? g.lock :
      e.role==='cutter' ? e.burst || attackTarget(g,e) : e.role==='heavy' ? attackTarget(g,e) : g.player
    e.aimAngle=Math.atan2(target.x-e.x,target.y-e.y)
  }
}

function deployLauncher(g,e) {
  const roof=e.role==='roofRocket'
  e.deploy=clamp((e.age-(roof ? .96 : 1.65))/.55,0,1)
  if(roof) {
    const locked=g.lock?.source===e
    const target=locked ? g.lock : g.player
    if(locked || target.y>e.y+95) {
      const yaw=Math.atan2((target.x-e.x)*groundDepth,target.y-e.y)
      e.aimAngle=locked ? yaw : clamp(yaw,-1.2,1.2)
    }
  }
  if(e.deploy<1 || g.time<g.suppressedUntil) return
  if(e.volley && !(roof && g.elite && e.volley===1 && e.fired && g.time>=e.reloadAt)) return
  const delay=g.mode==='training' ? 1.32 : roof && g.mode==='ace' ? .74 : g.elite ? .83 : 1.06
  const cue=g.mission.encounters[g.nextEncounter]
  if (cue && cue[0]-g.time<delay+.05) return
  if (lockGuns(g,e,g.player)) {
    g.lock.delay=delay
    if(roof) {
      // A second round always reacquires the target with its own warning.
      e.fired=false
      e.reloadAt=g.time+delay+(g.mode==='ace' ? .85 : 1.16)
    }
    e.volley++
  }
}

function dive(g,e,dt) {
  const reach=Math.min(270,g.width*.27)
  e.centreX=reach*e.centre
  // The leader passes first. Wingmen cross behind with a slight vertical offset.
  const side=e.slot
  const t=clamp((e.age-1.2)/2.4,0,1)
  const phase=Math.PI*t
  e.x=e.centreX+side*reach*Math.cos(phase)
  e.y+=dt*(side ? 165+side*9 : 178)
  e.angle=Math.atan2(-side*reach*Math.PI/2.4*Math.sin(phase),165+side*9)
}

// Commit to one lane before ignition. The warning and live fire share the
// same direction and aperture; only the advancing flame front can hurt.
function flamePort(g,e) {
  if (g.time<g.suppressedUntil) {
    e.jet=null
    return
  }
  const extra=g.assault && g.elite ? (g.mode==='ace' ? 2 : 1) : 0
  const reach=338+g.pressure*36+extra*16
  const width=44+g.pressure*14+extra*3
  let jet=e.jet
  if (!jet) {
    if (e.volley || e.y<148 || e.y>548) return
    const dy=g.player.y-e.y
    if (dy<150 || dy>reach+205) return
    e.aimAngle=clamp(Math.atan2(g.player.x-e.x,dy-95),-1.03,1.03)
    const delay=g.mode==='training' ? 1.28 : extra===2 ? .72 : g.elite ? .78 : .97
    e.jet={dx:Math.sin(e.aimAngle),dy:Math.cos(e.aimAngle),reach,width,heat:0,active:false,start:g.time+delay,delay}
    emit(g,'sight',e,0)
    return
  }
  const t=g.time-jet.start
  if (t<0) {
    jet.heat=1+t/jet.delay
    return
  }
  if (!jet.active) {
    jet.active=true
    e.volley++
    emit(g,'jet',e,1)
  }
  const duration=g.mode==='training' ? 1.12 : g.elite ? 1.62+extra*.08 : 1.39
  if (t>=duration) {
    e.jet=null
    return
  }
  jet.heat=1-t/duration
  const front=Math.min(1,t/.27,(duration-t)/.22)
  jet.reach=reach*front
  jet.width=9+(width-9)*front
}

function insideJet(p,e) {
  const {dx,dy,reach,width}=e.jet
  const x=p.x-e.x, y=p.y-e.y
  const along=x*dx+y*dy
  return along>0 && along<=reach && Math.abs(x*dy-y*dx)<=9+(width-9)*along/reach
}

function flyColumn(g,e) {
  const side=Math.sign(e.centre)
  const t=e.age*.86
  const radius=Math.min(255,g.width*.22)
  const span=Math.min(118,g.width*.19)
  const phase=t+Math.abs(e.slot)*.24
  e.x=side*radius*Math.cos(t)+span*e.slot*(.76+.24*Math.cos(phase))
  e.y=-65+e.age*151-Math.abs(e.slot)*58
  e.angle=Math.atan2(-.86*(side*radius*Math.sin(t)+span*e.slot*.24*Math.sin(phase)),151)
}

function updateEnemy(g, e, dt) {
  e.age += dt
  e.flash = Math.max(0, e.flash - dt)
  if (e.kind === 'boss') {
    approach(g,e)
  } else if (e.broken) {
    e.x+=Math.sin(e.angle)*275*dt
    e.y+=194*dt
    return
  } else if (e.launched) {
    e.y += dt*e.speed
    e.angle = .45*e.launched*Math.sin(e.age*2)
    e.x += Math.sin(e.angle)*dt*e.speed
  } else if (e.D != null) {
    e.y = 400 + g.distance - e.D
    if(e.kind==='infantry')return moveInfantry(g,e,dt,fan)
    if(e.variant==='vacantMG')return
    if(e.roofBroken) return
    if(e.role==='lamp'){
      e.aimAngle=-Math.sign(e.x)*(1.28+.71*Math.sin(e.age*.93+e.D))
      return
    }
    if (e.driveLength) drive(g,e,dt)
    if (e.role==='flame') {
      if(e.roofBroken==null) flamePort(g,e)
      return
    }
    if (e.role==='rangefinder' || e.role==='ambush') return approachSpecial(g,e,dt)
    if (e.role==='buoy') return driftMine(g,e)
    if (e.variant==='launcher') return deployLauncher(g,e)
    if (e.kind==='fort') {
      const locked=g.lock?.source===e
      const target=g.interdiction?.gun===e ? g.interdiction : locked ? g.lock : e.burst || attackTarget(g,e)
      const side=muzzleSide(e,locked)
      const yaw=fortYaw(e,target,side)
      const turn=yaw-(e.aimAngle??yaw)
      e.aimAngle=(e.aimAngle??yaw)+clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-6*dt,6*dt)
    }
    if (e.variant==='submarine') {
      // Start the cycle on entry, warning 0.8 seconds before the hull sinks.
      const phase=Math.max(0,(400+g.distance-e.D)/95)%4.35
      e.diving=phase>=1.5 && phase<3
      e.dive=clamp(Math.min(phase-2.3,4.35-phase)/.7,0,1)
    }
  } else if (e.role==='diver' || e.role==='minelayer') {
    return approachSpecial(g,e,dt)
  } else if (e.variant==='rotor') {
    const hover=clamp(e.age-1.8,0,2.35)
    e.hovering=hover>0 && hover<2.35
    e.x=Math.min(510,g.width*.4)*e.centre+42*Math.sin(e.age*1.5)
    e.y=-65+(e.age-hover)*e.speed
    e.angle=.12*Math.cos(e.age*1.5)
  } else if (e.role==='interceptor') {
    // Peel across the convoy's route, then climb out past its opposite flank.
    const side=e.centre>0 ? 1 : -1
    const reach=Math.min(400,g.width*.36)
    const phase=Math.min(Math.PI,e.age*.59)
    e.x=side*reach*Math.cos(phase)
    e.y+=dt*e.speed
    e.angle=Math.atan2(-side*reach*.59*Math.sin(phase),e.speed)
  } else if (e.role==='column') {
    flyColumn(g,e)
  } else if (e.flight) {
    dive(g,e,dt)
  } else if (e.slot != null) {
    const spacing = Math.min(100, g.width / (e.wing * 2 + 1))
    const range = Math.min(510, g.width / 2 - 33 - spacing * e.wing)
    const t = e.age * e.speed / 870
    e.x = spacing * e.slot + range * (e.centre + e.sweep * t)
    e.y += dt * e.speed
    e.angle = Math.atan2(range * e.sweep, 870)
    if (e.path==='S') {
      const phase = (e.y+65)/142
      const amplitude = Math.min(300,g.width*.32)
      e.x = amplitude*Math.sin(phase+e.centre)
      e.angle = Math.atan2(amplitude*Math.cos(phase+e.centre),142)
    } else if (e.path==='C') {
      e.x *= 1+.36*Math.sin(t*7)
      e.angle = .28*e.slot*Math.cos(t*7)
    } else if (e.path==='L' || e.path==='R') {
      const bounce = Math.sin(t*4)
      e.x = spacing*e.slot+range*e.centre*(1-1.9*bounce)
      e.angle = Math.atan2(-7.6*range*e.centre*Math.cos(t*4),870)
    }
    if (e.path) e.x = clamp(e.x,32-g.width/2,g.width/2-32)
  }
  if (e.D!=null && g.time<g.suppressedUntil) {
    if (e.burst) e.burst=null
    return
  }
  if (e.kind==='fighter' && e.slot!=null && g.time<g.jammedUntil) {
    e.burst=null
    return
  }
  const burst=e.burst
  if (burst && g.time>=burst.next && e.roofBroken==null) {
    if (e.role==='twinMG') {
      if (Math.hypot(burst.x-e.x,burst.y-e.y)>95) fireFort(g,e,burst,1)
    } else if (e.y<g.player.y-120 && e.y<burst.y-120) {
      fan(g,e,e.x,e.y,1,255,0,Math.atan2(burst.x-e.x,burst.y-e.y),'burst')
    }
    burst.next+=e.role==='twinMG' ? .125 : .16
    if (!--burst.left) e.burst=null
  }
  e.cooldown -= dt*(e.kind==='boss' ? g.bossCadence : e.variant==='rotor' ? g.hoverCadence : g.cadence)
  if ((e.kind==='boss' && g.counter) || g.interdiction?.gun===e) return
  if (e.dive>0 || (e.kind==='tank' && e.driveSpeed>0)) return
  // Let batteries cover their rear without point-blank shots at a passing plane.
  const rear=e.D!=null && g.pressure>=.27 && e.y>g.player.y+185 && e.y<735
  if (e.kind !== 'depot' && e.cooldown <= 0 && e.y > 35 && (e.kind === 'boss' || rear || e.y < g.player.y - 95)) {
    // Avoid overlapping gun locks with a scripted warning.
    if (e.armored && e.volley%2===0 && !g.survival && g.mode!=='training' && !g.bossSpawned) {
      const cue=g.mission.encounters[g.nextEncounter]
      if (g.tactic || (cue && cue[0]-g.time<.8)) return
    }
    // Wingmen and supporting batteries yield to marked batteries and formation leaders in dense crossfire.
    if (!((e.role==='cutter' || e.role==='interceptor' || e.patrol) && !e.volley) && (e.slot || (e.D!=null && !e.armored)) && !g.survival && g.mode!=='training') {
      const linked=g.interdiction || g.tactic?.reply || g.tactic?.follow
      const reserve=g.crossfire && !linked ? (g.elite ? 4 : 2)+Math.floor(2*g.pressure) : 0
      // Reserve one formation slot for the first crossing. These planes
      // cannot circle back for another pass when the lane is full.
      const crossing=!e.volley && (e.role==='flanker' || e.role==='interceptor' && attackTarget(g,e).kind==='escort')
      const limit=(g.elite ? 14 : 12)+reserve-(linked ? 4 : 0)+(crossing ? 3 : 0)
      let incoming=0
      for (const shot of g.shots) {
        if (shot.enemy && ++incoming>=limit) {
          e.cooldown=.38
          return
        }
      }
    }
    attack(g, e)
  }
}

function damage(g, e, amount, hit, bomb=false) {
  if (e.hp <= 0) return
  e.hp = Math.max(0, e.hp - amount)
  e.flash = 0.075
  if(e.roofBroken===false && e.hp<=e.maxHp*.5) {
    e.roofBroken=true
    if(e.role==='roofRocket' && !e.fired && !g.silenced){
      g.silenced=true
      announce(g,'发射阵地瘫痪 · 首领支援减慢')
    }
    e.burst=e.jet=null
    if(g.lock?.source===e) g.lock=null
    g.events.push({type:'roof',source:e.id,kind:e.kind,x:e.x,y:e.y,size:30,ground:true,wreck:'gunhouse'})
  }
  if (e.kind === 'boss' && e.hp <= e.maxHp / 2) e.phase = 2
  if (e.kind==='boss' && g.mission.id===22 && e.hp<=e.maxHp*.24) e.phase=3
  if (e.hp > 0) return
  if(e.kind==='infantry' && e.gun.runner===e.id){
    const relief=g.enemies.find(u=>u.hp>0 && u.gun===e.gun)
    e.gun.runner=relief?.id
  }
  if(e.role==='longGun'){
    g.silenced=true
    announce(g,'远程重炮摧毁 · 首领支援减慢')
  }
  if(e.convoy) stopConvoy(g,e)
  if (e.variant==='leader') {
    for (const wing of g.enemies) {
      if (wing.flight!==e.flight || !wing.hp || wing.variant!=='wingman') continue
      wing.broken=true
      wing.burst=null
      wing.angle=(wing.launched || Math.sign(wing.x-wing.centreX) || wing.slot)*1.08
    }
  }
  if (e.cargo && e.y>=0 && e.y<680) {
    g.pickups.push({id:g.nextId++,kind:'power',weapon:e.cargo,x:e.x,y:e.y})
  }
  g.kills++
  if(g.assault) {
    valorForKill(g,e)
    if(g.aircraft.code==='F-01' && g.chain===3 && !g.player.power) {
      g.player.weapon='w'
      g.player.power=4
      g.player.auxiliary=0
      emit(g,'power',g.player,36)
    }
  }
  const points=specs[e.scoreAs || e.kind].score
  g.score += points
  // A close blast, a heavy hit or a loaded wing root can break up a
  // light airframe. Glancing blasts and larger airframes keep their inertia.
  const dx=hit.x-e.x
  const breakup=e.kind==='fighter' && (bomb ? Math.hypot(dx,hit.y-e.y)<74 :
    amount>=3 || (Math.abs(e.angle)>.32 && Math.abs(dx)>8 && Math.abs(dx)<17))
  const falling=e.kind==='bomber' || (e.kind==='fighter' && !breakup)
  if (falling) {
    // Keep one mesh and its last flight vector. A wreck no longer collides.
    e.fall=0
    e.spin=Math.sign(Math.abs(dx)>4 ? dx : e.angle || e.x) || 1
    e.drift=Math.sin(e.angle || 0)*(e.speed || 150)
    g.falling.push(e)
  }
  const {objective} = g.mission
  if (objective==='score') g.progress=g.score
  if (objective==='strike' && e.D!=null && e.role!=='buoy' && e.kind!=='infantry') {
    g.progress++
    if (e.armored) {
      g.breaches++
      if (g.mode!=='training') {
        g.suppressedUntil=Math.max(g.suppressedUntil,g.time+2)
        announce(g,g.mission.naval ? '破甲 · 舰炮停火 2 秒' : '破甲 · 地面停火 2 秒')
      }
    }
  }
  if (objective==='intercept' && (e.kind==='fighter' || e.kind==='bomber')) g.progress++
  const scale = e.kind === 'boss' ? fortressScale(g.width) : 1
  g.events.push({ type: 'explode', points, x: e.x, y: e.y, size: specs[e.kind].rx * 1.22 * scale, scale, kind: e.kind,
    falling,source:falling||breakup||e.kind==='infantry'?e.id:undefined,heading:e.kind==='infantry'?e.angle:undefined,
    wreck:e.roofBroken ? 'gunhouse' : e.role==='flame' ? 'fort' : undefined, bossType:e.bossType, ground: e.D != null && e.kind!=='boat' })
  if (e.role==='convoy') {
    const event=g.events[g.events.length-1]
    event.car=e.variant
    event.source=e.id
  }
  if (e.kind === 'boss') {
    if (g.survival) {
      g.bossSpawned=false
      g.survival.defeated=true
      g.survival.until=g.time+2.6
      g.pickups.push({id:g.nextId++,kind:'repair',x:e.x,y:e.y})
      return
    }
    g.status = 'won'
    emit(g, 'win', e, 180)
  }
}

function hurt(g,shot) {
  const p = g.player
  if (p.invuln > 0) return
  p.invuln = g.difficulty.recovery
  if(shot?.bossRound)p.invuln*=g.mode==='ace'?.68:g.elite?.75:.63
  p.hp=Math.max(0,p.hp-(shot?.damage||1))
  g.hits++
  if(g.assault) {
    g.chain=0
    if(g.bossSpawned) g.cleanBoss=false
  }
  g.events.push({type:'hurt',x:p.x,y:p.y,size:36,weapon:shot?.weapon,pattern:shot?.pattern,heading:shot?.heading})
  if (!p.hp) {
    g.status = 'lost'
    emit(g, 'lose', p, 90)
  }
}

export function touches(g, e, pos, margin) {
  const {rx,ry} = specs[e.kind]
  if (e.kind === 'boss') {
    // Keep hits on the wings, fuselage and horizontal stabilizer as the plane banks.
    const scale = fortressScale(g.width)
    const dx = (pos.x-e.x)/scale
    const dy = (pos.y-e.y)/scale + dx*e.angle*.22
    const r = margin/scale
    if (e.bossType==='disc') return (dx/(161+r))**2+(dy/(75+r))**2<=1
    if (e.bossType==='airship') return (dx/(173+r))**2+(dy/(52+r))**2<=1 ||
      Math.abs(Math.abs(dx)-122)<=22+r && Math.abs(dy-6)<=33+r
    if (e.bossType==='mech') return Math.abs(dx)<=142+r && Math.abs(dy)<=68+r
    if (e.bossType && e.bossType!=='plane') {
      const halfHeight = e.bossType==='wing' ? 34 : 46
      return Math.abs(dx)<=rx+r && Math.abs(dy)<=halfHeight+r &&
        Math.abs(dx)+1.3*Math.abs(dy)<=rx+halfHeight*.67+2*r
    }
    return (dx/(rx+r))**2 + (dy/(ry+r))**2 <= 1 ||
      (dx/(19+r))**2 + ((dy+7)/(86+r))**2 <= 1 ||
      (dx/(66+r))**2 + ((dy+83)/(16+r))**2 <= 1
  }
  return ((pos.x - e.x) / (rx + margin)) ** 2 + ((pos.y - e.y) / (ry + margin)) ** 2 <= 1
}

export function inBlastZone(g,e) {
  const point={x:g.player.x,y:bombTarget(g.player.y)}
  if (e.kind==='boss') {
    const future={...e,age:e.age+bombDelay}
    approach({width:g.width,mission:g.mission,distance:Math.min(g.distance+95*bombDelay,g.mission.duration*95+260)},future)
    return touches(g,future,point,bombRadius)
  }
  if (e.D!=null) {
    const travel=onGround(g.mission.bossType) ? Math.min(95*bombDelay,g.mission.duration*95+260-g.distance) : 95*bombDelay
    point.y-=travel
    if (e.driveLength) {
      const delta=driveProgress(e,e.age+bombDelay)-e.driveAt
      point.x-=delta*e.driveX
      point.y-=delta*e.driveY
    }
  }
  return touches(g,e,point,bombRadius)
}

function resolveBombs(g, dt) {
  for (const bomb of g.bombs) {
    bomb.y += bomb.vy * Math.min(dt, bomb.life)
    bomb.life -= dt
    if (bomb.life > 0) continue
    emit(g, 'blast', bomb, bombRadius)
    g.shots = g.shots.filter(s => !s.enemy)
    let precise=false
    for (const e of g.enemies) {
      if (e.hp>0 && touches(g, e, bomb, bombRadius)) {
        // Chain drops still clear every round. Spacing them out restores the full strike.
        let amount=48
        if (e.kind==='boss' && !g.survival && g.mode!=='training') {
          amount=g.time<e.nextStrike ? 6 : airborne(e.bossType) ? 16 : 20
          e.nextStrike=g.time+2
        }
        if(g.assault && (e.D!=null || e.mounts) && touches(g,e,bomb,0)) {
          if(!precise) {
            g.precision++
            g.valor+=150
            precise=true
          }
          if(g.aircraft.code==='N-07') amount=Math.round(amount*1.55)
        }
        // Only a direct strike on the marked weapon disables it. The wide
        // blast still hits the hull once and clears incoming rounds.
        if (e.mounts) breakMount(g,e,bomb,amount,true)
        damage(g,e,amount,bomb,true)
        // Surviving guns mark the bombing run. Hold the next regular volley
        // until the warning and both staggered shots have cleared.
        if (e.mounts && e.hp>0 && e.y>35 && !g.survival && g.mode!=='training' && lockGuns(g,e,g.player)) {
          e.cooldown=Math.max(e.cooldown,1.35*g.bossCadence)
        }
      }
      if (g.status!=='playing') break
    }
  }
  g.bombs = g.bombs.filter(b => b.life > 0)
}

function breakMount(g,e,shot,amount,direct=false) {
  const k=fortressScale(g.width)
  const dx=(shot.x-e.x)/k
  const mount=e.mounts[dx<0 ? 0 : 1]
  if (mount.hp<=0 || Math.abs(dx-mount.offset)>37) return
  const y=e.y+(airborne(e.bossType) || e.bossType==='mech' ? 6-e.angle*mount.offset : -19)*k
  if (direct && Math.hypot(dx-mount.offset,(shot.y-y)/k)>37) return
  mount.hp=Math.max(0,mount.hp-amount)
  if (!mount.hp) {
    if (e.bossType==='airship' && !e.list) {
      e.list=Math.sign(mount.offset)
      e.listAt=e.age
    }
    g.disabled++
    g.score+=450
    if (g.mission.objective==='score') g.progress=g.score
    g.events.push({type:'chain',points:450,x:e.x+mount.offset*k,y,size:46*k,kind:'mount'})
  }
}

const rocketDamage=4

function steerRocket(g,shot,dt) {
  let best=Infinity, target, fallback
  for (const e of g.enemies) {
    const ahead=shot.y-e.y
    if (e.armored || submerged(e) || e.hp<=0 || e.y<0 || ahead<10 || Math.abs(e.x-shot.x)>ahead*.84+28) continue
    if (e.rocketAt===g.time) {
      fallback=e
      continue
    }
    const distance=ahead+Math.abs(e.x-shot.x)*1.5
    if (distance<best) {
      best=distance
      target=e
    }
  }
  target??=fallback
  if (!target) return
  const vx=clamp((target.x-shot.x)*575/(shot.y-target.y),-370,370)
  // Leave steep shots to both rockets. Only split off a likely one-hit kill.
  if (target.hp<=rocketDamage && Math.abs(vx)<330) target.rocketAt=g.time
  shot.vx+=(vx-shot.vx)*(1-Math.exp(-13*dt))
}

function impact(g,e,shot,amount) {
  g.events.push({type:'hit',x:shot.x,y:shot.y,size:amount*8+4,kind:e.kind,weapon:shot.weapon})
  if (e.mounts) breakMount(g,e,shot,amount)
  if (e.pods) {
    const dx=shot.x-e.x
    const pod=e.pods[dx<0 ? 0 : 1]
    if (pod.hp && Math.abs(dx-pod.offset)<=15) {
      pod.hp=Math.max(0,pod.hp-amount)
      if (!pod.hp) g.events.push({type:'chain',x:e.x+pod.offset,y:e.y,size:24,kind:'pod'})
    }
  }
  damage(g,e,amount,shot)
}

function resolveShot(g, shot, dt) {
  if (shot.weapon==='r') steerRocket(g,shot,dt)
  if (shot.weapon==='tail') {
    if (shot.target.hp<=0) shot.target=tailTarget(g,shot)
    if (!shot.target) return false
    const angle=Math.atan2(shot.target.x-shot.x,shot.target.y-shot.y)
    shot.vx=960*Math.sin(angle)
    shot.vy=960*Math.cos(angle)
  }
  const prevX=shot.x, prevY=shot.y
  if (shot.turn && shot.age<shot.turnTime) {
    // Integrate the circular segment exactly, even if the turn ends mid-tick.
    const turnDt=Math.min(dt,shot.turnTime-shot.age)
    const angle=shot.turn*turnDt
    const c=Math.cos(angle), s=Math.sin(angle)
    const vx=shot.vx*c+shot.vy*s, vy=shot.vy*c-shot.vx*s
    shot.x+=(shot.vy-vy)/shot.turn+vx*(dt-turnDt)
    shot.y+=(vx-shot.vx)/shot.turn+vy*(dt-turnDt)
    shot.vx=vx
    shot.vy=vy
    shot.heading=Math.atan2(vx,vy)
  } else {
    shot.x += shot.vx * dt
    shot.y += shot.vy * dt
  }
  if (shot.y < -35 || shot.y > 830 || Math.abs(shot.x) > g.width / 2 + 30) return false
  if (shot.enemy) {
    shot.age=(shot.age || 0)+dt
    if(shot.fuse) {
      if(shot.age+1e-8<shot.fuse) return true
      const {aimX:x,aimY:y,radius:size}=shot
      g.events.push({type:'airburst',weapon:'flak',x,y,size})
      if(Math.hypot(g.player.x-x,g.player.y-y)<=size)hurt(g,shot)
      return false
    }
    if (shot.pattern==='missile') {
      // Only missiles scan for counterfire. A hit detonates the warhead in flight.
      for (const round of g.shots) {
        if (round.enemy || round.weapon==='tail' || Math.abs(round.x-shot.x)>20) continue
        if ((round.x-shot.x)**2+(round.y-shot.y)**2>20**2) continue
        g.score+=100
        if (g.mission.objective==='score') g.progress=g.score
        g.events.push({type:'chain',x:shot.x,y:shot.y,size:25,points:100,kind:'missile'})
        return false
      }
    }
    // Closest approach in relative space catches fast passes between ticks.
    const p=g.player
    const dx=shot.x-p.x, dy=shot.y-p.y
    const vx=shot.x-prevX-(p.x-p.lastX), vy=shot.y-prevY-(p.y-p.lastY)
    const t=clamp((dx*vx+dy*vy)/(vx*vx+vy*vy || 1),0,1)
    const near2=(dx-vx*t)**2+(dy-vy*t)**2
    if (near2<=14**2) {
      hurt(g,shot)
      return false
    }
    if(g.assault && !shot.grazed && p.invuln<=0 && near2<=31**2 && dx*vx+dy*vy>0) {
      shot.grazed=true
      g.graze++
      g.valor+=30
      if(g.aircraft.code==='S-12') g.rapidUntil=g.time+1.6
    }
    const ally=g.escorts[0]
    if (!ally || ally.flash>0 || Math.hypot(shot.x-ally.x,shot.y-ally.y)>23) return true
    ally.flash=.45
    if (--ally.hp===0) {
      emit(g,'explode',ally,36)
      g.escorts.shift()
    } else emit(g,'hit',ally,16)
    return false
  }
  for (const e of g.enemies) {
    if (submerged(e)) continue
    if (shot.weapon==='tail' && e!==shot.target) continue
    if (e.hp <= 0 || e.y < 0 || !touches(g, e, shot, 3)) continue
    if (shot.pierced===e) continue
    if(e.armored && shot.weapon!=='c' && shot.weapon!=='heavy'){
      g.events.push({type:'hit',pattern:'ricochet',kind:e.kind,x:shot.x,y:shot.y,size:6,weapon:shot.weapon})
      damage(g,e,1/64,shot)
      e.flash=.022
      return false
    }
    const amount = shot.weapon==='tail' ? (shot.damage || g.support.damage) :
      shot.weapon==='r' ? rocketDamage : shot.weapon==='c' ? 3 : shot.weapon==='heavy' ? 2 : 1
    impact(g,e,shot,amount)
    if (shot.weapon==='c' && !shot.pierced && e.kind!=='boss') {
      shot.pierced=e
      continue
    }
    return false
  }
  return true
}

function descend(g,dt) {
  for (let i=g.falling.length-1;i>=0;i--) {
    const e=g.falling[i]
    e.fall+=dt
    e.x+=(e.drift+e.spin*48*e.fall)*dt
    e.y+=(124+190*e.fall)*dt
    if (e.fall<.76) continue
    if (e.y<850) g.events.push({type:'crash',source:e.id,kind:e.kind,x:e.x,y:e.y,size:e.kind==='bomber'?44:27})
    g.falling.splice(i,1)
  }
}

function tick(g, dt, input) {
  g.time += dt
  if(g.assault && g.chain && g.time>g.chainUntil) g.chain=0
  g.distance = 95 * g.time
  if (onGround(g.mission.bossType)) g.distance=Math.min(g.distance,g.mission.duration*95+260)
  if (g.falling.length) descend(g,dt)
  const previous=g.progress
  deploy(g)
  escortFlight(g,dt)
  playerAction(g, dt, input)
  // Leave short regrouping windows at the start of each new sector.
  const sector=g.time/g.mission.duration*g.mission.sectors.length
  g.opening=g.elite && g.mission.chapter>=4 && sector<1
  const push=!g.opening && sector%1>.28
  const assault=!g.survival && !g.mission.side && g.mode!=='training'
  const warmup=g.mission.id===1 ? 2 : g.mission.id<=3 ? 1 : 0
  const surge=push || (g.opening && sector>.58)
  g.crossfire=assault && surge && sector>=warmup && !g.bossSpawned
  const predict=g.elite || g.mission.id>4 || (g.mission.id===4 && sector>=1.5)
  if (assault && (g.crossfire || g.bossSpawned) && predict) {
    const lead=g.elite ? .22 : g.mission.chapter<2 ? .07 : .12
    const ahead=clamp((g.player.x-g.player.lastX)*lead/Math.max(dt,.001),-105,105)
    g.leadX=(g.leadX || 0)+(ahead-(g.leadX || 0))*Math.min(1,dt*9)
  } else g.leadX=0
  const earlyPush=push && g.mission.id<=10 && g.pressure>0
  g.cadence=g.difficulty.cadence*(1+(push ? .56 : .22)*g.pressure+(earlyPush ? .15 : 0))
  // Rotor pods need their original wind-up so either side can be disabled first.
  g.hoverCadence=g.cadence
  const confined=clamp((680-g.width)/300,0,1)
  g.bossCadence=g.difficulty.cadence*(1+(.16-.32*confined)*g.pressure)*(g.sabotage==='radio' ? .77 : 1)
  if (!g.survival && g.mode!=='training') {
    // Preserve the opening and regrouping windows. Lock warnings and
    // travelling bullets run on the unscaled clock.
    if (push) g.cadence*=g.elite ? 1.1 : 1.05
    if(assault){
      const ramp=Math.min(1,(g.mission.id-1)/9)
      // Leave room for the crossing train's first pair of salvos.
      if(g.elite || g.mission.bossType!=='train' || g.time>40)g.cadence*=g.mode==='ace'?1.13+.11*ramp:g.elite?1.09+.06*ramp:1.06+.04*ramp
      g.bossCadence*=g.mode==='ace'?1.17:g.elite?1.12:1.11
    }
    g.bossCadence*=g.elite ? 1.16 : 1.13
  }
  for (const e of g.enemies) updateEnemy(g, e, dt)
  resolveBombs(g, dt)
  if (g.support && g.status==='playing') fireSupport(g,dt)
  g.shots = g.shots.filter(s => g.status === 'playing' && resolveShot(g, s, dt))
  if (g.status === 'playing') {
    for (const e of g.enemies) {
      // Resolve the weapon after this tick's hits. A last-moment roof strike
      // interrupts the pending burst or ignition before it can hurt anyone.
      if(e.roofBroken===false) {
        if(e.role==='flame') flamePort(g,e)
        const burst=e.burst
        if(burst && g.time>=g.suppressedUntil && g.time>=burst.next) {
          if(Math.hypot(burst.x-e.x,burst.y-e.y)>95) fireFort(g,e,burst,1)
          burst.next+=g.mode==='ace' ? .105 : g.elite ? .115 : g.mode==='training' ? .16 : .125
          if(!--burst.left) e.burst=null
        }
      }
      if (e.jet?.active && e.hp>0 && g.time>=g.suppressedUntil && insideJet(g.player,e)) hurt(g,{weapon:'flame',heading:e.aimAngle})
      if (e.hp > 0 && e.D == null && (e.kind!=='boss' || airborne(e.bossType)) && touches(g, e, g.player, 0)) hurt(g)
    }
  }
  updateTactics(g,spawn,hurt,fireSweep)
  if(g.interdiction) resolveInterdiction(g,fan,spawn,hurt,fireFort)
  fireLockedGuns(g)
  if(assault && g.bossSpawned){
    for(const e of g.enemies)if(e.kind==='boss')battery(g,e,fan,fortressScale(g.width))
  }
  if(g.counter) fireCounter(g,fan,spawn)
  g.enemies = g.enemies.filter(e => e.hp > 0 && e.y < 895)
  g.pickups = g.pickups.filter(item => {
    item.x = clamp(item.x, 38 - g.width / 2, g.width / 2 - 38)
    item.y += 123 * dt
    if (g.status === 'playing' && Math.hypot(g.player.x - item.x, g.player.y - item.y) < 67) {
      if (item.kind==='power') {
        g.player.weapon=item.weapon
        g.player.power=g.aircraft.endurance ? 14 : 10
        g.player.auxiliary=0
        emit(g,'power',item,45)
        return false
      }
      if (item.kind === 'repair') {
        const limited=g.elite || (g.mode==='standard' && g.mission.id>=4)
        g.player.hp=Math.min(g.player.maxHp,g.player.hp+(limited ? 1 : 2))
      }
      else g.player.bombs = Math.min(g.aircraft.bombs, g.player.bombs + 1)
      if (g.mission.objective==='salvage') {
        g.progress++
        if (g.progress===g.mission.quota && g.mode!=='training' && !g.bossSpawned) {
          g.reserveBomb=true
          announce(g,'补给就绪 · 首领战返还一次投弹')
        }
      }
      emit(g, 'pickup', item, 38)
      return false
    }
    return item.y < 850
  })
  // Each milestone only jams ordinary fighters. Existing tracers and
  // scripted warnings continue on their original trajectories.
  const interval=g.mission.jamInterval
  if (interval && !g.bossSpawned && !g.survival && g.mode!=='training' &&
      g.progress!==previous && Math.floor(g.progress/interval)>Math.floor(previous/interval)) {
    g.jammedUntil=g.time+2
    announce(g,'压制编队 · 战斗机停火 2 秒')
  }
}

// One clock for scenery, hit testing, movement and effects. Ignore isolated
// late presents when estimating cadence, but follow sustained rate changes.
export function flightDelta(g,dt) {
  if (dt<=0) return 0
  const exact=Math.abs(dt-1/60)<1e-8
  if(exact) dt=1/60
  const period=g.period||1/60
  g.period=period+.12*(Math.min(dt,period*1.45)-period)
  const due=dt+g.pendingTime
  const beat=Math.abs(period-1/60)<.0004 ? 1/60 : period
  // A few tenths of a millisecond of vsync noise must not cause an
  // extra physics step every other frame. Repay stalls over several frames.
  const budget=!exact && Math.abs(due-beat)<.00065 ? beat : Math.min(due,beat*1.12)
  const advance=Math.max(dt*.1,budget,due-.212)
  g.pendingTime=due-advance
  return advance
}

export function step(g, dt, input = {}) {
  g.events.length = 0
  const count = Math.ceil(dt * 60)
  for (let i = 0; i < count && g.status === 'playing'; i++) {
    tick(g, dt / count, input)
    if (input.bomb) input = { ...input, bomb: false }
  }
}

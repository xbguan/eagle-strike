// Each decision replaces one existing airborne warning, preserving the
// approach clock. The boss reads its battery orders from left to right.
const plans=[
  [41,'截断领航','翼下俯冲','信标','wing cross'],
  [21,'林道伏击','履带追射','测距仪','track right'],
  [32,'封锁机场','双尾剪击','机场增援','escort scissor'],
  [15,'夺取闸门','水闸轮射','西塔','left right wake'],
  [17,'封锁窑区','熔炉合围','供弹车','rake cross track'],
  [15,'突袭矿区','铁轨齐射','车头炮','track rails'],
  [29,'掩护信标','浓雾伏击','测距机','cross left'],
  [49,'拦截舰载机','甲板布雷','舰载增援','escort mines wake'],
  [14,'掩护返航','探照追击','探照灯','rake track'],
  [33,'截听孤礁','电波回扫','无线电','escort ripple'],
  [56,'穿越风眼','雷云俯冲','气象机','wing scissor wake'],
  [48,'切断运输','重炮封道','西侧重炮','left rails track'],
  [13,'冰湖伏击','碎冰楔阵','舰艏炮','cross mines'],
  [36,'突袭索道','雪线交叉','观测站','rake scissor'],
  [49,'切断电网','弧光专列','变电站','ripple rails right'],
  [34,'保卫水道','浮堡追兵','侧翼护航','escort rake right'],
  [57,'突袭钟楼','街巷巢火','西楼炮组','left ripple track'],
  [37,'干扰节点','环轨脉冲','侦察链','ripple scissor wake'],
  [41,'突入船台','舷炮封港','东舷重炮','right cross rails'],
  [39,'追击飞艇','航道截杀','护航队','escort missiles wing'],
  [25,'拦截调度','破晓追猎','导弹车','missiles rails rake'],
  [59,'护卫归航','终局重击','核心冷却','ripple missiles scissor']
]

export function assaultOrders(id) {
  const [orderAt,operation,gambit,target,sequence]=plans[id-1]
  return {orderAt,operation,gambit,target,sequence:sequence.split(' '),
    intel:'击落金标敌机削弱首击，或击落绿标机取补给'}
}

export function enableAssault(g) {
  if(g.survival || g.mission.side || g.practice || g.assault) return
  Object.assign(g,{assault:true,disrupted:false,chain:0,bestChain:0,graze:0,
    precision:0,valor:0,battleReport:'',orderResult:'',counter:null,chainUntil:0,cleanBoss:true})
}

// Only called on a fresh game. Skip route drops, escorts and outstanding
// formation cues without simulating an approach or counting a victory.
export function skipToBoss(g) {
  g.practice=true
  g.time=g.mission.duration
  g.distance=g.time*95
  g.nextTarget=g.mission.targets.length
  g.nextEncounter=g.mission.encounters.length
  g.nextWave=g.waves.length
  g.nextEscort=3
  g.nextDrop=Infinity
  return g
}

export function interceptOrders(g,t) {
  g.disrupted=t.source.hp<=0
  g.orderResult=g.disrupted?'intercept':'supply'
  if(g.disrupted) {
    g.battleReport=g.mission.operation+'成功 · 首领首击受阻'
  } else {
    const {x,y}=t.supply
    g.pickups.push({id:g.nextId++,kind:'power',weapon:g.mission.cargo[0],x,y})
    g.pickups.push({id:g.nextId++,kind:'bomb',x,y:y-64})
    g.battleReport='补给机击落 · 武器与炸弹已空投'
  }
  g.valor+=300
}

// Never track after a tell or substitute a destroyed gun.
const paired=['wing','cross','scissor','rails','mines','missiles','escort']
const leftPort=[-1], rightPort=[1], bothPorts=[-1,1], corePort=[0]
function ports(order) {
  if(order==='left') return leftPort
  if(order==='right') return rightPort
  return paired.includes(order) ? bothPorts : corePort
}

// A destroyed gun cannot recover. Distance is checked separately at release.
function nextOrder(sequence,boss,index) {
  while(index<sequence.length) {
    for(const side of ports(sequence[index])) {
      if(!side || boss.mounts[side<0 ? 0 : 1].hp>0) return index
    }
    index++
  }
  return index
}

export function beginCounter(g,boss,scale) {
  const m=g.mission
  const intercepted=g.disrupted && boss.raids===0
  const beat=(boss.phase>=2 ? .46 : .59)-(g.mode==='ace' ? .05 : 0)
  const index=nextOrder(m.sequence,boss,intercepted ? 1 : 0)
  if(index===m.sequence.length) {
    if(!intercepted) return false
    // Still honour the first interruption if its remaining guns are gone.
    boss.raids++
    boss.cooldown=beat*g.bossCadence
    return true
  }
  const delay=(g.mode==='ace' ? .93 : g.mode==='training' ? 1.55 : 1.13)+
    (g.aircraft.code==='D-09' ? .33 : 0)+(intercepted ? beat : 0)
  const strike={boss,x:g.player.x,y:g.player.y,span:boss.mounts[1].offset*scale,
    rise:39*scale,start:g.time,delay,index,beat,direction:boss.raids%2 ? 1 : -1}
  boss.raids++
  strike.next=g.time+delay
  g.counter=strike
  g.events.push({type:'sight',x:boss.x,y:boss.y,size:0})
  boss.cooldown=delay*g.bossCadence
  return true
}

export function activePorts(g) {
  const {boss,index,span,rise}=g.counter
  return ports(g.mission.sequence[index]).filter(side=>{
    if(side && boss.mounts[side<0 ? 0 : 1].hp<=0) return false
    return (boss.x+side*span-g.player.x)**2+(boss.y+rise-g.player.y)**2>=145**2
  })
}

export function counterAim(g,side) {
  const c=g.counter
  const order=g.mission.sequence[c.index]
  switch(order) {
    case 'wing': return c.x+94*side
    case 'cross': return c.x-138*side
    case 'scissor': return c.x-77*side
    case 'rails': return c.x+60*side
    case 'rake': return c.x+c.direction*112
    default: return c.x
  }
}

export function fireCounter(g,fan,spawn) {
  const c=g.counter
  const e=c.boss
  if(e.hp<=0 || g.status!=='playing') {
    g.counter=null
    return
  }
  // A lost port cancels its beat, never redirect its shot on the same tick.
  const index=nextOrder(g.mission.sequence,e,c.index)
  if(index!==c.index) {
    if(index===g.mission.sequence.length) {
      g.counter=null
      e.cooldown=c.beat*g.bossCadence
      return
    }
    c.index=index
    c.next=Math.max(c.next,g.time+c.beat)
    c.delay=c.next-g.time
    return
  }
  if(g.time<c.next) return
  const order=g.mission.sequence[c.index]
  for(const side of activePorts(g)) {
    const x=e.x+c.span*side,y=e.y+c.rise
    const aim=Math.atan2(counterAim(g,side)-x,c.y-y)
    const fire=(count,speed,spread,angle,pattern)=>fan(g,e,x,y,count,speed,spread,angle,pattern)
    switch(order) {
      case 'wing': fire(3,223,.22,aim); break
      case 'cross': fire(3,185,.26,aim,'arc'); break
      case 'scissor': fire(2,side===c.direction ? 269 : 198,.21,aim); break
      case 'rails': fire(2,226,.14,aim); break
      case 'mines': fire(4,117,.31,aim,'arc'); break
      case 'missiles': fire(1,288,0,aim,'missile'); break
      case 'escort': {
        const fighter=spawn(g,'fighter',x,y,{launched:side,speed:163,cooldown:1.28})
        fighter.flight=-e.id
        fighter.variant=side<0 ? 'leader' : 'wingman'
        break
      }
      case 'right':
      case 'left': fire(5,231,.17,aim,'arc'); break
      case 'wake': fire(6,152,.26,aim); break
      case 'track': fire(3,273,.17,aim); break
      case 'rake': fire(5,211,.18,aim); break
      case 'ripple': fire(7,181,.28,aim,'arc'); break
    }
  }
  c.index=nextOrder(g.mission.sequence,e,c.index+1)
  if(c.index===g.mission.sequence.length) {
    // Recover from the last real beat, not the nominal length of the script.
    g.counter=null
    e.cooldown=(g.elite ? c.beat : .65)*g.bossCadence
  } else {
    // Ace officers relay a fresh position only between beats. The new
    // marker stays fixed for the entire warning, even if the pilot turns.
    if(g.mode==='ace'){
      c.x=g.player.x
      c.y=g.player.y
    }
    c.delay=c.beat
    c.next=g.time+c.beat
  }
}

export function valorForKill(g,e) {
  g.chain++
  g.chainUntil=g.time+1.9
  g.bestChain=Math.max(g.chain,g.bestChain)
  if(g.chain>1) g.valor+=10*Math.min(6,g.chain-1)
  if((e.x-g.player.x)**2+(e.y-g.player.y)**2<175**2) g.valor+=50
  if(e.kind==='boss') {
    if(g.cleanBoss) g.valor+=500
    if(!g.spent) g.valor+=350
  }
}

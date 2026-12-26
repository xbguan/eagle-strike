// Base values are displayed in the hangar and used by the combat simulation.
export const fleet = [
  {name:'隼式', code:'F-01', role:'全能战斗机', specialty:'三连击激活翼炮', gun:10, armor:6, speed:100, bombs:3, paint:'#c35540'},
  {name:'雨燕', code:'S-12', role:'轻型截击机', specialty:'擦弹后短时速射', gun:12, armor:4, speed:126, bombs:2, paint:'#f8b346'},
  {name:'海鸥', code:'N-07', role:'舰载轰炸机', specialty:'精准轰炸威力增强', gun:9, armor:6, speed:94, bombs:5, paint:'#76b7dc'},
  {name:'岩鹞', code:'A-23', role:'重炮攻击机', specialty:'重炮贯穿装甲', gun:8, armor:6, speed:85, bombs:3, paint:'#ce9763', heavy:true},
  {name:'灰雁', code:'B-16', role:'双发重装机', specialty:'内置自动尾炮', gun:9, armor:8, speed:80, bombs:4, paint:'#cdd7df'},
  {name:'夜枭', code:'D-09', role:'夜间战斗机', specialty:'提前截获攻击信号', gun:11, armor:5, speed:112, bombs:3, paint:'#a0abb9', endurance:true}
]
export const modules = [
  {key:'gun', label:'主炮射速', unit:'轮/秒', step:1},
  {key:'armor', label:'机身装甲', unit:'点', step:1},
  {key:'speed', label:'引擎推力', unit:'%', step:10},
  {key:'bombs', label:'挂载炸弹', unit:'枚', step:1}
]
export const prices=[80,150,240]

export const paints=['原厂','林地','深海']
export const supports=[
  {id:'wing',name:'双僚机',note:'左右伴飞，扩大正面火力',stat:['0.32 秒','0.26 秒','0.20 秒']},
  {id:'tail',name:'尾炮',note:'自动追击机尾方向的敌机',stat:['0.26 秒','0.21 秒','0.18 秒']},
  {id:'laser',name:'脉冲激光',note:'向前贯穿射线上的目标',stat:['1.50 秒','1.25 秒','1.00 秒']},
  {id:'flame',name:'喷火器',note:'近距离扇形持续灼烧',stat:['0.16 秒','0.13 秒','0.10 秒']}
]
export const supportPrices=[0,120,220]

const valid=n=>Number.isSafeInteger(n) && n>=0
export function readHangar(data,stars=0) {
  return {
    active:valid(data?.active) && fleet[data.active] ? data.active : 0,
    parts:valid(data?.parts) ? data.parts : 160+stars*20,
    levels:fleet.map((_,id)=>modules.map((_,i)=>{
      const level=data?.levels?.[id]?.[i]
      return valid(level) && level<=prices.length ? level : 0
    })),
    paints:fleet.map((_,id)=>{
      const paint=data?.paints?.[id]
      return valid(paint) && paint<paints.length ? paint : 0
    }),
    mounted:fleet.map((_,id)=>supports.find(s=>s.id===data?.mounted?.[id])?.id || ''),
    ranks:supports.map((_,index)=>{
      const level=data?.ranks?.[index]
      return valid(level) && level>=1 && level<=3 ? level : 1
    }),
    side:Array.from({length:22},(_,i)=>data?.side?.[i]===true),
    daily:valid(data?.daily) ? data.daily : 0,
    best:valid(data?.best) ? data.best : 0,
    wave:valid(data?.wave) ? data.wave : 0
  }
}

export function equipment(hangar,id=hangar.active) {
  const support=hangar.mounted[id]
  const index=supports.findIndex(s=>s.id===support)
  const result={...fleet[id],id,livery:hangar.paints[id],support,supportLevel:hangar.ranks[index] || 0}
  modules.forEach(({key,step},i)=>result[key]+=hangar.levels[id][i]*step)
  return result
}

export function trialEquipment(hangar,day) {
  const item=supports[day%supports.length]
  return {...equipment(hangar),support:item.id,supportLevel:item.stat.length}
}

export function upgrade(hangar,id,index) {
  const level=hangar.levels[id]?.[index]
  const price=prices[level]
  if (!price || hangar.parts<price) return false
  hangar.parts-=price
  hangar.levels[id][index]++
  return true
}

export function upgradeSupport(hangar,index) {
  const price=supportPrices[hangar.ranks[index]]
  if (!price || hangar.parts<price) return false
  hangar.parts-=price
  hangar.ranks[index]++
  return true
}

export function settle(hangar,game) {
  if (game.status==='playing' || game.reward!=null) return
  if (game.practice) {
    game.reward=0
    return
  }
  game.reward=Math.floor(game.score/150)+(game.status==='won' ? 80 : 0)-(game.paid || 0)
  if(game.assault && game.status==='won') game.reward+=Math.min(60,Math.floor(game.valor/100))
  hangar.parts+=game.reward
  if (game.survival) {
    hangar.best=Math.max(hangar.best,game.score)
    hangar.wave=Math.max(hangar.wave,game.survival.wave)
  }
}

export const rescuePrice=80
export function rescue(hangar,game) {
  if (game.status!=='lost' || game.practice || game.survival || game.rescued || hangar.parts<rescuePrice) return false
  hangar.parts-=rescuePrice
  game.rescued=true
  game.paid=game.reward || 0
  game.reward=null
  game.shots=[]
  game.status='playing'
  Object.assign(game.player,{x:0,y:650,bank:0,hp:game.player.maxHp,invuln:3})
  return true
}

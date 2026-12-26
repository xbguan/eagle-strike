import { encounters } from './tactics.mjs'
import { assaultOrders } from './assault.mjs'
import { targets as valleyTargets } from './valley-targets.mjs'

export const chapters = ['穿越山谷','追击与护航','近海风暴','冰原与高山','城市救援','最后的航线']

// The centre fighter of marked waves carries the next loadout.
export const ordnance = {w:'翼炮', r:'火箭弹', c:'穿甲炮'}
const cargo = [
  'wrcw','wcr','wwr','crr','ccw','rcw','wrr',
  'rcr','wrc','rrc','wrw','crc','rwc','wcw',
  'cwr','rwr','ccr','wwc','rcrw','wrwc','crcw','wcrw'
]

// The approach duration excludes the final encounter. Route markers use flight time.
const operations = [
  ['河谷攻势','valley',80,'plane','重型轰炸机','score',15000,'谷地村庄 钟楼旧城 河谷大桥 铁路货场 北部防线'],
  ['风筝线','forest',56,'tank','林地指挥车','escort',1,'林间营地 盘山公路 石砌隘口'],
  ['谷仓下的光','farm',61,'wing','双尾截击机','intercept',18,'麦浪平原 果林哨所 伪装机场'],
  ['逆流','canal',58,'fort','船闸炮台','strike',7,'水磨坊 运河堤岸 北部船闸'],
  ['煤烟走廊','mill',64,'tank','装甲平台','strike',9,'砖窑区 煤料堆场 高架装卸线'],
  ['断轨回声','rail',70,'train','铁甲专列','intercept',24,'露天矿 弯道防线 换轨站'],
  ['薄雾信标','estuary',56,'ship','突袭巡洋舰','escort',1,'低雾河口 芦苇滩 信号灯船'],
  ['双湾','sea',62,'carrier','布雷母舰','strike',8,'海湾入口 外海航道 船坞防区'],
  ['返航灯','harbor',69,'ship','哨戒巡洋舰','salvage',3,'暮色码头 防波堤 夜航区'],
  ['孤礁电台','reef',65,'carrier','无线电母舰','strike',9,'礁石群 西侧水道 海上电台'],
  ['风暴眼','storm',73,'wing','远程巡航机','escort',1,'暴雨带 航道封锁线 云层间隙'],
  ['白桦哨线','snow',65,'tank','履带重炮','strike',8,'冻土农庄 白桦林 北方锯木场'],
  ['玻璃湖','ice',68,'ship','破冰舰','salvage',3,'碎冰区 冰面航路 破冰港'],
  ['雪线之上','alpine',71,'fort','山顶火控站','intercept',26,'山脚村落 索道站 高山观测台'],
  ['零点钟声','night',74,'train','电力专列','strike',10,'停电街区 水塔广场 火车站'],
  ['渡口','delta',67,'carrier','浮动要塞','escort',1,'河流交汇区 栈桥群 疏散水道'],
  ['赤瓦迷城','city',78,'fort','城防指挥所','strike',11,'坡地街区 市场穹顶 石桥广场'],
  ['无线电静默','forest',72,'disc','圆盘侦察机','intercept',28,'林间壕沟 林中跑道 雷达坡地'],
  ['向海一侧','port',80,'ship','装甲护航舰','strike',12,'河口仓区 港内船台 外海防线'],
  ['暮色编队','cloud',76,'airship','武装飞艇','escort',1,'风车丘陵 云海 夜间机场'],
  ['破晓前线','dawn',82,'tank','重装调度车','salvage',4,'雾中林带 油库 联合机场'],
  ['天光归航','sunset',90,'mech','巨型机甲','intercept',36,'旧城上空 撤离走廊 最后防线 机甲阵地']
]

const bossHints = [
  '穿过扇形弹幕 · 拆除两侧翼炮','引开锁定 · 侧移后反击','双尾交叉 · 从弧线间穿过','船闸轮射 · 沿空隙换侧',
  '装甲钳击 · 沿中缝逼近','三炮并射 · 切换射击轨道','双舷分射 · 穿过弧线缺口',
  '弧线布雷 · 拆炮阻止放飞','探照齐射 · 避开追射炮','拆除甲板炮 · 阻断增援','俯冲双翼 · 留意中线快弹',
  '重炮夹射 · 引开中央炮火','破冰楔阵 · 先拆两舷','山顶火控 · 躲开交叉射界',
  '交替电弧 · 拆除车厢炮','母舰护卫 · 优先打击领机','城防连射 · 利用轮射间隙','轮流激活 · 击破两侧节点',
  '双舷重炮 · 避开侧向追射','击毁引擎 · 拦截来袭导弹','导弹与重炮 · 击破发射器','拆除炮臂 · 躲开核心齐射'
]

// HUD, music and passing landmarks use the same flight-clock boundaries.
const valleyEnds=[16,35,48,63,Infinity]
export function sectorAt(mission,time) {
  if (mission.id===1 && !mission.side) return valleyEnds.findIndex(end=>time<end)
  return Math.min(mission.sectors.length-1,Math.floor(time/mission.duration*mission.sectors.length))
}

function placements(id, duration, naval) {
  if (id === 1) return valleyTargets
  const sites = []
  const lanes = [-135, 75, -55, 128, 0, 112, -95, 45, -120]
  const kinds = ['tank','depot','tank','fort','depot','fort','tank']
  for (let n=0, d=745+id*27%190; d<duration*95-530; n++) {
    const x = lanes[(id+n*4+Math.floor(n/3))%lanes.length]
    const kind = naval ? 'boat' : kinds[(id*3+n)%kinds.length]
    sites.push([d,x,kind])
    if ((id+n)%5===0 && Math.abs(x)>70) sites.push([d+55,-x,naval ? 'boat' : 'tank'])
    d += 248+(n*97+id*37)%209
  }
  return sites
}

export const missions = operations.map(([title,theme,duration,bossType,boss,objective,quota,route],index) => {
  const id = index+1
  const chapter = [4,7,11,14,18,22].findIndex(last=>last>=id)
  const naval = [7,8,9,10,11,13,16,19].includes(id)
  const breachQuota = objective==='strike' ? (id<8 ? 1 : id<15 ? 2 : 3) : 0
  // Score on the valley route, aircraft on the interception routes.
  const jamInterval=({1:5000,3:9,6:8,14:9,18:7,22:9})[id]
  const targets=placements(id,duration,naval)
  if (breachQuota) {
    const batteries=targets.filter(site=>site[2]!=='depot')
    // One spare battery gives the pilot a second chance after a missed pass.
    for(let i=1;i<=breachQuota+1;i++) {
      const index=Math.floor(i*batteries.length/(breachQuota+2))
      batteries[index].push(true)
    }
  }
  const action = {score:'得分',strike:naval ? '击沉舰艇' : '摧毁据点',salvage:'收集维修或炸弹',intercept:'击落敌机',escort:'护送友机'}[objective]
  const attack = {plane:'拦截',wing:'拦截',ship:'击沉',carrier:'击沉',tank:'摧毁',train:'截停',fort:'摧毁',disc:'拦截',airship:'击落',mech:'摧毁'}[bossType]
  return {
    id, assignment:assignment({id,duration,chapter}), cargo:cargo[index], code:String(id).padStart(2,'0'), title, chapter, theme, duration, naval, bossType, boss,
    objective, quota, action, bossHint:bossHints[index], order:attack+boss, sectors:route.split(' '),
    targets, breachQuota, jamInterval, encounters:encounters[index], ...assaultOrders(id)
  }
})

export function unlocked(m,records) {
  return m.id===1 || !!records[m.id] || !!records[m.id-1]
}

export function flightAccess(m,records,mode) {
  if (unlocked(m,records)) return 'open'
  return mode==='training' ? 'practice' : 'locked'
}

export function nextMission(records) {
  return missions.find(m=>!records[m.id]) || missions[0]
}

// Approach seconds, objective quota, opening, linked attack, closing, shielded sites.
// Keep shields away from launchers and submarines. One spare allows a missed pass.
const sideRoutes=[
  [32,8000,'scramble',['spotter','line'],'scramble'],
  [31,1,'relay',['line','sweep'],'cache'],
  [32,9,'cache',['scramble','line'],'spotter'],
  [31,3,'relay',['spotter','sweep'],'cache',[1,5]],
  [32,3,'cache',['relay','line'],'bracket',[1,3]],
  [33,10,'cache',['scramble','line'],'switch'],
  [32,1,'scramble',['relay','sweep'],'scramble'],
  [31,3,'relay',['bracket','sweep'],'scramble',[1,3]],
  [33,2,'cache',['scramble','sweep'],'cache'],
  [32,3,'spotter',['relay','bracket'],'cache',[1,4]],
  [32,1,'storm',['relay','storm'],'storm'],
  [34,3,'cache',['line','sweep'],'relay',[1,4]],
  [34,2,'scramble',['spotter','line'],'cache'],
  [31,10,'cache',['line','bracket'],'scramble'],
  [34,4,'scramble',['relay','line'],'spotter',[0,4]],
  [32,1,'relay',['scramble','bracket'],'cache'],
  [30,3,'line',['spotter','bracket'],'relay',[1,4]],
  [32,11,'spotter',['scramble','bracket'],'cache'],
  [33,4,'relay',['bracket','line'],'cache',[1,4]],
  [32,1,'scramble',['spotter','sweep'],'relay'],
  [34,2,'cache',['scramble','line'],'fork'],
  [31,12,'bracket',['spotter','sweep'],'scramble']
]

export function sideMission(m,mode='standard') {
  const [duration,quota,opening,chain,closing,shields]=sideRoutes[m.id-1]
  const targets=m.targets.filter(([d])=>d<duration*95-530).map(([d,x,kind],i)=>
    shields?.includes(i) ? [d,x,kind,true] : [d,x,kind])
  // Leave six seconds for a switch or fork, then the full three-second boss alert.
  const encounters=[[7,opening],mode==='training' ? [14,chain[0]] : [14,...chain],
    [duration-10,closing]]
  if(mode==='veteran' || mode==='ace') encounters.unshift([4,'sweep'])
  const order=assignment({...m,duration})
  if(order.kind==='score') {
    // Boss points are fixed even on the shorter route.
    order.quota=7000+250*m.chapter
    order.hint=order.title+' '+order.quota
  }
  return {...m,side:true,duration,quota,targets,encounters,assignment:order,
    sectors:m.sectors.slice(0,2),breachQuota:shields ? 1 : 0,
    jamInterval:m.jamInterval ? Math.floor(quota/2) : undefined}
}

export function objectiveMet(game) {
  const m=game.mission
  return game.progress>=m.quota && (!m.breachQuota || game.breaches>=m.breachQuota)
}

export function pilotOrder(m,mode,game) {
  if (mode==='training' || m.id<=4) {
    return {label:'装甲 ≥ 3',met:game?.player.hp>=3}
  }
  const elite=mode==='veteran' || mode==='ace'
  const disarm=m.objective==='intercept' || m.objective==='escort'
  const quota=disarm ? (elite || m.id>=14 ? 2 : 1) :
    Math.max(1, (m.id>=17 && m.objective==='strike' ? 2 : m.id>=11 ? 3 : 4)-(elite ? 1 : 0))
  const count=disarm ? game?.disabled : game?.hits
  const passed=disarm ? count>=quota : count<=quota
  const label=(disarm ? '拆炮 ≥ ' : '受击 ≤ ')+quota
  return {label,met:passed && !game?.rescued,progress:game?.rescued ? '已救援' :
    (disarm ? '拆炮 ' : '受击 ')+(count ?? 0)+'/'+quota}
}

export function ratings(game) {
  if (game.status !== 'won' || game.practice || game.mission.side) return 0
  return 1 + Number(pilotOrder(game.mission,game.mode,game).met) + Number(objectiveMet(game))
}

// Ignore floating-point drift when a tick lands on an exact second.
export function elapsedSeconds(time) {
  return Math.max(0,Math.ceil(time-1e-8))
}

export function recordVictory(records, game) {
  if (game.status !== 'won' || game.practice || game.mission.side) return
  const id = game.mission.id
  const prior = records[id]
  records[id] = {
    stars: Math.max(prior?.stars || 0,ratings(game)),
    score: Math.max(prior?.score || 0,game.score),
    seconds: Math.min(prior?.seconds || Infinity,elapsedSeconds(game.time))
  }
}

// Flight orders can change the loadout or approach without costing a campaign star.
function assignment({id,duration,chapter}) {
  const orders=[
    'kills','bombs','score','armor','solo','stock','kills','bombs',
    'score','armor','unaided','stock','kills','solo','score','armor',
    'time','stock','unaided','bombs','score','final'
  ]
  const kind=orders[id-1]
  const goals={
    kills:['消灭敌军',Math.round(duration*.58)],
    bombs:['至多投弹',1],
    score:['取得分数',10000+250*chapter],
    armor:['保留装甲',4],
    time:['首领限时',22+chapter],
    stock:['保留炸弹',2],
    solo:['不挂支援通关'],
    unaided:['不呼叫救援'],
    final:['无救援击破首领',25]
  }
  const [title,quota]=goals[kind]
  const hint=title+(quota ? ' '+quota : '')+(['time','final'].includes(kind)?' 秒':'')
  return {kind,title,quota,hint}
}

export function sideTask(game) {
  const {kind,title,quota}=game.mission.assignment
  if (kind==='solo') return {text:game.aircraft.support ? '已携带支援' : title,met:!game.aircraft.support}
  if (kind==='unaided' || (kind==='final' && game.rescued)) {
    return {text:game.rescued ? '已呼叫救援' : title,met:!game.rescued}
  }
  const timed=kind==='time' || kind==='final'
  const value=timed ? elapsedSeconds(game.time-game.mission.duration) : {
    kills:game.kills,bombs:game.spent,score:game.score,armor:game.player.hp,stock:game.player.bombs
  }[kind]
  const met=timed || kind==='bombs' ? value<=quota : value>=quota
  if (kind==='bombs' && !met) return {text:'已投弹 '+value+' 次 · 超限（限 '+quota+' 次）',met}
  return {text:(kind==='final' ? '无救援限时' : title)+' '+value+'/'+quota+(timed ? ' 秒' : ''),met}
}

export function dailyFlight(now=new Date()) {
  const day=Math.floor(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000)
  return {day,id:1+day%missions.length}
}

export function awardSortie(hangar,game,daily) {
  if (game.survival || game.status!=='won' || game.bonus!=null) return
  const id=game.mission.id
  game.sideAward=!game.practice && !hangar.side[id-1] && sideTask(game).met
  if (game.sideAward) hangar.side[id-1]=true
  game.dailyAward=!game.mission.side && (!game.practice || !!game.trial) && daily.id===id && hangar.daily<daily.day
  if (game.dailyAward) hangar.daily=daily.day
  game.bonus=(game.sideAward ? 60 : 0)+(game.dailyAward ? 100 : 0)
  hangar.parts+=game.bonus
}

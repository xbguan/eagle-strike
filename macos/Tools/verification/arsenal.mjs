import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import {missions} from '../nativeRules/campaign.mjs'

const file=path=>new URL(path,import.meta.url)
const read=path=>readFileSync(file(path),'utf8')
const moduleUrl=js=>'data:text/javascript;base64,'+Buffer.from(js).toString('base64')
const absolute=path=>read(path).replace(/from '([^']+)'/g,(_,src)=>"from '"+new URL(src,file(path)).href+"'")

// Patch only the in-memory module. Keep spawned objects by reference, since
// variants, cargo and armour are assigned by the caller after spawn returns.
const combat=moduleUrl(absolute('../nativeRules/combat.mjs')
  .replace('return g.enemies[g.enemies.length-1]','observed.add(g.enemies.at(-1)); return g.enemies.at(-1)')
  .replace('g.shots.push(shot)','if(enemy) rounds++; g.shots.push(shot)')
  .replace("emit(g,'jet',e,1)","salvos.push({unit:e,weapon:'flame',pattern:'jet',shots:[]}); emit(g,'jet',e,1)")
  .replace("    round.pattern='fuse'", "    salvos.push({unit:e,weapon:'flak',pattern:'fuse',shots:[round]}); round.pattern='fuse'")
  .replace('function fan(g, e,','function launch(g, e,')+`
export const observed=new Set(), salvos=[]
export let rounds=0
export function reset(){observed.clear();salvos.length=0;rounds=0}
function fan(g,e,...args){
  const first=g.shots.length
  launch(g,e,...args)
  if(e.kind==='sweep')observed.add(e)
  const shots=g.shots.slice(first)
  if(shots.length!==args[2]||shots.some(s=>!s.enemy))throw Error('Invalid launch')
  salvos.push({unit:e,weapon:shots[0].weapon,pattern:args[6]||'plain',shots})
}
`)
const trace=await import(combat)
const bridge=absolute('../rules.mjs').replace(file('../nativeRules/combat.mjs').href,combat)
const rules=await import(moduleUrl(bridge))
const {runs}=JSON.parse(read('./replays.json'))
const labels=['训练','标准','精英']
const width=Math.fround(800*16/9)
const rows=[]
assert.equal(runs.length,66)
assert.equal(missions.length,22)
for(const [index,run] of runs.entries()){
  const {id,mode,controls,ticks}=run
  assert.deepEqual([mode,id],[Math.floor(index/22),index%22+1])
  assert.equal(controls.length,3*Math.ceil(ticks/6))
  if(id===1){rules.load('{}');rules.change(1,mode)}
  trace.reset()
  rules.start(id,0,width)
  let json
  for(let i=0;i<ticks;i++){
    const k=Math.floor(i/6)*3
    json=rules.tick(1/60,controls[k]/10,controls[k+1]/10,i%6===0&&!!controls[k+2],0,0,true)
  }
  const end=JSON.parse(json)
  assert.deepEqual([end.status,end.score,end.kills,end.stars],['won',run.score,run.kills,run.stars],mode+'/'+id)
  const byUnit=new Map(),groups=new Map()
  for(const e of trace.observed){
    const model=trace.unitModel(e)
    const key=[e.kind,e.variant||e.role||'',model,e.bossType||'',e.armored?'armored':''].join('/')
    if(!groups.has(key))groups.set(key,{id,mode,key,kind:e.kind,variant:e.variant,model,boss:e.bossType,armor:!!e.armored,
      role:e.role,count:0,fires:0,rounds:0,types:{},patterns:{}})
    const row=groups.get(key)
    byUnit.set(e,row)
    row.count++
  }
  for(const {unit,weapon,pattern,shots} of trace.salvos){
    const row=byUnit.get(unit)
    assert(row,'Unknown weapon source')
    row.fires++
    const tag=weapon+'/'+pattern
    row.types[tag]=(row.types[tag]||0)+1
    for(const shot of shots){
      const key=shot.weapon+'/'+(shot.pattern||'plain')
      row.patterns[key]=(row.patterns[key]||0)+1
      row.rounds++
    }
  }
  const result=[...groups.values()]
  const bosses=result.filter(r=>r.boss)
  assert.equal(bosses.length,1)
  assert.equal(bosses[0].count,1)
  assert.equal(bosses[0].boss,missions[id-1].bossType)
  assert(trace.rounds>0)
  assert.equal(result.reduce((n,r)=>n+r.rounds,0),trace.rounds)
  rows.push(...result)
  if(id===22)console.log(labels[mode],rows.length,'rows')
}
console.log('Source identities', [...new Set(rows.map(r=>r.key))])
console.log('Round patterns', [...new Set(rows.flatMap(r=>Object.keys(r.patterns)))])

const names={fighter:'战斗机',courier:'补给运输机',bomber:'轰炸机',leader:'编队领机',raider:'编队僚机',rotor:'旋翼机',
  tank:'坦克',launcher:'导弹发射车',fort:'炮台',director:'火控站',depot:'地面设施',boat:'巡逻艇',submarine:'潜艇',sweep:'侧翼横扫'}
names.burner='建筑喷火阵地'
names.roofRocket='楼顶火箭组'
names.longGun='远程重炮'
names.lamp='探照灯'
names.ambush='伪装炮位'
names.infantry='战斗步兵'
names.vacantMG='空置机枪阵地'
names.fieldMG='岸防机枪'
names.siege='双炮重坦'
names.twinMG='双联防空机枪'
names.cutter='高速突击艇'
const weapons={tracer:'曳光弹',shell:'炮弹',flak:'高射弹',flame:'火焰'}
const patterns={fuse:'定时空爆',plain:'直射',pod:'旋翼机炮舱直射',burst:'点射',arc:'弧射',follow:'中路慢弹',sweep:'横扫',lock:'锁定',missile:'导弹',jet:'持续喷射'}
const groups={infantry:'地面',fighter:'空中',bomber:'空中',tank:'地面',fort:'地面',depot:'地面',boat:'海上',sweep:'战术',boss:'首领'}
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const num=n=>n.toLocaleString('zh-CN')
const two=n=>String(n).padStart(2,'0')
const sum=(list,key)=>list.reduce((n,row)=>n+row[key],0)
const mission=id=>missions[id-1]
const name=r=>r.boss?mission(r.id).boss:r.role==='cutter'?'高速截击艇':r.role==='interceptor'?'护航截击机':r.role==='flanker'?'夹击僚机':
  (r.armor?'装甲':r.role==='column'?'移动火力':'')+names[r.model]
const normal=rows.filter(r=>!r.boss)
const entities=rows.filter(r=>r.kind!=='sweep')
const types=[...new Set(normal.map(r=>r.key))]
const bosses=rows.filter(r=>r.boss)
const shots=sum(rows,'rounds')
for(const r of rows){
  assert.ok(groups[r.kind]&&(r.boss||names[r.model]),'Unknown weapon source '+r.key)
  assert.equal(sum([r],'fires'),Object.values(r.types).reduce((a,b)=>a+b,0))
  assert.equal(r.rounds,Object.values(r.patterns).reduce((a,b)=>a+b,0))
}
function join(list){
  const out={count:sum(list,'count'),fires:sum(list,'fires'),rounds:sum(list,'rounds'),patterns:{},types:{}}
  for(const r of list)for(const field of ['types','patterns'])for(const [tag,n] of Object.entries(r[field]))
    out[field][tag]=(out[field][tag]||0)+n
  return out
}
function tags(stats){
  if(!Object.keys(stats).length)return '<span class="muted">样本未开火</span>'
  return Object.entries(stats).sort().map(([tag,n])=>{
    const [weapon,pattern]=tag.split('/')
    assert(weapons[weapon]&&patterns[pattern])
    return '<span class="tag" title="'+esc(tag)+'">'+weapons[weapon]+' · '+patterns[pattern]+' <b>'+num(n)+'</b></span>'
  }).join(' ')
}
function unit(r){
  const fields=r.boss?'bossType · '+r.boss:r.model+(r.variant?' / 变体 '+r.variant:'')
  return '<strong>'+esc(name(r))+'</strong><small>'+esc(groups[r.kind])+' · '+esc(fields)+'</small>'
}
function table(head,body){
  return '<div class="scroll"><table><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'
}
const line=(...cells)=>'<tr>'+cells.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>'
const stage=id=>'<a class="stage" href="#m'+id+'">'+two(id)+'</a>'
const metrics=r=>[num(r.count),num(r.fires),num(r.rounds),tags(r.types),r.types['flame/jet']?'区域伤害':tags(r.patterns)]
const statsHead=['出场','开火','发数','发射组合 · 次','实际弹型 · 发']
const index=types.map(key=>{
  const list=normal.filter(r=>r.key===key)
  const ids=[...new Set(list.map(r=>r.id))].sort((a,b)=>a-b)
  return line(unit(list[0]),ids.map(stage).join(' '),...metrics(join(list)))
}).join('')
const bossIndex=missions.map(({id,title})=>{
  const list=bosses.filter(r=>r.id===id)
  assert.equal(list.length,3)
  return line(stage(id)+esc(title),unit(list[0]),list.map(r=>r.fires).join(' / '),tags(join(list).patterns))
}).join('')
function breakdown({id,title,boss}){
  const list=rows.filter(r=>r.id===id)
  const stages=labels.map((label,mode)=>{
    const data=list.filter(r=>r.mode===mode)
    return '<section data-mode="'+mode+'"><h3>'+label+'　'+sum(data,'fires')+' 次 · '+sum(data,'rounds')+' 发</h3>'+
      table(['敌方目标',...statsHead],data.sort((a,b)=>Number(!!b.boss)-Number(!!a.boss)).map(r=>line(unit(r),...metrics(r))).join(''))+'</section>'
  }).join('')
  return '<details id="m'+id+'"><summary>'+two(id)+'　'+esc(title)+'　<span>'+esc(boss)+'</span></summary>'+stages+'</details>'
}
const glossary=map=>Object.entries(map).map(([k,v])=>'<span class="tag">'+v+' <code>'+k+'</code></span>').join(' ')
const html=`<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>鹰翼突袭 · Mac武器清单</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#101d25;color:#ebf2f3;font:15px/1.65 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{max-width:1440px;margin:auto;padding:clamp(15px,4vw,56px)}header{border-top:4px solid #efb54a;padding-top:18px}
h1,h2,h3{line-height:1.25}h1{font-size:clamp(27px,4vw,48px);margin:.4em 0}h2{margin:2em 0 .6em}
header b,h3,summary span{color:#ffd684}a{color:#92e8de;text-underline-offset:3px}nav{display:flex;flex-wrap:wrap;gap:1.2em;padding:.7em 0}
small,.muted,p{color:#c0cfd5}small{display:block;white-space:nowrap;font-size:12px}
.scroll{overflow:auto;border:1px solid #354a55}table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px}
th,td{padding:12px;text-align:left;border-bottom:1px solid #354a55}th{white-space:nowrap;color:#ffd684;background:#20333e}
td{background:#162731}tr:nth-child(even) td{background:#1a2e39}td:first-child,th:first-child{position:sticky;left:0;white-space:nowrap}
td:nth-last-child(1),td:nth-last-child(2){min-width:173px}tr:hover td{background:#243e4c}
.stage{display:inline-block;margin:2px 5px 2px 0;min-width:22px}.tag{display:inline-block;white-space:nowrap;margin:2px 0;padding:2px 7px;background:#0e1c24;border-radius:4px;color:#d2e3ea}.tag b{color:#ffd684}
details{margin:.6em 0;border:1px solid #354a55}summary{padding:14px;cursor:pointer;background:#1b303c;font-weight:bold}
details:target{border-color:#efb54a}section h3{padding-left:12px}select{background:#18323e;color:#fff;font:inherit;padding:.4em 1em}
@media(max-width:680px){th,td{padding:8px}.scroll{font-size:13px}td:first-child small{white-space:normal;max-width:115px;min-width:92px}summary{padding:10px}}
</style>
<main id="top"><header><b>EAGLE STRIKE　/　macOS</b><h1>Mac武器清单</h1>
<div>22 关 × 3 档　·　66 次战役回放　·　${num(sum(entities,'count'))} 个敌方单位　·　${num(sum(rows,'fires'))} 次开火　·　${num(shots)} 发敌弹</div>
<nav><a href="#units">敌军索引</a><a href="#boss">22 关 Boss</a><a href="#detail">逐关数据</a><a href="#method">统计说明</a><a href="原作敌情.html">原作敌情与证据</a></nav></header>
<p>统计鹰翼突袭 Mac 版的战斗规则。每关每档一次通关样本，击毁时机、压制、拆除炮台都会影响射击次数。<b>样本未开火不等于没有武器。</b>侧翼横扫是战术事件，发射次数与弹数计入总数，出场事件单列，不计入单位总数。</p>
<p>弹种 weapon　${glossary(weapons)}<br>模式 pattern　${glossary(patterns)}</p>
<h2 id="units">敌军索引</h2><p>三档合计，装甲型单列。数字链接打开相应关卡明细。宽表可横向滚动。</p>
${table(['单位 / 模型','出现关卡',...statsHead],index)}
<h2 id="boss">22 关 Boss</h2><p>每关每档各出场一次。开火次数按训练、标准、精英排列，弹型合计三档。仅统计 Boss 本体，增援机和战术事件另列。</p>
${table(['任务','首领 / 底型','开火次数 · 训 / 标 / 精','实际弹型 · 发'],bossIndex)}
<h2 id="detail">逐关数据</h2><label>展示难度　<select id="mode"><option value="">全部难度</option>${labels.map((v,i)=>'<option value="'+i+'">'+v+'</option>').join('')}</select></label>
<p>${missions.map(m=>stage(m.id)).join(' ')}</p>
${missions.map(breakdown).join('')}
<h2 id="method">统计说明</h2>
<p>阵地每次点火记一次开火，持续喷火按扇区造成伤害，不计入实体弹数。移动火力编队按领机和僚机分开统计。</p>
<p>从 Mac 的 rules.mjs 入口按每秒 60 次模拟回放 replays.json，共 ${num(sum(runs,'ticks'))} 步。每档从新档开始，连续通关 22 关。逐关核对胜利、得分、击杀与星级。统计来自Mac 专用的 nativeRules/combat.mjs，未在此重复运行浏览器与 Unity 渲染器。仅覆盖主线，不含生存、支线或每日活动。</p>
<p>出场按 spawn 创建的实例计数，包括未入镜就被摧毁的目标。按单位类别、unitModel、variant、装甲状态及 bossType 分组。侧翼横扫以实际触发的事件为单位。每调用一次 fan 记一次开火，同一时刻左右炮位分别开火记两次。实际弹数逐发统计，包含随后被拦截的导弹，不含碰撞和未产生实体弹的区域伤害。</p>
<p>直射 plain 表示未指定 pattern，包含直线扇形齐射。弧射的一次开火可同时产生弧线弹和中路慢弹 follow，分别列出。锁定与导弹是发射模式，不表示一定会持续追踪。数字为当前样本的观测值，不能据此判断难度上限。</p>
<nav><a href="#top">返回顶部</a><a href="原作敌情.html">查看原作公开资料及证据边界</a></nav>
</main>
<script>
function jump(){
  const item=document.getElementById(location.hash.slice(1))
  if(item?.tagName==='DETAILS'){item.open=true;item.scrollIntoView()}
}
addEventListener('hashchange',jump)
document.querySelector('#mode').addEventListener('change',event=>{
  const mode=event.target.value
  document.querySelectorAll('[data-mode]').forEach(s=>s.hidden=!!mode&&s.dataset.mode!==mode)
})
jump()
</script></html>`
assert.equal(entities.filter(r=>r.boss).length,66)
assert.equal(html.match(/<details id=/g).length,22)
writeFileSync(file('../../Verification/Mac武器清单.html'),html)
console.log('PASS',runs.length,'sorties',sum(runs,'ticks'),'ticks',sum(entities,'count'),'units',sum(rows,'fires'),'salvos',shots,'shots')

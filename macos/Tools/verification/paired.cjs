// Fixed-step rules only. The instrumented offline page skips drawing and audio.
const { chromium } = require('playwright')
const fs = require('node:fs')
const { pathToFileURL } = require('node:url')
const assert = require('node:assert/strict')
const path = require('node:path')
const name = 'paired'
const source = fs.readFileSync(path.resolve(__dirname,'../../../html/index.html'),'utf8')
assert(process.argv[2], 'Specify an empty output folder')
const out = path.resolve(process.argv[2],name)
fs.mkdirSync(path.dirname(out),{recursive:true})
const digest = require('node:crypto').createHash('sha256').update(source).digest('hex')
console.log(name,digest)
const match = re => {
  const parts = source.match(re)
  assert(parts, String(re))
  return parts.slice(1)
}
const [frame,mode] = match(/function ([\w$]+)\(e\)\{if\(([\w$]+)==="home"[^{}]+document\.hasFocus/)
const [game,input] = match(/let [\w$]+=([\w$]+)\.bossSpawned;[\w$]+\([\w$]+,[\w$]+,([\w$]+)\),[\w$]+\.bomb=!1/)
const [hangar] = match(/([\w$]+)\.levels\[[\w$]+\]\[[\w$]+\](?![\s\S]*\.levels\[[\w$]+\]\[[\w$]+\])/)
const [records] = match(/Object\.values\(([\w$]+)\)\.reduce\(\(e,t\)=>e\+t\.stars,0\)/)
const harness = `
window.flyRun = (id,level,data) => {
  const el = key => document.getElementById(key)
  const move = () => ${frame}(performance.now())
  if (${mode}==='home') {
    el('sound').click()
    el('difficulty').value=level
    el('difficulty').dispatchEvent(new Event('change'))
    el('start').click()
  } else el('again').click()
  while (${mode}==='launch') move()
  const state = ${game}
  if (state.mission.id!==id || state.mode!==level || state.aircraft.id!==0 || state.aircraft.support || ${hangar}.levels[0].some(Boolean)) throw Error('loadout')
  const {mission,player}=state
  const num = n=> n==null ? null : +n.toFixed(3)
  const row = {id,title:mission.title,level,width:state.width,route:mission.duration,hitTimes:[],bossAttacks:[],bossVolleys:[0,0,0],bossHP:null,maxShots:0,routeShots:0,bossShots:0}
  let lastThreat=0, longest=0, gapEnd=0, frames=0, active=0, priorBoss
  const fired=new Set()
  while (${mode}==='playing' && state.time<240) {
    if(frames++%6===0) {
      const step=(frames-1)/6*3
      if(step>=data.length)throw Error("Input exhausted")
      Object.assign(${input},{x:data[step]/10,y:data[step+1]/10,bomb:!!data[step+2],mouse:true})
    }
    const oldPhase=priorBoss?.phase
    move()
    const t=state.time
    const boss=state.enemies.find(e=>e.kind==='boss')
    if(boss) {
      row.bossStart ??= t
      row.bossHP ??= boss.maxHp
      if(boss.y>=0) row.visible ??= t
      if(boss.hp<boss.maxHp) row.firstDamage ??= t
      if(boss.hp<=boss.maxHp/2) row.half ??= t
      if(boss.phase===3) row.third ??= t
      if(oldPhase && state.events.some(e=>e.kind==='boss' && e.type==='salvo')) {
        row.bossVolleys[oldPhase-1]++
        row.bossAttacks.push(num(t))
      }
    }
    priorBoss=boss
    if (state.hits>row.hitTimes.length) row.hitTimes.push(num(t))
    if (state.lock || state.tactic) row.firstWarning ??= t
    if (state.kills>0) row.firstKill ??= t
    let shots=0,threat=false
    for(const s of state.shots) if (s.enemy) {
      shots++
      row.firstShot ??= t
      if(!fired.has(s.id)) {
        fired.add(s.id)
        if(state.bossSpawned) row.bossShots++
        else row.routeShots++
      }
      if(s.y>400 && s.y<780 && Math.abs(s.x)<state.width/2-30) row.firstLower ??= t
      if(Math.hypot(s.x-player.x,s.y-player.y)<=180) {
        row.firstNear ??= t
        threat=true
      }
    }
    if(!state.bossSpawned) {
      if(threat) {
        active++
        if(t-lastThreat>longest) {
          longest=t-lastThreat
          gapEnd=t
        }
        lastThreat=t
      }
    }
    row.maxShots=Math.max(row.maxShots,shots)
  }
  while (${mode}==='ending') move()
  const {time,status,hits,kills,score,spent,progress,breaches,interruptions}=state
  if(mission.duration-lastThreat>longest) {
    longest=mission.duration-lastThreat
    gapEnd=mission.duration
  }
  Object.assign(row,{time,status,hits,kills,score,spent,progress,breaches,interruptions,stars:${records}[id]?.stars || 0,hp:player.hp,
    bossTime:row.bossStart ? time-row.bossStart : null,
    visibleTime:row.visible ? time-row.visible : null,
    halfTime:row.half ? time-row.half : null,
    phase2:row.half ? (row.third||time)-row.half : null,
    phase3:row.third ? time-row.third : null,
    longestNearGap:longest,gapEnd,nearTime:active/60})
  for(const k in row) if(typeof row[k]==='number') row[k]=num(row[k])
  return row
}
`
let copy = source.replace('Math.min(.12,Math.max(0,(e-'+match(/Math\.min\(\.12,Math\.max\(0,\(e-([\w$]+)\)\/1e3\)\)/)[0]+')/1e3))','1/60')
  .replaceAll('requestAnimationFrame('+frame+')','void 0')
  .replace(/for\(let [\w$]+ of [\w$]+\.events\)\{[^;]*onLand.{1,500}?[\w$]+\(\),[\w$]+\.status!=="playing"&&/,game+'.status!=="playing"&&')
  .replace(/let [\w$]+=[\w$]+\.advance\([\w$]+,[\w$]+\?\.distance\)\*\(/,'return; $&')
  .replace('})();\n/*! Bundled license',()=>harness+'})();\n/*! Bundled license')
assert(copy.includes(harness))
assert(!copy.includes(' of '+game+'.events){'))
assert(copy.includes('return; let '))
const probe = out+'-probe.html'
fs.writeFileSync(probe,copy,{flag:'wx'})
async function play() {
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']})
  try {
    for (const level of ['training','standard','veteran']) {
      const page=await browser.newPage({viewport:{width:1920,height:1080},offline:true})
      const errors=[]
      page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('request '+r.url())})
      page.on('pageerror',e=>{errors.push(e.message);console.error(e)})
      page.on('console',c=>{if(c.type()==='error'){errors.push(c.text());console.error(c.text())}})
      await page.goto(pathToFileURL(probe).href)
      await page.waitForFunction(()=>!!window.flyRun && !document.querySelector('#start').disabled)
      const results=[]
      const {runs}=JSON.parse(fs.readFileSync(path.join(__dirname,'replays.json'),'utf8'))
      for(let i=1;i<=22;i++) {
        const recording=runs.find(x=>x.id===i&&x.mode===['training','standard','veteran'].indexOf(level))
        const r=await page.evaluate(([i,level,data])=>window.flyRun(i,level,data),[i,level,recording.controls])
        assert.deepEqual([r.status,r.score,r.kills,r.stars],['won',recording.score,recording.kills,recording.stars],level+' '+i)
        assert.deepEqual(errors,[])
        results.push(r)
        fs.writeFileSync(out+'-'+level+'.json',JSON.stringify({digest,browser:browser.version(),errors,results},null,2))
        console.log(level,i,r.status,r.stars,r.hits,r.time,r.firstShot,r.firstNear,r.bossTime,r.halfTime,r.phase3,r.bossVolleys)
        if(r.status!=='won') break
      }
      await page.close()
    }
  } finally {await browser.close()}
}
play().finally(()=>fs.unlinkSync(probe)).catch(e=>{console.error(e);process.exitCode=1})

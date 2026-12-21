// NODE_PATH must point to the directory containing playwright.
// node Tools/verification/boss.cjs <directory containing targets.json>
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const html = path.resolve(__dirname,'../../../html')
const {build} = require(path.join(html,'node_modules/esbuild'))
const viewport = {width:1600,height:900}

// Appended to the in-memory game bundle, in the same scope as frame() and start().
function captureHooks() {
  window.beginBoss = run => {
    const {id,ticks,controls}=run
    selected=missions[id-1]
    // Allow a single route to be inspected in an isolated, empty browser profile.
    if (id>1 && !records[id-1]) records[id-1]={stars:1,score:1,seconds:1}
    mode='playing'
    prefs.quality='native'
    view.setQuality('native')
    resize()
    start()
    const expected=Math.fround(800*16/9)
    if (g.width!==expected || g.mission.id!==id || g.practice || g.mode!=='standard' ||
        g.aircraft.id || g.aircraft.livery || g.aircraft.support) throw Error('Invalid test setup '+id)
    let tick=0
    window.advanceBoss = (target,capture,unitId,field) => {
      while (tick<target) {
        if (mode!=='playing') throw Error('Early exit '+id+' at '+tick)
        const k=Math.floor(tick/6)*3
        if (k+2>=controls.length) throw Error('Truncated replay '+id)
        Object.assign(input,{x:controls[k]/10,y:controls[k+1]/10,mouse:true,
          bomb:tick%6===0 && !!controls[k+2],axisX:0,axisY:0})
        tick++
        // Start the terrain once, then warm the camera and transient lights before each shot.
        paint=tick===1 || (capture && tick>=target-18)
        frame(0)
      }
      if (g.width!==expected) throw Error('Width changed '+g.width)
      if (capture) {
        if(field && (g.bossSpawned || g.status!=='playing'))throw Error('Late route sample '+id)
        if(field)return {id,tick,field:true,score:g.score,hp:g.player.hp,shots:g.shots.length,
          marks:document.querySelectorAll('#track i').length,playerX:g.player.x,playerY:g.player.y}
        if(unitId!=null){
          const e=g.enemies.find(a=>a.id===unitId)
          if((e.role==='heavy'||e.role==='column')&&!document.querySelector('#route.battery.right'))
            throw Error('HUD over incoming unit '+id)
          return {id,tick,model:unitModel(e),unitId,hp:e.hp,x:e.x,y:e.y,reach:e.jet?.reach||0,
            width:e.jet?.width||0,active:!!e.jet?.active,angle:e.aimAngle??e.angle}
        }
        const boss=g.enemies.find(e=>e.kind==='boss')
        if (!boss) throw Error('Missing boss '+id+' at '+tick)
        const {hp,x,y,flash=0,angle=0,mounts}=boss
        return {id,tick,hp,port:mounts[0].hp,starboard:mounts[1].hp,x,y,flash,angle,
          span:mounts[1].offset*fortressScale(g.width),playerX:g.player.x,playerY:g.player.y}
      }
      if (tick!==ticks || g.status!=='won' || g.score!==run.score || g.kills!==run.kills) {
        throw Error('Replay mismatch '+[id,tick,g.status,g.score,g.kills].join('/'))
      }
      show('won')
      if (records[id]?.stars!==run.stars) throw Error('Stars mismatch '+id)
      paint=true
      return g.width
    }
  }
}

async function bundle() {
  const source=fs.readFileSync(path.join(html,'main.mjs'),'utf8')
    .replaceAll('requestAnimationFrame(frame)','void 0')
    .replace('Math.min(.12,Math.max(0,(now-last)/1000))','1/60')
    .replace('width = Math.max(380,Math.min(1600,800*w/h))','width = Math.fround(Math.max(380,Math.min(1600,800*w/h)))')
    .replace('    hud()\n    if (g.status','    if (paint) hud()\n    if (g.status')
    .replace('  view.render(g,t,offset,dt,departure,menuTime)',
      '  if (!paint && g) { visualBank(g.player,dt); view.skipFrame(dt); return }\n  view.render(g,t,offset,dt,departure,menuTime)')
  assert(source.includes('let dt = 1/60') && source.includes('view.skipFrame(dt)') &&
    source.includes('width = Math.fround(') && !source.includes('requestAnimationFrame('),'HTML frame loop changed')
  const extra="\nimport {fortressScale,unitModel} from './combat.mjs'\nimport {visualBank} from './motion.mjs'\nlet paint=true\n;("+captureHooks.toString()+")()\n"
  const result=await build({
    stdin:{contents:source+extra,resolveDir:html,sourcefile:'main.mjs'},
    plugins:[{name:'advance-debris',setup(builder) {
      builder.onLoad({filter:/[\\/]view\.mjs$/},args=>{
        const contents=fs.readFileSync(args.path,'utf8').replace('return { renderer, select, render, renderHangar',
          'return { skipFrame(dt){ if (pieces.length || debris.count) scatter(dt) }, renderer, select, render, renderHangar')
        assert(contents.includes('skipFrame(dt)'),'HTML view changed')
        return {contents,loader:'js'}
      })
    }}],
    loader:{'.png':'dataurl'},bundle:true,write:false,minify:true,target:'es2021'
  })
  return result.outputFiles[0].text
}

async function main() {
  const dir=process.argv[2]
  if (!dir) throw Error('请指定含 targets.json 的输出目录')
  const targets=JSON.parse(fs.readFileSync(path.join(dir,'targets.json'),'utf8'))
  const {runs}=JSON.parse(fs.readFileSync(path.join(__dirname,'replays.json'),'utf8'))
  const standard=runs.filter(r=>r.mode===1).sort((a,b)=>a.id-b.id)
  const names=new Set()
  assert(Array.isArray(targets) && targets.length,'Missing targets')
  for (const {id,tick,name} of targets) {
    const run=standard.find(r=>r.id===id)
    assert(run && Number.isInteger(tick) && tick>0 && tick<=run.ticks,'Invalid target '+id+' at '+tick)
    assert(typeof name==='string' && /^[a-z0-9_-]+$/i.test(name) && !names.has(name.toLowerCase()),'Invalid or duplicate name '+name)
    names.add(name.toLowerCase())
  }
  targets.sort((a,b)=>a.id-b.id || a.tick-b.tick)
  const script=await bundle()
  const shell=fs.readFileSync(path.join(html,'shell.html'),'utf8')
  const {chromium}=require('playwright')
  const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--disable-background-networking']})
  const rows=[],errors=[]
  try {
    const page=await browser.newPage({viewport,deviceScaleFactor:1,offline:true})
    page.on('pageerror',e=>errors.push(e.message))
    await page.setContent(shell)
    await page.addScriptTag({content:script})
    await page.waitForFunction(()=>!document.getElementById('start').disabled,null,{timeout:90000})
    for (const run of standard) {
      const shots=targets.filter(t=>t.id===run.id)
      if (!shots.length) continue
      await page.evaluate(run=>window.beginBoss(run),run)
      let row,jpeg
      for (const {name,tick,unitId,field} of shots) {
        const fresh=row?.tick!==tick
        row=await page.evaluate(([t,u,f])=>window.advanceBoss(t,true,u,f),[tick,unitId,field])
        if(fresh)jpeg=await page.screenshot({type:'jpeg',quality:96})
        fs.writeFileSync(path.join(dir,name+'.jpg'),jpeg)
        rows.push({...row,name})
        fs.writeFileSync(path.join(dir,'boss.json'),JSON.stringify(rows,null,2))
      }
      const width=await page.evaluate(t=>window.advanceBoss(t,false),run.ticks)
      assert.deepEqual(errors,[])
      console.log('EDGE_BOSS_ROUTE_OK',run.id,'shots',shots.length,'ticks',run.ticks,'width',width)
    }
    assert.equal(rows.length,targets.length)
    console.log('EDGE_BOSS_OK',rows.length)
  } finally {
    await browser.close()
  }
}

if (require.main===module) main().catch(error=>{
  console.error(error)
  process.exitCode=1
})
module.exports={bundle}

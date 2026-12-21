// Run with NODE_PATH pointing to the directory containing playwright.
const fs = require('node:fs')
const path = require('node:path')
const html = path.resolve(__dirname, '../../../html')
const {build} = require(path.join(html, 'node_modules/esbuild'))
const viewport = {width:1600, height:900}

// Keep the game's own frame pipeline. Only replace the wall clock and automatic scheduling.
async function bundle() {
  const source = fs.readFileSync(path.join(html, 'main.mjs'), 'utf8')
    .replaceAll('requestAnimationFrame(frame)', 'void 0')
    .replace('Math.min(.12,Math.max(0,(now-last)/1000))', '1/60')
  if (!source.includes('let dt = 1/60') || source.includes('requestAnimationFrame(')) {
    throw Error('请检查 HTML 主循环是否已变更')
  }
  const controls = `
    window.beginCapture = id => {
      if (id===1) {
        for(let i=0;i<80;i++){
          fx.trigger({type:i?'explode':'blast',ground:true,x:420-i*9,y:330,size:33})
          fx.advance(.15,300)
        }
        if(!fx.scars.some(s=>s.crater && s.x===420 && s.y===330))throw Error('Stationary crater evicted')
        fx.advance(1/60,790)
        if(!fx.scars.some(s=>s.crater && s.x===420 && s.y===820))throw Error('Ground motion mismatch')
        fx.advance(1/60,901)
        if(fx.scars.length)throw Error('Expired scars')
        fx.reset()
      }
      selected = missions[id-1]
      // Only unlock the requested test route in this isolated page.
      if (id>1) records[id-1] = {stars:1,score:1,seconds:1}
      mode = 'playing'
      start()
      if (g.mode!=='standard' || g.aircraft.id || g.aircraft.livery || g.aircraft.support) throw Error('测试配置不符')
      let tick=0, blast, fall, crash
      window.restartCapture = () => start()
      window.advanceSight = (from,to) => {
        for(let i=from;i<=to;i++){
          Object.assign(input,{x:i>2?230:0,y:650,mouse:true,bomb:i===2||i===34||i===66,axisX:0,axisY:0})
          frame(0)
          const b=g.bombs[0]
          if(i===14 && (!b || Math.abs(b.x)>1 || g.player.x<100 || Math.abs(b.y+b.vy*b.life-350)>.1))
            throw Error('Bomb followed aircraft')
          if(i===101 && (g.player.bombs || b))throw Error('Bomb supply mismatch')
        }
      }
      const mark = ({x,y}) => ({x,y,tick,distance:g.distance,onLand:view.onLand(x,y,g.distance)})
      window.advanceCapture = () => {
        const shots=[]
        for (let i=0; i<12; i++) {
          if (mode!=='playing') throw Error('出击提前结束')
          tick++
          Object.assign(input,{x:0,y:650,mouse:true,bomb:tick===1,axisX:0,axisY:0})
          frame(0)
          const event=g.events.find(e=>e.type==='blast')
          if (event && !blast) blast=mark(event)
          if (!blast && tick>90) throw Error('未检测到投弹爆炸')
          if(blast && tick-blast.tick<=356) {
            const anchored=fx.scars.some(s=>s.crater && Math.abs(s.x-blast.x)<.01 &&
              Math.abs(s.y-blast.y-g.distance+blast.distance)<.01)
            if(blast.tick!==29 || anchored!==blast.onLand || blast.onLand!==(id!==8))throw Error('Bomb anchor '+id+' tick '+tick)
          }
          const capture=(name,impact)=>shots.push({id,name,tick,time:g.time,distance:g.distance,impact})
          if (blast && [0,30,90,180,270,300].includes(tick-blast.tick)) {
            capture(({1:'bomb',8:'water',14:'snow'})[id]+(tick-blast.tick),blast)
          }
          if (id===8) {
            const descending=g.falling.find(e=>e.kind==='bomber' && e.fall>.50 && e.y>90 && e.y<620)
            if(!fall && descending){
              fall=mark(descending)
              capture('seaFall',fall)
            }
            const seaHit=g.events.find(e=>e.type==='crash' && e.size===44 && !e.ground)
            if(fall && !crash && seaHit){
              crash=mark(seaHit)
              if(crash.onLand)throw Error('Expected water')
              capture('seaCrash',crash)
            }
            if(crash && (tick===crash.tick+30 || tick===crash.tick+46))
              capture(tick===crash.tick+30?'seaSpray':'seaFoam',crash)
          }
          if (id===1) {
            const fighter=g.falling.find(e=>e.kind==='fighter' && e.y>=150 && e.y<=600 && e.fall>.46)
            if (!fall && fighter) {
              fall=mark(fighter)
              capture('fall',fall)
            }
            const hit=g.events.find(e=>e.type==='crash' && e.ground && e.y<690)
            if (fall && tick>fall.tick && !crash && hit) {
              crash=mark(hit)
              capture('crash',crash)
            }
            if (crash && tick===crash.tick+46) capture('wreck',crash)
          }
          const done=blast && tick>=blast.tick+356 && (id===14 || (crash ? tick>=crash.tick+46 : tick>=1800 || g.status!=='playing'))
          if (done || shots.length) return {shots,done}
        }
        return {shots,done:false}
      }
    }
  `
  const result = await build({
    stdin:{contents:source+controls,resolveDir:html,sourcefile:'main.mjs'},
    plugins:[{name:'inspect-ground',setup(builder){
      builder.onLoad({filter:/[\/]effects\.mjs$/},args=>{
        const contents=fs.readFileSync(args.path,'utf8').replace('return {trigger,advance,draw','return {scars,trigger,advance,draw')
        return {contents,loader:'js'}
      })
    }}],
    loader:{'.png':'dataurl'},bundle:true,write:false,minify:true,target:'es2021'
  })
  return result.outputFiles[0].text
}

async function main() {
  const dir = process.argv[2]
  if (!dir) throw Error('请指定截图输出目录')
  const script = await bundle()
  const shell = fs.readFileSync(path.join(html,'shell.html'),'utf8')
  const {chromium} = require('playwright')
  fs.mkdirSync(dir,{recursive:true})
  const browser = await chromium.launch({channel:'msedge',headless:true})
  const captures = []
  try {
    for (const id of [1,8,14]) {
      const page = await browser.newPage({viewport,deviceScaleFactor:1})
      const errors=[]
      page.on('pageerror',error=>errors.push(error.message))
      await page.setContent(shell)
      await page.addScriptTag({content:script})
      await page.waitForFunction(()=>!document.getElementById('start').disabled,null,{timeout:90000})
      await page.evaluate(id=>window.beginCapture(id),id)
      if(id===1){
        for(const [from,to,name] of [[1,1,'sightReady'],[2,14,'sightDrop'],[15,101,'sightEmpty']]){
          await page.evaluate(([a,b])=>window.advanceSight(a,b),[from,to])
          await page.screenshot({path:path.join(dir,name+'.jpg'),quality:96,type:'jpeg'})
        }
        console.log('EDGE_AIM_OK ready, fixed drop, empty')
        await page.evaluate(()=>window.restartCapture())
      }
      for (;;) {
        const {shots,done} = await page.evaluate(()=>window.advanceCapture())
        for (const shot of shots) {
          await page.screenshot({path:path.join(dir,shot.name+'.jpg'),quality:96,type:'jpeg'})
          captures.push(shot)
          console.log(shot.name,shot.tick,shot.impact)
          fs.writeFileSync(path.join(dir,'metadata.json'),JSON.stringify({viewport,captures},null,2))
        }
        if (done) break
      }
      if(errors.length)throw Error(errors.join('\n'))
      await page.close()
    }
    if(captures.length!==25 || new Set(captures.map(c=>c.name)).size!==25)throw Error('Incomplete capture set')
    console.log('EDGE_IMPACT_OK 25 photographs, 357 steps per surface, 12 seconds stationary + 79 impacts')
  } finally {
    await browser.close()
  }
}

if (require.main===module) main().catch(error=>{
  console.error(error)
  process.exitCode=1
})
module.exports = {bundle}

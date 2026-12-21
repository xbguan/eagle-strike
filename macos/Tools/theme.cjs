// Export our HTML theme artwork at 2x. No web runtime is shipped with Unity.
const {chromium}=require('playwright')
const fs=require('node:fs')
const path=require('node:path')
const out=path.join(__dirname,'../Assets/Resources/Theme')
fs.mkdirSync(out,{recursive:true})
async function run(){
  const browser=await chromium.launch({channel:'msedge',args:['--disable-background-networking','--mute-audio']})
  try{
    const page=await browser.newPage({offline:true,viewport:{width:1600,height:900},deviceScaleFactor:2})
    const source=fs.readFileSync(path.join(__dirname,'../../html/shell.html'),'utf8')
    await page.setContent(source)
    await page.addStyleTag({content:`
      html,body,#stage{background:transparent!important}
      body *{visibility:hidden!important}
      .art,.art *{visibility:visible!important}
      .art small,.art #mission,.art #mission *,.art #summary,.art #home p{visibility:hidden!important}
      #bomb{position:absolute!important}
      #bomb span{visibility:hidden!important}
      #menu h1{white-space:nowrap}
    `})
    await page.evaluate(()=>{
      const el=id=>document.getElementById(id)
      for(const id of ['options','pause','difficulty','combat','tools','home','full','sound','hangar','campaign','dialog'])el(id).hidden=false
      for(const id of ['start','choose','survive','garage'])el(id).disabled=false
      el('difficulty').innerHTML='<option>战役 · 标准</option>'
      el('equipped').textContent='隼式 · 160 零件'
      el('best').textContent='每五波挑战首领'
      el('summary').textContent='0 / 22 已通关　★ 0 / 66'
      el('bomb').querySelector('span').textContent='3'
    })
    const capture=async(name,sel,pad=0)=>{
      const clip=await page.evaluate(({sel,pad})=>{
        document.querySelectorAll('.art').forEach(el=>el.classList.remove('art'))
        const list=Array.from(document.querySelectorAll(sel))
        const boxes=list.map(el=>{el.classList.add('art');return el.getBoundingClientRect()})
        const x=Math.max(0,Math.floor(Math.min(...boxes.map(b=>b.x))-pad))
        const y=Math.max(0,Math.floor(Math.min(...boxes.map(b=>b.y))-pad))
        return {x,y,width:Math.min(1600-x,Math.ceil(Math.max(...boxes.map(b=>b.right))+pad)-x),
          height:Math.min(900-y,Math.ceil(Math.max(...boxes.map(b=>b.bottom))+pad)-y)}
      },{sel,pad})
      console.log(name,clip)
      await page.screenshot({path:path.join(out,name+'.png'),omitBackground:true,clip})
    }
    await capture('Emblem','.brand,#menu h1',22)
    await capture('Guide','#guide',4)
    await capture('Base','#baseNav',1)
    await capture('Routes','#choose',6)
    for(const [key,title] of Object.entries({Launch:'开始出击',Retry:'再度出击',Practice:'自由练习'})){
      await page.locator('#start span').evaluate((el,s)=>el.textContent=s,title)
      await capture(key,'#start',9)
    }
    for(const id of ['options','sound','full','pause','bomb','closeMap'])await capture(id,'#'+id,0)
    await page.locator('#musicSlash').evaluate(el=>el.style.display='block')
    await capture('muted','#sound')
    for(const [i,name] of ['训练','标准','精英'].entries()){
      await page.locator('#difficulty option').evaluate((el,s)=>el.textContent='战役 · '+s,name)
      await capture('mode'+i,'#difficulty')
    }
    for(const id of ['#mission','#mission span','#home p','#summary','#garage small','#survive small','#start','#garage','#survive'])
      console.log(id,await page.locator(id).boundingBox())
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1})

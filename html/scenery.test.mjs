import test from 'node:test'
import assert from 'node:assert/strict'
import { Scene } from 'three'
import { missions } from './campaign.mjs'

// Keep the real Three geometry and skip only the canvas paint calls in Node.
const canvas=new Proxy({}, {get:()=>()=>canvas})
globalThis.document={createElement:()=>({getContext:()=>canvas})}
const {createTerrain,depth,height}=await import('./terrain.mjs')
const bytes=a=>Buffer.from(a.buffer,a.byteOffset,a.byteLength)
const backup=a=>Buffer.from(bytes(a))
const scene=new Scene()
const terrain=createTerrain(scene)
const center=s=>s.y*height-s.z*depth-180
const hit=(s,type='crash',size=.5)=>terrain.destroy({type,size,x:s.x,y:220},center(s))

for(const mission of missions) test('Destruction and restart · '+mission.id,()=>{
  terrain.select(mission)
  const chunks=scene.children.filter(mesh=>mesh.userData.buildings)
  assert.equal(chunks.length,10)
  const sites=chunks.flatMap(mesh=>mesh.userData.buildings)
  assert.ok(sites.length)
  const kinds={}
  let trees=0
  for(const {geometry,userData} of chunks) {
    const {buildings,canopy}=userData
    const attrs=Object.values(geometry.attributes)
    const baseline=attrs.map(attr=>backup(attr.array))
    for(const s of buildings) {
      kinds[s.kind]=(kinds[s.kind]||0)+1
      assert.ok(['buoy','metal','span','tank','timber','masonry','stack'].includes(s.kind))
      const hits=hit(s)
      assert.equal(hits.length,s.kind==='buoy'?0:1)
      if(s.kind==='span') assert.equal(hits[0].splash,true)
      assert.equal(hit(s).length,0)
      for(const [i,attr] of attrs.entries()) {
        const now=bytes(attr.array)
        const stride=attr.itemSize*attr.array.BYTES_PER_ELEMENT
        const start=s.start*stride,end=start+s.count*stride
        assert.ok(now.subarray(0,start).equals(baseline[i].subarray(0,start)))
        assert.ok(now.subarray(end).equals(baseline[i].subarray(end)))
        if(attr===geometry.attributes.position) {
          assert.ok(!now.subarray(start,end).equals(baseline[i].subarray(start,end)))
          const p=attr.array.subarray(s.start*3,(s.start+s.count)*3)
          assert.ok(p.every(Number.isFinite))
          const radius=Math.hypot(s.w,s.d)+s.h+2
          if(s.kind==='buoy') assert.ok(p.every(v=>v===0))
          else for(let k=0;k<p.length;k+=3) {
            if(Math.abs(p[k]-s.x)>radius || Math.abs(p[k+2]-s.z)>radius)
              assert.fail(`Detached ${s.kind} rubble at ${p[k]},${p[k+2]} from ${s.x},${s.z}`)
          }
          const ys=p.filter((v,i)=>i%3===1)
          if(s.kind==='span') assert.ok(Math.min(...ys)<0 && Math.max(...ys)>=s.y)
          if(s.kind==='tank') assert.ok(Math.max(...ys)<s.y+s.h*.6)
          if(s.kind==='stack') assert.ok(Math.max(...ys)<=s.y+14)
          if(s.kind==='timber') assert.ok(Math.max(...ys)<=s.y+4)
          if(s.kind==='metal') assert.ok(Math.max(...ys)<s.y+s.h)
          if(s.kind==='buoy') assert.ok(Math.max(...ys)<=0)
        }
      }
      terrain.select(mission)
      attrs.forEach((attr,i)=>assert.ok(bytes(attr.array).equals(baseline[i])))
    }
    if(!canopy) continue
    trees++
    const {position,color}=canopy.attributes
    const original=backup(position.array),green=backup(color.array)
    const x=position.getX(0),y=position.getY(0),z=position.getZ(0)
    hit({x,y,z},'blast',220)
    assert.ok(!bytes(position.array).equals(original))
    assert.ok(!bytes(color.array).equals(green))
    const once=backup(position.array)
    hit({x,y,z},'blast',220)
    assert.ok(bytes(position.array).equals(once))
    terrain.select(mission)
    assert.ok(bytes(position.array).equals(original))
    assert.ok(bytes(color.array).equals(green))
  }
  let destroyed=0
  for(const s of sites.sort((a,b)=>b.z-a.z)) {
    destroyed+=hit(s).length
    assert.equal(hit(s).length,0)
  }
  assert.equal(destroyed,sites.length-(kinds.buoy||0))
  terrain.select(mission)
  const house=sites.find(s=>s.kind==='masonry')
  if(house) {
    const n=house.w*house.d>3000?4:3
    for(let i=1;i<=n;i++) {
      const r=hit(house,'strafe')
      assert.equal(r.length,1)
      assert.equal(!!r[0].partial,i<n)
    }
    terrain.select(mission)
    assert.ok(hit(house).length)
  }
  assert.equal(trees,mission.id===13 ? 0 : 10)
  if(mission.naval) assert.ok(kinds.buoy)
  if(mission.id===4) assert.ok(kinds.span)
  if(mission.id===1) assert.equal(kinds.stack,6)
  if([5,19,21].includes(mission.id)) assert.ok(kinds.tank)
  if([12,17].includes(mission.id)) assert.ok(kinds.timber)
  if([1,5,6,9,12,18,19].includes(mission.id)) assert.ok(kinds.metal)
})

test('alpine flight trims offscreen slopes without clipping visible ground or shadows',()=>{
  terrain.select(missions[13])
  const chunks=scene.children.filter(mesh=>mesh.userData.buildings)
  const ends=chunks.map(mesh=>mesh.geometry.groups[0].count)
  let drawn=0,full=0
  for(let distance=0;distance<10240;distance+=137) {
    terrain.update(distance,0,false)
    for(const [i,mesh] of chunks.entries()) {
      if(!mesh.visible) continue
      const {start,count}=mesh.geometry.groups[0]
      assert.equal(start%3,0)
      assert.equal(count%3,0)
      assert.ok(start+count<=ends[i])
      drawn+=count
      full+=ends[i]
      const p=mesh.geometry.attributes.position.array
      for(let k=0;k<ends[i]*3;k+=9) {
        if(k>=start*3 && k<(start+count)*3) continue
        let top=Infinity,bottom=-Infinity
        for(let j=k;j<k+9;j+=3) {
          const base=depth*(mesh.position.z+p[j+2])
          top=Math.min(top,base-height*p[j+1])
          bottom=Math.max(bottom,base+depth*225/480*p[j+1])
        }
        assert.ok(top>400 || bottom< -400)
      }
    }
  }
  assert.ok(drawn<full*.65)
  terrain.update(0,0,true,true)
  for(const [i,mesh] of chunks.entries()) {
    const group=mesh.geometry.groups[0]
    assert.equal(group.start,0)
    assert.equal(group.count,ends[i])
  }
})

const {unlocked,nextMission,sideMission,sideTask,objectiveMet,ratings,recordVictory,awardSortie,flightAccess}=await import('./campaign.mjs')
const {createGame,step}=await import('./combat.mjs')
const {readHangar}=await import('./hangar.mjs')

test('campaign access follows wins, preserves old records and resumes at the first gap',()=>{
  const records={}
  assert.deepEqual(missions.filter(m=>unlocked(m,records)),[missions[0]])
  const win={stars:1,score:5000,seconds:90}
  records[6]=win
  assert.deepEqual(missions.filter(m=>unlocked(m,records)).map(m=>m.id),[1,6,7])
  for(const m of missions) {
    if(records[m.id]) continue
    assert.equal(nextMission(records),m)
    assert.equal(unlocked(m,records),true)
    records[m.id]=win
  }
  assert.equal(nextMission(records),missions[0])
})

test('a fresh campaign gates main and side launches even via a direct link',()=>{
  for(const mode of ['standard','veteran','training']) {
    const records={}
    for(const m of missions) {
      const side=sideMission(m,mode)
      if (m.id>1) {
        const access=mode==='training' ? 'practice' : 'locked'
        assert.equal(flightAccess(m,{},mode),access)
        assert.equal(flightAccess(side,{},mode),access)
      }
      assert.equal(flightAccess(m,records,mode),'open')
      assert.equal(flightAccess(side,records,mode),'open')
      records[m.id]={stars:1}
    }
  }
})

test('short routes keep warnings clear of the boss approach at every difficulty',()=>{
  const originals=structuredClone(missions)
  for(const m of missions) for(const mode of ['training','standard','veteran']) {
    const side=sideMission(m,mode)
    const g=createGame(1200,m.id,undefined,mode,side)
    const run=m.code+' '+mode
    assert.equal(side.side,true)
    assert.equal(side.assignment.kind,m.assignment.kind)
    assert.ok(side.duration>=30 && side.duration<=50 && side.duration<m.duration,run)
    assert.ok(g.waves.every(([at])=>at<side.duration-5),run)
    assert.ok(side.targets.every(([d],i)=>d<side.duration*95-500 && (!i || d>side.targets[i-1][0])),run)
    if(side.breachQuota) {
      assert.ok(side.targets.filter(t=>t[3]).length>side.breachQuota,run)
      assert.ok(side.targets.length>side.quota,run)
    }
    assert.equal(side.encounters.some(cue=>cue[2]!=null),mode!=='training',run)
    // Hold fire so every linked attack has to run through both warnings.
    g.player.invuln=100
    g.player.cooldown=100
    let replies=0
    while(!g.bossSpawned && g.status==='playing' && g.time<side.duration+1) {
      const prior=g.tactic
      step(g,1/60)
      if(g.tactic!==prior && g.tactic?.follow) replies++
      if(g.tactic!==prior && prior) assert.ok(prior.fired,run)
      if(g.time>=side.duration-3) assert.equal(g.tactic,null,run)
    }
    assert.equal(replies,side.encounters.filter(cue=>cue[2]).length,run)
    assert.equal(g.nextEncounter,side.encounters.length,run)
    assert.equal(g.nextTarget,side.targets.length,run)
    assert.equal(g.enemies.find(e=>e.kind==='boss')?.bossType,m.bossType,run)
  }
  assert.deepEqual(missions,originals)
})

test('short routes can earn the assignment once without campaign records or daily rewards',()=>{
  const h=readHangar()
  const records={}
  for(const m of missions) {
    const side=sideMission(m,'training')
    const g=createGame(380,m.id,undefined,'training',side)
    const daily={id:m.id,day:1000}
    while(g.status==='playing' && g.time<90) {
      const target=g.enemies.find(e=>e.kind==='boss') || g.enemies.filter(e=>e.y<495).sort((a,b)=>b.y-a.y)[0]
      const item=g.pickups.find(p=>p.y>470 && p.y<680)
      const bomb=g.breaches<side.breachQuota && g.enemies.some(e=>
        e.armored && e.y>90 && Math.hypot(e.x-g.player.x,e.y+346-g.player.y)<190)
      step(g,1/60,{x:item?.x ?? target?.x ?? 0,y:item?.y ?? 630,bomb})
    }
    assert.equal(g.status,'won',m.code)
    assert.ok(objectiveMet(g),m.code+' objective '+g.progress+'/'+side.quota)
    assert.ok(sideTask(g).met,m.code+' '+sideTask(g).text)
    awardSortie(h,g,daily)
    assert.equal(g.bonus,60,m.code)
    assert.equal(h.side[m.id-1],true)
    const retry={...g,bonus:undefined}
    awardSortie(h,retry,daily)
    assert.equal(retry.bonus,0)
    assert.equal(ratings(g),0)
    recordVictory(records,g)
  }
  assert.deepEqual(records,{})
  assert.equal(h.daily,0)
})

test('practice never grants stars or assignment parts, only a matching daily trial pays once',()=>{
  const h=readHangar()
  const records={}
  const daily={id:2,day:1000}
  for(const [id,trial,expected] of [[2,false,0],[3,true,0],[2,true,100],[2,true,0]]) {
    const g=createGame(1200,id)
    Object.assign(g,{practice:true,trial,status:'won',time:70,score:25000})
    assert.ok(sideTask(g).met)
    awardSortie(h,g,daily)
    assert.equal(g.bonus,expected)
    assert.equal(g.sideAward,false)
    assert.equal(h.side[id-1],false)
    assert.equal(ratings(g),0)
    recordVictory(records,g)
  }
  assert.deepEqual(records,{})
  assert.equal(h.daily,daily.day)
  assert.equal(h.parts,260)
})

test('launch flyby uses the full surface without repainting the first flight frame',async()=>{
  const {OrthographicCamera}=await import('three')
  const camera=new OrthographicCamera(-640,640,400,-400)
  let paints=0
  const renderer={
    domElement:{width:1920,height:1080,addEventListener(){}},
    extensions:{has:()=>true},capabilities:{maxTextureSize:4096},
    setRenderTarget(){},render(){paints++}
  }
  for (const id of [14,21,22]) {
    terrain.select(missions[id-1])
    terrain.update(0,0,true)
    const mesh=scene.children.find(m=>m.userData.ground && m.visible)
    const surface=mesh.material[0]
    const before=paints
    terrain.cache(renderer,camera,0,true)
    assert.equal(paints,before+1)
    const cached=mesh.material[0]
    assert.notEqual(surface,cached)
    terrain.update(55,0,false,true)
    assert.equal(mesh.material[0],surface)
    terrain.update(0,0,false)
    terrain.cache(renderer,camera,0,true)
    assert.equal(mesh.material[0],cached)
    assert.equal(paints,before+1)
  }
})

test('native ground cache covers wraps, retries, resizing, restored contexts and chapter changes',async()=>{
  const {OrthographicCamera,Mesh,MeshBasicMaterial,BufferGeometry}=await import('three')
  const {groundCache}=await import('./ground-cache.mjs')
  const surface=new MeshBasicMaterial()
  const update=groundCache(surface)
  const camera=new OrthographicCamera(-640,640,400,-400)
  let restored,painted=0,output,float=true
  const renderer={
    domElement:{width:1920,height:1080,addEventListener(kind,f){
      assert.equal(kind,'webglcontextrestored')
      restored=f
    }},
    extensions:{has:()=>float},capabilities:{maxTextureSize:4096},
    setRenderTarget(target){output=target},
    render(pass) {
      assert.equal(pass.children.length,1)
      const {y,w}=output.scissor
      assert.ok(y>=0 && y+w<=output.height && w>0)
      painted+=w
    }
  }
  const mesh=new Mesh(new BufferGeometry(),[surface])
  mesh.userData.ground=true
  const chunks=[mesh]
  function paint(row,terrain=chunks) {
    painted=0
    update(renderer,camera,terrain,row*800/renderer.domElement.height,true)
    assert.equal(output,null)
    return painted
  }
  assert.equal(paint(8),1098)
  assert.equal(paint(0),1098)
  assert.equal(paint(0),0)
  for(let i=1;i<3500;i+=3) {
    camera.position.x=Math.sin(i)*8
    assert.ok(paint(i)<=21)
    assert.notEqual(mesh.material[0],surface)
  }
  restored()
  assert.equal(paint(3500),1098)
  assert.equal(paint(3500,[mesh]),1098)
  renderer.domElement.height=720
  assert.equal(paint(4000),734)
  float=false
  assert.equal(paint(4000),0)
  assert.equal(mesh.material[0],surface)
  float=true
  assert.equal(paint(4000),734)
})

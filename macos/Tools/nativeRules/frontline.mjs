// [route distance, side of the watercourse, emplacement x, battery type].
// Surveyed clearances include the footprint, not just the pivot.
const banks={
  1:[[3790,-1,-345,'mg'],[4100,1,255]],
  4:[[1304,1,499],[2858,-1,269,'mg'],[3938,1,500,'mg']],
  7:[[1627,-1,-430],[1627,1,350,'mg'],[3176,-1,-310,'mg'],[3176,1,310]],
  9:[[1430,-1,-350,'mg'],[1430,1,390],[3349,-1,-310],[4791,1,310,'mg']],
  13:[[1217,-1,-510],[1217,1,370,'mg'],[2973,-1,-360,'mg'],[2973,1,550],[4646,-1,-370],[4646,1,430,'mg']],
  14:[[1336,-1,-310,'mg'],[3222,1,330],[4871,-1,-360],[4871,1,310,'mg']],
  16:[[1529,-1,-360,'mg'],[1529,1,590],[3280,-1,-540],[3280,1,520,'mg'],[4504,-1,-490]],
  19:[[1623,-1,-470],[1623,1,330,'mg'],[3678,-1,-440,'mg'],[3678,1,330],[5341,-1,-310],[5341,1,470,'mg']]
}
// Ground tracks end inside the shoreline even at the widest bend.
const patrols={
  1:[[3750,365,-114,66]],
  4:[[2290,580,-114,66],[2405,205,114,-66]],
  7:[[2290,-365,114,0],[2290,405,-114,66]],
  9:[[2550,-435,114,-66],[2550,395,-114,66]],
  13:[[3780,-365,114,66],[3780,475,-114,66]],
  14:[[3850,-365,114,-66],[3850,365,-114,0]],
  16:[[2645,-545,114,66]],
  19:[[2590,-525,114,-66],[2590,455,-114,-66]]
}
const lamps={9:[[980,-420],[2280,470],[3850,-465],[5220,455]],15:[[1250,360],[2660,-415],[4210,420],[5650,-355]]}
const posts={1:2060,2:1540,3:3181,4:1914,5:3440,6:4933,12:3371,14:2489,15:5104,17:4058,18:2774,20:4777,21:4793,22:5984}

export function deployFront(g,spawn){
  const id=g.mission.id
  const line=banks[id],lights=lamps[id],armour=patrols[id]
  while(armour && armour[g.nextPatrol]?.[0]<=g.distance+480){
    const [D,x,driveX,driveY]=armour[g.nextPatrol++]
    if(Math.abs(x)>g.width*.5-90)continue
    const driveLength=Math.hypot(driveX,driveY/Math.sqrt(.75))
    spawn(g,'tank',x,400+g.distance-D,{D,stopX:x,driveX,driveY,driveLength,
      driveAt:-.5,angle:Math.atan2(driveX,driveY/Math.sqrt(.75)),patrol:true,role:'heavy',
      hp:11,maxHp:11,cooldown:2.35})
  }
  while(line && line[g.nextBank]?.[0]<=g.distance+480){
    const [D,bankSide,x,mg]=line[g.nextBank++]
    if(Math.abs(x)>g.width*.5-44)continue
    spawn(g,'fort',x,400+g.distance-D,{D,bankSide,role:mg?'twinMG':'',barrel:-1,
      cooldown:bankSide<0?2.45:3.05})
  }
  while(lights && lights[g.nextLamp]?.[0]<=g.distance+480){
    const [D,x]=lights[g.nextLamp++]
    if(Math.abs(x)<=g.width*.5-44)spawn(g,'depot',x,400+g.distance-D,{D,role:'lamp',hp:7,maxHp:7})
  }
}

export function manPost(g,base,e){
  if((g.mission.id===21 && base===5213 || g.mission.id===22 && base===6411) && e.kind==='fort'){
    e.role='longGun'
    e.hp=e.maxHp=31
    return
  }
  if(posts[g.mission.id]!==base || e.kind!=='depot' || e.role)return
  if(g.mission.id>=12 && g.mission.id!==14){
    e.role='roofRocket'
    e.variant='launcher'
    e.deploy=0
    e.hp=e.maxHp=22
  }else{
    e.kind='fort'
    e.role='twinMG'
    e.barrel=-1
    e.hp=e.maxHp=16
  }
  e.roofBroken=false
}

// Secondary battery sequence, per mission. T: tracer rake, F: flak fan,
// S: split shell, X: diagonal scissors, R: interceptable rocket.
// A destroyed mount always drops its assigned beat, never transfers it.
const drills=[
  'TXFS','SFTX','XTSF','FTSX','STXF','XFTS','FXTS','TXRF','SXFT','RFTX','TFXS',
  'FSXT','XSTF','FTXR','SRTX','RXFT','TXSF','FXST','SXTF','RTXF','TRXF','FRXTS'
]
export function battery(g,e,fan,scale){
  if(e.y<50 || g.status!=='playing' || !e.hp)return
  if(g.lock || g.tactic){
    e.sight=null
    e.nextBeat=Math.max(e.nextBeat||0,g.time+.42)
    return
  }
  const ace=g.mode==='ace',id=g.mission.id
  const ramp=Math.min(1,(id-1)/9)
  const interval=(ace? .76-.21*ramp : g.elite?.95-.18*ramp:1.02-.18*ramp)*
    (e.phase===1?1:e.phase===2?.82:.73)*(g.sabotage==='radio'?1.3:1)*(g.silenced?1.16:1)
  if(e.nextBeat==null)e.nextBeat=g.time+.65
  if(g.time<e.nextBeat-.36)return
  const p=g.player
  if(!e.sight){
    e.sight={x:p.x+(g.elite?g.leadX:0),y:p.y}
    return
  }
  if(g.time<e.nextBeat)return
  const mark=e.sight
  e.sight=null
  e.nextBeat=g.time+interval
  const beat=e.beats||0
  e.beats=beat+1
  const drill=drills[id-1]
  const step=drill[beat%drill.length]
  const sign=beat%2?-1:1
  const speed=1+.055*ramp+(e.phase>1?.07:0)
  const n=g.elite && id>=4?3:g.elite || id>=3?2:1
  const fire=(port,weapon,count,v,spread,bias,pattern)=>{
    const mount=port && e.mounts[port<0?0:1]
    if(mount && mount.hp<=0)return
    const x=e.x+(mount?mount.offset*scale:0),y=e.y+(port?39:54)*scale
    if(p.y-y<88 || Math.hypot(p.x-x,p.y-y)<175 || mark.y<=y+55)return
    const a=Math.atan2(mark.x+bias-x,mark.y-y)
    fan(g,e,x,y,count,v*speed,spread,a,pattern,weapon,port)
  }
  // Centre breech remains usable after both sides are dismantled.
  // In the last phase the central gun brackets the previous firing lane.
  // The slow pair arrives behind the main salvo with a gap down the middle.
  if(e.phase>1 && (id>=4 || step==='X') && (step!=='F' || ace)){
    fire(0,'flak',g.elite?4:2,167,.21,0,'follow')
  }
  if(step==='T'){
    fire(0,'tracer',n+2,356,.124,0,'burst')
    if(id>=3)fire(-sign,'flak',3,198,.188,sign*42,'arc')
    fire(sign,'tracer',n,296,.16,-sign*84,'burst')
  }else if(step==='F'){
    fire(0,'flak',g.elite?9:5,178,.207,0,'arc')
    if(id>=4)fire(sign,'tracer',ace?3:2,345,.13,-sign*55,'burst')
  }else if(step==='X'){
    for(const side of [-1,1])fire(side,'shell',n+1,side===sign?289:221,.156,-side*93)
    if(g.elite || e.phase>1 || id===1)fire(0,'tracer',g.elite?5:3,332,.147,0,'burst')
  }else if(step==='R'){
    fire(0,'shell',1,317,0,0,'missile')
    fire(-sign,'flak',g.elite?5:3,169,.238,sign*65)
  }else{
    fire(0,'shell',n+2,246,.167,sign*46,'arc')
    if(g.elite || id>=4)fire(sign,'tracer',2,335,.145,-sign*76,'burst')
  }
}

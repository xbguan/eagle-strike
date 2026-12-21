// All north coordinates are in projected combat units. Landmarks use local
// East / altitude / Z coordinates, exactly like the original valley meshes.
const clamp = value => Math.max(0,Math.min(1,value))
const sides = [-1,1]
const depth = Math.cos(Math.PI/6)

// Keep shoulders, wheel ruts and foundations in the mipmapped ground plan.
function trace(ctx,points,layers) {
  ctx.save()
  ctx.lineJoin=ctx.lineCap='round'
  ctx.beginPath()
  for(const p of points) ctx.lineTo(...p)
  for(const [width,tint] of layers) {
    ctx.lineWidth=width
    ctx.strokeStyle=tint
    ctx.stroke()
  }
  ctx.restore()
}

export function hardstand(ctx,x,d,snow=false) {
  ctx.save()
  ctx.translate(x,d)
  ctx.beginPath()
  for(const p of [[-41,-24],[-33,-32],[25,-34],[40,-26],[38,21],[31,32],[-26,34],[-39,25]]) ctx.lineTo(...p)
  ctx.closePath()
  ctx.lineWidth=9
  ctx.strokeStyle=snow ? '#d9e2ed62' : '#72553554'
  ctx.stroke()
  ctx.fillStyle=snow ? '#8b8782ed' : '#92836ef4'
  ctx.fill()
  ctx.clip()
  ctx.rotate(.16*Math.sin(d))
  ctx.fillStyle='#302c263d'
  for(const k of [-23,0,23]) ctx.fillRect(-45,k,90,1.6)
  for(const k of [-24,7,36]) ctx.fillRect(k,-38,1.6,76)
  ctx.fillStyle='#dac39973'
  for(const sign of sides) {
    ctx.fillRect(-30,sign*25,19,2)
    ctx.fillRect(13,sign*25,16,2)
  }
  ctx.restore()
}

function windmill(m,x,z) {
  m.site(x,24,z,46,46,76,0,()=>{
    m.cone(x,24,z,22,53,0xc9b59c,10,.53)
    m.cone(x,77,z,16,16,0x734236,10,.11)
    m.block(x,24,z+20,9,17,4,0x4c3b2e)
    for(let i=0;i<4;i++) {
      const t=i*Math.PI/2+.7+.23*Math.cos(x)
      const p=(a,b)=>[x+Math.cos(t)*a-Math.sin(t)*b,76+Math.sin(t)*a+Math.cos(t)*b,z+24]
      m.wall(p(0,-1),p(47,-1),p(47,1),p(0,1),0x554436)
      m.wall(p(15,1),p(47,1),p(47,10),p(15,5),0xeee5cf)
    }
    m.block(x-1,73,z+18,6,6,20,0x584538)
  })
}

// A freight cut through the east rim leads to the quarry floor. The same
// contour defines both the benches in the mesh and the exclusion for trees.
function quarry(x,d) {
  const r=Math.hypot((x+462+40*Math.sin(d*.008))/205,(d-934)/502)
  return r+.046*Math.cos(x*.035+d*.027)+.043*Math.sin(x*.06-d*.017)
}

function loadingBay(m,x,z) {
  const steel=0x484944
  for(const dx of [-38,38]) {
    for(const dz of [-22,22]) {
      m.block(x+dx,24,z+dz,5,36,5,steel)
      m.wall([x+dx,27,z+dz],[x+dx,31,z+dz],[x+dx,60,z-dz],[x+dx,56,z-dz],0x6e5d46)
    }
    m.block(x+dx,60,z,8,5,50,0x88643f,0xc99c5d)
  }
  for(const dz of [-20,20]) m.block(x+4,65,z+dz,123,6,6,0x87603a,0xc69759)
  m.block(x+7,70,z,17,5,48,0x544431,0x87704e)
  m.cone(x+7,43,z,8,20,0x6f655c,8,2.1)
  m.cone(x+7,63,z,15,4,0x403b33,8,.56)
}

function beacon(m,x,z,light) {
  m.cone(x,20,z,28,9,0x706a62,12,.79)
  for(let i=0;i<4;i++) m.cone(x,29+i*15,z,15-i*1.7,15,i%2 ? 0xa44432 : 0xeae0c8,16,.89)
  m.cone(x,89,z,13,4,0x383638,16,1)
  m.cone(x,93,z,8,11,light,12,1)
  m.cone(x,104,z,11,9,0x694432,12)
  m.block(x,113,z,1,9,1,0x372f28)
}

function pier(m,x,z,side,crane) {
  const iron=0x504b42, deck=0x9a8260, paint=0xbe8146
  m.block(x+side*25,13,z,174,8,35,iron,deck)
  m.block(x-side*52,13,z,25,8,136,iron,deck)
  for(let i=-5;i<=6;i++) {
    const u=x+i*11*side
    m.block(u,21,z,1,.35,35,iron)
    for (const dz of sides) m.block(u,0,z+dz*16,2,24,2,iron)
  }
  if (!crane) return
  m.site(x,21,z,34,31,95,0,()=>{
    for (const a of sides) for (const b of sides) m.block(x+a*11,21,z+b*12,4,52,4,iron)
    m.block(x,73,z,33,6,32,paint)
    m.block(x+side*17,79,z,15,13,23,iron)
    m.block(x,79,z,9,37,10,paint)
    m.block(x-side*24,81,z,125,5,9,paint)
    for (const q of [-3,3]) {
      m.wall([x,116,z+q],[x-side*84,86,z+q],[x-side*84,84,z+q],[x,114,z+q],iron)
      m.block(x-side*82,44,z+q,1,39,1,iron)
    }
    m.block(x-side*82,37,z,11,9,11,0x6a3f21)
  },'metal')
}

function plant(m,x,z,side,oil,quayside=false) {
  m.block(x,quayside ? -2 : 23,z,133,quayside ? 27 : 2,180,0x7d7462)
  if(oil) {
    for(const s of sides) {
      m.block(x+s*63,25,z,3,7,178,0x5b5853,0xa4957c)
      m.block(x+s*4,29,z,3,3,165,0x50392b,0xd09960)
    }
    for(const dz of [-77,-22,33,86]) m.block(x,25,z+dz,14,4,3,0x434440)
  }
  for (const dz of [-54,4,62]) {
    if (oil) {
      for (const u of [-30,30]) {
        m.site(x+u,25,z+dz,48,48,37,0,()=>{
          m.cone(x+u,25,z+dz,24,30,0x666963,16,1)
          m.cone(x+u,51,z+dz,24.5,3,0xb86a36,16,1)
          m.cone(x+u,55,z+dz,24,7,0xd0caba,16,.27)
          m.block(x+u,62,z+dz,4,2,4,0x555554)
          m.block(x+u*.36,30,z+dz,13,3,3,0x764d38,0xcfb477)
          m.block(x+u,25,z+dz+24,5,30,1,0x373a36)
          for(let h=28;h<56;h+=4) m.block(x+u,h,z+dz+25,5,1,1,0xbcb395)
        },'tank')
      }
    } else {
      m.site(x,25,z+dz,111,49,26,0,()=>{
        m.house(x,25,z+dz,111,49,26,0x756d68,0,true)
        for (const u of [-32,0,32]) m.block(x+u,57,z+dz,23,2,9,0x3c4e50)
        m.block(x,25,z+dz+25,25,20,1,0x34312c)
        if (dz!==62) {
          const u=x+side*53
          m.cone(u,25,z+dz,9,74,0x935038,12,.7)
          m.cone(u,99,z+dz,7,5,0x342822,12,1)
        }
      })
    }
  }
}

function radar(m,x,z) {
  m.block(x,24,z,49,8,47,0x79776b)
  for(const side of sides) {
    m.block(x+side*10,32,z,4,49,4,0x574e47)
    m.wall([x+side*10,33,z],[x+side*10,38,z],[x-side*10,78,z],[x-side*10,73,z],0x686959)
  }
  for(let j=-6;j<6;j++) {
    const edge=(k,h)=>[x+k*6,74+h+Math.abs(k)*1.3,z+14-.65*k*k-h*.46]
    m.wall(edge(j,0),edge(j,26),edge(j+1,26),edge(j+1,0),j%2 ? 0x858982 : 0x6f7676)
    m.wall(edge(j,0),edge(j,26),edge(j+.18,26),edge(j+.18,0),0x42483f)
  }
  m.block(x,105,z,3,6,3,0xff8c45)
}

// All structures share the terrain batch. The whole installation is replaced
// together when hit, including the observation room and its supports.
function signalStation(m,x,z,control) {
  m.site(x,24,z,46,41,81,0,()=>{
    const steel=0x494a41
    m.block(x,24,z,46,5,41,0x635f56,0xbfb393)
    if (control) {
      m.block(x,29,z,26,53,23,0xd7caaa)
      for (let i=0;i<4;i++) {
        m.block(x,35+i*12,z+11.8,20,4,1,0x404a4e)
        m.block(x,39+i*12,z+12.3,23,1,3,0xb4a588)
      }
    } else {
      for (const a of sides) for (const b of sides) {
        m.block(x+a*12,29,z+b*12,3,54,3,steel)
        for(const y of [29,55]) {
          m.wall([x+a*12,y,z+b*12],[x+a*12,y+3,z+b*12],
            [x-a*12,y+26,z+b*12],[x-a*12,y+23,z+b*12],steel)
        }
      }
    }
    m.block(x,81,z,42,4,36,steel,0xc6b08b)
    m.block(x,85,z,33,13,26,0x305063)
    for (let i=-2;i<=2;i++) m.block(x+i*8,85,z+13,1.4,13,1.4,0xb5b2a3)
    m.block(x,98,z,37,3,29,0x3f4441,control ? 0xb7b0a6 : 0x716254)
    m.block(x-11,101,z-5,2,16,2,steel)
    m.block(x-11,117,z-5,3,2,3,0xff9456)
    m.block(x+8,101,z+2,12,3,9,0x776c59)
  })
}

function silos(m,x,z,snow) {
  m.site(x,24,z,72,56,68,0,()=>{
    m.block(x,24,z,72,2,56,0x928475)
    for(const side of sides) {
      const u=x+side*16
      m.cone(u,26,z,15,49,0xb9b4a1,12,1)
      for(const y of [35,58,73]) m.cone(u,y,z,15.5,1.7,0x5a5044,12,1)
      m.cone(u,75,z,16,9,snow ? 0xe5ecef : 0x81553d,12,.18)
      m.block(u,27,z+15,3,46,1,0x6d6453)
    }
    m.block(x,26,z-16,12,64,12,0x84715d,0x413f36)
    m.block(x,88,z-7,41,4,7,0x8f8d82)
  })
}

function arcades(m,x,z) {
  m.site(x,24,z,119,85,79,0,()=>{
    const stone=0xd3b895, copper=0x66837b
    m.block(x,24,z,121,4,88,0x837965,0xae9781)
    m.block(x,28,z,102,29,70,stone,0x90755c)
    m.block(x,57,z,108,4,76,0xa0866a,0xd5be91)
    for(let k=-4;k<=4;k++) {
      const u=x+11*k
      m.block(u,29,z+35.4,7,21,1,0x38312b)
      m.block(u+5.5,28,z+36,3,27,4,0xf0d7ab)
    }
    m.cone(x,61,z,35,10,stone,16,1)
    m.cone(x,71,z,36,15,copper,16,.86)
    m.cone(x,86,z,31,13,copper,16,.54)
    m.cone(x,99,z,17,5,0x809d8c,16,.2)
    m.block(x,104,z,3,9,3,0xc99d63)
    for (const a of sides) for(const b of sides) {
      const u=x+44*a,t=z+28*b
      m.block(u,61,t,16,7,16,stone)
      m.cone(u,68,t,12,12,copper,8,.12)
    }
  })
}

// Break up near-shore silhouettes with clustered, wind-sheared rock or ice.
// The footprint stays outside the centre lane used by the patrol boats.
function outcrop(m,x,z,r,ice,rand) {
  const n=5+Math.floor(rand()*4)
  const height=r*(ice ? (r>26 ? .68 : .16) : .53)+1
  const top=ice ? 0xeaf3ff : 0x9e9880
  const side=ice ? 0x87b9d2 : 0x6d6a5e
  const angle=rand()*Math.PI,cs=Math.cos(angle),sn=Math.sin(angle)
  const bias=rand()*.48-.24
  const centre=[x+cs*r*bias,height*(ice ? 1 : 1.34),z+sn*r*bias]
  const ring=[]
  for(let i=0;i<n;i++) {
    const q=(i+rand()*.55)*Math.PI*2/n
    const u=Math.cos(q)*r*(.68+rand()*.59),v=Math.sin(q)*r*(.43+rand()*.42)
    const dx=cs*u-sn*v,dz=cs*v+sn*u
    const k=ice ? (r>26 ? .66 : .94) : .61
    ring.push([[x+dx,-2,z+dz],[x+dx*k,height*(.68+rand()*.36)+u*.036,z+dz*k]])
  }
  for(let i=0;i<n;i++) {
    const [low,a]=ring[i],[bottom,b]=ring[(i+1)%n]
    m.wall(low,a,b,bottom,side,.83+rand()*.26)
    m.tri(a,centre,b,top,.84+rand()*.24)
  }
}

function quay(m,side,shore,d,next) {
  const x=side*(shore+9),z=-d/depth
  m.block(x,-1,z,24,26,32/depth,0x63635b,0xaca18a)
  // Close the return wall between berths without overlapping their top faces.
  if(next!==shore) {
    const gap=Math.abs(next-shore)-24
    if(gap>0) m.block(side*((next+shore)/2+9),-1,z-16/depth,gap,26,21,0x5a5954,0x9c9481)
  }
  m.block(x-side*12,8,z,3,14,5,0x302920)
  m.block(x,25,z,4,3,4,0x8c6851)
}

// Suspended pylons sit on the existing hillside. Cables sag between supports,
// keeping their lowest point well clear of the main flight corridor.
function cableway(m,start,altitude) {
  const support=d=>285+36*Math.cos(d*.0021)
  const steel=0x41474b
  for (let n=start;n<start+1024;n+=256) {
    const x=support(n),y=altitude(x,n),z=-n/depth
    const next=support(n+256),finish=altitude(next,n+256)
    m.block(x,y-8,z,15,14,15,0x827c73,0xcecdc2)
    m.block(x,y+6,z,5,51,5,steel)
    m.block(x,y+55,z,32,3,4,steel)
    for (let k=0;k<6;k++) {
      const path=(f,s,h)=>[x+(next-x)*f+s,
        y+(finish-y)*f+56-55*f*(1-f)+h,z-f*256/depth]
      for (const side of sides) {
        const a=k/6,b=(k+1)/6,s=12*side
        m.wall(path(a,s-1,0),path(a,s+1,0),path(b,s+1,0),path(b,s-1,0),steel)
      }
      if(k===3) {
        const [u,v,t]=path(.5,12,0)
        m.block(u,v-12,t,2,13,2,steel)
        m.block(u,v-22,t,16,12,19,0x8d3827,0xcbbca9)
        m.block(u,v-18,t,16.4,5,19.4,0x303a40)
      }
    }
  }
}

export function makeScenery(mission,landscape,districts,rand,church) {
  const {id,targets,duration}=mission
  const end=duration*95+498
  const sea=mission.naval
  const dock=[9,19].includes(id)
  const snow=[12,13,14].includes(id)
  const city=[15,17,22].includes(id)
  const airstrip={3:4,18:3,20:6,21:6}[id]
  const cropland=[3,20,21].includes(id)
  const industry=[5,6,12].includes(id)
  const rail=[6,15].includes(id)
  const forest=[2,18].includes(id)
  const tide= id===4 ? 5 : !sea ? 0 : id===10 || id===8 ? 2 : id===7 || id===9 ? 3 : snow || id===11 ? 4 : 1
  const climate=snow ? id===14 ? .48 : .69 : 0
  // The sea channel is always wide enough to fit moving targets and opens
  // into a wider basin in time for the final encounter.
  function profile(side,d) {
    if(id===4) return 70+side*(382+62*Math.sin(.003*d))
    const k=(dock ? Math.floor(d/128)*128+64 : d)+side*180+id*107
    const swell=Math.sin(k*.006)+Math.cos(k*.011+id)*.5
    const detail=Math.sin(k*.058)*14+Math.sin(k*.13)*6
    const minimum=246+288*clamp((d-end+600)/330)
    if (dock) return Math.max(minimum,(id===19 ? 355 : 305)+Math.floor(swell*2)*37)
    const base={7:295,8:445,10:357,11:580,13:358,16:308}[id]
    const spread={7:73,8:178,10:116,11:276,13:105,16:101}[id]
    // Avoid a ruler-straight waterline where the navigation channel widens.
    return Math.max(minimum+9,base+swell*spread)+detail*.65
  }
  function inlet(x,d,shore) {
    const bend=Math.abs(x)-shore-148-53*Math.sin(d*.02+x*.009)
    return Math.abs(bend)-41-18*Math.cos(d*.035)
  }
  function margin(x,d) {
    if (id===16) {
      const bank=profile(Math.sign(x),d)
      return Math.min(Math.abs(x)-bank,inlet(x,d,bank))
    }
    if (sea) return Math.abs(x)-profile(Math.sign(x),d)
    if (id===4) return Math.abs(x-382-62*Math.sin(.003*d))-70
    return 999
  }
  function altitude(x,d) {
    const edge=margin(x,d)
    if(id===6 && x<-175 && d>240 && d<1650) {
      const r=quarry(x,d)
      const cut=clamp((Math.abs(d-934)-43)/86)+clamp((-x-417)/68)
      const steps=clamp((r-.39)*12)+clamp((r-.63)*12)+clamp((r-.86)*12)
      return 24+steps*21*clamp((1.25-r)*4.8)*clamp(cut)
    }
    if(id===16 && edge<82) return -4+28*clamp((edge+17)/99)
    if(dock && edge<32) return -4+28*clamp((edge+2)/17)
    if(edge<32) return -4+28*clamp((edge+5)/37)
    const slope=sea ? 165 : id===14 || forest ? 252 : city ? 625 : 470
    const height=id===14 || id===10 ? 115 : id===8 || id===2 ? 91 : dock || id===16 ? 12 : 64
    const ridge=Math.sin(x*.03+d*.014)*.25+Math.cos(d*.02-x*.008)*.33+Math.cos(x*.041+d*.055)*.12
    const level=clamp(((sea ? edge : Math.abs(x))-slope+49*Math.sin(d*.005))/220)
    const apron=sea ? 1 : clamp((Math.abs(d-end)-85)/150)
    return 24+Math.min(102,height*Math.max(0,.61+ridge)*apron*level*level)
  }

  districts.width=1536
  districts.height=8192
  const ctx=districts.getContext('2d')
  ctx.setTransform(.8,0,0,.8,768,512)
  ctx.fillStyle='rgba(128,128,128,.5)'
  ctx.fillRect(-960,-640,1920,10240)
  const pick=a=>a[Math.floor(rand()*a.length)]
  if (!sea) {
    ctx.save()
    ctx.globalCompositeOperation='source-atop'
    const fields=id===3 ? ['#dfb756','#7f884b','#b89046','#627340','#b4a35f'] :
      industry ? ['#775b52','#675c56','#896e53','#a07c5e'] :
      forest ? ['#648187','#548074','#687462','#596864'] : ['#999362','#887958','#787564','#938b69']
    const corner=(i,j)=>[i*157+26*Math.sin(j*1.7+i*3),j*174+24*Math.cos(i*5+j)]
    for(let i=-8;i<=8;i++) for(let j=-5;j<67;j++) {
      ctx.save()
      ctx.fillStyle=pick(fields)
      if (cropland) {
        const a=corner(i,j),b=corner(i+1,j)
        ctx.beginPath()
        for(const p of [a,b,corner(i+1,j+1),corner(i,j+1)]) ctx.lineTo(...p)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle='#393d2854'
        ctx.lineWidth=4
        ctx.stroke()
        ctx.clip()
        ctx.translate(...a)
        ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+((i+j)%3 ? 0 : Math.PI/2))
        ctx.fillStyle='#422c1866'
        for(let q=-60;q<=270;q+=5) ctx.fillRect(q,-270,1.5,540)
        ctx.fillStyle='#665f3a66'
        for(const q of [27,34,91,98]) ctx.fillRect(q,-270,2.4,540)
      } else {
        ctx.translate(i*157+j%3*27,j*174)
        ctx.rotate(.13*Math.cos(i+j+id))
        ctx.fillRect(-98,-98,196,196)
      }
      ctx.restore()
    }
    ctx.restore()
  }
  const road=d=>forest || id===14 ? 90*Math.cos(d*.003)+60*Math.sin(d*.006+id) :
    32*Math.sin(.004*d+id)-44
  const reserved=new Uint8Array(384*2048)
  function lot(x,d,r,mark=false) {
    if(Math.abs(x)+r>=950 || d-r<=-640 || d+r>=9600) return false
    const l=Math.floor((x+960-r)/5),u=Math.floor((x+960+r)/5)
    for(let j=Math.floor((d+640-r)/5);j<=(d+640+r)/5;j++) {
      for(let k=l;k<=u;k++) {
        if(mark) reserved[k+j*384]=1
        else if(reserved[k+j*384]) return false
      }
    }
    return true
  }
  function access(x,d,w=13) {
    const from=road(d), length=x-from
    const path=[]
    for(let k=0;k<=16;k++) {
      const t=k/16,u=from+t*length
      const v=d+Math.sin(t*Math.PI)*Math.min(25,Math.abs(length)*.14)*Math.cos(d)
      path.push([u,v])
      lot(u,v,w*.56,true)
    }
    trace(ctx,path,[[w+6,'#705b435c'],[w,snow ? '#a9afafbd' : '#9e8a71d4'],[w*.38,'#63564066']])
  }
  if(!sea) {
    for (const [D,x] of targets) {
      const d=D-12.5
      lot(x,d,44,true)
      if(!city || id===22 && d>3456) access(x,d)
      hardstand(ctx,x,d,snow)
    }
    const highway=[]
    ctx.beginPath()
    const highwayStart=id===22 ? 3456 : city ? Infinity : -640
    for(let d=highwayStart;d<=9600;d+=16){
      ctx.lineTo(road(d),d)
      highway.push([road(d),d])
      lot(road(d),d,15,true)
    }
    for(const [w,color] of [[42,snow ? '#bac8d586' : '#73634766'],[34,snow ? '#acb0ad':'#9c8c73'],[26,'#64625d'],[21,'#736f66'],[1.7,'#d0c1a3']]) {
      if (w<2) ctx.setLineDash([12,15])
      ctx.lineWidth=w
      ctx.strokeStyle=color
      ctx.stroke()
    }
    ctx.setLineDash([])
    if(highway.length) for(const offset of [-9,-4,4,9]) {
      trace(ctx,highway.map(([x,d])=>[x+offset,d]),[[2.1,'#312e293e']])
    }
    if(id===4) for(const sign of sides) {
      const path=[]
      for(let d=-640;d<=9600;d+=12) {
        const x=382+62*Math.sin(.003*d)+sign*168
        path.push([x,d])
        lot(x,d,10,true)
      }
      trace(ctx,path,[[19,'#71634da5'],[12,'#af9978eb'],[5,'#7468547b']])
    }
  }

  const terrain=[]
  for(let i=0;i<10;i++) {
    const start=i*1024-640
    const m=landscape()
    const point=(x,d)=>[x,altitude(x,d),-d/depth]
    const stride=sea || id===14 ? 16 : 32
    for(let d=start;d<start+1024;d+=stride) {
      for(let x=-960;x<960;x+=stride) {
        const p=point(x,d),q=point(x+stride,d),r=point(x+stride,d+stride),s=point(x,d+stride)
        if(p[1]<0 && q[1]<0 && r[1]<0 && s[1]<0) continue
        const tint=id===6 && quarry(x,d)<1.18 ? 0xae764d : p[1]>43 ? 0x8d8275 : 0x6e7459
        m.wall(p,q,r,s,tint,.88+rand()*.29)
      }
    }
    m.finishSlope()
    const roof=()=>snow ? pick([0xb9c7c9,0xccd2cc,0x838b8a]) : pick([0x7c4936,0x754632,0x94503a,0x694237,0x5b605e,0x67625a])
    let runway
    if(sea) {
      // Navigation lights and lattice buoys keep speed legible on open water.
      for (const sign of sides) {
        const x=(161+8*Math.cos(i+id))*sign
        const d=start+520+sign*250
        if (d>end-460 || targets.some(([D,u])=>Math.abs(D-d)<82 && Math.abs(x-u)<48)) continue
        const z=-d/depth
        const paint=sign===1 ? 0xe16c38 : 0x68ad90
        m.site(x,0,z,18,18,24,0,()=>{
          m.cone(x,0,z,10,6,paint,8,.71)
          m.cone(x,6,z,4,14,paint,6,.39)
          m.cone(x,20,z,3,4,0xffdb87,8,1)
          m.block(x,13,z,8,2,6,0xede1c1)
        },'buoy')
      }
      for (const side of sides) {
        if (dock) {
          const roadbed=[[side*(profile(side,start)+76),start]]
          for (let d=start+16;d<start+1024;d+=32) {
            const shore=profile(side,d)
            if (shore<516) quay(m,side,shore,d,profile(side,d+32))
            const x=side*(shore+76)
            ctx.fillStyle='#857d6ff5'
            ctx.fillRect(x-72,d-16,144,32)
            ctx.fillStyle='#423b364a'
            ctx.fillRect(x-71,d-16,142,2)
            for(const k of [-36,0,36]) ctx.fillRect(x+k,d-16,1.5,32)
            roadbed.push([x,d])
            lot(x,d,66,true)
            if((d-start)%128!==80 || Math.abs(d-start-374-side*143)<108 || d>end-440) continue
            // Changed loading patterns and empty berths break up the quay.
            const bay=Math.floor((d+640)/128)+side*3
            const count=1+(bay+7)%3
            ctx.fillStyle='#c6b88c86'
            for(let j=0;j<=3;j++) ctx.fillRect(x+side*(20+j*17),d-37,1.8,74)
            for(let j=0;j<count;j++) {
              const u=x+side*(28+j*17),t=-d/depth+11*Math.sin(bay*5+j*2)
              const tint=[0x854833,0x465e63,0x938060,0x635844,0x646b66][(bay+10+j*3)%5]
              const h=(bay+j)%4===0 ? 24 : 13
              m.site(u,24,t,15,42,h,0,()=>{
                m.block(u,24,t,15,h,42,0x554940,tint)
                for(const k of [-17,17]) m.block(u,24+h,t+k,15,1,2,0x655d50)
              },'metal')
            }
          }
          roadbed.push([side*(profile(side,start+1024)+76),start+1024])
          trace(ctx,roadbed,[[28,'#b6ac94'],[24,'#66635c'],[18,'#75716c']])
        } else if(id===13) {
          // Fine blue fractures cut across the snow shelf toward open water.
          for(let j=0;j<4;j++) {
            const d=start+j*256+129+Math.cos(i*j+side*2+j)*98
            const path=[]
            const base=profile(side,d)+6
            const slope=19*Math.sin(d+side)
            for(let k=0;k<8+(i+j)%5;k++) {
              const x=side*(base+k*24+8*Math.sin(d+k))
              const v=d+k*slope+Math.cos(k*4.18+d)*12
              path.push([x,v])
              const y=v+(k===3 ? 28 : -27)
              if(k===3 || k===6) trace(ctx,[[x,v],[x+side*7,y],[x+side*36,y+7],[x+side*63,y+28*Math.sin(d)]],[[2.3,'#6396b277']])
            }
            trace(ctx,path,[[8,'#d6edf553'],[3.2,'#527f9d92'],[1.1,'#ddefff62']])
          }
        }
        if (!dock && id!==16) {
          const groups=snow ? 11 : id===10 ? 18 : 8
          for(let n=0;n<groups;n++) {
            const d=start+rand()*1024
            const edge=profile(side,d)
            if (edge>820 || d>end-430) continue
            const x=side*(edge-rand()*(snow ? 113 : 35))
            for (let k=0;k<4;k++) {
              const u=x+(rand()-.5)*71,v=d+(rand()-.5)*54
              const size=6+rand()**2*(snow ? 33 : 17)
              if (Math.abs(u)<210+size || margin(u,v)>8) continue
              outcrop(m,u,-v/depth,size,snow,rand)
            }
          }
        }
      }
      if (id===16 || id===7) {
        const marsh=id===16
        for(let j=0;j<(marsh ? 680 : 350);j++) {
          const d=start+rand()*1024
          const side=j%2 ? -1 : 1
          const x=side*(profile(side,d)+rand()*(marsh ? 265 : 42))
          const y=altitude(x,d)
          if (y<1 || y>17) continue
          const r=3+rand()*8
          const z=-d/depth
          const tint=pick([0x918740,0xa88c47,0xc4a666,0x696d3e])
          for (let k=0;k<5;k++) {
            const u=x+k*2.5,v=z+Math.sin(k*2+d)*3
            m.tri([u-2,y-2,v],[u+2,y-2,v],[u+rand()*5,y+r*(.97+.31*Math.cos(k)),v-r*.86],tint,1.7)
          }
        }
      }
      for(const side of sides) {
        const d=start+374+side*143,z=-d/depth
        const shore=profile(side,d)
        const x=(shore+62)*side
        if(dock || id===7 || id===16 && i%2===0) {
          pier(m,side*shore,z,side,dock)
          lot(x,d,132,true)
          if(dock) {
            ctx.fillStyle='#7b7569'
            ctx.fillRect(x+side*94-87,d-91,174,182)
            plant(m,x+side*101,z,side,id===19 && i%2===1,true)
          } else {
            m.block(x,-2,z,62,26,41,0x564d41,0xa79574)
            m.house(x,24,z,53,32,17,roof(),0,true)
          }
          lot(x+side*101,d,111,true)
        } else if (shore<680 && !snow && (i+side)%3===0) {
          // Tapered breakwater and a wave-facing gallery around the light.
          for (let j=0;j<8;j++) {
            const u=x-side*(j*10)
            if (Math.abs(u)<221) break
            m.block(u,-1,z+14,12,17-j*.55,23,0x484d4e,0x93887a)
            m.cone(u,0,z+29,10,11-j*.8,0x605e55,6,.46)
          }
          if(id===10 && d>duration*61) {
            m.block(x,-1,z,65,25,57,0x555753,0x979587)
            m.site(x,24,z,73,53,88,0,()=>radar(m,x,z))
          } else m.site(x,24,z,44,44,98,0,()=>beacon(m,x,z,0xffda8a))
          lot(x,d,45,true)
        }

      }
    } else {
      const d=start+550
      const z=-d/depth
      const safe=Math.abs(d-end)>290
      if(id===21 && d>duration*31 && d<duration*64 && safe) {
        const x=i%2===0 ? -323 : 323
        access(x,d,19)
        ctx.fillStyle='#767467'
        ctx.fillRect(x-85,d-97,170,194)
        plant(m,x,z,Math.sign(x),true)
        lot(x,d,106,true)
      }
      if(i===airstrip && safe) {
        const x=id===18 ? -214 : i%2===0 ? 269 : -269
        runway={x,d}
        if (id===18) {
          ctx.fillStyle='#797264'
          ctx.fillRect(-429,d-436,235,862)
          const trench=[]
          for(let j=-389;j<420;j+=104) {
            const a=231+12*Math.sin(j)
            const t=-(d+j)/depth
            m.cone(a,20,t,42,19,0x716f4e,10,.69)
            m.site(a,37,t,41,39,6,0,()=>{
              m.block(a,34,t,41,6,39,0x676557,0x85856a)
              m.block(a,35,t+20,28,2,2,0x2b2721)
              m.block(a,39,t,31,4,27,0x697252)
            },'metal')
            trench.push([a,d+j],[a+17,d+j+28],[a-14,d+j+56])
            lot(a,d+j,45,true)
          }
          trace(ctx,trench,[[23,'#8e764cb7'],[13,'#504431'],[6,'#393025']])
        }
        const side=Math.sign(x)
        ctx.fillStyle='#756f62'
        ctx.fillRect(x+side*126-68,d-282,136,618)
        ctx.fillStyle='#302b2854'
        for(let k=-280;k<=331;k+=36) ctx.fillRect(x+side*126-68,d+k,136,1.7)
        ctx.fillStyle='#5d5c56'
        ctx.fillRect(x-61,d-453,122,906)
        ctx.fillStyle='#312e2b3d'
        for(let k=-430;k<=432;k+=45) ctx.fillRect(x-61,d+k,122,1.6)
        for(const sign of sides) {
          const entry=[[x+side*21,d+sign*358],[x+side*75,d+sign*284],[x+side*75,d]]
          trace(ctx,entry,[[23,'#706e64'],[2,'#cfb77a']])
          for(let j=0;j<5;j++) {
            ctx.fillStyle='#1d1a1836'
            ctx.fillRect(x+sign*(6+j*3),d+sign*281-69+j*9,2.3,102-j*7)
          }
        }
        ctx.fillStyle='#dfd4b9'
        for(let k=-408;k<=408;k+=34)ctx.fillRect(x-1,d+k,3,16)
        for(const s of sides) for(let j=-4;j<=4;j++) ctx.fillRect(x+10*j-2,d+s*410,5,37)
        for(let j=-398;j<=398;j+=32) lot(x,d+j,69,true)
        for (const sign of sides) {
          ctx.fillStyle='#bebba0'
          ctx.fillRect(x+sign*54-1,d-447,2,894)
          ctx.fillStyle='#25221f59'
          for (const lane of [6,9]) ctx.fillRect(x+sign*lane,d-351,2,715)
        }
        const apron=x+Math.sign(x)*130
        const apronZ=z-220
        // A runway with a raised glazed control room and a connected apron.
        ctx.fillStyle='#756f62'
        ctx.fillRect(Math.min(apron,x)-47,d+143,224,74)
        signalStation(m,apron,apronZ,true)
        lot(apron,d+220*depth,37,true)
        for(let j=-300;j<=300;j+=160) {
          const roof=j<0 ? 0x787669 : 0x636865
          m.house(x+Math.sign(x)*130,24,z+j,109,85,27,roof,Math.PI/2,true)
          lot(x+Math.sign(x)*130,d-j*depth,64,true)
        }
      }
      if(industry) {
        const a=i%2 ? 1 : -1
        if(id===6 && i===1) {
          const floor=-441
          access(floor,d,24)
          ctx.fillStyle='#a1876c'
          ctx.fillRect(floor-62,d-108,124,216)
          for(let j=-3;j<=3;j++) {
            const t=d+j*31
            ctx.fillStyle='#53463869'
            ctx.fillRect(floor-54,t,105,3)
            if(Math.abs(j)<2) continue
            const x=floor-32+21*(j%3)
            m.cone(x,24,-t/depth,24,22,0x6c5949,7,.22)
          }
          m.site(floor,24,z,98,50,51,0,()=>loadingBay(m,floor,z),'metal')
        }
        if (id===5 && safe) {
          ctx.fillStyle='#655649'
          ctx.fillRect(-476,d-461,309,909)
          ctx.fillStyle='#413c38'
          ctx.fillRect(-382,d-413,204,805)
          for(let j=-372;j<=396;j+=92) {
            const u=-268+(j%3)*16,t=-(d+j)/depth
            for (let k=0;k<7;k++) {
              const r=21+rand()*37
              m.cone(u+rand()*66-33,24,t+rand()*54-27,r,r*.67,pick([0x23272b,0x3a3937,0x343338]),8,.21)
            }
            lot(u,d+j,81,true)
          }
          for (let j=-3;j<=3;j++) {
            const u=-416,t=z+j*135
            m.site(u,24,t,42,42,105,0,()=>{
              m.cone(u,24,t,21,13,0x6f6b63,14,.75)
              for (let k=0;k<5;k++) m.cone(u,37+k*18,t,15-k,18,k%2 ? 0xc4c3ab : 0x973728,14,.93)
              m.cone(u,127,t,11,2,0x352b26,14,1)
              m.block(-393,53,t,44,5,9,0x50483d,0x94816a)
            },'stack')
            lot(u,d-j*135*depth,39,true)
            for(const s of sides) {
              m.block(-370+s*7,24,t,3,39,4,0x605548)
              m.block(-370+s*7,63,t,2,5,135,0x78513b)
            }
            m.block(-370,60,t,14,4,135,0x50483d,0x977557)
          }
        }
        if(safe) {
          const x=id===5 ? 330 : 330*a
          access(x,d-61,17)
          ctx.fillStyle=snow ? '#949696cf' : '#7f6d58ef'
          ctx.fillRect(x-88,d-121,176,242)
          if(id===12) {
            // Cut spruce logs stacked by the mill's loading platform.
            for(const sign of sides) for(let k=0;k<3;k++) {
              const u=x-51+k*51,t=z+sign*118
              m.site(u,24,t+10,43,24,7,0,()=>{
                for(let j=0;j<5;j++) {
                  m.block(u,24,t+j*5,43,6,4,0x795439,0x986c45)
                  m.block(u,30,t+j*5,38,1,3,0xb8c8ce)
                }
              },'timber')
            }
          }
        }
        ctx.fillStyle=snow ? '#8e9596cc' : '#726151d4'
        ctx.fillRect(213,start,30,1024)
        if(id===6 && safe) {
          const path=[[228,d-390],[187,d-271],[187,d+266],[228,d+382]]
          trace(ctx,path,[[23,'#756859'],[15,'#51473e'],[12,'#b0a393'],[8,'#645648']])
          for(let j=-274;j<=267;j+=13) lot(187,d+j,13,true)
        }
        for(let j=start;j<start+1024;j+=6) {
          if (rail && Math.abs(j-end)<36) continue
          ctx.fillStyle='#5d5147'
          ctx.fillRect(218,j,20,3)
          ctx.fillStyle='#bdb4aa'
          for (const u of [222,233]) ctx.fillRect(u,j,2,6)
          lot(228,j,10,true)
        }
        if(safe) {
          plant(m,id===5 ? 330 : 330*a,z,id===5 ? 1 : a,id===5 && i%3===1)
          lot(id===5 ? 330 : 330*a,d,snow ? 127 : 102,true)
          for(let j=-264;j<255;j+=48) m.site(228,24,z+j,17,47,12,0,()=>{
            m.block(228,26,z+j,17,10,47,0x362f26,roof())
            for(const k of [-16,0,16]) m.block(228,36,z+j+k,18,1,1,0x353127)
            for(const k of [-16,16]) m.block(228,24,z+j+k,18,3,8,0x292624)
          },'metal')
        }
      }
      if(id===4) {
        const x=382+62*Math.sin(.003*d)
        const lane=road(d)
        ctx.fillStyle='#827968'
        ctx.fillRect(lane,d-17,x-lane+247,34)
        ctx.fillStyle='#b9b4a3'
        for (let u=lane+12;u<x+242;u+=24) ctx.fillRect(u,d-1,11,2)
        for (let a=lane;a<x+245;a+=17) lot(a,d,18,true)
        // The free span can drop into the canal without removing the abutments.
        m.site(x,20,z,136,38,11,0,()=>{
          m.block(x,20,z,136,7,38,0x4f5049,0x787469)
          for (let u=-66;u<=54;u+=24) m.block(x+u,27,z,11,.5,2,0xd7caa8)
          for(const sign of sides) m.block(x,27,z+sign*19,136,4,2,0xb2b1a6)
        },'span')
        for(const sign of sides) {
          m.block(x+sign*98,20,z,61,7,38,0x4f5049,0x787469)
          for (const u of [83,107]) m.block(x+sign*u,27,z,11,.5,2,0xd7caa8)
          for (const s of sides) m.block(x+sign*98,27,z+s*19,61,4,2,0xb2b1a6)
          for(const s of sides) {
            m.block(x+s*78,0,z+sign*19,20,42,12,0x877a69,0xcdb996)
            m.block(x+s*78,42,z+sign*19,24,3,15,0x46423c)
          }
          m.house(x+sign*122,24,z+56,50,31,22,roof(),0,true)
          lot(x+sign*122,d-45,41,true)
          // Masonry lock walls follow the canal bend on the upstream bank.
          if(i%2===0) for(let j=0;j<8;j++) {
            const n=d+38+j*23
            const u=382+62*Math.sin(.003*n)+sign*70
            const t=-n/depth
            m.block(u,-2,t,12,21,23/depth,0x55544b,0x99917a)
            m.block(u,19,t,4,5,4,0x494336)
            if(j===2 || j===6) {
              m.block(u-sign*15,9,t,35,7,7,0x70513c,0xb19b73)
              m.block(u-sign*31,5,t,5,17,5,0x55574f)
            }
          }
        }
        for(let a=-96;a<=96;a+=24) lot(x+a,d,24,true)
      }
      if(city && (id!==22 || i<4)) {
        // Bend the long boulevards together. Shopfronts follow their tangents.
        const street=(k,n)=>{
          const centre=54*Math.sin(n*.004+id)+19*Math.cos(n*.008+k+id)
          const blend=id===22 ? clamp((n-3200)/256) : 0
          return k*166+centre*(1-blend)+road(n)*blend
        }
        const avenue=(points,w)=>{
          ctx.beginPath()
          for (const p of points) ctx.lineTo(...p)
          for (const [width,color] of [[w+11,'#a79c89'],[w,'#514f4e'],[w-4,'#62615d']]) {
            ctx.lineWidth=width
            ctx.strokeStyle=color
            ctx.stroke()
          }
          ctx.save()
          ctx.setLineDash(w>23 ? [13,12] : [4,22])
          ctx.lineWidth=1.5
          ctx.strokeStyle=w>23 ? '#ddca9a' : '#a99d87'
          ctx.stroke()
          ctx.restore()
          for(let j=1;j<points.length;j++) {
            const [x,y]=points[j-1], [u,v]=points[j]
            const len=Math.hypot(u-x,v-y)
            for(let t=0;t<len;t+=8) lot(x+(u-x)*t/len,y+(v-y)*t/len,w/2,true)
          }
        }
        ctx.fillStyle=id===17 ? '#90816fa4' : '#766e64ac'
        ctx.fillRect(-533,start,1066,1024)
        for(let k=-3;k<=2;k++) for(let j=0;j<4;j++) {
          const n=start+116+j*256
          const mid=(street(k,n)+street(k+1,n))/2
          ctx.fillStyle=(i+j+k)%3 ? '#534d4447' : '#b8a58a66'
          ctx.fillRect(mid-65,n-123,130,240)
          ctx.fillStyle='#e4d5b15a'
          for(const side of sides) ctx.fillRect(mid+side*55,n-112,2,221)
        }
        for(let k=-3;k<=3;k++) {
          const path=[]
          for(let n=start;n<=start+1024;n+=32) path.push([street(k,n),n])
          avenue(path,k===0 ? 34 : 16)
        }
        for(let j=0;j<4;j++) {
          const n=start+116+j*256
          const points=[]
          for(let k=-4;k<=4;k++) points.push([street(k,n),n+49*Math.sin(k*.84+j+i)])
          avenue(points,j===1 ? 31 : 17)
        }
        for(let k=-3;k<=3;k++) {
          for(let j=0;j<4;j++) {
            const n=start+116+j*256+49*Math.sin(k*.84+j+i)
            const u=street(k,n)
            ctx.fillStyle='#66625c'
            const w=k===0 ? 33 : 15
            ctx.fillRect(u-w/2,n-17,w,34)
            if(j===1 || k===0) {
              ctx.fillStyle='#d3c4a48c'
              for(const s of sides) for(let q=-w*.4;q<w*.4;q+=5) ctx.fillRect(u+q,n+s*23-4,2.4,8)
            }
          }
        }
        for (let k=-3;k<=3;k++) {
          for (let n=start+37;n<=start+1000;n+=44) {
            const u=street(k,n)+(k===0 ? 24 : 17)
            if (!lot(u,n,3) || Math.abs(end-n)<145) continue
            if ((n+k)%3===0) {
              m.block(u,24,-n/depth,1.6,18,1.6,0x373632)
              m.block(u,42,-n/depth,3,3,3,0xfbd99e,0x534533)
              if(id===15 && (i+k)%3) {
                ctx.fillStyle='#fed08413'
                for(const r of [22,17,12,7]) {
                  ctx.beginPath()
                  ctx.arc(u-8,n,r,0,Math.PI*2)
                  ctx.fill()
                }
              }
            } else m.tree(u,23,-n/depth,7+rand()*4,rand)
          }
        }
        if(safe) {
          const n=start+280
          const u=street(i%2 ? -2 : 1,n)+83
          ctx.fillStyle='#b8aa97'
          ctx.fillRect(u-65,n-88,130,158)
          ctx.fillStyle='#67594052'
          for(let j=-80;j<70;j+=13) ctx.fillRect(u-64,n+j,128,1.5)
          for(let j=-62;j<64;j+=15) ctx.fillRect(u+j,n-86,1.5,154)
          if (id===15) {
            const t=-n/depth
            m.site(u,24,t,62,62,91,0,()=>{
              for (const dx of [-17,17]) for (const dz of [-17,17]) {
                m.block(u+dx,24,t+dz,4,56,4,0x493a2e)
                m.wall([u+dx,29,t+dz],[u+dx,33,t+dz],[u-dx,77,t+dz],[u-dx,73,t+dz],0x766956)
              }
              m.cone(u,80,t,31,35,0x764936,16,1)
              for (const h of [81,97,112]) m.cone(u,h,t,31.5,2,0x403d3e,16,1)
              m.cone(u,115,t,32,16,0x505658,16)
              m.block(u,131,t,2,4,2,0xff9b55)
            })
          } else if (id===17 && i%2===0) {
            arcades(m,u,-n/depth)
            for(let j=-2;j<=2;j++) {
              const x=u+j*23,z=-(n-62)/depth
              m.site(x,24,z,19,14,10,0,()=>{
                m.block(x,24,z,16,8,10,0x6a5239,0x95876c)
                m.block(x,32,z,19,2,14,0x564130,j%2 ? 0x7d5042 : 0x8c8a66)
                for(const side of sides) m.block(x+side*4,34,z,3,.45,14,0xd6c7a6)
              },'timber')
            }
          }
          else church(m,u,-n/depth)
          lot(u,n,84,true)
        }
        for(let k=-3;k<=2;k++) {
          for(const side of sides) for(let n=start+32;n<start+996;n+=58+rand()*21) {
            if (Math.abs(n-end)<195 || rand()<.09) continue
            const road=k+(side<0 ? 1 : 0)
            const x=street(road,n)+side*(46+rand()*10)
            // Use the world-space tangent, accounting for map foreshortening.
            const angle=Math.atan2(-48/depth,street(road,n+24)-street(road,n-24))
            const yaw=angle+(side<0 ? 0 : Math.PI)
            const w=25+rand()*19,d=25+rand()*16
            const cs=Math.abs(Math.cos(yaw)),sn=Math.abs(Math.sin(yaw))
            const gap=Math.ceil(Math.max(w*cs+d*sn,(w*sn+d*cs)*depth)/2)+3
            if (!lot(x,n,gap)) continue
            const district=clamp((Math.abs(x)-94)/231)
            const h=24+rand()*24+district*(id===15 ? 23 : 15)
            const tint=id===17 ? pick([0x9d4935,0xab543a,0x883426,0x6e5145,0x505765]) : roof()
            m.house(x,24,-n/depth,w,d,h,tint,yaw,false,id===15)
            // Stone forecourt follows the street, filling the spaces between
            // the narrow carriageway and the building foundations.
            ctx.fillStyle='#beac9294'
            ctx.save()
            ctx.translate(x,n)
            ctx.transform(Math.cos(yaw),-Math.sin(yaw)*depth,-Math.sin(yaw),-Math.cos(yaw)*depth,0,0)
            ctx.fillRect(-w*.56,d*.48,w*1.12,31)
            const garden=id===17 && Math.sin(x+n)>.17
            ctx.fillStyle=garden ? '#65704bec' : '#73675bc4'
            ctx.fillRect(-w*.56,-d*.5-13,w*1.12,11)
            ctx.fillStyle='#473b2ca2'
            ctx.fillRect(-w*.57,-d*.5-15,w*1.14,2.1)
            ctx.fillStyle='#554c3b62'
            for(let v=0;v<26;v+=8) ctx.fillRect(-w*.56,d*.5+v,w*1.12,1.5)
            ctx.restore()
            lot(x,n,gap,true)
          }
        }
      }
      if((id===18 || id===14 || id===21) && safe) {
        const x=Math.sign(road(d))*(-187)
        if(lot(x,d,44)) {
          m.site(x,24,z,72,47,80,0,()=>radar(m,x,z))
          lot(x,d,44,true)
        }
      }
    }
    const allowed=(x,d,r)=> (sea || Math.abs(d-end)>165 || Math.abs(x)>404) &&
      (id!==6 || quarry(x,d)>1.36) &&
      margin(x,d)>r+34 && altitude(x,d)===24 && lot(x,d,r)
    if(!sea && (!city || id===22 && i>=4)) {
      // Locate a station or grain store on a clear lot near a bend; these
      // anchors alternate banks and never cover the marked target sites.
      const side=(i+id)%2 ? 1 : -1
      const grain=[3,5,6,12,20].includes(id)
      const radius=grain ? 43 : 30
      for (let k=0;k<14;k++) {
        const x=(k%2 ? side : -side)*(185+(i*39+k*56)%187)
        const d=start+113+(id*127+i*233+k*251)%791
        if (!allowed(x,d,radius)) continue
        if(!runway || Math.sign(x)!==Math.sign(runway.x) || Math.abs(x)<Math.abs(runway.x)) access(x,d,10)
        if(id===20 && i<4) windmill(m,x,-d/depth)
        else if (grain) silos(m,x,-d/depth,snow)
        else signalStation(m,x,-d/depth,false)
        lot(x,d,radius,true)
        break
      }
    }
    const block=city && (id!==22 || i<4)
    if (block) {
      // Plant small groups in the gaps left between streets and yards.
      for(let n=0;n<80;n++) {
        const u=rand()*940-470,v=start+rand()*1024
        if (!allowed(u,v,14)) continue
        ctx.fillStyle='#706d4866'
        ctx.fillRect(u-13,v-12,26,24)
        for (const side of sides) m.tree(u+side*6,24,-v/depth,8+rand()*6,rand)
        lot(u,v,13,true)
      }
    }
    // Secondary farm tracks are laid out first so plots adjoin a lane.
    const lanes=[]
    if(!block && !sea) {
      for(let j=0;j<3;j++) {
        const north=start+147+j*328
        const sign=(i+j)%2 ? 1 : -1
        const from=road(north),to=sign*(id===4 && sign>0 ? 223 : 488)
        const slope=.32*Math.cos(i+id+j)
        const line=x=>north+slope*(x-from)+26*Math.sin((x-from)*.012)
        const path=[]
        for(let n=0;n<=26;n++) {
          const x=from+(to-from)*n/26
          const d=line(x)
          if (runway && Math.abs(d-runway.d)<456 && Math.abs(x-runway.x)<64) break
          if (id===5 && x<-173 || industry && x>206 || margin(x,d)<38 || altitude(x,d)>35) break
          if (!lot(x,d,6) && Math.abs(x-from)>21) continue
          path.push([x,d])
          lot(x,d,5,true)
        }
        if(path.length<4) continue
        ctx.beginPath()
        for (const [x,d] of path) ctx.lineTo(x,d)
        for(const [w,tint] of [[11,'#806d5582'],[7,snow ? '#abbac8a1' : '#b3a281a1'],[3,snow ? '#dde3e282' : '#69593c44']]) {
          ctx.lineWidth=w
          ctx.strokeStyle=tint
          ctx.stroke()
        }
        lanes.push(...path)
      }
    }
    const count=block ? 0 : dock ? 100 : sea ? 10 : id===14 || forest ? 18 : 53
    for(let j=0;j<count;j++) {
      const anchor=lanes.length && j%4 ? pick(lanes) : null
      const d=anchor ? anchor[1]+(j%2 ? -36 : 36) : start+rand()*1024
      const x=anchor ? anchor[0] : rand()*1160-580
      if(!allowed(x,d,23)) continue
      const w=23+rand()*17
      const h=16+rand()*18
      const yaw=(rand()-.5)*.85+(anchor && d<anchor[1] ? Math.PI : 0)
      m.house(x,24,-d/depth,w,25,h,roof(),yaw,false,id===9 || id===15)
      lot(x,d,24,true)
    }
    if (cropland) {
      for (const [x,d] of lanes) {
        if(Math.abs(x)<195 || rand()>.76 || !lot(x,d+16,6)) continue
        m.tree(x,23,-(d+16)/depth,6+rand()*7,rand)
      }
    }
    if(id===3 && i>=2 && i<=4) {
      // Fruit rows leave a service strip between blocks. Preserve the same
      // clearance used by farms and trees for targets and the airfield.
      for(const side of sides) for(let j=0;j<3;j++) {
        const x=side*(247+53*Math.cos(j+i+side)),d=start+171+305*j
        for(let k=-3;k<=3;k++) for(let l=-2;l<=2;l++) {
          const u=x+k*27+l*4,v=d+l*27-k*4
          if(!allowed(u,v,11)) continue
          m.tree(u,23,-v/depth,10+Math.cos(u),rand)
          lot(u,v,8,true)
        }
      }
    }
    const trees=forest ? 2500 : block ? 360 : id===3 ? 570 : sea ? 950 : 1200
    if (id===14 && Math.abs(start+512-end)>730) {
      cableway(m,start,altitude)
    }
    if(id!==13) for(let j=0;j<trees;j++) {
      const x=rand()*1820-910,d=start+rand()*1024
      const density=Math.cos(x*.017+d*.012)+Math.sin(d*.026-x*.008)+Math.cos(x*.029-d*.012)
      if (density<(forest ? -.66 : .63) && Math.abs(x)<520) continue
      for (let k=0;k<5;k++) {
        const u=x+rand()*52-26,v=d+rand()*47-23
        if (!sea && Math.abs(v-end)<175 && Math.abs(u)<430) continue
        if (margin(u,v)<17 || !lot(u,v,9) || id===6 && quarry(u,v)<1.24) continue
        const y=altitude(u,v)
        if(y<77) {
          if (snow && k===0 && Math.abs(u)>186 && density>1.35) {
            const h=25+12*rand()
            // Tapered, snow-laden firs break up the broadleaf tree canopy.
            m.cone(u,y-1,-v/depth,10,h*.78,0x384746,5,.18)
            m.cone(u,y+h*.31,-v/depth,8,h*.67,0xafc5ce,5,.08)
          } else m.tree(u,y-2,-v/depth,8+rand()*14,rand)
        }
      }
    }
    terrain.push(m.mesh())
  }

  if (rail) {
    ctx.fillStyle='#726353'
    ctx.fillRect(-960,end-36,1920,72)
    for (let x=-960;x<960;x+=10) {
      ctx.fillStyle='#45382e'
      ctx.fillRect(x,end-26,4,52)
    }
    for (const k of [-17,17]) {
      ctx.fillStyle='#bbb4a0'
      ctx.fillRect(-960,end+k,1920,3)
    }
  }
  return {terrain,margin,profile,tide,climate,inlet:id===16 ? inlet : null}
}

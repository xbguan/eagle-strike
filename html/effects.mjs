import { spriteBatch } from './sprite-batch.mjs'
import { attackTarget, bombTarget, fortressScale, inBlastZone } from './combat.mjs'
import { drawTactics } from './tactics.mjs'
import { flightAnchors } from './view.mjs'

const tau = Math.PI * 2
const clamp = a => Math.max(0, Math.min(1, a))
const mix = (a, b, t) => a + (b - a) * t
const sides = [-1, 1]

// March a turbulent density volume at load time. Each slice attenuates the
// incoming sunlight, then contributes emission and extinction to the camera ray.
function bakeSprites() {
  let seed = 481
  const grid = Float32Array.from({length: 65536}, () => {
    seed = Math.imul(seed,1664525) + 1013904223 >>> 0
    return seed / 4294967296
  })
  function noise(x,y,z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    const off = i + j * 137 + k * 769
    const u = x-i, v = y-j, w = z-k
    const a = u*u*(3-2*u), b = v*v*(3-2*v)
    const f = mix(grid[off & 65535],grid[(off+1) & 65535],a)
    const g = mix(grid[(off+137) & 65535],grid[(off+138) & 65535],a)
    const h = mix(grid[(off+769) & 65535],grid[(off+770) & 65535],a)
    const m = mix(grid[(off+906) & 65535],grid[(off+907) & 65535],a)
    return mix(mix(f,g,b),mix(h,m,b),w*w*(3-2*w))
  }
  const size = 120, pixels = size*size, slices = 22
  const sprites = {fire:[], smoke:[], cloud:[], foam:[], scorch:[], embers:[], dirt:[], crater:[]}
  const shadow = new Float32Array(pixels)
  const depth = new Float32Array(pixels)
  const light = new Float32Array(pixels)
  const glow = new Float32Array(pixels)
  const heat = [[28,23,19],[65,34,16],[159,47,9],[231,79,9],[255,146,27],[255,209,98],[255,251,218]]
  for (let n=0;n<4;n++) {
    const maps = Object.keys(sprites).map(() => new ImageData(size,size))
    shadow.fill(1)
    depth.fill(0)
    light.fill(0)
    glow.fill(0)
    // Travel from the sunlit front towards the interior of the plume.
    for (let plane=0;plane<slices;plane++) {
      const z = 1-(plane+.5)*2/slices
      for (let i=pixels-1;i>=0;i--) {
        const col = i%size, row = Math.floor(i/size)
        const x = (col+.5)*2/size-1, y = (row+.5)*2/size-1
        const radius = Math.sqrt(x*x+y*y+z*z)
        if (radius > 1) {
          shadow[i] = 1
          continue
        }
        const u = x*3.1+n*53, v = y*3.1, w = z*2.6
        const warp = noise(u*.68,v*.68,w*.68)
        const a = u+warp, b = v-warp
        const large = noise(a,b,w)
        const medium = noise(a*2,b*2,w*2)
        const fine = noise(a*4,b*4,w*4)
        const grain = noise(a*9,b*9,w*9)
        const turbulence = .49*large+.28*medium+.15*fine+.08*grain-.5
        const density = clamp((.64-radius+1.31*turbulence)*4.8) * clamp((1-radius)*7)
        const sun = row<6 || col<4 ? 1 : shadow[i-size*6-4]
        shadow[i] = sun * (1-.76*density)
        const weight = density * .47 * (1-depth[i])
        light[i] += weight * (sun*(.8-.32*density)+fine*.12)
        glow[i] += weight * clamp(1.24-radius*.91+.73*turbulence+.35*(medium-.5)+.18*(grain-.5))
        depth[i] += weight
      }
    }
    for (let i=0;i<pixels;i++) {
      const alpha = depth[i]
      if (alpha < .005) continue
      const x = (i%size+.5)*2/size-1, y = (Math.floor(i/size)+.5)*2/size-1
      const grain = grid[(i*7+n*1237)&65535]
      const sun = light[i]/alpha
      const ash = 8 + sun*sun*134 + sun*38 + grain*8
      const h = clamp((glow[i]/alpha-.46)*1.95)*5.999
      const k = Math.floor(h)
      const firelight = clamp((y+.67)*.62+sun*.3) * (1-sun*.7)
      const write = (layer,r,g,b,a) => {
        const data = maps[layer].data
        data[i*4] = r
        data[i*4+1] = g
        data[i*4+2] = b
        data[i*4+3] = 255 * clamp(a)
      }
      write(0,mix(heat[k][0],heat[k+1][0],h-k),mix(heat[k][1],heat[k+1][1],h-k),mix(heat[k][2],heat[k+1][2],h-k),alpha)
      write(1,ash+4,ash+2,ash,alpha)
      write(2,127+sun*165,148+sun*148,164+sun*132,alpha)
      write(3,166+sun*130,192+sun*110,202+sun*99,alpha*clamp(grain*2.5-.65))
      write(4,22+grain*36,17+grain*26,15+grain*18,alpha*(.45+grain))
      write(5,ash+firelight*176,ash+firelight*51,ash*.82,alpha)
      write(6,ash*.78+53,ash*.72+39,ash*.64+26,alpha)
      // Charred basin and a torn lip lit from the upper left. Share the
      // plume silhouette so the ejected earth tapers into the surrounding soil.
      const rim=Math.hypot(x,y)+noise(x*9,y*9,n)*.13+grain*.057-.39
      const slope=clamp(1-Math.abs(rim)*11)
      const sunward=(rim<0 ? 1 : -1)*(x*2.5+y)
      const rock=18+grain*21+slope*(54+sunward*74+grain*46)
      write(7,rock,rock*.8,rock*.64,alpha*clamp(.25+grain*.48-rim*1.8+slope))
    }
    // All volume passes share the same silhouette. Trim the transparent
    // border once and retain the original pivot for rotation and scaling.
    let left=size, top=size, right=0, bottom=0
    for (let i=0;i<pixels;i++) {
      if (maps[0].data[i*4+3]<3) continue
      const x=i%size, y=Math.floor(i/size)
      left=Math.min(left,x)
      top=Math.min(top,y)
      right=Math.max(right,x)
      bottom=Math.max(bottom,y)
    }
    const bounds={x:left*2/size-1,y:top*2/size-1,w:(right-left+1)*2/size,h:(bottom-top+1)*2/size}
    Object.keys(sprites).forEach((type,i) => {
      const tile = document.createElement('canvas')
      tile.width=right-left+1
      tile.height=bottom-top+1
      tile.bounds=bounds
      tile.getContext('2d').putImageData(maps[i],-left,-top)
      sprites[type].push(tile)
    })
  }
  return sprites
}

function glow(stops) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 96
  const c = tile.getContext('2d')
  const light = c.createRadialGradient(48,48,0,48,48,48)
  for (const [i, color] of stops.entries()) light.addColorStop(i / (stops.length - 1), color)
  c.fillStyle = light
  c.fillRect(0,0,96,96)
  return tile
}

const tiles = bakeSprites()

// Ember light follows the very same density field as the smoke. Cache the
// cooling phases so a rolling puff needs only one translucent draw.
const smokeStages=Array.from({length:7},(_,i)=>tiles.smoke.map((smoke,j)=>{
  if (!i) return smoke
  const tile=document.createElement('canvas')
  tile.width=smoke.width
  tile.height=smoke.height
  tile.bounds=smoke.bounds
  const c=tile.getContext('2d')
  c.drawImage(smoke,0,0,tile.width,tile.height)
  c.globalAlpha=i/6
  c.drawImage(tiles.embers[j],0,0,tile.width,tile.height)
  return tile
}))

// Five overlapping lobes in each bank move together. Preserve their offsets
// and internal opacity, then composite the finished bank only where visible.
const banks=Array.from({length:6},(_,i)=>{
  const tile=document.createElement('canvas')
  tile.width=336
  tile.height=228
  const c=tile.getContext('2d')
  c.translate(168,114)
  c.scale(.75,.75)
  c.globalAlpha=.27
  for (let j=0;j<5;j++) {
    const sprite=tiles.cloud[(i+j)%4], b=sprite.bounds
    const rx=98+j*12, ry=60+j*10
    c.drawImage(sprite,Math.sin(j*5+i)*79+b.x*rx,Math.cos(j*7+i)*53+b.y*ry,b.w*rx,b.h*ry)
  }
  return tile
})

const flare = glow(['#fffff9','#fff5adf0','#ffaf308a','#ff740932','#fa5b0000'])
const red = glow(['#ffffc4','#ffad45','#ff3617e6','#ff320048','#ff410000'])
const shock = glow(['#fffad400','#fffad400','#fffad400','#fffad400','#fffad400','#d08a4500','#783f1422','#fff3c484','#fff3c400'])
const gold = glow(['#ffdd76aa','#ff981357','#ff801028','#ff810100'])
const rose = glow(['#fffaff','#ffb5deea','#ff235a9e','#ff124400'])
const plasma = glow(['#ffffff','#a5fbfff0','#46d4fe92','#238bff36','#275aff00'])
// Each round is centred on the hit point, with its nose along local +Y.
// A trim, separate head pass keeps neighbouring tails behind all live cores.
function projectileTile({kind,w,nose,tint}) {
  const tile=document.createElement('canvas')
  tile.width=96
  tile.height=128
  const ctx=tile.getContext('2d')
  ctx.translate(48,64)
  ctx.scale(4,4)
  const tracer=kind==='tracer' || kind==='burst'
  const heavy=kind==='shell' || kind==='lock' || kind==='missile'
  const base=-nose*.8
  ctx.save()
  ctx.scale(tracer ? .7 : .9,1.25)
  const glow=ctx.createRadialGradient(0,-1,1,0,-1,12)
  glow.addColorStop(0,'#fff6de')
  glow.addColorStop(.32,tint+'bf')
  glow.addColorStop(.69,tint+'42')
  glow.addColorStop(1,tint+'00')
  ctx.fillStyle=glow
  ctx.fillRect(-12,-13,24,24)
  ctx.restore()
  if (kind==='missile') {
    for (const side of sides) {
      ctx.beginPath()
      ctx.moveTo(side*3,-1)
      ctx.lineTo(side*9,-9)
      ctx.lineTo(side*9,-12)
      ctx.lineTo(side*3,-10)
      ctx.closePath()
      ctx.strokeStyle='#291e1b'
      ctx.lineWidth=2.2
      ctx.stroke()
      ctx.fillStyle='#fff1cb'
      ctx.fill()
    }
  }
  const metal=ctx.createLinearGradient(-w,0,w,0)
  const colors=heavy ? ['#531e0c','#c77435','#fff7d2','#8b6449','#281a1c'] :
    ['#99251b',tint,'#fff6da','#ffbc6b','#a62f1c']
  colors.forEach((color,i)=>metal.addColorStop([0,.18,.36,.63,1][i],color))
  ctx.beginPath()
  ctx.moveTo(-w,base)
  ctx.lineTo(-w,nose*.32)
  ctx.quadraticCurveTo(-w,nose,-w*.14,nose)
  ctx.quadraticCurveTo(w,nose,w,nose*.32)
  ctx.lineTo(w,base)
  ctx.closePath()
  ctx.lineJoin='round'
  ctx.lineWidth=3.2
  ctx.strokeStyle='#2a1120c4'
  ctx.stroke()
  ctx.lineWidth=1.4
  ctx.strokeStyle=tint
  ctx.stroke()
  ctx.fillStyle=metal
  ctx.fill()
  if (heavy) {
    // Copper driving band, dark steel neck, hot nose and a reflected edge.
    ctx.fillStyle='#411d18'
    ctx.fillRect(-w,base,2*w,4.2)
    ctx.fillStyle='#ffb14c'
    ctx.fillRect(-w,base+1,2*w,1.5)
    ctx.fillStyle=tint
    ctx.fillRect(-w,.2,2*w,3.2)
    ctx.fillStyle='#ffffd8'
    ctx.fillRect(-w*.53,base+.6,1.6,nose*1.34)
    if (kind==='lock') {
      ctx.fillRect(-w,-3.2,2*w,1.5)
      ctx.drawImage(flare,-5.5,1,11,14)
    }
  } else {
    ctx.fillStyle=tint
    ctx.fillRect(-w,base,w*2,nose)
    if (kind==='flak' || kind==='arc') {
      ctx.fillStyle='#6b2519'
      ctx.fillRect(-w,base+.7,2*w,2)
      ctx.fillStyle='#ffd56b'
      ctx.fillRect(-w,base+2.7,2*w,1.1)
    }
    ctx.fillStyle=tracer ? '#fffafe' : '#ffffdf'
    ctx.beginPath()
    ctx.ellipse(0,.65,w*.57,nose*.8,0,0,tau)
    ctx.fill()
  }
  ctx.drawImage(tracer ? rose : flare,-w*1.52,base-6,w*3.04,10)
  return tile
}

// A short incandescent column cools into a thin streak, distinct from the
// wider turbulent gas. Animate only the plume and the ejected hot fragments.
function exhaustTile({kind,tint,heat,tail,smoke},frame) {
  const tile=document.createElement('canvas')
  tile.width=6*tail
  tile.height=312
  const ctx=tile.getContext('2d')
  ctx.translate(tile.width/2,312)
  ctx.scale(3,3)
  const phase=frame*tau/8
  const heavy=kind==='lock' || kind==='shell' || kind==='missile'
  const arc=kind==='arc'
  const tracer=kind==='tracer' || kind==='burst'
  if (smoke) {
    for (let j=15;j>0;j--) {
      const u=j/16
      const x=tail*u*(.16*Math.sin(u*16)+.065*Math.cos(phase+u*13))
      const y=-u*92-7
      const r=tail*(.23+.61*u)
      ctx.globalAlpha=smoke*(1-u*u)
      ctx.drawImage(tiles.smoke[j%4],x-r,y-r*1.3,2*r,2.6*r)
      ctx.globalAlpha=smoke*(arc ? .38 : .75)*(1-u)
      ctx.drawImage(tiles.cloud[j%4],x-r*1.17,y-r,1.65*r,r*1.9)
    }
  }
  ctx.globalAlpha=1
  for (const [width,color,len] of [[2.95,'#33192848',99],[2.6,tint+'ab',heat+17],
    [1.74,tint,heat],[.82,tracer ? '#fff5fa' : '#fff7bd',heat*.73]]) {
    const ramp=ctx.createLinearGradient(0,-4,0,-len)
    ramp.addColorStop(0,color)
    ramp.addColorStop(.19,color)
    ramp.addColorStop(1,color.slice(0,7)+'00')
    ctx.fillStyle=ramp
    ctx.beginPath()
    ctx.moveTo(-width,-4)
    ctx.lineTo(-width*.73,-len)
    ctx.lineTo(width*.73,-len)
    ctx.lineTo(width,-4)
    ctx.fill()
  }
  if (smoke) {
    for (let i=0;i<(heavy || arc ? 7 : 4);i++) {
      const t=(frame/8+i*.37)%1
      const x=Math.sin(i*5+1.7)*(1.8+tail*t*.62)
      ctx.globalAlpha=(1-t)*.94
      ctx.fillStyle=i%2 ? '#fff4b6' : tint
      ctx.fillRect(x,-13-t*59,1.1,2.8+t*3)
    }
    ctx.globalAlpha=heavy ? .93 : arc ? .68 : .45
    ctx.drawImage(tiles.fire[frame%4],-4.6,-33,9.2,24)
    ctx.globalAlpha=1
  }
  ctx.drawImage(tracer ? rose : flare,-4.8,-32,9.6,26)
  if (kind==='lock' || kind==='missile') {
    ctx.drawImage(flare,-7,-47,14,18)
    ctx.drawImage(flare,-4,-57,8,13)
  }
  return tile
}
const rounds=[
  {kind:'tracer',tint:'#fc255f',w:2.85,nose:10,tail:6,heat:82,exposure:.4},
  {kind:'burst',tint:'#ff4856',w:3.25,nose:8,tail:5,heat:68,exposure:.265},
  {kind:'flak',tint:'#ff981c',w:4.6,nose:7.9,tail:10,heat:51,exposure:.38,smoke:.32},
  {kind:'arc',tint:'#ff3825',w:4.25,nose:9.5,tail:12,heat:42,exposure:.53,smoke:.68},
  {kind:'shell',tint:'#ff5223',w:4.6,nose:10.4,tail:14,heat:48,exposure:.57,smoke:.75},
  {kind:'sweep',tint:'#ff6812',w:3.5,nose:10,tail:7,heat:74,exposure:.31,smoke:.27},
  {kind:'missile',tint:'#ff7628',w:3.9,nose:12,tail:19,heat:58,exposure:.63,smoke:1},
  {kind:'lock',tint:'#ff3428',w:5.4,nose:12,tail:17,heat:67,exposure:.5,smoke:.97}
].map(spec=>({
  ...spec,head:projectileTile(spec),
  frames:Array.from({length:spec.smoke ? 8 : 1},(_,k)=>exhaustTile(spec,k))
}))
// The hot jet dies before the lateral blast and the drifting smoke.
function muzzleTile(frame) {
  const tile=document.createElement('canvas')
  tile.width=tile.height=168
  const c=tile.getContext('2d')
  c.translate(84,84)
  c.scale(40,40)
  const a=frame/12, heat=clamp(1-2.65*a)
  const smoke=.43+a
  c.globalAlpha=.65*(1-a)
  c.drawImage(tiles.smoke[1],-smoke,a-smoke,2*smoke,2*smoke)
  for (const side of sides) {
    const r=.23+a*.63
    c.drawImage(tiles.cloud[side+1],side*.96*a-r,.31+.57*a-r,2*r,2*r)
  }
  if (heat>0) {
    c.globalAlpha=heat
    c.drawImage(red,-1.3,-.79,2.6,1.78)
    for (const side of sides) {
      c.drawImage(tiles.fire[side+1],side*.65-.54,-.06,1.08,.47)
    }
    c.drawImage(tiles.fire[frame%4],-.58,-.28,1.16,1.86)
    c.drawImage(flare,-.36,-.24,.72,1.73+.42*heat)
    c.drawImage(flare,-1.97,-.19,3.94,.38)
    c.drawImage(flare,-.72,-.61,1.44,1.47)
  }
  return tile
}

// Bake a directional fan of fragments into the impact instead of spawning
// a particle for each short-lived sliver of hot metal.
function strikeTile(frame) {
  const tile=document.createElement('canvas')
  tile.width=tile.height=128
  const c=tile.getContext('2d')
  c.translate(64,64)
  const a=frame/8, r=42*(1-a*.79)
  const smoke=14+26*a
  c.globalAlpha=.84*Math.sqrt(a)
  c.drawImage(tiles.embers[2],-smoke,-smoke-17*a,2*smoke,2*smoke)
  c.globalAlpha=1
  c.drawImage(gold,-r,-r,2*r,2*r)
  c.drawImage(flare,-r*.38,-r*.94,r*.76,r*1.74)
  c.drawImage(flare,-r*1.22,-r*.17,r*2.44,r*.34)
  for (let i=0;i<13;i++) {
    const angle=i*2.4, length=(.42+Math.sqrt(a))*(28+14*Math.sin(i*31))
    const x=length*Math.cos(angle), y=length*Math.sin(angle)*.85-a*11
    c.strokeStyle=i%2 ? '#ffbd58' : '#fff8d2'
    c.lineWidth=i%3 ? 1.8 : 2.6
    c.beginPath()
    c.moveTo(x*(.39+.59*a),y*(.39+.59*a))
    c.lineTo(x,y)
    c.stroke()
    if (i%3===0) c.drawImage(flare,x-5,y-5,10,10)
  }
  return tile
}
const muzzleFrames=Array.from({length:12},(_,i)=>muzzleTile(i))
const strikeFrames=Array.from({length:8},(_,i)=>strikeTile(i))
const vignette = glow(['#cc120000','#cc120000','#cc120000','#cc120010','#d7280760','#b50c00'])
const hitColors={wing:'#79ffd4',tail:'#f5c3ff',laser:'#81edff',flame:'#ff9836'}

// Adjacent plumes and exhaust frames are interleaved in depth order.
// Keep that order but give each batch a common source texture. The blank
// gutter keeps bilinear filtering from sampling a neighbouring frame.
function packFrames(rows) {
  const sheet=document.createElement('canvas')
  const heights=rows.map(row=>Math.max(...row.map(tile=>tile.height))+2)
  sheet.width=Math.max(...rows.map(row=>row.reduce((w,tile)=>w+tile.width+2,0)))
  sheet.height=heights.reduce((h,n)=>h+n,0)
  const c=sheet.getContext('2d')
  let v=1
  for (let i=0;i<rows.length;i++) {
    const row=rows[i]
    let u=1
    for (let j=0;j<row.length;j++) {
      const tile=row[j]
      c.drawImage(tile,u,v)
      row[j]={u,v,width:tile.width,height:tile.height,bounds:tile.bounds}
      u+=tile.width+2
    }
    v+=heights[i]
  }
  return sheet
}
const plumes=packFrames([...smokeStages,tiles.cloud,tiles.fire,tiles.foam,tiles.dirt,tiles.crater,tiles.scorch])
tiles.smoke=smokeStages[0]
const exhaust=packFrames(rounds.map(round=>round.frames))

// A single path spanning the snowfield forces the renderer to rasterize
// hundreds of round caps across the whole viewport. Bake their small sway
// variations at 4x and keep the original flight paths and subpixel positions.
function snowSheet() {
  const tile=document.createElement('canvas')
  tile.width=17*32
  tile.height=24
  const c=tile.getContext('2d')
  c.scale(4,4)
  c.lineCap='round'
  c.lineWidth=1.9
  c.strokeStyle='#ffffffa1'
  c.beginPath()
  for (let i=0;i<17;i++) {
    const x=i*8+4
    c.moveTo(x,4)
    c.lineTo(x+(i-8)*.175,2.2)
  }
  c.stroke()
  return tile
}
const flakes=snowSheet()

// Intersect the swept path with the same 14-unit hit core as combat.
// On an arc, substituting u=tan(angle/2) gives a quadratic in u. Once the
// turn ends, resume the ordinary ray test from the tangent point.
function contactTime(s,dx,dy,speed2) {
  let {vx,vy}=s
  let elapsed=0
  if (s.turn && s.age<s.turnTime) {
    const speed=Math.sqrt(speed2)
    const rate=Math.abs(s.turn)
    const radius=speed/rate
    const cross=(dx*vy-dy*vx)*Math.sign(s.turn)/speed
    const along=(dx*vx+dy*vy)/speed
    const gap=dx*dx+dy*dy-14**2
    const b=-2*radius*along
    const disc=b*b-gap*(gap+4*radius*(radius+cross))
    elapsed=s.turnTime-s.age
    if (b>0 && disc>=0) {
      const t=2*Math.atan(gap/(b+Math.sqrt(disc)))/rate
      if (t<=elapsed) return t
    }
    if (elapsed>=.42) return Infinity
    const angle=s.heading+s.turn*elapsed
    vx=speed*Math.sin(angle)
    vy=speed*Math.cos(angle)
    dx+=(s.vy-vy)/s.turn
    dy+=(vx-s.vx)/s.turn
  }
  const closing=-(dx*vx+dy*vy)
  if (closing<=0) return Infinity
  const discriminant=closing*closing-speed2*(dx*dx+dy*dy-14**2)
  return discriminant<0 ? Infinity : elapsed+(closing-Math.sqrt(discriminant))/speed2
}

export function effects(canvas) {
  let gpu,batch,behind=false,tx=0,ty=0,cosine=1,sine=0
  function bind(renderer) {
    gpu=spriteBatch(renderer,[plumes,...banks,flakes,gold,flare,shock,red,exhaust])
  }
  const c = canvas.getContext('2d')
  const particles = []
  const layers=['foam','dirt','pressure','smoke','fire','flash','soot','spray','grit','chip','spark','pickup','beam','impact','strike','muzzle']
  const batches=Object.fromEntries(layers.map(layer=>[layer,[]]))
  const volleys=rounds.map(round=>({...round,shots:[]}))
  const byKind=Object.fromEntries(volleys.map(v=>[v.kind,v.shots]))
  const trails=Array.from({length:64},()=>({age:1,lx:0,ly:0,rx:0,ry:0,x:0,y:0,load:0,smoke:0}))
  let head=0, count=0
  const rewards = []
  const scars = []
  let damage = 0, flash = 0, shake = 0

  function puff(sprite, x, y, rx, ry = rx) {
    const b=sprite.bounds
    if(behind && (b || sprite===gold || sprite===flare || sprite===shock || sprite===red)){
      if(b) batch.sprite(plumes,sprite.u,sprite.v,sprite.width,sprite.height,x+rx*b.x,y+ry*b.y,rx*b.w,ry*b.h,c.globalAlpha,tx,ty,cosine,sine)
      else batch.sprite(sprite,0,0,sprite.width,sprite.height,x-rx,y-ry,2*rx,2*ry,c.globalAlpha,tx,ty,cosine,sine)
      return
    }
    if (b) c.drawImage(plumes,sprite.u,sprite.v,sprite.width,sprite.height,x+rx*b.x,y+ry*b.y,rx*b.w,ry*b.h)
    else c.drawImage(sprite,x-rx,y-ry,rx*2,ry*2)
  }
  function line(x,y,toX,toY,width,color) {
    if(behind)return batch.line(x,y,toX,toY,width,color,c.globalAlpha)
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.moveTo(x,y)
    c.lineTo(toX,toY)
    c.stroke()
  }
  function dot(x,y,r,color) {
    c.fillStyle = color
    c.beginPath()
    c.arc(x,y,r,0,tau)
    c.fill()
  }
  function ring(x,y,r,color,width) {
    c.strokeStyle = color
    c.lineWidth = width
    c.beginPath()
    c.arc(x,y,r,0,tau)
    c.stroke()
  }
  function mark(x,y,r,delay=0,crater=false,crash=false) {
    // Only actual map travel retires a scar, even during a stationary boss fight.
    scars.push({x,y,r,age:-delay,crater,crash,index:Math.floor(Math.abs(x*7+y*13))%4,fresh:true})
  }
  function burst(x,y,r,delay,ground,impact = false,water = false) {
    const drift = ground || water ? 95 : 36
    const tilt = (Math.random()-.5)*.9
    const push = r*(.62+Math.random()*.82)
    function add(type,age,life,radius,vx,vy,angle = 0,dx = 0,dy = 0) {
      particles.push({
        type,x:x+dx,y:y+dy,age:-delay-age,life,drift,radius,vx,vy,angle,fresh:ground || water,
        index:Math.floor(Math.random()*4),spin:Math.random()-.5
      })
    }
    // Trim secondary debris at emission so live plumes never flicker.
    const busy=particles.length>=160
    if (water) {
      for (let i=0;i<(busy ? 8 : 15);i++) {
        const angle = (Math.random()-.5)*(i<5 ? .42 : 2.18)
        const speed = (i<5 ? 394+Math.random()*156 : 145+Math.random()*244)*Math.cos(angle)
        add('spray',Math.random()*.085,.57+Math.random()*.24,10+Math.random()*15,
          Math.sin(angle)*speed,-Math.cos(angle)*speed,angle)
        add('foam',Math.random()*.2,1.3+Math.random()*.5,28+Math.random()*23,
          Math.sin(i*2.4)*(137+Math.random()*133),Math.cos(i*2.4)*(67+Math.random()*108))
      }
    }
    if (!impact) {
      if (r>30) add('pressure',0,water ? .65 : .38,r,0,0,water ? .56 : ground ? .79 : .94)
      const scale = water ? .31 : .88
      for (let i=0;i<(busy ? 6 : 15);i++) {
        const angle = i*2.4+Math.random()*.9
        const speed = (.61+Math.random()*1.9)*r
        const dx = Math.cos(angle)*speed+tilt*push
        const dy = Math.sin(angle)*speed*.69-push
        if (i<(busy ? 4 : 7)) {
          add('fire',i*.019,.32+Math.random()*.47,r*scale*(.41+Math.random()*.55),
            dx*.96,dy*.87,angle)
        }
        if (!water) {
          const late = i>(busy ? 3 : 9)
          add(late ? 'soot' : 'smoke',late ? .04+Math.random()*.21 : Math.random()*.055,
            (late ? 1.28 : 1.88)+Math.random()*.86,r*(.53+Math.random()*.51),
            dx*(late ? .93 : 1.36),dy*(late ? .74 : 1.49),tilt,
            late ? dx*.14 : 0,late ? dy*.11 : 0)
        }
        if (ground && i<(busy ? 4 : 9)) {
          add('dirt',i*.009,.6+Math.random()*.5,r*.7,dx*2.55,dy*.65,tilt)
        }
      }
    }
    const fragments = impact ? (busy ? 0 : 2) : water ? 0 : busy ? 6 : ground ? 19 : 13
    for (let i=0;i<fragments;i++) {
      const angle = i<10 ? Math.random()*tau : -Math.random()*Math.PI
      const speed = (2.8+Math.random()*4.5)*r
      const type = impact || i<9 ? 'spark' : i<13 ? 'chip' : 'grit'
      add(type,Math.random()*.046,impact ? .13 : .42+Math.random()*.56,
        Math.min(6,r*.072),Math.cos(angle)*speed,Math.sin(angle)*speed*.73-r*1.48,angle)
    }
    add(impact ? 'strike' : 'flash',0,impact ? .12 : .22,r,0,0)
    if (particles.length > 420) particles.splice(0,particles.length-420)
  }
  function trigger({type,x,y,size,kind,ground,bossType,points,weapon,heading,pattern,scale=1}) {
    if (type==='salvo') {
      const radius=pattern==='lock' || pattern==='missile' ? 39 : weapon==='tracer' ? 17 : weapon==='shell' ? 33 : 24
      if (particles.length>=420) particles.shift()
      particles.push({type:'muzzle',x,y,heading,radius,age:0,life:radius*.015,drift:0})
      return
    }
    if (points) {
      rewards.push({x,y,points,age:0})
      if (rewards.length>10) rewards.shift()
    }
    if (type==='crash') {
      if (ground) mark(x,y,size*1.35,0,true,true)
      burst(x,y,size*.76,0,ground,false,!ground)
      return
    }
    if (type==='laser' || (type==='hit' && hitColors[weapon])) {
      if (particles.length>=420) particles.shift()
      particles.push({type:type==='laser' ? 'beam' : 'impact',x,y,radius:size,weapon,age:0,life:.19,drift:0})
      return
    }
    if (type === 'hit') burst(x,y,size>24 ? 32 : 20,0,false,true)
    if (type === 'chain') {
      burst(x,y,size,0,false)
      if (kind==='missile' || kind==='pod') return
      burst(x+8,y-6,size*.66,.23,false)
      shake=Math.max(shake,3)
    }
    if (type === 'hurt') {
      damage = .31
      shake = Math.max(4,shake)
      burst(x,y,29,0,false,true)
      if(Number.isFinite(heading)) {
        const count=weapon==='shell' ? 13 : 8
        for(let i=0;i<count;i++){
          const side=i%2 ? -1 : 1
          const angle=heading+side*(.42+Math.random()*1.18)
          const speed=154+Math.random()*270
          particles.push({type:'spark',x:x-9*Math.sin(heading),y:y-9*Math.cos(heading),
            vx:Math.sin(angle)*speed,vy:Math.cos(angle)*speed-42,age:0,
            life:.17+Math.random()*.14,radius:2,drift:0})
        }
        if(particles.length>420) particles.splice(0,particles.length-420)
      }
    }
    if ((type === 'pickup' || type==='power') && particles.length < 420) {
      particles.push({type:'pickup',x,y,radius:68,age:0,life:.36,drift:0})
    }
    if (type !== 'explode' && type !== 'blast' && type !== 'lose') return
    shake = Math.max(shake, Math.min(8,size / 13))
    if (ground) mark(x,y,Math.min(106,size*1.18),0,type==='blast')
    if (kind==='boat') {
      burst(x,y,33,0,false)
      burst(x,y,41,.12,false,false,true)
    } else if (kind==='boss' && (bossType==='disc' || bossType==='airship')) {
      // Chain from the engines along the gas cells, or collapse the emitter ring inwards.
      const ship=bossType==='airship'
      for (let i=0;i<6;i++) {
        const a=i*tau/6,delay=i*.116
        const dx=ship ? -125+50*i : 112*Math.cos(a)
        const dy=ship ? 14*Math.sin(a) : 51*Math.sin(a)
        burst(x+dx*scale+28*delay,y+dy*scale+26*delay+78*delay**2,scale*(ship ? 48+i*4 : 42),delay,false)
      }
      burst(x+22,y+68,scale*94,.78,false)
    } else if (kind==='boss' && bossType==='mech') {
      for (const side of sides) {
        burst(x+108*scale*side,y+10*scale,47*scale,.12+.11*side,true)
        burst(x+50*scale*side,y+26*scale,52*scale,.45+.12*side,true)
      }
      burst(x,y,111*scale,.74,true)
      mark(x,y,104*scale,.65,true)
    } else if (kind==='boss' && bossType && bossType!=='plane' && bossType!=='wing') {
      const ship=bossType==='ship' || bossType==='carrier'
      for (let i=0;i<6;i++) {
        const side=i%2 ? 1 : -1
        const dx=side*(130-24*i)
        burst(x+dx*scale,y-i*4,scale*(41+i*6),i*.148,!ship)
        if (ship && i<2) burst(x+dx*scale,y+12,47,.55+i*.21,false,false,true)
      }
    } else if (kind === 'boss') {
      // The charges run across the wings before the falling fuselage ignites.
      for (const [delay,dx,dy,r] of [[0,0,4,55],[.12,-111,18,41],[.21,111,16,43],[.36,-52,32,48],[.52,52,29,49],[.81,0,0,93]]) {
        burst(x+dx*scale+28*delay,y+dy*scale+26*delay+78*delay**2,r*scale,delay,false)
      }
    } else burst(x,y,Math.min(94,size*1.14),0,ground,false,type==='blast' && !ground)
    if (type === 'blast' || kind === 'boss') flash = .1
  }
  let previousDistance = 0
  function advance(dt,distance) {
    const shift = distance == null ? 95*dt : distance-previousDistance
    previousDistance = distance ?? 0
    damage = Math.max(0,damage-dt)
    flash = Math.max(0,flash-dt)
    shake = Math.max(0,shake-dt*23)
    // New hits already use this frame's projection. Older marks follow
    // actual travel, including a stopped camera during a boss fight.
    let visible=0
    for (const scar of scars) {
      if (!scar.fresh) scar.y+=shift
      scar.fresh=false
      scar.age+=dt
      if (scar.y<930) scars[visible++]=scar
    }
    scars.length=visible
    for (const r of rewards) r.age+=dt
    while (rewards.length && rewards[0].age>.84) rewards.shift()
    let remaining = 0
    for (const p of particles) {
      p.age += dt
      if (p.age >= p.life) continue
      particles[remaining++] = p
      if (p.fresh) p.fresh=false
      else p.y += p.drift===95 ? shift : p.drift*dt
      if (p.age <= 0 || p.vx == null) continue
      const step = Math.min(p.age,dt)
      const ballistic = p.type === 'chip' || p.type === 'spark' || p.type === 'spray' || p.type === 'grit'
      const drag = Math.exp(-step*(ballistic ? 1.5 : 4))
      p.x += p.vx*step
      p.y += p.vy*step
      p.vx *= drag
      p.vy *= drag
      if (ballistic) p.vy += step*(p.type === 'spray' ? 620 : 470)
      if (p.type === 'smoke' || p.type === 'soot') {
        p.x -= step*(21+p.spin*32)
        p.y -= step*(58+p.spin*28)
      }
    }
    particles.length = remaining
    return Math.sin(performance.now() * .22) * shake
  }

  function drawBurst(scale,origin) {
    function orient(x,y,angle) {
      tx=x
      ty=y
      cosine=Math.cos(angle)
      sine=Math.sin(angle)
      const sin=sine*scale, cos=cosine*scale
      c.setTransform(cos,sin,-sin,cos,origin+x*scale,y*scale)
    }
    // Backlit smoke, flame pockets, then a second smoke layer rolling over them.
    for (const layer of layers) batches[layer].length=0
    for (const p of particles) if (p.age>=0) batches[p.type].push(p)
    for (const layer of layers) {
      for (const p of batches[layer]) {
        const {x,y,radius} = p
        const a = p.age/p.life
        c.globalAlpha = 1-a
        if (layer==='muzzle') {
          orient(x,y,-p.heading)
          c.globalAlpha=1
          puff(muzzleFrames[Math.floor(a*12)],0,0,radius*2.1)
        } else if (layer==='beam') {
          const width=radius*(1-a)
          line(x,y,x,-8,width*6,'#208dff4d')
          line(x,y,x,-8,width*3,'#48dfffab')
          line(x,y,x,-8,width,'#f6ffff')
          for (const side of sides) {
            const edge=x+side*radius*(1+3*a)
            line(edge,y*(1-a),edge,-8,1.3,'#87eeff')
          }
          puff(plasma,x,y,38,22)
        } else if (layer==='impact') {
          const r=radius*(.2+.7*a)
          if (p.weapon==='flame') puff(tiles.fire[2],x,y-14*a,18,27)
          else puff(plasma,x,y,radius*.58)
          if (p.weapon==='laser') ring(x,y,r,'#ccffff',2)
          for (let i=0;i<5;i++) {
            const angle=i*tau/5+x
            const dx=r*Math.cos(angle), dy=r*Math.sin(angle)
            line(x+dx*.5,y+dy*.5,x+dx,y+dy,2,hitColors[p.weapon])
          }
        } else if (layer==='pressure') {
          const r=radius*(.43+2.16*Math.sqrt(a))
          c.globalAlpha=.72*(1-a)**2
          puff(shock,x,y,r,r*p.angle)
        } else if (layer === 'chip') {
          const angle = p.angle+p.age*17
          const dx = Math.sin(angle)*radius, dy = Math.cos(angle)*radius*.6
          line(x,y,x+dx,y+dy,2.8,'#251d15')
          line(x,y-.9,x+dx,y+dy-.9,.9,a<.15 ? '#ffae53' : '#887669')
        } else if (layer === 'grit') {
          const r = radius*(1+4*a)
          puff(tiles.dirt[p.index],x,y,r*1.5,r)
          dot(x,y,1.3,'#453424')
        } else if (layer === 'spark') {
          const exposure=p.life>.2 ? .064 : .026
          const dx=p.vx*exposure, dy=p.vy*exposure
          line(x,y,x-dx,y-dy,2.4,'#f645086b')
          line(x,y,x-dx*.68,y-dy*.68,1.15,a<.4 ? '#ffe8a1' : '#ff983e')
          puff(flare,x,y,3.7-1.9*a)
        } else if (layer === 'strike') {
          puff(strikeFrames[Math.floor(a*8)],x,y,radius*1.51)
        } else if (layer === 'flash') {
          c.globalAlpha = (1-a)**2
          puff(gold,x,y,radius*1.44,radius*1.21)
          puff(flare,x,y,radius*.56)
          if (radius>30) {
            c.globalAlpha=(1-a)*.68
            puff(red,x,y,radius*(.74+a),radius*(.64+a*.7))
            puff(flare,x,y,radius*.62)
          }
          c.globalAlpha=(1-a)**3
          puff(flare,x,y,radius*2.05,radius*.24)
        } else if (layer === 'pickup') {
          ring(x,y,radius*Math.sqrt(a),'#b9ffe0',3)
        } else if (layer === 'foam') {
          c.globalAlpha = (1-a)*.74
          puff(tiles.foam[p.index],x,y,radius*(1+a),radius*(.4+.7*a))
        } else if (layer === 'spray') {
          const r = radius*(.6+1.23*a)
          orient(x,y,p.angle*(1-a))
          c.globalAlpha = (1-a)*.8
          puff(tiles.cloud[p.index],0,0,r*.72,r*2.56)
          c.globalAlpha = 1-a
          puff(tiles.foam[p.index],0,-r*.37,r,r*3.12)
          puff(tiles.foam[(p.index+1)%4],0,r*.7,r*1.35,r*1.98)
        } else {
          const hot = layer === 'fire'
          const smoke = layer === 'smoke' || layer === 'soot'
          const r = radius*(hot ? .46+Math.sin(Math.PI*Math.sqrt(a)) : .48+1.38*Math.sqrt(a))
          const alpha = hot ? clamp((1-a)*1.8) : clamp(p.age*15)*(1-a*a)
          orient(x,y,p.angle+p.spin*a*(hot ? 2.8 : 1.44))
          if (smoke) {
            const heat=clamp(1-p.age/.73)
            const opacity=alpha*(layer==='soot' ? .63 : .86)
            c.globalAlpha=opacity+(1-opacity)*alpha*heat
            puff(smokeStages[Math.round(heat*6)][p.index],0,0,r,r*.94)
          } else {
            c.globalAlpha = alpha*(hot ? .96 : .72)
            puff(tiles[layer][p.index],0,0,r,r*(hot ? 1.22 : .68))
          }
        }
      }
      tx=ty=sine=0
      cosine=1
      // Rotated layers share one reset instead of saving canvas state for every puff.
      if (batches[layer].length && (layer==='muzzle' || layer==='spray' || layer==='smoke' ||
        layer==='soot' || layer==='dirt' || layer==='fire')) c.setTransform(scale,0,0,scale,origin,0)
    }
    c.globalAlpha = 1
  }
  function burning(x,y,k,t,strength) {
    if (strength<=0) return
    const count=particles.length>=160 ? 6 : 12
    for (let i=0;i<count;i++) {
      const a = (t*.51+i/count)%1
      const dx = x-k*a*(72+20*Math.sin(i*6.9))
      const dy = y-118*k*a
      const r = k*(18+50*a)
      const heat=clamp(1-a/.36)
      const opacity=strength*(1-a*a)*.84
      c.globalAlpha=opacity+(1-opacity)*strength*heat
      puff(smokeStages[Math.round(heat*6)][i%4],dx,dy,r,r*.92)
    }
    c.globalAlpha = strength*.57
    puff(gold,x,y,41*k)
    for (let i=0;i<4;i++) {
      const a = (t*2.1+i/4)%1
      c.globalAlpha = strength*(1-a)
      puff(tiles.fire[i],x-k*a*17,y-32*k*a,k*(14+6*a),k*(16+14*a))
    }
    c.globalAlpha = 1
  }
  function engineFire(e,w,t) {
    const k = fortressScale(w)
    const strength = 1-e.hp/e.maxHp
    burning(e.x-111*k,e.y+13*k,.83*k,t,clamp((strength-.5)*6))
    burning(e.x+52*k,e.y+19*k,.64*k,t+.35,clamp((strength-.76)*8))
  }
  function rotorPods(e,g,t) {
    const p=g.player
    const charge=e.y>35 && p.y-e.y>95 ? clamp(1-e.cooldown/(.48*g.cadence)) : 0
    const target=charge>0 && attackTarget(g,e)
    for (const pod of e.pods) {
      const x=e.x+pod.offset, y=e.y+12
      if (pod.hp<=0) {
        // A small oil leak reads separately from a fuselage kill.
        for (let i=0;i<3;i++) {
          const a=(t*1.4+i/3+(pod.offset>0 ? .18 : 0))%1
          c.globalAlpha=.84*(1-a)
          puff(smokeStages[i===0 ? 2 : 0][i],x-13*a,y-7-37*a,8+9*a)
        }
        c.globalAlpha=1
        continue
      }
      const aligned=p.y>y+24 && Math.abs(Math.abs(p.x-x)-17)<=15
      c.fillStyle='#0e1923dc'
      c.fillRect(x-12,y-29,24,5)
      c.fillStyle=aligned ? '#82fff0' : pod.hp===1 ? '#ff724d' : '#ffc270'
      for (let i=0;i<pod.hp;i++) c.fillRect(x-10+i*7,y-28,6,3)
      if (target) {
        const dx=target.x-x, dy=target.y-y
        const k=(14+charge*40)/Math.hypot(dx,dy)
        c.globalAlpha=charge
        line(x,y,x+dx*k,y+dy*k,2,'#ffb860')
        puff(red,x,y,7+10*charge)
        c.globalAlpha=1
      }
    }
  }
  function formation(e) {
    const dx=Math.sin(e.angle),dy=Math.cos(e.angle)
    const length=e.broken ? 28 : 48+38*Math.abs(dx)
    for (const side of sides) {
      const x=e.x+side*dy*29, y=e.y-side*dx*29
      line(x,y,x-dx*length,y-dy*length,2,'#effcff66')
      line(x,y,x-dx*length*.42,y-dy*length*.42,1.3,'#fffcefad')
    }
    if (e.broken) return
    const x=e.x-33*dx,y=e.y-33*dy
    if (e.variant==='leader' || e.role==='column' && !e.slot) {
      for (const side of sides) {
        line(x+side*9,y-5,x,y,5,'#331a1bd9')
        line(x+side*9,y-5,x,y,2.5,'#ffc36d')
      }
    } else puff(flare,x,y,8)
  }
  function flameLane(e,t) {
    const {dx,dy,reach,width,heat,active}=e.jet
    const x=e.x,y=e.y
    if (!active) {
      // Trace both edges of the locked lane, including the safe gap beyond it.
      c.globalAlpha=.55+.42*heat
      for (const s of sides) {
        for (let i=0;i<12;i++) {
          const a=i/12,b=(i+.66)/12
          const r=s*(9+(width-9)*a),q=s*(9+(width-9)*b)
          line(x+dx*reach*a+dy*r,y+dy*reach*a-dx*r,
            x+dx*reach*b+dy*q,y+dy*reach*b-dx*q,2.5,'#ffb85b')
        }
      }
      line(x+dx*reach+dy*width,y+dy*reach-dx*width,x+dx*reach-dy*width,y+dy*reach+dx*width,2,'#ff9154')
      puff(red,x+dx*24,y+dy*24,10+heat*19)
      ring(x,y,36-heat*18,'#ffdb94',2)
    } else {
      const count=Math.max(2,Math.ceil(reach/11))
      for (let i=count;i>=0;i--) {
        const a=i/count,r=9+(width-9)*a
        const curl=Math.sin(t*24-a*14)*r*.21
        const u=x+dx*reach*a+dy*curl,v=y+dy*reach*a-dx*curl
        c.globalAlpha=.82-.24*a
        puff(tiles.fire[(i+Math.floor(t*21))%4],u,v,r*1.23,r*1.23)
        if (!(i%3)) puff(gold,u,v,r*.63)
      }
      c.globalAlpha=.95
      puff(flare,x+dx*18,y+dy*18,17)
    }
    c.globalAlpha=1
  }
  function launchCue(e,g) {
    const active=g.lock?.source===e
    if (!active && (e.volley || e.deploy<=0 || g.time<g.suppressedUntil)) return
    const progress=active ? clamp((g.time-g.lock.start)/g.lock.delay) : e.deploy
    const r=active ? 33-progress*9 : 33
    c.beginPath()
    c.arc(e.x,e.y,r,-tau*.25,tau*(progress-.25))
    c.strokeStyle='#11212dc9'
    c.lineWidth=4
    c.stroke()
    c.strokeStyle=active ? progress>.76 ? '#fff3bc' : '#ff9955' : '#f0d28e96'
    c.lineWidth=2
    c.stroke()
    if (active) puff(red,e.x,e.y,7+progress*12)
  }
  function ordnanceMark(x,y,color) {
    for (let row=0;row<2;row++) {
      const y0=y+row*8-7
      for (const side of sides) {
        line(x,y0,x+side*8,y0+5,6,'#0d212e')
        line(x,y0,x+side*8,y0+5,3,color)
      }
    }
  }
  function hardpoints(e,g,t) {
    const scale=fortressScale(g.width)
    const p=g.player
    const disc=e.bossType==='disc'
    const mech=e.bossType==='mech'
    const air=disc || e.bossType==='airship' || e.bossType==='wing' || e.bossType==='plane'
    const missiles=(e.bossType==='airship' || g.mission.id===21) && e.volley%2===1
    if (mech) {
      // Footfalls track the same stride as the model. The last phase reveals the hot core.
      for (const side of sides) {
        const age=(t*3.8/tau+(side<0 ? 0 : .5))%1
        if (age<.5) continue
        const a=2*age-1
        c.globalAlpha=.46*(1-a)
        puff(tiles.smoke[1],e.x+side*(54+22*a)*scale,e.y+(33+8*a)*scale,(22+a*19)*scale,(9+15*a)*scale)
      }
      c.globalAlpha=1
      if (e.phase===3) puff(gold,e.x,e.y-28*scale,scale*(23+6*Math.cos(t*13)))
    }
    // The centre gun can still fire after both side batteries have burned out.
    const charge=clamp(1-e.cooldown/(.52*g.bossCadence))
    if (charge>0 && e.y>35) {
      const y=e.y+39*scale
      c.globalAlpha=Math.sqrt(charge)
      puff(red,e.x,y,scale*(11+16*charge))
      const r=scale*(22-10*charge)
      c.beginPath()
      c.arc(e.x,y,r,-tau*.25,tau*(charge-.25))
      c.lineWidth=4
      c.strokeStyle='#361525'
      c.stroke()
      c.lineWidth=1.9
      c.strokeStyle=charge>.76 ? '#fff4bd' : '#ff885e'
      c.stroke()
      for (const side of sides) {
        const x=e.x+side*scale*(11+39*(1-charge))
        line(x,y-4,x-side*6,y+3,4,'#3c0e14')
        line(x,y-4,x-side*6,y+3,2,'#ffe3a1')
      }
      c.globalAlpha=1
    }
    for (const mount of e.mounts) {
      const x=e.x+mount.offset*scale
      const y=e.y+(air || mech ? 6-e.angle*mount.offset : -19)*scale
      if (mount.hp===0) {
        puff(tiles.scorch[2],x,y,30*scale)
        burning(x,y,.68*scale,t+(mount.offset>0 ? .28 : 0),.93)
        continue
      }
      if (disc && Math.sign(mount.offset)===e.pulseSide) {
        const radius=scale*(16+6*(1-charge))
        ring(x,y-5*scale,radius,'#201710',3.5)
        ring(x,y-5*scale,radius,charge>.68 ? '#ff9b59' : '#a5ecff',1.9)
        dot(x,y-5*scale,(2+4*charge)*scale,'#edfbff')
      }
      if (charge>0 && (missiles || mech || (disc && Math.sign(mount.offset)===e.pulseSide))) {
        c.globalAlpha=.3+.7*charge
        puff(missiles ? red : gold,x,e.y+39*scale,(9+14*charge)*scale)
        c.globalAlpha=1
      }
      // The twin main guns run on either side of the fuselage.
      const aligned=p.y>y+24 && Math.abs(Math.abs(p.x-x)-17)<37*scale
      const color=aligned ? '#82fff0' : '#ffb964'
      const r=scale*(aligned ? 20 : 24)
      for (const side of sides) {
        const u=x+side*r
        line(u,y-8,u,y+8,4,'#101a24cd')
        line(u,y-8,u,y+8,2,color)
        line(u,y-8,u-side*5,y-8,2,color)
        if (aligned) line(u,y+8,u-side*5,y+8,2,color)
      }
      // Keep the bar stable when the alignment brackets close in.
      const bar=36*scale
      const left=x-bar*.5, top=y-23*scale
      c.fillStyle='#10151df2'
      c.fillRect(left-1.5,top-1.5,bar+3,7)
      c.fillStyle=mount.hp<=mount.maxHp*.25 ? '#ff724d' : color
      c.fillRect(left,top,bar*mount.hp/mount.maxHp,4)
      c.fillStyle='#10151dbd'
      for (let i=1;i<4;i++) c.fillRect(left+i*bar/4,top,1,4)
    }
  }
  function supply(item,t) {
    const {x,y,kind} = item
    const color = kind==='power' ? '#80eaff' : kind==='repair' ? '#64ffae' : '#ffca52'
    c.save()
    c.translate(x,y)
    c.rotate(Math.sin(t*3+item.id)*.1)
    for (const side of sides) {
      line(side*15,-14,side*30,-40,1.4,'#dfddd3')
      line(side*15,-14,side*8,-40,1.4,'#dfddd3')
    }
    for (let i=0;i<5;i++) {
      c.beginPath()
      c.moveTo(-30+12*i,-39)
      c.quadraticCurveTo(-24+12*i,-45,-18+12*i,-39)
      c.quadraticCurveTo((i-2)*14,-63,0,-65)
      c.quadraticCurveTo((i-2)*14-6,-63,-30+12*i,-39)
      c.fillStyle = i%2 ? (kind==='power' ? '#226596' : '#bd4c29') : '#ece6d0'
      c.fill()
    }
    c.fillStyle='#41311e'
    c.fillRect(-20,-18,40,39)
    c.fillStyle='#93704b'
    c.fillRect(-19,-17,38,35)
    c.fillStyle='#213133'
    c.fillRect(-15,-15,30,30)
    for (const side of sides) line(side*15,-17,side*15,17,2,color)
    if (kind==='power') ordnanceMark(0,0,color)
    else if (kind === 'repair') {
      line(-8,0,8,0,6,color)
      line(0,-8,0,8,6,color)
    } else {
      dot(-2,2,7,color)
      line(2,-2,7,-7,5,color)
      line(4,-10,10,-4,3,color)
      line(-6,1,-4,-2,1.6,'#fff8dd')
    }
    c.restore()
  }
  function supportFire(g) {
    const {player:p,support:s,time:t}=g
    const age=s.interval-s.cooldown
    if (s.weapon==='flame') {
      const y=p.y-30
      // A fixed sprite stream keeps cost independent of frame rate and target count.
      for (let i=0;i<18;i++) {
        const a=(t*2.75+i/18)%1
        const r=7+32*a
        const x=p.x+a*(21*Math.sin(i*2.4)+6*Math.cos(32*t+i))
        c.globalAlpha=.72*(1-a**3)
        puff(tiles.fire[i%4],x,y-a*s.range,r,1.6*r)
        c.globalAlpha=1-a
        puff(flare,x,y-a*s.range,.53*r,r*1.4)
      }
      c.globalAlpha=1
      puff(flare,p.x,y-10,11,26)
    } else if (s.weapon==='wing' && age<.07) {
      c.globalAlpha=1-age/.07
      for (const w of g.wingmen) puff(plasma,w.x,w.y-17,10,16)
      c.globalAlpha=1
    } else if (s.weapon==='laser' && s.cooldown<.3) {
      const a=1-s.cooldown/.3
      puff(plasma,p.x,p.y-30,6+16*a)
      ring(p.x,p.y-30,22-16*a,'#a6f6ff',1.5)
    } else if (s.weapon==='tail') {
      dot(p.x,p.y+23,5,'#202232')
      dot(p.x,p.y+23,2.7,'#e1b1ff')
      if (age<.07) puff(flare,p.x,p.y+26,9,12)
    }
  }
  function weapons(g) {
    if (g.support && g.status==='playing') supportFire(g)
    for (const s of g.shots) {
      if (s.enemy) continue
      if (s.weapon==='wing' || s.weapon==='tail') {
        const dx=s.vx*.028, dy=s.vy*.028
        const color=hitColors[s.weapon]
        line(s.x,s.y,s.x-dx,s.y-dy,5,color+'70')
        line(s.x,s.y,s.x-dx*.7,s.y-dy*.7,2.5,color)
        dot(s.x,s.y,2.5,'#ffffff')
      } else if (s.weapon==='r') {
        const k=s.vx/575
        for (let i=1;i<=6;i++) {
          c.globalAlpha=.44-i*.06
          puff(tiles.cloud[i%4],s.x-k*12*i,s.y+12*i,4+1.9*i)
        }
        c.globalAlpha=1
        puff(flare,s.x-11*k,s.y+11,7,13)
        line(s.x+7*k,s.y-7,s.x-6*k,s.y+6,5,'#233440')
        line(s.x+7*k,s.y-7,s.x+2*k,s.y-2,3,'#fff0c5')
      } else if (s.weapon==='c') {
        line(s.x,s.y,s.x,s.y+41,5,'#103f6199')
        line(s.x,s.y,s.x,s.y+40,2.5,'#63eaff')
        for (const side of sides) line(s.x,s.y,s.x+side*3.4,s.y+10,2,'#ddffff')
        puff(plasma,s.x,s.y+2,5,11)
      } else if (s.weapon==='heavy') {
        line(s.x,s.y,s.x,s.y+21,8,'#0c273dc4')
        line(s.x,s.y,s.x,s.y+21,5,'#62a9ff')
        line(s.x,s.y,s.x,s.y+11,3,'#fff')
        puff(plasma,s.x,s.y+23,5,14)
      } else if (s.weapon==='w') {
        line(s.x,s.y,s.x-s.vx*.025,s.y+21,4.8,'#064444ac')
        line(s.x,s.y,s.x-s.vx*.021,s.y+18,2.7,'#66f2ad')
        line(s.x,s.y,s.x-s.vx*.008,s.y+7,1.8,'#f1fff1')
      } else {
        line(s.x,s.y,s.x,s.y+26,5,'#39231299')
        puff(gold,s.x,s.y+8,5,20)
        line(s.x,s.y,s.x,s.y+23,2.7,'#ffd151')
        line(s.x,s.y,s.x,s.y+11,1.8,'#ffffeb')
      }
    }
    const p = g.player
    const muzzleAge=1/g.aircraft.gun-p.cooldown
    if (p.hp && muzzleAge>=0 && muzzleAge<.059) {
      const power=1-muzzleAge/.059
      c.globalAlpha=power
      for (const side of sides) {
        const x = p.x + side*17
        const y = p.y-21
        puff(flare,x,y,18,10)
        puff(tiles.fire[side+1],x,y-6,5,10)
        puff(flare,x,y-8,4,12+power*8)
      }
      c.globalAlpha=1
    }
    if (g.status==='playing' && p.hp && !g.bombs.length) {
      const y=bombTarget(p.y)
      let color=p.bombs ? '#fff6d5' : '#bac3ca'
      if (p.bombs) for (const e of g.enemies) {
        if (!(e.armored || e.D!=null || e.mounts) || !inBlastZone(g,e)) continue
        color=e.armored ? '#82fff0' : '#ffca54'
        if (e.armored) break
      }
      bombSight(p.x,y,color,!p.bombs,false)
    }
    for (const b of g.bombs) {
      const target = b.y + b.vy*b.life
      c.setLineDash([16,6])
      ring(b.x,target,29+b.life*142,'#ffe7a7',2.4)
      c.setLineDash([])
      bombSight(b.x,target,'#ffcf6e',false,true)
      line(b.x,b.y,b.x,b.y+40,8,'#fff2ca77')
      line(b.x,b.y-6,b.x,b.y+6,15,'#252d31')
      line(b.x-6,b.y-3,b.x+6,b.y-3,3,'#ffab28')
      line(b.x-7,b.y+12,b.x+7,b.y+12,4,'#9e9c87')
    }
  }
  function bombSight(x,y,color,empty,falling) {
    const r=falling ? 14 : 11
    c.globalAlpha=empty ? .74 : .97
    for (const dark of [true,false]) {
      const ink=dark ? '#0a1622' : color
      const stroke=dark ? 4.5 : 2
      ring(x,y,r,ink,stroke)
      for (const s of sides) {
        line(x+s*(r-4),y,x+s*(r+6),y,stroke,ink)
        line(x,y+s*(r-4),x,y+s*(r+5),stroke,ink)
      }
      if (empty) line(x-9,y+9,x+9,y-9,stroke,ink)
      else dot(x,y,dark ? 3.3 : 1.9,ink)
    }
    c.globalAlpha=1
  }
  // Split only the turning part of the texture along its actual circular arc.
  // Each strip joins two integrated positions, including the exit tangent.
  function curvedTrail(s,tile,speed,duration,w,scale,origin) {
    const straight=Math.max(0,s.age-s.turnTime)
    const bend=duration-straight
    const count=Math.max(2,Math.ceil(Math.abs(bend*s.turn)/.08))
    let x=s.x, y=s.y, last=0
    for (let i=straight>0 ? 0 : 1;i<=count;i++) {
      const dt=i*bend/count
      const age=straight+dt
      const angle=s.heading-s.turn*dt
      const endX=s.x-s.vx*straight+(s.vy-speed*Math.cos(angle))/s.turn
      const endY=s.y-s.vy*straight+(speed*Math.sin(angle)-s.vx)/s.turn
      const dx=x-endX, dy=y-endY
      const len=Math.sqrt(dx*dx+dy*dy)
      if (len<.001) continue
      const top=tile.v+tile.height*(1-age/duration)
      const height=tile.height*(age-last)/duration
      if (batch) {
        batch.sprite(exhaust,tile.u,top,tile.width,height,-w,-len-.35,w*2,len+.35,1,x,y,dy/len,-dx/len)
      } else {
        const k=scale/len
        c.setTransform(k*dy,-k*dx,k*dx,k*dy,origin+x*scale,y*scale)
        c.drawImage(exhaust,tile.u,top,tile.width,height,-w,-len-.35,w*2,len+.35)
      }
      x=endX
      y=endY
      last=age
    }
  }
  function incoming(g,scale,origin) {
    const p=g.player
    let nearest=260**2
    let threat, deadline=.42
    // Batch the trails below every shell, including those in earlier volleys.
    let count=0
    for (const volley of volleys) volley.shots.length=0
    for (const s of g.shots) {
      if (!s.enemy) continue
      const speed2=s.vx*s.vx+s.vy*s.vy
      const shots=byKind[s.pattern] || byKind[s.weapon] || byKind.flak
      shots.push(s)
      count++
      const dx=s.x-p.x, dy=s.y-p.y
      const distance=dx*dx+dy*dy
      nearest=Math.min(nearest,distance)
      // Estimate first contact with the stationary hit core. Only warn of a
      // real intersection, never a near miss or a round moving away.
      // A fast side volley can cross more than 300 units in the warning window.
      const reach=14+deadline*Math.sqrt(speed2)
      if (distance>reach*reach || distance<=14**2) continue
      const arrival=contactTime(s,dx,dy,speed2)
      if (arrival<p.invuln || arrival>=deadline) continue
      deadline=arrival
      threat=s
    }
    const crowd=clamp((count-24)/38)
    for (const volley of volleys) {
      if (!volley.shots.length) continue
      const exposure=volley.exposure*(1-.22*crowd)
      const width=volley.tail*(1-.1*crowd)
      for (const s of volley.shots) {
        const speed=Math.sqrt(s.vx*s.vx+s.vy*s.vy)
        const duration=Math.min(s.age,exposure,(s.pattern==='missile' ? 194 : s.pattern==='lock' ? 179 : 137)/speed)
        const length=speed*duration
        if (length<7) continue
        const frames=volley.frames
        const tile=frames[(s.id+Math.floor(s.age*27))%frames.length]
        if (s.turn && s.age-duration<s.turnTime) {
          curvedTrail(s,tile,speed,duration,width,scale,origin)
        } else if(batch){
          batch.sprite(exhaust,tile.u,tile.v,tile.width,tile.height,-width,-length,width*2,length,1,s.x,s.y,s.vy/speed,-s.vx/speed)
        } else {
          const k=scale/speed
          c.setTransform(k*s.vy,-k*s.vx,k*s.vx,k*s.vy,origin+s.x*scale,s.y*scale)
          c.drawImage(exhaust,tile.u,tile.v,tile.width,tile.height,-width,-length,width*2,length)
        }
      }
    }
    c.setTransform(scale,0,0,scale,origin,0)
    if (threat && g.status==='playing') {
      const angle=Math.atan2(threat.y-p.y,threat.x-p.x)
      c.beginPath()
      c.arc(p.x,p.y,23+deadline*30,angle-.45,angle+.45)
      c.lineWidth=5
      c.strokeStyle='#351020'
      c.stroke()
      c.lineWidth=2.7
      c.strokeStyle=deadline<.19 ? '#ff664a' : '#ffca69'
      c.stroke()
    }
    // Keep every live core on the foreground canvas, above warning bands and flash.
    for (const volley of volleys) {
      for (const s of volley.shots) {
        const sin=Math.sin(s.heading)*scale, cos=Math.cos(s.heading)*scale
        c.setTransform(cos,-sin,sin,cos,origin+s.x*scale,s.y*scale)
        c.drawImage(volley.head,-12,-16,24,32)
      }
    }
    c.setTransform(scale,0,0,scale,origin,0)
    if (g.status!=='playing') return
    const {x,y,invuln}=p
    if (invuln>0) {
      const start=-Math.PI*.5
      ring(x,y,18,'#082338ac',4)
      c.beginPath()
      c.arc(x,y,18,start,start+tau*clamp(invuln/g.difficulty.recovery))
      c.lineWidth=2.5
      c.strokeStyle=damage ? '#ff9858' : '#86faff'
      c.stroke()
    }
    c.globalAlpha=invuln>0 ? 1 : .44+.56*clamp((260-Math.sqrt(nearest))/140)
    dot(x,y,8.6,'#07172c')
    dot(x,y,7,damage ? '#ff815d' : '#46ffef')
    dot(x,y,4.6,'#073049')
    dot(x,y,2.2,'#fff')
    c.globalAlpha=1
  }
  function weather(theme,w,t,distance) {
    const snow=theme==='ice' || theme==='snow' || theme==='alpine'
    const rain=theme==='storm' || theme==='delta'
    if (rain || snow) {
      if (rain) {
        c.beginPath()
        c.strokeStyle='#cbe7ff4f'
        c.lineWidth=1.1
      }
      const count=w*(rain ? .39 : .19)
      for (let i=0;i<count;i++) {
        const speed=(rain ? 650 : 86)*(1+.52*Math.sin(i*93))
        const y=((i*139.72+t*(158+speed))%876)-42
        if (y < -2 || y > (rain ? 820 : 804)) continue
        const x=((i*267.37+t*speed*.27)%(w+32))-w*.5-16
        if (rain) {
          c.moveTo(x,y)
          c.lineTo(x-6,y-19)
        } else {
          const frame=8+Math.round(8*Math.sin(i+t*3))
          if(behind)batch.sprite(flakes,frame*32,0,32,24,x-4,y-4,8,6,1)
          else c.drawImage(flakes,frame*32,0,32,24,x-4,y-4,8,6)
        }
      }
      if (rain) c.stroke()
      if (theme==='storm') {
        const fade=Math.max(0,1-(t%13)*4)
        c.fillStyle='rgba(205,235,255,'+fade*.18+')'
        c.fillRect(-w*.5,0,w,800)
      }
    }
    if (theme==='night' || theme==='harbor') {
      c.save()
      for (const side of sides) {
        const y=(distance+(side>0 ? 285 : 675))%1100-135
        const x=side*Math.min(w*.42,390)
        const ray=Math.sin(.8*t+side)*.79
        c.save()
        c.translate(x,y)
        c.rotate(ray)
        const beam=c.createLinearGradient(0,0,-side*410,0)
        beam.addColorStop(0,'#fff6c18c')
        beam.addColorStop(.17,'#ffe29d29')
        beam.addColorStop(1,'#b1d4ff00')
        c.fillStyle=beam
        c.beginPath()
        c.moveTo(0,-3)
        c.lineTo(-side*410,-52)
        c.lineTo(-side*410,52)
        c.lineTo(0,3)
        c.fill()
        c.drawImage(flare,-13,-13,26,26)
        c.restore()
      }
      c.restore()
    }
    if (theme==='cloud' || theme==='estuary' || theme==='dawn') {
      c.globalAlpha=theme==='cloud' ? .41 : .2
      for (let i=0;i<7;i++) {
        const y=(i*187+t*158)%1320-260
        if (y < -169 || y > 969) continue
        const x=Math.sin(i*4+t*.18)*w*.45
        puff(tiles.cloud[i%4],x,y,274,169)
      }
      c.globalAlpha=1
    }
  }
  function friendly(ally) {
    const {x,y,hp,maxHp}=ally
    const color=hp===1 ? '#ffca53' : '#73ffe6'
    line(x-21,y+32,x+21,y+32,6,'#092531')
    line(x-20,y+32,x-20+40*hp/maxHp,y+32,3,color)
    for (const s of sides) {
      line(x+s*8,y-32,x,y-38,4,'#123e43')
      line(x+s*8,y-32,x,y-38,2,color)
    }
  }
  // The treads point along the chassis, independent of the swivelling gun.
  function treadDust(e,t) {
    const heading=Math.sign(e.driveX), load=clamp(e.driveSpeed/26)
    for (const side of sides) {
      const x=e.x-heading*24, y=e.y+side*18
      line(x,y,x-heading*e.driveSpeed*.21,y,5,'#3e302868')
      for (let i=0;i<3;i++) {
        const age=(t*2.8+i/3+side*.1)%1
        c.globalAlpha=.42*load*(1-age)
        puff(tiles.smoke[i],x-heading*age*18,y-age*9,5+age*11)
      }
    }
    c.globalAlpha=1
  }
  function wake(e,t) {
    const sub=e.variant==='submarine'
    const dive=sub ? e.dive ?? 0 : 0
    const wash=clamp(1-dive*2.5)*(.38+.62*clamp((e.driveSpeed || 0)/7))
    for (let i=0;wash && i<12;i++) {
      const s=i%2 ? 1 : -1
      const y=(i*9+t*74)%107
      const x=(sub ? 10 : 19)+y*.21+Math.sin(i*7+y*.14)*3
      c.globalAlpha=.47*(1-y/107)*wash
      puff(tiles.foam[i%4],e.x+s*x+(20-y)*e.driveX/e.driveY,e.y+20-y,5+y*.12,13+y*.12)
    }
    if (dive>0) {
      // Ballast bubbles trail off as the sail disappears beneath the waves.
      const surge=4*dive*(1-dive)
      for (let i=0;i<18;i++) {
        const age=(i*.373+t*.89)%1
        const x=e.x+Math.sin(i*13.2+age)*(8+age*6)
        const y=e.y+Math.cos(7*i)*26-age*19
        c.globalAlpha=(.14*dive+.72*surge)*(1-age)
        ring(x,y,1+2.5*age,'#d3fbff',1)
      }
      // Expanding ripples keep the periscope legible at bombing depth.
      for (let i=0;i<3;i++) {
        const age=(i/3+t*.52)%1
        const r=3+age*34
        c.globalAlpha=.8*clamp(dive/.7)*(1-age)
        c.beginPath()
        c.ellipse(e.x,e.y+3-age*6,r,.78*r,0,0,tau)
        c.lineWidth=1.5-age
        c.strokeStyle='#b4f6f7'
        c.stroke()
      }
    }
    c.globalAlpha=1
  }
  function slipstream(p,dt,t) {
    const points=flightAnchors.get(p)
    if (dt>0 && points && p.hp>0) {
      head=(head+1)%trails.length
      count=Math.min(count+1,trails.length)
      const sample=trails[head]
      sample.age=-dt
      sample.lx=points[0].x
      sample.ly=points[0].y
      sample.rx=points[1].x
      sample.ry=points[1].y
      sample.x=points[2].x
      sample.y=points[2].y
      sample.load=clamp((Math.abs(p.renderBank)-.09)/.55)
      sample.smoke=p.hp<=p.maxHp*.35 ? .34 : 0
    }
    let next=null
    let smokeAge=t%.028
    for (let i=0;i<count;i++) {
      const a=trails[(head-i+trails.length)%trails.length]
      a.age+=dt
      if (a.age>.32) {
        count=i
        break
      }
      const fade=1-a.age/.32
      if (next && a.load>0) {
        const dy=a.age*462, end=next.age*462
        c.globalAlpha=.42*a.load*fade*fade
        const width=1.25+a.age*9
        line(a.lx,a.ly+dy,next.lx,next.ly+end,width,'#e6f8ff')
        line(a.rx,a.ry+dy,next.rx,next.ry+end,width,'#e6f8ff')
      }
      while (next && a.age>=smokeAge) {
        if (a.smoke) {
          const u=(smokeAge-next.age)/(a.age-next.age)
          c.globalAlpha=a.smoke*fade
          const r=6+smokeAge*42
          puff(tiles.smoke[Math.round((t-smokeAge)/.028)%4],
            mix(next.x,a.x,u)+smokeAge*12,mix(next.y,a.y,u)+smokeAge*390,r,r*1.68)
        }
        smokeAge+=.028
      }
      next=a
    }
    c.globalAlpha=1
  }
  function draw(g,t,dt,w,offset) {
    // Keep the full-size Canvas path if automatic quality scales down the world.
    batch=g && gpu && gpu.canvas.height>=canvas.height-1 ? gpu : null
    behind=!!batch
    if(behind)batch.begin(w,offset)
    const scale = canvas.height/800
    const origin=canvas.width/2-offset*scale
    c.setTransform(scale,0,0,scale,origin,0)
    c.clearRect(-w/2-12,0,w+24,800)
    c.lineCap = 'round'
    for (let i=0;i<6;i++) {
      const x = (i%2 ? -1 : 1)*w*(.5+.05*Math.cos(i*17+t*.17))
      const y = (i*377+(g ? 173 : 16)*t)%1280-240
      if (g) {
        const l=Math.max(offset-w/2,x-224), r=Math.min(offset+w/2,x+224)
        const top=Math.max(0,y-152), bottom=Math.min(800,y+152)
        if (l>=r || top>=bottom) continue
        if(behind)batch.sprite(banks[i],(l-x+224)*.75,(top-y+152)*.75,(r-l)*.75,(bottom-top)*.75,l,top,r-l,bottom-top,1)
        else c.drawImage(banks[i],(l-x+224)*.75,(top-y+152)*.75,(r-l)*.75,(bottom-top)*.75,
          l,top,r-l,bottom-top)
      } else {
        c.globalAlpha=.54
        for (let j=0;j<5;j++) {
          puff(tiles.cloud[(i+j)%4],x+Math.sin(j*5+i)*79,y+Math.cos(j*7+i)*53,98+j*12,60+j*10)
        }
      }
    }
    c.globalAlpha = 1
    if (!g) return
    weather(g.mission?.theme,w,t,g.distance)
    const p = g.player
    for (const scar of scars) {
      if (scar.age<0) continue
      c.globalAlpha=scar.crater ? .72 : .47
      puff((scar.crater ? tiles.crater : tiles.scorch)[scar.index],scar.x,scar.y,scar.r,scar.r*.84)
      c.globalAlpha=1
      if (scar.crater && !scar.crash) continue
      burning(scar.x,scar.y,Math.min(1.2,scar.r/63),t+scar.index*.39,clamp(1-scar.age/6)*clamp(scar.age*1.65))
    }
    slipstream(p,dt,t)
    for (const e of g.enemies) {
      if (e.kind==='boat') wake(e,t)
      if (e.kind==='tank' && e.driveSpeed>0) treadDust(e,t)
      if (e.D) {
        const r = e.kind==='tank' ? 32 : 42
        for (const side of sides) {
          const x=e.x + r*side
          line(x,e.y-12,x,e.y+4,2,'#fe602f')
          line(x,e.y-12,x-7*side,e.y-12,2,'#ffdd87')
        }
      }
      if (e.kind==='boss' && e.phase>=2 && !e.mounts?.some(m=>!m.hp)) engineFire(e,w,t)
    }
    for (const e of g.falling || []) {
      const age=e.fall
      for (let i=0;i<8;i++) {
        const a=i*.045
        if (a>age) break
        const x=e.x-a*(e.drift+e.spin*48*(age-a*.5))
        const y=e.y-a*(124+190*(age-a*.5))
        c.globalAlpha=.87-i*.09
        puff(tiles.smoke[i%4],x,y,10+2*i)
      }
      c.globalAlpha=1
      puff(tiles.fire[Math.floor(age*17)%4],e.x,e.y-5,12,17)
    }
    drawBurst(scale,origin)

    behind=false
    drawTactics(c,g)
    if (rewards.length) {
      c.save()
      c.textAlign='center'
      c.lineWidth=3
      c.font='bold 17px Arial'
      c.strokeStyle='#251508aa'
      for (const r of rewards) {
        const label='+'+r.points
        const y=Math.max(w<800 ? 139 : 101,r.y-9-r.age*57)
        c.globalAlpha=clamp((.84-r.age)*4)*clamp((r.age-.08)*11)
        c.fillStyle=r.points>=400 ? '#ffda80' : '#fff4d9'
        c.strokeText(label,r.x,y)
        c.fillText(label,r.x,y)
      }
      c.restore()
    }
    for (const e of g.enemies) {
      if (e.variant==='rotor') rotorPods(e,g,t)
      else if (e.jet) flameLane(e,t)
      else if (e.role==='column' || e.variant==='leader' || e.variant==='wingman') formation(e)
      else if (e.variant==='launcher') launchCue(e,g)
      else if (e.D!=null && e.kind!=='depot' && g.time>=g.suppressedUntil && e.cooldown>0 && e.cooldown<.38*g.cadence) {
        const dy=p.y-e.y
        if (dy>95 || (g.pressure>=.27 && dy<-185 && e.y<735)) {
          const power=1-e.cooldown/(.38*g.cadence)
          c.globalAlpha=power
          puff(red,e.x,e.y,15+power*17)
          ring(e.x,e.y,26-power*17,'#ffd293',2)
          c.globalAlpha=1
        }
      }
      if (e.armored) {
        const ready=p.bombs && !g.bombs.length && inBlastZone(g,e)
        const x=e.x,y=e.y-43
        c.beginPath()
        c.moveTo(x-10,y-9)
        c.lineTo(x+10,y-9)
        c.lineTo(x+9,y+3)
        c.lineTo(x,y+11)
        c.lineTo(x-9,y+3)
        c.closePath()
        c.fillStyle='#182437'
        c.fill()
        c.lineWidth=2
        c.strokeStyle=ready ? '#82fff0' : '#ffce65'
        c.stroke()
        if (ready) {
          line(x-5,y,x-1,y+3,2.5,'#82fff0')
          line(x-1,y+3,x+5,y-4,2.5,'#82fff0')
        } else {
          line(x,y-5,x,y,2.5,'#ffda80')
          dot(x,y+4,1.4,'#ffda80')
        }
      }
      if (e.cargo) ordnanceMark(e.x,e.y-36,'#7ae6ff')
      if (e.mounts) hardpoints(e,g,t)
    }
    if (flash) {
      c.fillStyle = '#fff6d4'
      c.globalAlpha = flash*1.12
      c.fillRect(-w/2-10,0,w+20,800)
      c.globalAlpha=1
    }
    if (damage || (p.hp===1 && g.status==='playing')) {
      c.globalAlpha = damage ? damage*1.7 : .14+.055*Math.cos(t*5)
      puff(vignette,offset,400,w/2,400)
      c.globalAlpha=1
    }
    for (const ally of g.escorts || []) friendly(ally)
    for (const item of g.pickups) supply(item,t)
    weapons(g)
    incoming(g,scale,origin)
    if(batch)batch.flush()
  }
  function collapse(sites) {
    // Stagger masonry and ignition along the blast front, keeping the live particle budget bounded.
    for (const [i,site] of sites.entries()) {
      const {x,y,size}=site
      const delay=.045+Math.min(i,10)*.037
      if (site.splash) {
        burst(x,y,size,delay,false,false,true)
        continue
      }
      if (i<3) burst(x,y,size*.82,delay,true)
      else if (i<14) {
        for (let j=0;j<5;j++) {
          particles.push({type:j===0 ? 'smoke' : 'dirt',x,y,radius:size*.86,
            vx:Math.sin(j*2.4)*size*3,vy:-size*(j%3+1),spin:.3-j*.14,
            drift:95,fresh:true,angle:i+j,index:j%4,life:1.25+j*.12,age:-delay})
        }
      }
      if (i<6) mark(x,y,size*.96,delay)
    }
    if (particles.length>420) particles.splice(0,particles.length-420)
  }
  return {trigger,advance,draw,collapse,bind,reset() {
    // The active shadow type participates in Three's shader cache key.
    gpu?.prepare()
    particles.length = count = head = scars.length = rewards.length = 0
    previousDistance = damage = flash = shake = 0
  }}
}

import { groundCache } from './ground-cache.mjs'
import { groundMaterial, canopyMaterial } from './land-cover.mjs'
import { ocean } from './ocean.mjs'
import * as T from 'three'
import { targets } from './valley-targets.mjs'
import { hardstand, makeScenery } from './scenery.mjs'

export const tilt = Math.PI / 6
export const depth = Math.cos(tilt)
export const height = Math.sin(tilt)
export const worldZ = (y, h = 0) => (y - 400 + h * height) / depth

const tau = Math.PI * 2
const clamp = n => Math.max(0, Math.min(1, n))
function generator(seed) {
  return () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
}

function texture(bytes, size) {
  const map = new T.DataTexture(bytes, size, size)
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}

// A tileable mixture of gravel, weathering and patches of dry grass.
function surfaceMap() {
  const rand = generator(795)
  const values = new Float32Array(256 * 256)
  for (const period of [64, 32, 12, 4, 2]) {
    const cells = Math.round(256 / period)
    const grid = Float32Array.from({ length: cells * cells }, () => rand() - .5)
    for (let i = 0; i < values.length; i++) {
      const u = (i % 256) * cells / 256, v = (i >> 8) * cells / 256
      const x = Math.floor(u), y = Math.floor(v), k = (x + 1) % cells
      const a = y * cells, b = (y + 1) % cells * cells, f = u - x
      values[i] += ((grid[a+x]*(1-f) + grid[a+k]*f)*(y+1-v) + (grid[b+x]*(1-f) + grid[b+k]*f)*(v-y)) * .19
    }
  }
  const bytes = new Uint8ClampedArray(values.length * 4)
  values.forEach((v, i) => {
    const n = (v + .7 + (rand()-.5)*.32) * 255
    bytes.set([n * (1+v*.44), n, n * (1-v*.25), 255], i*4)
  })
  return texture(new Uint8Array(bytes.buffer), 256)
}

// Sixteen crowns illuminated from above left, with irregular clusters of leaves.
function canopyMap() {
  const rand = generator(271)
  const bytes = new Uint8ClampedArray(256*256*4)
  for (let tile = 0; tile < 16; tile++) {
    const shade = new Float32Array(64*64)
    for (let i = 0; i < 96; i++) {
      const a = rand()*tau, r = 22*Math.sqrt(rand())
      const x = 32 + Math.cos(a)*r, y = 32 + Math.sin(a)*r
      const radius = 1.5 + 6.3*rand()
      const light = .27 + .54*(1-r/25) + (y-x)/105 + .14*rand()
      for (let u = Math.floor(x-radius); u <= x+radius; u++) {
        for (let v = Math.floor(y-radius); v <= y+radius; v++) {
          const dx = (u-x)/radius, dy = (v-y)/radius
          const h = 1 - dx*dx - dy*dy
          if (h > rand()*.3) {
            const k = v*64+u
            shade[k] = Math.max(shade[k], light*(.54+.43*h+(dy-dx)*.26)*(.48+.88*rand()))
          }
        }
      }
    }
    shade.forEach((v, i) => {
      if (!v) return
      const k = (tile%4*64 + i%64 + (Math.floor(tile/4)*64 + Math.floor(i/64))*256)*4
      const leaf = v * (rand() < .23 ? .54 : 1.12)
      bytes.set([leaf*255, leaf*255, leaf*204+9, 255], k)
    })
  }
  return texture(new Uint8Array(bytes.buffer), 256)
}

const detail = surfaceMap()
const canopy = canopyMaterial(canopyMap())
const districts = document.createElement('canvas')
const surface = groundMaterial(districts)

// Draw contact shading and worn paving directly into the district atlas.
// Keep the local building axes aligned with the orthographic map projection.
function footprint(x,z,cs,sn,a,b,industry) {
  const ctx=districts.getContext('2d')
  ctx.save()
  // Bake a short lee-side shadow into the foundation, also visible when
  // the automatic quality budget has suspended directional shadow maps.
  ctx.translate(x,-z*depth)
  ctx.save()
  ctx.globalCompositeOperation='source-atop'
  for (const t of [1,.52]) {
    ctx.save()
    ctx.translate(t*Math.min(a*.64,12),-t*3)
    ctx.transform(cs,-sn*depth,-sn,-cs*depth,0,0)
    ctx.fillStyle='#11141a28'
    ctx.fillRect(-a-1,-b-1,2*a+2,2*b+2)
    ctx.restore()
  }
  ctx.restore()
  ctx.transform(cs,-sn*depth,-sn,-cs*depth,0,0)
  if (!industry) {
    ctx.fillStyle='#988568c4'
    ctx.fillRect(-a-5,-b-5,2*a+10,2*b+16)
    ctx.fillStyle='#61594298'
    ctx.fillRect(-a-5,-b-5,2*a+10,2)
    ctx.fillRect(-a-5,-b-5,2,2*b+15)
    ctx.fillStyle='#b0a58dd0'
    ctx.fillRect(-5,b,8,18)
    ctx.fillStyle='#5047397a'
    ctx.fillRect(6,b+6,a-2,2)
    ctx.fillRect(-a-4,b+6,a-3,2)
  } else {
    ctx.fillStyle='#7c7468ee'
    ctx.fillRect(-a-5,-b-6,2*a+10,2*b+17)
    ctx.fillStyle='#493b305b'
    for(let u=-a;u<a;u+=16) ctx.fillRect(u,b,2,11)
  }
  ctx.globalCompositeOperation='source-atop'
  for (let k=8;k>=2;k-=3) {
    ctx.fillStyle='#160f0b26'
    ctx.fillRect(-a-k,-b-k,2*(a+k),2*(b+k))
  }
  ctx.restore()
}
const masonry = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:detail})

// Batch the terrain and buildings into one mesh per section. Foliage uses a second
// mesh with alpha-tested leaves, allowing depth and directional shadows to work.
function landscape() {
  const vertices = [], colors = [], uv = []
  let groundEnd = 0
  const buildings = []
  let grouped = false
  const foliage = [], tints = [], atlas = []
  const color = new T.Color()
  function tri(a, b, c, tint, light = 1) {
    color.set(tint).multiplyScalar(light)
    for (const p of [a,b,c]) {
      vertices.push(...p)
      colors.push(color.r, color.g, color.b)
      uv.push((p[0]+p[1]*.37)/220,(p[2]+p[1]*.7)/220)
    }
  }
  function wall(a, b, c, d, tint, light) {
    tri(a, b, c, tint, light)
    tri(a, c, d, tint, light)
  }
  function block(x, y, z, w, h, d, tint, top = tint) {
    const p = (a, b, c) => [x + a*w/2, y + b*h, z + c*d/2]
    const a = p(-1,0,-1), b = p(1,0,-1), c = p(1,0,1), e = p(-1,0,1)
    const f = p(-1,1,-1), g = p(1,1,-1), i = p(1,1,1), j = p(-1,1,1)
    wall(f, j, i, g, top)
    wall(a, f, g, b, tint)
    wall(b, g, i, c, tint)
    wall(c, i, j, e, tint)
    wall(e, j, f, a, tint)
  }
  function cone(x, y, z, r, h, tint, sides = 12, tip = .1) {
    const point = (i, scale, dy) => [x+r*scale*Math.cos(i*tau/sides), y+dy, z+r*scale*Math.sin(i*tau/sides)]
    for (let i = 0; i < sides; i++) {
      const a = point(i, tip, h), b = point(i+1, tip, h)
      wall(point(i,1,0), a, b, point(i+1,1,0), tint)
      tri(a, [x,y+h,z], b, tint)
    }
  }
  // A factory's skylights and a church's transept belong to the same hit.
  // Record only spans in the existing triangle batch, no separate draw calls.
  function site(x,y,z,w,d,h,turn,build,kind='masonry') {
    if (grouped || !groundEnd && kind!=='buoy') return build()
    const start=vertices.length/3
    grouped=true
    build()
    grouped=false
    buildings.push({x,y,z,w,d,h,turn,kind,start,count:vertices.length/3-start})
  }
  function house(x,y,z,w,d,h,roof,turn,industrial,lit) {
    site(x,y,z,w,d,h,turn,()=>buildHouse(x,y,z,w,d,h,roof,turn,industrial,lit))
  }
  function buildHouse(x, y, z, w, d, h, roof, turn, industrial = false, lit = false) {
    const cs = Math.cos(turn), sn = Math.sin(turn)
    const p = (u,v,t) => [x+u*cs-t*sn, y+v, z+t*cs+u*sn]
    const rand = generator(Math.floor(x*173+z*31))
    const a = w/2, b = d/2, stories = industrial ? 1 : Math.min(5,Math.max(1,Math.round(h/12)))
    if (groundEnd) footprint(x,z,cs,sn,a,b,industrial)
    const rise = d*(industrial ? .155 : .21+rand()*.17)
    const hip = industrial || rand()<.53 ? 0 : Math.min(a*.62,b*.85)
    const plaster = industrial ? 0x9c9986 : [0xe2c8a5,0xd6ac83,0xded7ba,0xc6b8a7,0xc09f84][Math.floor(rand()*5)]
    const face = (u,v,t,sw,sh,tint,gain) => wall(p(u,v,t),p(u+sw,v,t),p(u+sw,v+sh,t),p(u,v+sh,t),tint,gain)
    const pad = (u,v,t,sw,sd,tint) => wall(p(u,v,t),p(u,v,t+sd),p(u+sw,v,t+sd),p(u+sw,v,t),tint)
    // The wall bases pick up the ground colour. The upper floors see
    // considerably more sky on the side opposite the sun.
    const skin=(a,b,c,d)=>{
      wall(a,b,c,d,plaster)
      const start=colors.length-18
      // Two triangles, (a,b,c) and (a,c,d). Weight each corner by height.
      for (let k=start;k<colors.length;k+=3) {
        const light=vertices[k+1]===y ? .62 : 1.54
        colors[k]*=light
        colors[k+1]*=light
        colors[k+2]*=light
      }
    }
    for (const side of [-1,1]) skin(p(-a,0,side*b),p(a,0,side*b),p(a,h,side*b),p(-a,h,side*b))
    // Only model windows on the wall facing the camera. The long side may
    // be turned away from view if the house follows a north/south street.
    const gable=Math.abs(sn)>Math.abs(cs)
    const front=Math.sign(gable ? sn : cs)
    const edge=gable ? b : a
    const facade=(u,v,sw,sh,tint,offset=.4)=>{
      // The warm panes represent interior light even on the shaded facade.
      const gain=lit && tint===0xffd775 ? 5.8 : 1
      if(!gable) return face(u,v,(b+offset)*front,sw,sh,tint,gain)
      const t=(a+offset)*front
      wall(p(t,v,u),p(t,v+sh,u),p(t,v+sh,u+sw),p(t,v,u+sw),tint,gain)
    }
    facade(-edge,0,edge*2,2.1,0x71655a,.25)
    facade(-edge,h-1.6,edge*2,1.6,0x4e4137,.25)
    const bays=Math.max(2,Math.floor(edge/4.6))
    for (let i=0; i<bays; i++) {
      const u = -edge + (i+.5)*2*edge/bays
      if (industrial && Math.abs(u)<11) continue
      for (let j=0; j<stories; j++) {
        const door = !j && !industrial && i===1
        const v = door ? 0 : (j+.29)*h/stories
        const glass=lit && (i*7+j+Math.floor(x))%3 ? 0xffd775 : (i+j+Math.floor(x))%3 ? 0x16202b : 0x495e64
        facade(u-2,v,4,h*(door ? .77 : .47)/stories,door ? 0x402e23 : glass)
        if (!door) facade(u-2.55,v-1.06,5.1,1.14,0xe1d2b8,.58)
      }
    }
    if(gable && !hip && !industrial) facade(-1.7,h+rise*.18,3.4,rise*.31,0x3f3832)
    for (const sign of [-1,1]) {
      skin(p(a*sign,0,-b),p(a*sign,0,b),p(a*sign,h,b),p(a*sign,h,-b))
      const edge = a+1.2, ridge = edge-hip
      tri(p(edge*sign,h,-b-1),p(ridge*sign,h+rise,0),p(edge*sign,h,b+1),hip ? roof : plaster,.83)
      const slope = (u,v) => p((ridge+hip*v)*u,h+rise*(1-v),sign*(b+1)*v)
      const strip = (u,v,s,t,tint,gain) => wall(slope(u,v),slope(s,v),slope(s,t),slope(u,t),tint,gain)
      // Split sun-bleached tile courses or weathered corrugated metal sheets.
      const count = industrial ? 11 : 4
      for (let i=0; i<count; i++) {
        const q = i/count, r = (i+1)/count
        const shade = (.98+rand()*.39)*(1-.26*q)
        if (industrial) {
          strip(2*q-1,0,2*r-1.025,1,roof,shade)
          strip(2*r-1.025,0,2*r-1,1,roof,.48)
        } else {
          strip(-1,q,1,r-.046,roof,shade)
          strip(-1,r-.046,1,r,roof,shade*.51)
        }
      }
    }
    pad(hip-a-1,h+rise+.3,-.58,w+2-hip*2,1.16,industrial ? 0xb6aca0 : 0xc59070)
    if (industrial) {
      if(groundEnd) {
        const hw=Math.min(edge*.51,13)
        facade(-hw,0,2*hw,h*.71,0x393c38,.61)
        for(let k=1;k<5;k++) facade(-hw,k*h*.13,2*hw,1.1,0x807965,.89)
        facade(-hw-1,h*.71,2*hw+2,1.6,0xc3a97d,.85)
      }
      // Continuous pitched skylights and a dark clerestory on large sheds.
      if (w>60 && d>35) {
        const half=w*.34, top=h+rise
        face(-half,top-2,4,half*2,6,0x345667)
        pad(-half-1,top+4,-5,half*2+2,10,0xafa998)
        for (let u=-half;u<=half;u+=9) face(u,top-2,4.25,1.2,6,0x928775)
      }
      return
    }
    if (stories>=3) {
      for (let j=1;j<stories;j++) facade(-edge-.3,j*h/stories,2*edge+.6,1.15,0xe3d7bc,.72)
      // Paired dormers on the downhill pitch add a second roof silhouette.
      if (!gable && w>28) for (const side of [-1,1]) {
        const u=w*side*.21, t=front*b*.78, v=h+rise*.74
        face(u-3,h,t,6,v-h,0xd8c3a7)
        face(u-1.75,h+rise*.33,t+front*.2,3.5,rise*.34,0x293c45)
        pad(u-3.6,v,Math.min(t,0),7.2,Math.abs(t),0x777c74)
        for (const k of [-3,3]) wall(p(u+k,h,t),p(u+k,v,t),p(u+k,v,0),p(u+k,h,0),0xa79d89)
      }
    }
    const yard = b+8+rand()*4
    pad(-a-1,.09,-b-1,w+2,d+2,0x534a3b)
    if (rand()<.46) {
      face(-a-2,0,yard,a,3.2,0x7a6751)
      face(3,0,yard,a,3.2,0x7a6751)
      wall(p(a+3,0,yard),p(a+3,3.2,yard),p(a+3,3.2,-b-3),p(a+3,0,-b-3),0x8c7d6d)
    }
    if (rand()<.54) {
      const high = Math.min(10,h*.8)
      wall(p(-a,high,b+.5),p(0,high,b+.5),p(0,high-2,yard),p(-a,high-2,yard),rand()<.5 ? 0x736759 : roof)
      face(-a,0,yard-.5,1.5,high-2,0x443523)
      face(-1,0,yard-.5,1,high-2,0x443523)
    }
    if (w>24) {
      const [u,,v] = p((rand()<.5 ? -.23 : .23)*w,0,(rand()-.5)*d*.24)
      block(u,y+h,v,4, rise+5,4,rand()<.5 ? 0xc19e80 : 0x91422b,0x382f28)
      // A pale stone coping and dark flue opening read at flight altitude.
      const top=y+h+rise+5.2
      wall([u-2.7,top,v-2.7],[u-2.7,top,v+2.7],[u+2.7,top,v+2.7],[u+2.7,top,v-2.7],0xcebca2)
      wall([u-1.5,top+.3,v-1.5],[u-1.5,top+.3,v+1.5],[u+1.5,top+.3,v+1.5],[u+1.5,top+.3,v-1.5],0x211b1a)
    }
  }
  function tree(x, y, z, r, rand) {
    const tile = Math.floor(rand()*16)
    const grove=Math.cos(x*.013-z*.017)+Math.sin(z*.009+x*.012)
    const tint=[0x90b4ac,0xa4b597,0xb3d49c,0xd8d6a1,0xffdc92]
    color.set(tint[Math.floor(clamp(.4+grove*.18+rand()*.21)*4.99)]).multiplyScalar(1.72)
    for (const i of [0,1,2,2,3,0]) {
      const u = i===1 || i===2 ? 1 : 0, v = i>1 ? 1 : 0
      foliage.push(x+r*(2*u-1), y+r*(.68+1.1*v), z+r*(.73-1.64*v))
      atlas.push((tile%4+u)/4, (Math.floor(tile/4)+v)/4)
      tints.push(color.r,color.g,color.b)
    }
  }
  // Share the slope and grass colour at terrain vertices without rounding
  // hard edges on buildings. A fraction of the face normal retains cliff strata.
  function smoothSlope(geometry) {
    const {position,normal,color} = geometry.attributes
    const sums = new Map()
    const groups = []
    for (let i=0; i<groundEnd; i++) {
      const key = Math.round(position.getX(i)*1000)*2000000+Math.round(position.getZ(i)*1000)
      if (!sums.has(key)) sums.set(key,[0,0,0,0,0,0,0])
      const s=sums.get(key)
      groups.push(s)
      s[0]+=normal.getX(i)
      s[1]+=normal.getY(i)
      s[2]+=normal.getZ(i)
      s[3]+=color.getX(i)
      s[4]+=color.getY(i)
      s[5]+=color.getZ(i)
      s[6]++
    }
    for (let i=0; i<groundEnd; i++) {
      const s=groups[i]
      const a=.9/s[6], b=.68/s[6]
      normal.setXYZ(i,normal.getX(i)*.1+s[0]*a,normal.getY(i)*.1+s[1]*a,normal.getZ(i)*.1+s[2]*a)
      color.setXYZ(i,color.getX(i)*.32+s[3]*b,color.getY(i)*.32+s[4]*b,color.getZ(i)*.32+s[5]*b)
    }
  }
  function batch(points, tones, coords, trees=false) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(points,3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(tones,3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(coords,2))
    geometry.computeVertexNormals()
    const materials = []
    if (trees) materials.push(canopy)
    else if (groundEnd) {
      smoothSlope(geometry)
      materials.push(surface)
      geometry.addGroup(0, groundEnd, 0)
      if (groundEnd < points.length/3) {
        geometry.addGroup(groundEnd,points.length/3-groundEnd,1)
        materials.push(masonry)
      }
    } else materials.push(masonry)
    const obj = new T.Mesh(geometry, materials.length === 1 && !geometry.groups.length ? materials[0] : materials)
    obj.receiveShadow = obj.castShadow = true
    return obj
  }
  function mesh() {
    const obj = batch(vertices,colors,uv)
    obj.userData.buildings=buildings
    if (foliage.length) {
      const trees=batch(foliage,tints,atlas,true)
      obj.userData.canopy=trees.geometry
      obj.add(trees)
    }
    return obj
  }
  return {tri,wall,block,cone,house,site,tree,mesh,
    finishSlope(){ groundEnd = vertices.length/3 }
  }
}

export function depot() {
  const m = landscape()
  m.house(0,0,0,60,39,21,0x854937,0,true)
  m.block(0,0,20,23,18,2,0x393b36)
  for (let i=1; i<6; i++) m.block(0,i*3,21,23,.55,1,0x939789)
  m.block(0,18,21,24,1,1,0xf8d387)
  m.block(-19,0,23,8,7,7,0x8b6c4b)
  m.block(-26,0,23,6,10,6,0xb79b69)
  for (const x of [-16,0,16]) {
    m.block(x,25,-5,10,1.8,5,0x3b4441,0x638693)
    m.block(x,26.8,-5,1,.4,5,0x34342f)
  }
  for (const x of [16,23]) {
    m.cone(x,0,23,3,8,0x494f42,8,1)
    m.cone(x,5,23,3.1,1,0xbb983e,8,1)
  }
  return m.mesh()
}

function bridge() {
  const m = landscape()
  const steel = 0x4a5352, trim = 0x86928b, stone = 0xafa389
  m.block(0,20,0,696,8,74,0x413c34,0x6e6c61)
  for (let i=-336; i<=336; i+=24) m.block(i,28,0,10,.2,1.3,0xe5d6af)
  for (const side of [-1,1]) {
    // The bridge approaches descend onto the service road on each bank.
    const end = side*348, foot = side*(side<0 ? 416 : 426)
    const span = (a,b,tint,dy=0) => m.wall([end,28+dy,a],[end,28+dy,b],[foot,24.5+dy,b*.77],[foot,24.5+dy,a*.77],tint)
    span(-36,36,0x6e6c61)
    for (const sign of [-1,1]) {
      span(sign*27,sign*28.3,0xe8dbb8,.16)
      span(sign*31,sign*36,stone,1.6)
      m.wall([end,28,sign*36],[end,29.6,sign*36],[foot,26.1,sign*27.72],[foot,24.5,sign*27.72],stone)
    }
    const z = side*34
    for (const k of [9,19]) m.block(0,28,k*side,696,.05,3,0x59594f)
    for (let i=-300; i<=300; i+=60) m.block(i,28,side*15,1.2,.11,29,0x464a46)
    for (const x of [-312,-128,128,312]) {
      m.block(x,29,z,1.5,24,1.5,0x46463e)
      m.block(x,52,z-side*4,1.4,1.4,9,0x343634)
      m.block(x,50,z-side*8,3,2,4,0xe1d7be,0x393930)
    }
    m.block(0,28,z,696,1.4,7,stone)
    m.block(0,28,z*.82,696,.15,1,0xe8dbb8)
    m.block(0,35,z,696,1.3,1.8,steel,trim)
    for (let x=-341; x<=341; x+=11) m.block(x,29,z,1.2,6,1.2,steel)
    for (const x of [-208,208]) {
      m.block(x,-2,z,37,24,29,stone)
      m.block(x,18,z,42,4,34,0x595346)
      m.block(x,26,z,14,97,13,steel,trim)
      for (let j=36; j<=115; j+=14) m.block(x,j,z,17,2,16.5,0x5f3423,trim)
      for (const offset of [-6,6]) m.block(x+offset,28,z,3,96,16,trim)
      for (const a of [-1,1]) {
        const t=z+a*5
        m.wall([x-10,33,t],[x-5,33,t],[x+51*side,4,t],[x+46*side,4,t],steel)
        m.block(x,121,t,24,4,2,0xc1935e)
      }
      m.block(x,124,z,17,3,17,0x77321e)
      m.block(x,127,z,4,4,4,0xffb46e)
      if (side === 1) {
        for (const y of [88,114]) m.block(x,y,0,14,6,63,steel,trim)
        for (const sign of [-1,1]) {
          m.wall([x+5,94,-sign*29],[x+5,114,sign*29],[x+5,111,sign*29],[x+5,91,-sign*29],steel)
        }
      }
    }
    const curve = x => Math.abs(x)>208 ? 120-(Math.abs(x)-208)*.65 : 45+75*(x/208)**2
    for (let x=-336; x<336; x+=16) {
      m.block(x,34,z,1.2,curve(x)-34,1.2,steel)
      m.wall([x,curve(x),z],[x+16,curve(x+16),z],[x+16,curve(x+16)+3,z],[x,curve(x)+3,z],trim)
    }
  }
  return m.mesh()
}

// Distances follow the combat timeline. Positive north goes into the screen.
const span = 10240
const crossingAt = 3990 - 14
const section = d => Math.floor((d+640)/1024)
const wrap = d => ((d+640)%span+span)%span-640
function bank(x,d) {
  const t = d-crossingAt
  const bend = .48*t + .0000027*t*t*t - 38*Math.sin(t/103)
  const gradient = .48+.0000081*t*t-.37*Math.cos(t/103)
  return Math.abs(x-bend)/Math.hypot(1,gradient) - 149 - 21*Math.cos(t/80) -
    9*Math.sin(.047*t+.012*x) - 5*Math.sin(.097*t-.062*x)
}

function elevation(x,d) {
  const margin = bank(x,d)
  if (margin<40) return -4+28*clamp((margin+6)/46)
  const foothills = clamp((Math.abs(x)-455+68*Math.sin(.004*d))/273)
  const pass = clamp((Math.abs(d-crossingAt)-60)/180)
  const ridge = Math.sin(x*.024+d*.008)*.31+Math.cos(x*.013-d*.021)*.37+Math.sin(x*.061+d*.039)*.17
  return 24 + Math.max(0,.76+ridge)*foothills**1.5*pass*clamp((margin-40)/90)*83
}

function church(m,x,z) {
  m.site(x,24,z,97,76,42,0,()=>chapel(m,x,z))
}

function chapel(m,x,z) {
  // Sandstone buttresses, slate transept, bell chamber and copper spire.
  const stone=0xc3b59a, slate=0x525966
  m.block(x,24,z,111,1,88,0xab9c81)
  m.house(x+14,25,z,29,72,26,slate,0,true)
  m.house(x,25,z,92,32,31,slate,0,true)
  for (const side of [-1,1]) {
    m.house(x+4,25,z+side*20,74,13,19,slate,0,true)
    for (let i=-28;i<39;i+=10) {
      m.block(x+i,25,z+side*27,2,22,4,stone)
      m.block(x+i+4,30,z+side*26.7,4,11,1,0x293235)
    }
  }
  const tower=x-36
  m.block(tower,25,z,25,53,27,stone)
  for (const y of [47,72,80]) m.block(tower,y,z,28,2,30,0xd5cbad)
  for (const dx of [-7,0,7]) m.block(tower+dx,54,z+13.5,4,14,1,0x292b2b)
  for (const sign of [-1,1]) for (const dir of [-1,1]) {
    m.block(tower+sign*12,25,z+dir*13,3,60,3,0xe1d8bf)
    m.cone(tower+sign*12,85,z+dir*13,3,10,0x454849,4)
  }
  m.cone(tower,82,z,17,13,0x4c635b,8,.5)
  m.cone(tower,95,z,8.5,36,0x49635c,8)
  m.block(tower,131,z,1,10,1,0x937544)
  m.block(tower,137,z,6,1,1,0x937544)
}

function valley() {
  const rand = generator(1844)
  const pick = a => a[Math.floor(rand()*a.length)]
  const chunks = Array.from({length:10},()=>landscape())
  const at = d => chunks[section(d)]
  const occupied = new Uint8Array(384*2048)
  function space(x,d,r,mark=false) {
    if (Math.abs(x)+r>=950 || d-r<=-640 || d+r>=9600) return false
    const left=Math.floor((x+960-r)/5), right=Math.floor((x+960+r)/5)
    for (let j=Math.floor((d+640-r)/5);j<=(d+640+r)/5;j++) {
      for (let i=left;i<=right;i++) {
        if (mark) occupied[i+j*384]=1
        else if (occupied[i+j*384]) return false
      }
    }
    return true
  }

  districts.width=1536
  districts.height=8192
  const ctx=districts.getContext('2d')
  ctx.setTransform(.8,0,0,.8,768,512)
  ctx.fillStyle='rgba(128,128,128,.5)'
  ctx.fillRect(-960,-640,1920,span)
  // Offset parcel boundaries and alternate the direction of the plough lines.
  const corner=(i,j)=>[i*190+j*29+33*Math.sin(57*i+j*22),j*149-i*27+29*Math.cos(j*11+i*5)]
  const hedges=[]
  for (let j=-7;j<68;j++) for (let i=-17;i<8;i++) {
    const a=corner(i,j), b=corner(i+1,j), c=corner(i+1,j+1), e=corner(i,j+1)
    if (a[0]<-1280 || a[0]>1120) continue
    ctx.save()
    ctx.beginPath()
    for (const v of [a,b,c,e]) ctx.lineTo(...v)
    ctx.closePath()
    ctx.clip()
    ctx.globalCompositeOperation='source-atop'
    ctx.fillStyle=pick(['#868682','#c69553','#777d60','#ab9967','#65765c','#93896c','#c4ac68','#887d66','#809375','#9b8b76'])
    ctx.fill()
    ctx.translate(...a)
    ctx.rotate(Math.atan2(b[1]-a[1],b[0]-a[0])+(rand()<.37 ? Math.PI/2 : 0))
    for (let k=-270;k<270;k+=3+rand()) {
      ctx.fillStyle=rand()<.6 ? '#34291525' : '#dfc78b39'
      ctx.fillRect(-310,k,620,1.7)
    }
    ctx.restore()
    if (rand()<.42) hedges.push([a,b])
  }
  for (let i=0;i<chunks.length;i++) {
    const m=chunks[i]
    const start=i*1024-640
    const point=(x,d)=>[x,elevation(x,d),-d/depth]
    for (let d=start;d<start+1024;d+=16) {
      for (let x=-960;x<960;x+=16) {
        const p=point(x,d)
        m.wall(p,point(x+16,d),point(x+16,d+16),point(x,d+16),p[1]>51 ? 0x8a8576 : 0x687452,.87+rand()*.29)
      }
    }
    m.finishSlope()
  }

  function road(nodes,w,urban=false) {
    ctx.beginPath()
    ctx.lineJoin=ctx.lineCap='round'
    for (const v of nodes) ctx.lineTo(...v)
    const stroke=(size,tint)=>{
      ctx.lineWidth=size
      ctx.strokeStyle=tint
      ctx.stroke()
    }
    stroke(w+5,urban ? '#a79d89' : '#968564')
    stroke(w,urban ? '#716f66' : '#b7a482')
    stroke(w*.72,urban ? '#79776d' : '#ab997b')
    stroke(w*.23,urban ? '#747169' : '#b09f82')
    if(urban && w>=16) {
      ctx.setLineDash([10,16])
      stroke(1.6,'#d5c5a884')
      ctx.setLineDash([])
    }
    for(let k=1;k<nodes.length;k++) {
      const [x,d]=nodes[k-1], [u,v]=nodes[k]
      const len=Math.hypot(u-x,v-d)
      for(let t=0;t<=len;t+=5) space(x+(u-x)*t/len,d+(v-d)*t/len,w*.49,true)
    }
  }
  for(const [D,x,kind] of targets) {
    const d=D-12.5
    space(x,d,kind==='tank' ? 24 : 36,true)
    if (D===3990) continue
    hardstand(ctx,x,d)
  }
  const towns=[
    // East, north, street angle, blocks either side, blocks deep, landmark.
    [96,82,-.32,2,2,true],[-180,1090,.17,1,2,false],
    [54,2040,.28,3,3,true],[-100,2980,-.18,2,2,false],
    [376,3500,.24,1,1,false],[-277,4560,-.21,1,1,false],
    [-93,5310,-.08,2,2,false],[112,6470,.38,2,2,true],
    [-115,7190,-.24,1,1,false],[35,8290,-.34,3,3,true],
    [-82,9120,.19,2,1,false]
  ]
  const gardens=[]
  const lots=[]
  const centers=[]
  for (const [x,d,yaw,n,h,spire] of towns) {
    const cs=Math.cos(yaw), sn=Math.sin(yaw)
    const local=(a,b)=>{
      const variation=clamp(Math.hypot(a,b)/240)
      const u=a+variation*(29*Math.sin(b*.009+d)+17*Math.cos(a*.011+d))
      const v=b+variation*(38*Math.sin(a*.009-d)+21*Math.cos(b*.013+x))
      return [x+u*cs-v*sn,d+u*sn+v*cs]
    }
    const row=Array.from({length:n*2+1},(_,i)=>(i-n)*142)
    const col=Array.from({length:h*2+1},(_,j)=>(j-h)*107)
    const urban=n===3
    // Let farm lanes taper before the outermost lots of the smaller villages.
    const shorten=(i,j)=> !urban && i!==0 && Math.abs(i)===n && Math.abs(j)===h && Math.sin(i*3+j+d)>-.32
    const streets=[]
    for(let j=-h;j<=h;j++) {
      const base=j*107
      const left=local(-n*142,base), right=local(n*142,base)
      const path=row.filter(a=>!shorten(a/142,j)).map(a=>local(a,base))
      if(path.length>1) road(path,j===0 ? 21 : urban ? 14 : 9,urban || !j)
      streets.push([left,right])
      if (j===h) continue
      for (let i=-n;i<n;i++) {
        if (spire && !i && !j) {
          const [u,v]=local(71,54)
          space(u,v,61,true)
          ctx.fillStyle='#aaa089'
          ctx.fillRect(u-61,v-50,122,100)
          church(at(v),u,-v/depth)
          continue
        }
        const [cx,cd]=local(i*142+71,base+53)
        if (urban && (Math.abs(i+.5)<1 || Math.abs(j+.5)<1 || (i+j)%2===0)) {
          ctx.fillStyle=pick(['#857c6cbc','#85796c99','#88785f78','#948878a4'])
          ctx.beginPath()
          for (const [a,b] of [[0,0],[1,0],[1,1],[0,1]]) ctx.lineTo(...local((i+a)*142,base+b*107))
          ctx.closePath()
          ctx.fill()
        }
        if (!urban && rand()<.24) {
          gardens.push([cx,cd])
          continue
        }
        for (const side of [1,-1]) {
          for (let k=0;k<3;k++) {
            const a=i*142+32+k*39+(rand()-.5)*4
            const b=base+(side===1 ? 30 : 77)+(rand()-.5)*(urban ? 5 : 16)
            const [u,v]=local(a,b)
            const [tx,td]=local(a+10,b)
            const angle=Math.atan2(v-td,tx-u)+(side===1 ? 0 : Math.PI)
            lots.push([u,v,angle,n])
          }
        }
      }
    }
    for (let i=-n;i<=n;i++) {
      const path=col.filter(b=>!shorten(i,b/107)).map(b=>local(i*142,b))
      if(path.length>1) road(path,i===0 ? 22 : urban ? 14 : 9,urban || !i)
    }
    centers.push([local(0,-h*107),local(0,h*107)])
    if (d<3200 || d>4800) {
      for (const sign of [-1,1]) {
        const [u,v]=streets[h][sign<0 ? 0 : 1]
        road([[u,v],[u+sign*83,v+sign*26],[sign*645,v+sign*108],[sign*985,v+sign*64]],11)
      }
    }
  }
  // Join the southern approach to the east bridgehead and leave on the west.
  for(let i=1;i<centers.length;i++) {
    const a=centers[i-1][1], b=centers[i][0]
    if (i===5) {
      road([a,[322,3800],[318,crossingAt],[940,crossingAt]],27,true)
      road([[-940,crossingAt],[-318,crossingAt],[-324,4180],b],27,true)
    } else {
      const mid=(a[1]+b[1])/2
      road([a,[a[0]*.86+b[0]*.14,mid-52],[a[0]*.33+b[0]*.67,mid+48],b],17,true)
    }
  }
  road([[0,-640],[-88,-410],[-74,-265],centers[0][0]],16,true)
  road([centers.at(-1)[1],[20,9410],[0,9600]],16,true)
  for (const [D,x] of targets) {
    if (D===3990) continue
    const town=towns.reduce((a,b)=>Math.abs(a[1]-D)<Math.abs(b[1]-D) ? a : b)
    const [u,v,angle]=town
    const cs=Math.cos(angle), sn=Math.sin(angle)
    const offset=(x-u)*cs+(D-12-v)*sn
    road([[x,D-12],[u+offset*cs,v+offset*sn]],10)
  }

  // Rail yard with ballast, sleepers, rolling stock and a brick mill.
  const mill=at(5360)
  for(const x of [267,291,315]) {
    ctx.fillStyle='#706857'
    ctx.fillRect(x-10,4770,20,1150)
    space(x,5330,18,true)
    for (let d=4770;d<5920;d+=6) {
      ctx.fillStyle='#4b4437'
      ctx.fillRect(x-8,d,16,3)
      space(x,d,10,true)
    }
    for (const dx of [-5,5]) {
      ctx.fillStyle='#c8bea4'
      ctx.fillRect(x+dx,4770,1.7,1150)
    }
    const start=4910+rand()*400
    for(let i=0;i<6;i++) {
      const z=-(start+i*48)/depth
      mill.site(x,24,z,14,49,12,0,()=>{
        mill.block(x,26,z,14,10,49,0x4b372d,pick([0x874a36,0x836f58,0x65665d]))
        for (const k of [-21,-11,0,11,21]) mill.block(x,36,z+k,14,.7,1.2,0x4a4237)
        for (const k of [-17,17]) mill.block(x,24,z+k,15,3,8,0x292624)
      },'metal')
    }
  }
  ctx.fillStyle='#827865'
  ctx.fillRect(335,5100,190,430)
  for (const d of [5150,5280,5410]) {
    const z=-d/depth
    space(424,d,98,true)
    for (const u of [373,428,483]) mill.house(u,24,z,106,51,35,0x6f7270,Math.PI/2,true)
    const yard=z+65/depth
    for (const u of [365,390]) {
      mill.site(u,24,yard,20,20,81,0,()=>{
        mill.cone(u,24,yard,10,77,0x884f3d,12,.64)
        mill.cone(u,101,yard,7,4,0x38332e,12,1)
      },'stack')
    }
  }

  const roofs=[0x97523d,0x80402c,0x5b5957,0xa14f35,0x785645,0x535863,0x6b3830]
  for(const [x,d,yaw,n] of lots) {
    if (bank(x,d)<78 || elevation(x,d)>24 || !space(x,d,14) || rand()<(n===3 ? .06 : .22)) continue
    const w=25+rand()*11, l=20+rand()*9
    const high=(n===3 ? 30 : 18)+Math.floor(rand()*3)*(n===3 ? 11 : 8)
    const vertical=n!==3 && rand()<.29
    at(d).house(x,24,-d/depth,w,l,high,pick(roofs),yaw+(vertical ? Math.PI/2 : 0))
    space(x,d,16,true)
  }
  const plant=(x,d,r)=>{
    if (Math.abs(d-crossingAt)<38+r && Math.abs(x)<337) return
    if (!space(x,d,r*.43) || bank(x,d)<16) return
    const y=elevation(x,d)
    if(y>87) return
    at(d).tree(x,y-2,-d/depth,r,rand)
  }
  for (const [x,d] of gardens) {
    if(Math.sin(x+d)<0) {
      for(let k=-2;k<=2;k++) for(let j=-2;j<=2;j++) {
        plant(x+21*k+j*3+rand()*4,d+15*j-k*3+rand()*3,9+rand()*4)
      }
    } else for (let i=0;i<27;i++) plant(x+rand()*102-51,d+rand()*69-35,9+rand()*10)
  }
  for (const [[x,d],[u,v]] of hedges) {
    for(let f=0;f<1;f+=.055) plant(x+(u-x)*f+rand()*7,d+(v-d)*f+rand()*7,6+rand()*8)
  }
  for(let i=0;i<11000;i++) {
    const x=rand()*1810-905,d=rand()*span-640
    const forest=Math.cos(x*.015+d*.019)+Math.sin(d*.027-x*.009)+Math.cos(x*.031-d*.008)
    const thicket=forest>1.06 || Math.abs(x)>490 || Math.abs(bank(x,d)-41)<31
    if (!thicket && rand()<.91) continue
    for(let j=0;j<(thicket ? 7 : 2);j++) plant(x+rand()*64-32,d+rand()*58-29,8+rand()*14)
  }
  return chunks.map(m=>m.mesh())
}

// Reuse one geometry per target type, detached from the live collision list.
function wreckage(kind) {
  const m=landscape()
  const rand=generator(kind==='depot' ? 403 : kind==='fort' ? 144 : 63)
  const steel=0x403934, ash=0x292625, brick=0x77604d
  const radius=kind==='tank' ? 16 : 27
  m.block(0,0,0,radius*2,1,radius*1.48,ash)
  if (kind==='depot') {
    for (const side of [-1,1]) {
      for (let i=-3;i<=3;i++) m.block(i*8,0,side*19,8,2+rand()*12,3,brick,steel)
      m.block(side*28,0,-9,3,14,18,brick,ash)
      m.wall([side*28,13,-18],[side*28,8,0],[side*8,2,4],[side*4,4,-16],0x655047)
    }
  } else {
    m.cone(0,0,0,radius*.85,7,steel,9,.85)
    m.cone(6,5,-3,8,5,ash,7,.72)
    m.block(6,7,8,3,3,19,steel)
    if (kind==='tank') {
      for (const x of [-13,13]) m.block(x,0,0,6,6,38,ash,steel)
    }
  }
  for (let i=0;i<34;i++) {
    const x=(rand()-.5)*radius*2.5, z=(rand()-.5)*radius*1.9
    m.block(x,0,z,2+rand()*6,1+rand()*6,2+rand()*5,rand()<.48 ? ash : brick,steel)
  }
  return m.mesh()
}

// Rebuild the footprint using no more triangles than the original building.
// All vertices stay in the section's coordinates, including the broken timbers.
// Ruins share the original triangle batch. Small freight containers only
// provide 30 triangles, so use two folded halves instead of masonry walls.
function wreck(m,{x,y,z,w,d,h,kind},rand) {
  const a=w*.5,b=d*.5
  const steel=0x463c35, ash=0x282425
  if (kind==='tank' || kind==='stack') {
    // A torn rim around an open basin, or the charred foot of a chimney.
    const stack=kind==='stack'
    const rim=[]
    for(let i=0;i<16;i++) {
      const t=tau*i/16
      const radius=.74+rand()*.31
      const u=Math.cos(t)*a,v=Math.sin(t)*b
      const rise=stack ? 4+7*rand()+3*Math.cos(t) : h*(.12+.43*rand())
      rim.push([[x+u,y+.4,z+v],[x+u*radius,y+rise,z+v*radius]])
    }
    for(let i=0;i<16;i++) {
      const [A,B]=rim[i],[C,D]=rim[(i+1)%16]
      m.tri(A,[x,y+.8,z],C,ash)
      if(i%7) m.wall(A,B,D,C,stack ? 0x633528 : steel,.5+rand())
    }
  } else if (kind==='timber') {
    for(let i=0;i<5;i++) {
      const t=z+(i-2)*d*.19
      m.block(x+(rand()-.5)*w*.29,y,t,w*(.5+rand()*.47),1+rand()*3,d*.17,ash,i%2 ? 0x855236 : 0x513525)
    }
  } else {
    const bridge=kind==='span'
    for (const sign of [-1,1]) {
      const edge=x+sign*a, fold=x+sign*a*(.07+rand()*.22)
      const rise=bridge ? 7 : Math.min(19,h*(.15+.43*rand()))
      const base=bridge ? -1 : y
      const near=base+(bridge ? 2 : (.1+rand()*.19)*Math.min(h,14))
      const A=[edge,y+rise,z-b],B=[edge,y+rise,z+b]
      const C=[fold,near,z+b],D=[fold-sign*a*.14,near+rand()*Math.min(3,h*.36),z-b]
      const low=([u,,v])=>[u,base,v]
      m.wall(A,B,C,D,bridge ? 0x61564c : 0x594c3d,.62+rand()*.54)
      for(const [p,q] of [[A,B],[B,C],[C,D],[D,A]]) m.wall(p,q,low(q),low(p),ash)
      for (const t of [z-b*.88,z+b*.88]) {
        m.wall([edge,y+rise,t],[edge,y+rise+1.3,t],[fold,near+Math.min(3,h*.38),t],[fold,near,t],steel)
      }
    }
  }
}

function ruins({x,y,z,w,d,h,turn,count,kind}) {
  const m=landscape()
  const rand=generator(Math.floor(x*679+z*83))
  if (kind!=='masonry') {
    wreck(m,{x,y,z,w,d,h,kind},rand)
    return m.mesh().geometry
  }
  const cs=Math.cos(turn), sn=Math.sin(turn)
  const p=(u,v,t)=>[x+u*cs-t*sn,y+v,z+t*cs+u*sn]
  const a=w/2, b=d/2
  const ash=0x292523, char=0x413831, brick=0x93553e
  const budget=count/3
  // A scorched floor, split masonry and the pale edges of fresh fractures.
  const corners=[[-a,-b],[a,-b],[a,b],[-a,b]]
  const high=Math.min(27,h*(.41+.37*rand()))
  const peak=Math.floor(rand()*4)
  const steps=budget>=120 ? 4 : 2
  for(let k=0;k<4;k++) {
    const [u,v]=corners[k], [s,t]=corners[(k+1)%4]
    m.tri(p(u,.45,v),p(0,.52,0),p(s,.45,t),ash,.55+rand()*.65)
    const edge=(f,r,depth=0)=>{
      const dx=u+(s-u)*f, dz=v+(t-v)*f
      return p(dx*(1-depth/a),r,dz*(1-depth/b))
    }
    for(let i=0;i<steps;i++) {
      const f=i/steps, g=(i+1)/steps
      const height=1.7+high*(k===peak ? .4+rand()*.6 : rand()**2*.64)
      const left=height*(.65+.4*rand()), right=height*(.55+.55*rand())
      const A=edge(f,left),B=edge(g,right)
      m.wall(edge(f,0),A,B,edge(g,0),rand()<.45 ? brick : 0x796554,.36+rand()*.46)
      m.wall(A,edge(f,left,2),edge(g,right,2),B,rand()<.33 ? char : 0xbaa085,.52+rand()*.45)
    }
  }
  // Fallen rafters rest across the open centre. Each carries a lit top edge.
  for(let j=-1;j<=1;j++) {
    const u=a*(j*.57+rand()*.22),v=a*(j*.57-rand()*.33)
    const start=1+rand()*4,end=2+rand()*high*.63
    const A=p(u,start,-b),B=p(v,end,b*.85)
    m.wall(A,B,p(v+2,end,b*.85),p(u+2,start,-b),0x73503a)
    m.wall(A,p(u,start-2,-b),p(v,end-2,b*.85),B,0x261d18)
  }
  const fragments=Math.min(36,Math.floor((budget-16-16*steps)/4))
  for(let i=0;i<fragments;i++) {
    const u=a*(rand()-.5)*2.24, v=b*(rand()-.5)*2.24
    const r=1.5+rand()*Math.min(7,w*.16)
    const tint=[0x59514a,0xbba588,0x8b4534,0x393633][i%4]
    const top=p(u,.9+r*rand(),v)
    const base=[p(u-r,.5,v),p(u,.5,v+r*.7),p(u+r,.5,v),p(u+r*.44,.5,v-r)]
    for(let k=0;k<4;k++) m.tri(base[k],base[(k+1)%4],top,tint,.5+rand()*.5)
  }
  return m.mesh().geometry
}

// Keep a copy only while a damaged building is on this pass. Updating the
// matching attribute spans preserves terrain normals and the original groups.
function replaceBuilding(geometry,site,replacement) {
  for (const [key,attr] of Object.entries(geometry.attributes)) {
    const start=site.start*attr.itemSize, length=site.count*attr.itemSize
    const data=replacement[key]
    const used=Math.min(data.length,length)
    attr.array.set(data.length>length ? data.subarray(0,length) : data,start)
    // Padding with degenerate triangles must stay inside this site's span.
    if (used<length) {
      attr.array.copyWithin(start+used,start,start+attr.itemSize)
      for(let n=attr.itemSize;n<length-used;n*=2) {
        attr.array.copyWithin(start+used+n,start+used,start+used+Math.min(n,length-used-n))
      }
    }
    attr.addUpdateRange(start,length)
    attr.needsUpdate=true
  }
}

function snapshot(geometry,site) {
  const original={}
  for (const [key,attr] of Object.entries(geometry.attributes)) {
    const start=site.start*attr.itemSize
    original[key]=attr.array.slice(start,start+site.count*attr.itemSize)
  }
  return original
}

// A burst dents the roof near the impact and chars the adjoining upper walls.
// Shared corners use the same displacement even across triangle boundaries.
function scorch(hit,site,x,z) {
  const {position,color}=hit.geometry.attributes
  const start=site.start*3, length=site.count*3
  const radius=Math.max(16,Math.hypot(site.w,site.d)*.48)
  for (let i=0;i<length;i+=3) {
    const k=start+i
    const dx=(hit.original.position[i]-x)/radius
    const dz=(hit.original.position[i+2]-z)/radius
    const h=position.array[k+1]-site.y
    const burn=clamp(1.3-dx*dx-dz*dz)*clamp(h/site.h)
    if (!burn) continue
    position.array[k+1]-=h*burn*(hit.hits===1 ? .19 : .41)
    const ember=(Math.floor(i/9)%11===0 ? .49 : .026)*burn
    color.array[k]=color.array[k]*(1-.96*burn)+ember
    color.array[k+1]=color.array[k+1]*(1-.96*burn)+ember*.24
    color.array[k+2]=color.array[k+2]*(1-.96*burn)+ember*.05
  }
  for (const attr of [position,color]) {
    attr.addUpdateRange(start,length)
    attr.needsUpdate=true
  }
}

function collapse(geometry,site) {
  const ruin=ruins(site)
  const debris={}
  for (const [key,attr] of Object.entries(ruin.attributes)) debris[key]=attr.array
  replaceBuilding(geometry,site,debris)
  ruin.dispose()
}

// Dry-land sections and their canopy share untransformed local coordinates.
// A point projects up by .5*y. Even the lowest sun casts its shadow down by
// at most depth*225/480*y, so both fit in the same interval around its base.
function projectedBounds(section) {
  let top=Infinity,bottom=-Infinity
  section.traverse(mesh=>{
    const p=mesh.geometry.attributes.position.array
    for(let k=0;k<p.length;k+=3) {
      const z=depth*p[k+2],rise=height*p[k+1]
      top=Math.min(top,z-rise)
      bottom=Math.max(bottom,z+rise)
    }
  })
  // Reserve room around the 800-unit frame for rubble and filtered shadows.
  return {enter:-424-bottom,leave:424-top}
}

// Ground quads are emitted in route order. Bound small consecutive runs
// once, then trim the terrain material group for both colour and shadow
// passes. Building indices and damage buffers stay in their original places.
function groundBands(geometry) {
  const group=geometry.groups[0]
  if (!group) return null
  const p=geometry.attributes.position.array
  const bands=[]
  const count=group.count
  for (let start=0;start<count;start+=384) {
    const end=Math.min(count,start+384)
    let top=Infinity,bottom=-Infinity
    for (let k=3*start;k<3*end;k+=3) {
      const z=depth*p[k+2],rise=height*Math.abs(p[k+1])
      top=Math.min(top,z-rise)
      bottom=Math.max(bottom,z+rise)
    }
    bands.push({start,end,enter:-424-bottom,leave:424-top})
  }
  return {group,bands}
}

function trimGround({group,bands},shift,closeUp) {
  let first=0,last=bands.length-1
  if (!closeUp) {
    while (first<=last && shift>bands[first].leave) first++
    while (last>=first && shift<bands[last].enter) last--
  }
  group.start=first<=last ? bands[first].start : 0
  group.count=first<=last ? bands[last].end-group.start : 0
}

export function createTerrain(scene) {
  const paint=groundCache(surface)
  const river=ocean(bank,depth)
  const remains=new Map()
  const damaged=new Map()
  const scorched=new Map()
  scene.add(river)
  let current,shortRoute=false,terrain=[],margin
  function restore(distance,reset) {
    for(const [geometry,hit] of scorched) {
      if (!reset && Math.abs(distance-hit.distance)<span/2) continue
      for(const key of ['position','color']) {
        const attr=geometry.attributes[key]
        attr.array.set(hit[key])
        attr.addUpdateRange(0,attr.array.length)
        attr.needsUpdate=true
      }
      scorched.delete(geometry)
    }
    for (const [site,hit] of damaged) {
      if (!reset && Math.abs(distance-hit.distance)<span/2) continue
      replaceBuilding(hit.geometry,site,hit.original)
      damaged.delete(site)
    }
  }
  function select(mission) {
    for (const mesh of remains.keys()) scene.remove(mesh)
    remains.clear()
    if (current===mission.id && shortRoute===!!mission.side) return restore(0,true)
    shortRoute=!!mission.side
    damaged.clear()
    scorched.clear()
    for (const chunk of terrain) {
      scene.remove(chunk)
      chunk.traverse(node=>node.geometry?.dispose())
    }
    terrain=[]
    if(mission.id===1) {
      terrain=valley()
      const crossing=bridge()
      crossing.scale.set(.76,1,.74)
      crossing.position.z=-crossingAt/depth
      terrain[section(crossingAt)].add(crossing)
      margin=bank
      if(current) river.setBanks(null,0)
      surface.setClimate(0)
      canopy.setClimate(0)
    } else {
      const scenery=makeScenery(mission,landscape,districts,generator(9441+mission.id*977),church)
      terrain=scenery.terrain
      margin=scenery.margin
      river.setBanks(scenery.profile,scenery.tide,scenery.inlet,mission.theme)
      surface.setClimate(scenery.climate)
      canopy.setClimate(scenery.climate)
    }
    river.visible=mission.id===1 || mission.id===4 || mission.naval
    for (const mesh of terrain) {
      if (!river.visible) mesh.userData.bounds=projectedBounds(mesh)
      mesh.userData.ground=groundBands(mesh.geometry)
    }
    current=mission.id
    scene.add(...terrain)
  }
  // Each canopy card is six vertices. Only visit nearby chunks on impact,
  // leaving the atlas, terrain texture and normal rendering path untouched.
  function fellTrees(e,distance,radius) {
    const north=distance+400-e.y
    for(let i=0;i<terrain.length;i++) {
      const geometry=terrain[i].userData.canopy
      if(!geometry) continue
      const offset=north-span*Math.round((north-i*1024+128)/span)
      if(Math.abs(offset-i*1024+128)>radius+650) continue
      const {position,color}=geometry.attributes
      const p=position.array,c=color.array
      let original=scorched.get(geometry)
      const source=original?.position || p
      let first=p.length,last=0
      for(let k=0;k<p.length;k+=18) {
        const dx=(source[k]+source[k+3])*.5-e.x
        if(Math.abs(dx)>radius) continue
        const r=(source[k+3]-source[k])*.5
        const dz=offset+(source[k+2]-.73*r)*depth-(source[k+1]-.68*r)*height
        const burn=1-(dx*dx+dz*dz)/(radius*radius)
        // Apply only the strongest shock at the original root. A repeat hit
        // must not move the root or compound the card's vertical offset.
        if(burn<=0 || p[k]>=Math.fround(source[k]+r*.58*burn)) continue
        if(!original) {
          original={distance,position:p.slice(),color:c.slice()}
          scorched.set(geometry,original)
        }
        first=Math.min(first,k)
        last=k+18
        const x=source[k]+r,y=source[k+1]-.68*r,z=source[k+2]-.73*r
        for(let j=k;j<k+18;j+=3) {
          p[j]=source[j]+(x-source[j])*.58*burn
          p[j+1]=source[j+1]+(y-source[j+1])*.94*burn
          p[j+2]=source[j+2]+(z-source[j+2])*.52*burn
          c[j]=original.color[j]*(1-.92*burn)
          c[j+1]=original.color[j+1]*(1-.99*burn)
          c[j+2]=original.color[j+2]*(1-.99*burn)
        }
      }
      if(last) for(const attr of [position,color]) {
        attr.addUpdateRange(first,last-first)
        attr.needsUpdate=true
      }
    }
  }
  const templates={}
  function destroy(e,distance) {
    const strafe=e.type==='strafe'
    if (strafe || e.type==='blast' || e.type==='crash') {
      const radius=strafe ? e.size || 12 : e.type==='blast' ? (e.size || 220)*.48 : (e.size || 27)*.88
      const debris=[]
      let closest
      restore(distance,false)
      if (!strafe) fellTrees(e,distance,radius)
      function strike({geometry,site,y,x,z}) {
        let hit=damaged.get(site)
        if (!hit) {
          hit={geometry,distance,original:snapshot(geometry,site),hits:0}
          damaged.set(site,hit)
        }
        if (strafe && ++hit.hits<(site.w*site.d>3000 ? 4 : 3)) {
          scorch(hit,site,x,z)
          debris.push({x,y:y+(z-site.z)*depth-site.h*height*.7,size:10+hit.hits*3,partial:true})
          return
        }
        hit.collapsed=true
        if(site.kind==='buoy') {
          const p=geometry.attributes.position
          p.array.fill(0,site.start*3,(site.start+site.count)*3)
          p.addUpdateRange(site.start*3,site.count*3)
          p.needsUpdate=true
          return
        }
        collapse(geometry,site)
        debris.push({x:site.x,y,splash:site.kind==='span',size:Math.min(58,Math.sqrt(site.w*site.d)+2)})
      }
      for (const mesh of terrain) for (const site of mesh.userData.buildings) {
        if (strafe && site.kind==='buoy') continue
        const dx=e.x-site.x
        if (Math.abs(dx)>radius+(site.w+site.d)/2 || damaged.get(site)?.collapsed) continue
        // Pick the nearest copy, even when the camera straddles the map seam.
        const delta=distance+site.z*depth-site.y*height
        const y=400+delta-span*Math.round(delta/span)
        if (Math.abs(e.y-y)>radius+(site.w+site.d)/2) continue
        const dz=(e.y-y)/depth, cs=Math.cos(site.turn), sn=Math.sin(site.turn)
        const a=dx*cs+dz*sn, b=dz*cs-dx*sn
        const u=Math.max(-site.w/2,Math.min(site.w/2,a))
        const v=Math.max(-site.d/2,Math.min(site.d/2,b))
        const gap=(u-a)**2+(v-b)**2
        if (gap>radius*radius) continue
        if (!strafe) strike({geometry:mesh.geometry,site,y})
        else if (!closest || gap<closest.gap) {
          closest={geometry:mesh.geometry,site,y,gap,x:site.x+u*cs-v*sn,z:site.z+u*sn+v*cs}
        }
      }
      if (closest) strike(closest)
      return debris
    }
    if (!e.ground || e.type!=='explode' || e.kind==='boat' || e.kind==='boss') return []
    templates[e.kind] ??= wreckage(e.kind)
    const mesh=templates[e.kind].clone()
    const north=distance+400-e.y
    const y=current===1 && Math.abs(north%span-3990)<18 ? 28.5 : 24.3
    mesh.position.set(e.x,y,worldZ(e.y,y))
    scene.add(mesh)
    remains.set(mesh,north)
    return []
  }
  function onLand(x,y,distance) {
    const d=wrap(distance-worldZ(y,24)*depth)
    return margin(x,d)>=0 || (current===1 && Math.abs(d-crossingAt)<23)
  }
  function update(distance,time,reset,closeUp=false) {
    if (damaged.size || scorched.size) restore(distance,reset)
    for (const [mesh,north] of remains) {
      const y=400+distance-north
      if (reset || y>900 || y< -160) {
        scene.remove(mesh)
        remains.delete(mesh)
      } else mesh.position.z=worldZ(y,mesh.position.y)
    }
    const offset=wrap(distance)
    terrain.forEach((mesh,i)=>{
      const local=offset-(i*1024-128)
      const shift=offset-span*Math.round(local/span)
      const bounds=mesh.userData.bounds
      // Flybys use the full surface without invalidating the flight cache.
      if (closeUp && mesh.userData.ground) mesh.material[0]=surface
      mesh.visible=bounds && !closeUp ? shift>=bounds.enter && shift<=bounds.leave :
        Math.abs(local+shift-offset)<1120
      if (mesh.userData.ground && (mesh.visible || closeUp)) trimGround(mesh.userData.ground,shift,closeUp)
      mesh.position.z=shift/depth
    })
    river.material.uniforms.offset.value=offset/depth
    river.material.uniforms.time.value=time
  }
  return {
    cache:(renderer,camera,distance,active)=>paint(renderer,camera,terrain,distance,active),
    select,update,destroy,onLand,setFiltering:surface.setFiltering,
    get hasWater(){ return river.visible },
    simpleWater:river.material.uniforms.simpleWater,cloudField:river.material.uniforms.waves.value
  }
}

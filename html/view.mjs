import { fortressScale, specialUnits, unitModel } from './combat.mjs'
import { createLens } from './camera.mjs'
import * as T from 'three'
import { createTerrain, depot, depth, height, worldZ } from './terrain.mjs'
import { alignBossBatteries, animateBossModel, animateEnemyModel, makeModel, wreckPanel } from './models.mjs'
import { createBay } from './bay.mjs'
import { visualBank } from './motion.mjs'

// Local trailing edges, in the same airframe order as models.mjs.
const tips=[[46,2.9,1.95],[38,3.1,2.1],[45,7.4,1],[46,2.7,3],[49,3,2],[48,2.6,4]]
export const flightAnchors=new WeakMap()

export function createView(canvas) {
  const renderer = new T.WebGLRenderer({canvas, antialias: false, alpha: false, powerPreference: 'high-performance'})
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  const camera = new T.OrthographicCamera(-600, 600, 400, -400, 1, 3800)
  camera.position.set(0, 1800 * depth, 1800 * height)
  camera.lookAt(0,0,0)
  const flyby = new T.PerspectiveCamera()
  flyby.quaternion.copy(camera.quaternion)
  const scene = new T.Scene()
  const sun = new T.DirectionalLight(0xffe8c7, 3.94)
  sun.position.set(-820, 715, -225)
  sun.castShadow = true
  Object.assign(sun.shadow.camera, {left:-925, right:925, bottom:-925, top:925, far:2600})
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1536,1536)
  sun.shadow.intensity = .94
  sun.shadow.radius = 1.45
  sun.shadow.normalBias = .65
  sun.shadow.bias = -.00017
  const sky = new T.HemisphereLight(0xcde3ff, 0x88705a, 1.10)
  scene.add(sun, sun.target, sky)
  // Anchor the light's sampling grid to the moving world, not to the viewport.
  const lightRight=new T.Vector3(-225,0,820).normalize()
  const lightUp=new T.Vector3()
  function trackGround(travel) {
    const step=1850/sun.shadow.mapSize.x
    lightUp.set(-820,lightAltitude,-225).normalize().cross(lightRight)
    const x=travel/depth*lightRight.z
    const y=travel/depth*lightUp.z
    sun.target.position.copy(lightRight).multiplyScalar(x-step*Math.round(x/step))
    sun.target.position.addScaledVector(lightUp,y-step*Math.round(y/step))
    sun.position.set(-820,lightAltitude,-225).add(sun.target.position)
  }
  let lightAltitude=715
  const terrain = createTerrain(scene)
  const lens = createLens(renderer,camera,terrain.cloudField)
  function select(mission,survival=false) {
    terrain.select(mission)
    // Prepare the whole roster before combat, including ground and sea targets.
    for (const [,,kind] of mission.targets) template(kind)
    template(bossModel[mission.bossType] || 'boss')
    if (survival) template('wing')
    template('fighter')
    template('bomber')
    template('courier')
    if (mission.targets.some(q=>q[2]==='fort' && q[3])) template('director')
    if (mission.naval) template('submarine')
    const units=specialUnits[mission.id]
    if (units) {
      for (const kind of ['rotor','launcher']) if (units[kind]!=null) template(kind)
      if (units.flame!=null) template('burner')
      if (units.heavy!=null) template('siege')
      if (units.leader!=null || units.column!=null) {
        template('leader')
        template('raider')
      }
    }
    const grade = {
      valley:[.72,.64], forest:[.77,.71], farm:[.73,.66], canal:[.7,.62],
      mill:[.78,.62], rail:[.74,.73], estuary:[.62,.91], sea:[.86,.96],
      snow:[.89,.86], alpine:[.88,.8], city:[.85,.82], sunset:[.78,.84]
    }[mission.theme] || [1,.94]
    lens.setGroundGrade(...grade)
    const light = {
      forest:mission.id===18 ? [0xffc291,3.37,0xc1d4de,1.06] : [0xe0e4ef,3.21,0xabc8e6,1.04],
      rail:[0xc7e4ec,3.15,0x9ac8d8,1.24],
      mill:[0xd6e5d6,3.37,0xbacfe2,1.04],
      canal:[0xd5dce2,3.24,0xb6cad5,1.1],
      night:[0x8fbaff,1.68,0x8eaaf0,.94],
      harbor:[0xffba82,2.44,0x9ebeff,1.31],
      sunset:[0xffab68,3.15,0xd7c3ed,1.46],
      dawn:[0xffc898,3.51,0xd4d6ff,1.28],
      storm:[0xb6cfec,2.14,0xbfd9ee,1.24],
      ice:[0xcde8ff,3.16,0xe1efff,1.22],
      snow:[0xdcedff,3.05,0xe6efff,1.18],
      alpine:[0xfff9ef,3.45,0xd3e9ff,1.35],
      estuary:[0x89bfee,1.44,0x779cce,.92],
      cloud:[0xf7ddca,3.22,0xd0e4ff,1.49]
    }[mission.theme] || [0xffe8c7,3.94,0xcde3ff,1.10]
    sun.color.setHex(light[0])
    sun.intensity=light[1]
    sky.color.setHex(light[2])
    sky.intensity=light[3]
    lightAltitude=['sunset','dawn','harbor'].includes(mission.theme) ? 480 : 715
  }
  const base = {}
  const objects = new Map()
  const active = new Set()
  const spare = {fighter:[],bomber:[],tank:[],fort:[],depot:[],boat:[],rotor:[],leader:[],raider:[],launcher:[],submarine:[],burner:[],siege:[],courier:[],director:[]}
  function template(kind, id=0, paint=0) {
    const key = kind==='player' ? 'player-'+id+'-'+paint : kind
    if (!base[key]) {
      const mesh=kind==='depot' ? depot() : makeModel(kind,id,paint)
      const map=mesh.getObjectByName('body')?.material.map
      if (map) renderer.initTexture(map)
      base[key]=mesh
    }
    return base[key]
  }
  // Keep independently moving models out of the ground's subpixel resolve.
  // The colour target's alpha is otherwise unused for opaque surfaces.
  function movingSurface(shader) {
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      gl_FragColor.a=0.;
    `)
  }
  // One active boss. Match the native local flash instead of repainting both wings.
  const impact=new T.Vector3()
  function bossSurface(shader) {
    movingSurface(shader)
    shader.uniforms.strike={value:impact}
    shader.fragmentShader='uniform vec3 strike;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec2 delta=-vViewPosition.xy-strike.xy;
      float patchLight=.055+.945*max(0.,1.-dot(delta,delta)/2304.);
      outgoingLight+=vec3(1.,.48,.17)*strike.z*patchLight;
      #include <opaque_fragment>
    `)
  }
  // Glass and propellers tint the scene without turning the aircraft below
  // them into ground. Keep the normal colour blend and attenuate only the mask.
  const movingBlend={
    blending:T.CustomBlending, blendSrcAlpha:T.ZeroFactor, blendDstAlpha:T.OneMinusSrcAlphaFactor
  }
  function model(kind, id=0, paint=0, grounded=false) {
    const cached=spare[kind]?.pop()
    if (cached) {
      scene.add(cached)
      return cached
    }
    const mesh = template(kind,id,paint).clone(true)
    const boss=mesh.getObjectByName('leftBattery')
    const props = []
    mesh.traverse(node => {
      if (node.name === 'propeller') props.push(node)
      if (!node.isMesh) return
      node.castShadow = !node.material.transparent && node.name!=='canopy'
      node.receiveShadow = true
      node.material = node.material.clone()
      if (kind==='player' && node.name==='body') {
        // A soft shoulder keeps the painted markings intact when banking
        // straight into the sun. Limit the specular lobe on polished panels.
        node.material.onBeforeCompile=shader=>{
          movingSurface(shader)
          shader.fragmentShader=shader.fragmentShader.replace('#include <envmap_fragment>',`
            outgoingLight-=reflectedLight.directSpecular;
            outgoingLight+=reflectedLight.directSpecular/(1.+4.*reflectedLight.directSpecular);
            #include <envmap_fragment>
            vec3 excess=max(vec3(0.),outgoingLight-.55);
            outgoingLight-=excess-excess/(1.+2.1*excess);
          `)
        }
      } else if (!grounded && !node.material.transparent && node.name!=='propeller') {
        node.material.onBeforeCompile=boss ? bossSurface : movingSurface
      }
      if (node.name === 'propeller') {
        node.material.transparent = true
        node.material.opacity = .39
        node.castShadow = false
      }
      if (!grounded && node.material.transparent) Object.assign(node.material,movingBlend)
    })
    scene.add(mesh)
    mesh.poolKey = kind
    mesh.props = props
    return mesh
  }
  function release(enemy,obj) {
    scene.remove(obj)
    const pool=enemy.kind==='boss' ? null : spare[obj.poolKey]
    if (!pool || pool.length>=(enemy.kind==='fighter' ? 16 : 5)) {
      obj.traverse(n=>{ if (n.isMesh) n.material.dispose() })
      return
    }
    if (obj.charred || obj.flashing) {
      obj.traverse(n=>{
        if (!n.isMesh) return
        if (obj.charred) n.material.color.copy(n.cleanPaint)
        n.material.emissive?.setHex(0)
      })
      obj.charred=obj.flashing=false
    }
    pool.push(obj)
  }
  function pose(mesh, x, y, h, scale, time, yaw, roll, pitch = 0) {
    mesh.position.set(x,h,worldZ(y,h))
    mesh.scale.setScalar(scale)
    mesh.rotation.set(pitch, yaw, roll, 'YXZ')
    for (const prop of mesh.props) prop.rotation.z = time * 43
  }
  const anchors=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
  function projectFlight(p) {
    const tip=tips[selected]
    for (let i=0;i<3;i++) {
      const v=anchors[i]
      if (i===2) v.set(selected>=4 ? -17 : -5,2,7)
      else v.set(i ? tip[0] : -tip[0],tip[1],tip[2])
      v.applyQuaternion(hero.quaternion)
      v.x+=p.x
      v.y=p.y+v.z*depth-v.y*height
    }
    if (!flightAnchors.has(p)) flightAnchors.set(p,anchors)
  }
  // Keep roll continuous when a hit moves a fighter out of the instance batch.
  const attitudes=new WeakMap()
  function flyEnemy(mesh,e,t,dt) {
    let a=attitudes.get(e)
    if (!a) {
      a={yaw:e.angle,roll:0,pitch:0}
      attitudes.set(e,a)
    }
    if (dt>0) {
      const turn=(e.angle-a.yaw)/dt
      const target=-.26*e.angle-.29*Math.tanh(turn*.86)
      const dive=e.flight ? .21*Math.sin(Math.PI*Math.max(0,Math.min(1,(e.age-1.2)/2.4))) : 0
      const response=1-Math.exp(-10*dt)
      a.roll+=(target-a.roll)*response
      a.pitch+=(dive+.11*Math.abs(a.roll)-a.pitch)*response
      a.yaw=e.angle
    }
    pose(mesh,e.x,e.y,128,1,t,e.angle,a.roll,a.pitch)
  }
  // Bank each fighter independently, then submit its body, canopy and
  // propeller together with the rest of the flight. Damaged aircraft need
  // individual materials for their flash or charred finish.
  const fighter=model('fighter')
  scene.remove(fighter)
  const compactFighter=makeModel('formation')
  const formation=[]
  const capacity=32
  fighter.traverse(part=>{
    if (!part.isMesh) return
    const batch=new T.InstancedMesh(part.geometry,part.material,capacity)
    batch.castShadow=part.castShadow
    batch.receiveShadow=part.receiveShadow
    batch.frustumCulled=false
    batch.count=0
    scene.add(batch)
    const compact=compactFighter.getObjectByName(part.name).geometry
    formation.push({part,batch,compact})
  })
  function writeFighter(index) {
    fighter.updateMatrixWorld(true)
    for (const {part,batch} of formation) batch.setMatrixAt(index,part.matrixWorld)
  }
  function groupAircraft(g,t,warm,dt) {
    let count=0
    for (const e of g?.enemies || []) {
      if (e.kind!=='fighter' || e.role==='column' || e.variant || e.cargo || e.flash>.025 || e.fall!=null || count>=capacity) {
        active.add(e)
        continue
      }
      flyEnemy(fighter,e,t,dt)
      writeFighter(count++)
    }
    // Submit one clipped instance during the initial camera move. This
    // compiles the instanced colour and shadow passes before wave one.
    if (warm && !count) {
      pose(fighter,6000,0,128,1,t,0,0)
      writeFighter(count++)
    }
    for (const {batch} of formation) {
      batch.visible=count>0
      batch.count=count
      if (count) batch.instanceMatrix.needsUpdate=true
    }
  }
  let hero, selected, finish, bay
  const fleet = new Map()
  const disc = new T.Mesh(new T.RingGeometry(3.1,13.5,80), new T.ShaderMaterial({
    ...movingBlend, transparent:true, side:T.DoubleSide, depthWrite:false,
    vertexShader:`
      varying vec2 blade;
      void main(){
        blade=position.xy/13.5;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 blade;
      void main(){
        float r=length(blade);
        float a=atan(blade.y,blade.x);
        float stripe=smoothstep(.86,.94,r);
        float sweep=pow(.5+.5*cos(a*3.+1.5),3.);
        float gleam=pow(max(0.,sin(a*2.)),4.);
        vec3 paint=mix(vec3(.056,.062,.08),vec3(.94,.64,.18),stripe);
        gl_FragColor=vec4(paint+gleam*.65,(.1+.32*sweep+.17*gleam)*(1.-smoothstep(.978,1.,r)));
        #include <colorspace_fragment>
      }`
  }))
  function setAircraft(id,paint=0) {
    if (paint!==1 && paint!==2) paint=0
    if (!Number.isInteger(id) || id<0 || id>5 || (id===selected && paint===finish)) return
    if (hero) hero.visible=false
    selected=id
    finish=paint
    const key=template('player',id,paint)
    if (!fleet.has(key)) fleet.set(key,model('player',id,paint))
    hero=fleet.get(key)
    hero.visible=true
    hero.discs ??= hero.props.map(prop=>{
      const blur=disc.clone()
      blur.scale.setScalar(prop.userData.radius/13.5)
      prop.add(blur)
      return blur
    })
  }
  setAircraft(0)
  function renderHangar(time,dt,yaw=0,elevation=.49,zoom=1) {
    bay ??= createBay(renderer)
    bay.render(template('player',selected,finish),selected,yaw,elevation,zoom)
  }
  const escorts = [model('player'), model('player')]
  const wingmen = [model('wingman'), model('wingman')]
  const budgets={high:2880,auto:2048,native:1920,medium:1440,low:1060}
  let maxPixels=budgets.auto, pressure=0, quality='auto'
  let economical=false
  function applyBudget(limit) {
    pressure=0
    maxPixels=limit
    renderer.shadowMap.enabled=quality!=='low'
    economical=quality==='auto' || quality==='native'
    for (const {batch,part,compact} of formation) {
      batch.geometry=economical || quality==='low' ? compact : part.geometry
    }
    // Keep a single shadow target for the whole sortie, even on a slow GPU.
    const mapSize=economical ? 896 : 1536
    if (mapSize!==sun.shadow.mapSize.x) {
      sun.shadow.mapSize.set(mapSize,mapSize)
      sun.shadow.map?.setSize(mapSize,mapSize)
    }
    terrain.simpleWater.value=economical || quality==='low'
  }
  function setQuality(key) {
    quality=key
    applyBudget(budgets[key])
    terrain.setFiltering(economical ? 1 : 2)
    const shadowType=economical ? T.BasicShadowMap : T.PCFShadowMap
    if (renderer.shadowMap.type!==shadowType) {
      renderer.shadowMap.type=shadowType
      const refresh=node=>{
        if (!node.isMesh) return
        if (Array.isArray(node.material)) {
          for (const material of node.material) material.needsUpdate=true
        } else node.material.needsUpdate=true
      }
      scene.traverse(refresh)
      for (const pool of Object.values(spare)) for (const mesh of pool) mesh.traverse(refresh)
    }
  }
  function adjustQuality(dt) {
    if (quality!=='auto' || maxPixels===1280 || dt<=0) return false
    // Ignore shader warm-up and single long frames. Only a sustained drop
    // below ~38 fps merits reallocating the colour and depth targets.
    const threshold=maxPixels>1440 ? .026 : .032
    pressure=Math.max(0,pressure+Math.min(.012,dt-threshold))
    if (pressure<.28) return false
    applyBudget(maxPixels>1440 ? 1440 : 1280)
    return true
  }
  function resize(width, w, h) {
    camera.left = -width / 2
    camera.right = width / 2
    camera.updateProjectionMatrix()
    const longest=Math.max(w,h)
    const ratio=Math.min(window.devicePixelRatio,2,maxPixels/longest)
    if (renderer.getPixelRatio()!==ratio) renderer.setPixelRatio(ratio)
    if(canvas.width!==Math.floor(w*ratio) || canvas.height!==Math.floor(h*ratio)) renderer.setSize(w,h,false)
  }
  // Ballistic fragments share one draw call even during a formation kill.
  const panel=wreckPanel()
  panel.material.onBeforeCompile=movingSurface
  const debris=new T.InstancedMesh(panel.geometry,panel.material,24)
  const pieces=[]
  debris.frustumCulled=false
  debris.count=0
  scene.add(debris)
  function fragment(e) {
    const heavy=e.kind==='boss'
    const span=heavy ? 111*e.scale : e.kind==='bomber' ? 34 : 21
    const count=heavy ? 10 : e.kind==='bomber' ? 4 : 2
    for (let i=0;i<count;i++) {
      if (pieces.length===24) pieces.shift()
      const side=i%2 ? 1 : -1
      const k=heavy ? e.scale*1.65 : e.kind==='bomber' ? 1.12 : .82
      pieces.push({
        x:e.x+side*span*(1-.095*i),y:e.y,
        age:heavy ? -(.12+.046*i) : 0,
        vx:side*(141+Math.random()*141),vy:Math.random()*175-51,
        lift:Math.random()*129+24,spin:side*(6+Math.random()*11),
        width:k*(.57+Math.random()*.77),length:k*(.45+Math.random()*.69)
      })
    }
  }
  function scatter(dt) {
    let alive=0, drawn=0
    for (const piece of pieces) {
      piece.age+=dt
      const age=piece.age
      const altitude=128+piece.lift*age-328*age*age
      if (age>=0 && altitude<=16) continue
      pieces[alive++]=piece
      if (age<0) continue
      const flight=(1-Math.exp(-1.6*age))*.625
      const scale=Math.min(1,(altitude-16)/55)
      panel.position.set(piece.x+flight*piece.vx,altitude,
        worldZ(piece.y+flight*piece.vy+age*69,128))
      panel.rotation.set(age*piece.spin,.49*piece.spin*age,age*piece.spin*1.3)
      panel.scale.set(piece.width*scale,scale,piece.length*scale)
      panel.updateMatrix()
      debris.setMatrixAt(drawn++,panel.matrix)
    }
    pieces.length=alive
    debris.count=drawn
    if (drawn) debris.instanceMatrix.needsUpdate=true
  }
  function flash(e,distance) {
    if (e.type==='explode' && (e.kind==='fighter' || e.kind==='bomber' ||
      (e.kind==='boss' && airborne(e.bossType)))) fragment(e)
    lens.flash(e)
    const rubble=terrain.destroy(e,distance)
    // Spend the limited ignition and smoke budget closest to the impact.
    if (rubble.length>1) {
      const range=site=>(site.x-e.x)**2+(site.y-e.y)**2
      rubble.sort((a,b)=>range(a)-range(b))
    }
    if (e.type==='strafe' && rubble.length && !rubble[0].partial) {
      lens.flash({...rubble[0],type:'chain'})
    }
    return rubble
  }
  const bossModel = {plane:'boss',wing:'wing',tank:'heavy-tank',fort:'heavy-fort',train:'train',carrier:'carrier',ship:'ship',disc:'disc',airship:'airship',mech:'mech'}
  const airborne = type => !type || type==='plane' || type==='wing' || type==='disc' || type==='airship'
  const seaborne = type => type==='ship' || type==='carrier'
  let previousGame, previousY=650, pitch=0
  function render(g, t, shake, dt, departure=0, menuTime=t) {
    bay?.leave()
    const w = camera.right * 2
    camera.position.x = shake
    const closeUp = g ? departure*departure*(3-2*departure) : 1
    // Dolly out while preserving the projected width of the ground plane.
    // Restore the exact gameplay camera before accepting any combat input.
    const activeLens=closeUp>.025 ? flyby : camera
    const distance=1730/Math.max(.025,closeUp)
    if (activeLens===flyby) {
      flyby.aspect=w/800
      flyby.near=distance-1150
      flyby.far=distance+1850
      flyby.fov=360/Math.PI*Math.atan(400/distance)
      flyby.position.set(0,distance*depth,distance*height)
      flyby.updateProjectionMatrix()
    }
    const travel = closeUp ? Math.sin(menuTime * .22) * 148 * closeUp : g.distance
    // Rasterise the ground on whole texels, then resolve fractional scroll
    // in the lens pass. Never quantise flight, aiming or collision coordinates.
    const px=canvas.height/800
    const aligned=closeUp || quality==='low' ? travel : Math.round(travel*px)/px
    const scroll=travel-aligned
    trackGround(aligned)
    const warming=closeUp && g && previousGame!==g
    if (warming && economical) {
      // Bake the first orthographic frame before the pilot takes control.
      terrain.update(0,t,true)
      terrain.cache(renderer,camera,0,true)
      // Warm the individual hit-flash fighter, wreckage and grounded shaders.
      // The launch camera overwrites this draw before the frame is presented.
      const kinds=new Set(g.mission.targets.map(target=>target[2]))
      kinds.add('fighter')
      // The launcher's untextured rack uses a separate shader from the hull.
      const units=specialUnits[g.mission.id]
      if (units?.launcher!=null) kinds.add('launcher')
      if (units?.flame!=null) kinds.add('burner')
      if (units?.heavy!=null) kinds.add('siege')
      if (units?.rotor!=null) kinds.add('rotor')
      if (units?.column!=null || units?.leader!=null) {
        kinds.add('leader')
        kinds.add('raider')
      }
      const roster=[]
      const key=bossModel[g.mission.bossType] || 'boss'
      // Retain the warm draw's shader until spawn. A defeated model is not reusable.
      spare[key] ??= []
      const boss=model(key)
      pose(boss,0,400,141,1,0,0,0)
      for (const kind of kinds) {
        const obj=model(kind,0,0,kind!=='fighter' && kind!=='leader' && kind!=='raider' && kind!=='rotor')
        if (kind==='launcher') animateEnemyModel(obj,{deploy:0,fired:false},0)
        pose(obj,0,400,25,1,0,0,0)
        roster.push(obj)
      }
      debris.count=1
      lens.render(scene,0,0,0,0,camera,true)
      debris.count=0
      scene.remove(boss)
      spare[key].push(boss)
      for (const obj of roster) release({kind:obj.poolKey},obj)
    }
    terrain.update(aligned,t,previousGame!==g,closeUp)
    if (!closeUp) terrain.cache(renderer,camera,aligned,economical)
    if (closeUp || previousGame!==g) {
      pieces.length=0
      pitch=0
      previousY=g?.player.y ?? 650
    }
    if (pieces.length || debris.count) scatter(dt)
    previousGame=g
    for (const wing of escorts) wing.visible = !g
    wingmen.forEach((wing,i)=>{
      const ally=!closeUp && g.status!=='lost' && g.wingmen?.[i]
      wing.visible=!!ally
      if (ally) pose(wing,ally.x,ally.y,143,1,t,-ally.bank*.46,-ally.bank)
    })
    hero.visible = true
    for (const blur of hero.discs) blur.visible = closeUp>0 || quality!=='low'
    const protectedFlight=!closeUp && g.player.invuln>0
    const tint=protectedFlight ? (Math.sin(g.player.invuln*16)>0 ? 0x267387 : 0x0c3349) : 0
    if (hero.tint!==tint) {
      hero.tint=tint
      hero.traverse(n=>{if (n.isMesh) n.material.emissive?.setHex(tint)})
    }
    if (closeUp) {
      const k=closeUp
      const time=menuTime
      const portrait = w < 800
      const x = portrait ? 0 : (w*.204+14*Math.sin(time*.54))*k
      const y = 650 + ((portrait ? (w>480 ? 151 : 201) : 387) + Math.sin(time * 1.25) * 6 - 650)*k
      const size = portrait ? Math.min(w*.0075,w>480 ? 3.02 : 3.56) : Math.min(w*.0049,7.4)
      const bank=.14+.225*Math.sin(time*.54+.52)
      const altitude=155+183*k
      const framing=activeLens===flyby ? 1-(altitude+height*(y-400))/(distance*depth) : 1
      pose(hero,x*framing,400+(y-400)*framing,altitude,(1+(size-1)*k)*framing,time,(-.76+.08*Math.sin(time*.54-.58))*k,
        bank*k-.36*Math.sin(k*Math.PI),(-.16+.064*Math.sin(time*.91))*k)
      escorts.forEach((o, i) => {
        pose(o, x + (i ? .09 : -.23) * w + (i ? 1 : -1)*(1-k)*w + Math.cos(time*.43+i)*24, y + (i ? 266 : -268) + Math.cos(time*.43+i) * 32 - (1-k)*900, 122, size * (i ? .26 : .19), time, -.76, bank*.67-.13)
        o.visible = !portrait
      })
    } else {
      const p = g.player
      // Pitch the mesh around the hit core without adding inertia to steering.
      if (dt>0 && g.status==='playing') {
        const target=Math.max(-.16,Math.min(.16,(p.y-previousY)/(dt*4200)))
        pitch+=(target-pitch)*(1-Math.exp(-15*dt))
      }
      previousY=p.y
      const bank=visualBank(p,g.status==='playing' ? dt : 0)
      pose(hero,p.x,p.y,155,1,t,-bank*.46,-bank,pitch)
      projectFlight(p)
      hero.visible = g.status !== 'lost'
    }
    active.clear()
    impact.z=0
    groupAircraft(g,t,warming,dt)
    if (!closeUp && g.escorts) for (const ally of g.escorts) active.add(ally)
    if (!closeUp && g.falling) for (const e of g.falling) active.add(e)
    for (const [enemy, obj] of objects) {
      if (active.has(enemy)) continue
      if (enemy.kind === 'boss' && g?.status === 'won') {
        animateBossModel(obj,enemy,t)
        const elapsed = t-g.time
        const fall = 156*elapsed**2
        const scale = fortressScale(w)
        if (airborne(enemy.bossType)) {
          obj.visible = elapsed < .86
          pose(obj, enemy.x+elapsed*28, enemy.y+fall*.5+elapsed*62, 141-fall,
            scale, t, enemy.angle+elapsed*.31, -1.08*elapsed, .62*elapsed)
        } else {
          const ship = seaborne(enemy.bossType)
          const mech=enemy.bossType==='mech'
          const fall = ship ? 31*elapsed**2 : mech ? Math.min(1,elapsed*elapsed)*72 : Math.min(1,elapsed)*24
          pose(obj,enemy.x,enemy.y+fall*.5,(ship ? 2 : 25)-fall,scale,t,enemy.angle,ship ? -.11*elapsed : mech ? -.42*Math.min(1,elapsed**2) : 0,mech ? .35*Math.min(1,elapsed) : 0)
          obj.traverse(n=>{if (n.isMesh) n.material.color.setScalar(Math.max(.1,1-elapsed*1.4))})
        }
        if (obj.flashing) {
          obj.traverse(n => { if (n.isMesh) n.material.emissive?.setHex(0) })
          obj.flashing = false
        }
        continue
      }
      release(enemy,obj)
      objects.delete(enemy)
    }
    for (const e of active) {
      const heavy = e.kind === 'boss'
      const ally = e.kind === 'escort'
      if (!objects.has(e)) {
        const kind=unitModel(e)
        const obj=model(heavy ? (bossModel[e.bossType] || 'boss') : ally ? 'player' : kind,0,0,e.D!=null)
        if (ally) obj.traverse(n=>{if (n.isMesh) n.material.color.setHex(0x83f6d8)})
        if (e.kind==='boat') {
          obj.getObjectByName('body').material.color.setScalar(g.mission.theme==='estuary' ? 2.25 : 1.29)
        } else if (heavy && seaborne(e.bossType)) {
          obj.traverse(n=>{
            if (n.isMesh) n.material.color.multiplyScalar(g.mission.theme==='estuary' ? 2.25 : 1.29)
          })
        }
        objects.set(e,obj)
      }
      const obj = objects.get(e)
      if (heavy) animateBossModel(obj,e,t)
      else if (e.variant || e.kind==='tank' || obj.name==='director' || obj.name==='burner') animateEnemyModel(obj,e,t)
      if (e.fall!=null) {
        const d=e.fall/.76
        const h=128-(g.mission.naval ? 126 : 104)*d*d
        const last=attitudes.get(e)
        const spin=d*(.5+.5*d)
        pose(obj,e.x,e.y,h,1,t,(e.angle||0)+e.spin*spin*.62,
          (last?.roll || 0)*(1-d)+e.spin*3.67*spin,(last?.pitch || 0)*(1-d)+.98*d)
        if (!obj.charred) {
          obj.traverse(n=>{
            if (!n.isMesh) return
            n.cleanPaint ??= n.material.color.clone()
            n.material.color.multiplyScalar(.26)
            n.material.emissive?.setHex(0)
          })
          obj.charred=true
        }
        continue
      }
      const h = heavy ? (airborne(e.bossType) ? 141 : seaborne(e.bossType) ? 2 : 25)
        : e.kind==='boat' ? 1 : ally ? 113 : e.D != null ? (e.D % 10240 === 3990 && g.mission.id===1 ? 29 : 25) : 128
      const scale = heavy ? fortressScale(w) : ally ? .68 : 1
      const bank = heavy && airborne(e.bossType) ? -1.3*e.angle : e.slot != null ? -.3*e.angle : 0
      // These targets already include the full travel in their simulation Y.
      if (e.kind==='fighter' && e.variant!=='rotor') flyEnemy(obj,e,t,dt)
      else pose(obj, e.x, e.D!=null ? e.y-scroll : e.y, h, scale, t, e.angle, bank)
      if (heavy) {
        if (airborne(e.bossType) || e.bossType==='mech') alignBossBatteries(obj,e)
        if (e.flash>.025) {
          if (!obj.flashing || e.flash>.068) {
            obj.strikeX=obj.strikeY=0
            for (const hit of g.events) {
              if (hit.type!=='hit' || hit.kind!=='boss') continue
              obj.strikeX=hit.x-e.x
              obj.strikeY=Math.max(-45,Math.min(45,hit.y-e.y))
              break
            }
          }
          impact.set(e.x+obj.strikeX-shake,400-e.y-obj.strikeY,.32*Math.min(1,(e.flash-.025)*20))
        }
        obj.flashing=e.flash>.025
      } else if (obj.flashing !== (e.flash > .025)) {
        obj.flashing = e.flash > .025
        obj.traverse(n => { if (n.isMesh) n.material.emissive?.setHex(obj.flashing ? 0x954919 : 0) })
      }
    }
    if (g && quality==='low') renderer.render(scene,activeLens)
    else lens.render(scene,closeUp,dt,travel,t,activeLens,economical,scroll/800,!g)
  }
  return { renderer, select, render, renderHangar, setAircraft, setQuality, resize, adjustQuality, flash, onLand:terrain.onLand }
}

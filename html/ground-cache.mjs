import * as T from 'three'

// Ring of unlit terrain colours at the display's pixel density. Retain the
// real geometry and normals for lighting, shadows, depth and destruction.
export function groundCache(surface) {
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType})
  target.scissorTest=true
  const paint=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true})
  paint.onBeforeCompile=surface.onBeforeCompile
  const cached=new T.MeshLambertMaterial({side:T.DoubleSide})
  const shift=new T.Vector2()
  cached.onBeforeCompile=shader=>{
    shader.uniforms.sheet={value:target.texture}
    shader.uniforms.shift={value:shift}
    shader.fragmentShader='uniform sampler2D sheet; uniform vec2 shift;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 pixel=gl_FragCoord.xy+shift;
      vec2 size=vec2(textureSize(sheet,0));
      if(pixel.y>=size.y)pixel.y-=size.y;
      diffuseColor.rgb=texture2D(sheet,pixel/size).rgb;
    `)
  }
  const pass=new T.Scene()
  const layers=new WeakMap()
  const lens=new T.OrthographicCamera()
  const ignore=new T.MeshBasicMaterial({visible:false})
  let end=0,previous,aspect,lastStart,canvas
  return function update(renderer,camera,terrain,distance,active) {
    if (!canvas) {
      canvas=renderer.domElement
      canvas.addEventListener('webglcontextrestored',()=>{end=0})
    }
    const {width,height}=canvas
    const start=Math.round(distance*height/800)
    const limit=start+height
    // Bake an extra eight world units on both sides for camera shake.
    const scale=width/(2*camera.right)
    const pad=Math.ceil(8*scale)+1
    const stride=width+pad*2
    if(terrain!==previous || target.width!==stride || target.height!==height+32 || aspect!==camera.right || start<lastStart) {
      previous=terrain
      aspect=camera.right
      end=0
    }
    lastStart=start
    active=active && renderer.extensions.has('EXT_color_buffer_float') &&
      Math.max(stride,height+32)<=renderer.capabilities.maxTextureSize
    for(const m of terrain) if(m.userData.ground) m.material[0]=active ? cached : surface
    if(!active) {
      end=0
      return
    }
    target.setSize(stride,height+32)
    shift.set(pad+camera.position.x*scale,start%target.height)
    if(limit<=end) return

    // Stay within the 24-unit guard band used by the terrain culler.
    const margin=Math.min(18,Math.floor(height*.02))
    let i=Math.max(end,start)
    end=limit+margin
    for(const mesh of terrain) {
      if(!mesh.visible || !mesh.userData.ground) continue
      let layer=layers.get(mesh)
      if(!layer) {
        layer=new T.Mesh(mesh.geometry,[paint,ignore])
        layer.frustumCulled=false
        layers.set(mesh,layer)
      }
      layer.position.copy(mesh.position)
      pass.add(layer)
    }
    lens.copy(camera)
    lens.position.x=0
    lens.right+=pad/scale
    lens.left=-lens.right
    lens.top+=margin*800/height
    lens.bottom=-lens.top
    lens.updateProjectionMatrix()
    while(i<end) {
      const y=i%target.height
      const count=Math.min(end-i,target.height-y)
      target.viewport.set(0,y-(i-start)-margin,stride,height+2*margin)
      target.scissor.set(0,y,stride,count)
      renderer.setRenderTarget(target)
      renderer.render(pass,lens)
      i+=count
    }
    pass.clear()
    renderer.setRenderTarget(null)
  }
}

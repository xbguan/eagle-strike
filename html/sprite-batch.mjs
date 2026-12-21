import * as T from 'three'

// Stream the existing smoke, fire, snow and cloud sprites in painter's order.
// The atlas stores display colours and premultiplied alpha, like Canvas 2D.
export function spriteBatch(renderer,sources) {
  const sheet=document.createElement('canvas')
  const positions=new Map()
  const width=2048
  let x=1,y=1,row=0
  for(const tile of sources) {
    if(x+tile.width+1>width) {
      x=1
      y+=row+2
      row=0
    }
    positions.set(tile,[x,y])
    x+=tile.width+2
    row=Math.max(row,tile.height)
  }
  const height=y+row+1
  sheet.width=width
  sheet.height=height
  if(Math.max(width,height)>renderer.capabilities.maxTextureSize) return null
  const ctx=sheet.getContext('2d')
  for(const [tile,[u,v]] of positions) ctx.drawImage(tile,u,v)
  const map=new T.CanvasTexture(sheet)
  map.flipY=false
  map.premultiplyAlpha=true
  map.generateMipmaps=false
  map.minFilter=T.LinearFilter
  renderer.initTexture(map)
  // Four vertices per rectangle. For round strokes reuse the sprite UV
  // as distance to its centre, and the opacity slot as half its length.
  const data=new Float32Array(2048*40)
  const vbo=new T.InterleavedBuffer(data,10).setUsage(T.DynamicDrawUsage)
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.InterleavedBufferAttribute(vbo,3,0))
  mesh.setAttribute('uv',new T.InterleavedBufferAttribute(vbo,2,3))
  mesh.setAttribute('opacity',new T.InterleavedBufferAttribute(vbo,1,5))
  mesh.setAttribute('stroke',new T.InterleavedBufferAttribute(vbo,4,6))
  const indices=[]
  for(let i=0;i<data.length/10;i+=4) indices.push(i,i+2,i+1,i+1,i+2,i+3)
  mesh.setIndex(indices)
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,depthTest:false,premultipliedAlpha:true,
    uniforms:{atlas:{value:map},density:{value:1}},
    vertexShader:`
      varying float attenuation;
      varying vec4 ink;
      varying vec3 samplePoint;
      attribute float opacity;
      attribute vec4 stroke;
      void main(){
        gl_Position=vec4(position.xy,0.,1.);
        samplePoint=vec3(uv,opacity);
        ink=stroke;
        attenuation=position.z;
      }`,
    fragmentShader:`
      varying float attenuation;
      varying vec4 ink;
      varying vec3 samplePoint;
      uniform float density;
      uniform sampler2D atlas;
      void main(){
        if(ink.w>0.){
          vec2 delta=vec2(max(abs(samplePoint.x)-samplePoint.z,0.),samplePoint.y);
          float coverage=clamp(.5+(ink.w-length(delta))*density,0.,1.);
          gl_FragColor=vec4(ink.rgb,1.)*coverage*attenuation;
        }else gl_FragColor=texture2D(atlas,samplePoint.xy)*samplePoint.z;
      }`
  })
  const quad=new T.Mesh(mesh,mat)
  quad.frustumCulled=false
  const camera=new T.Camera()
  let n=0,w=1,origin=0
  function submit() {
    mesh.setDrawRange(0,n/40*6)
    const clear=renderer.autoClear
    renderer.autoClear=false
    try {
      renderer.render(quad,camera)
    } finally {
      renderer.autoClear=clear
      n=0
    }
  }
  function flush() {
    if(!n)return
    vbo.addUpdateRange(0,n)
    vbo.needsUpdate=true
    submit()
  }
  function sprite(tile,u,v,sw,sh,x,y,a,b,alpha,tx=0,ty=0,cos=1,sin=0) {
    if(n===data.length)flush()
    const uv=positions.get(tile)
    for(let i=0;i<4;i++){
      const r=i&1, d=i>>1
      const px=x+r*a,py=y+d*b
      data[n++]=(tx+px*cos-py*sin-origin)*2/w
      data[n++]=1-(ty+px*sin+py*cos)/400
      data[n++]=0
      data[n++]=(uv[0]+u+r*sw)/width
      data[n++]=(uv[1]+v+d*sh)/height
      data[n++]=alpha
      n+=3
      data[n++]=0
    }
  }
  const pigments=new Map()
  function line(x,y,endX,endY,diameter,color,alpha){
    if(n===data.length)flush()
    let rgb=pigments.get(color)
    if(!rgb){
      rgb=[1,3,5,7].map(i=>parseInt(color.slice(i,i+2)||'ff',16)/255)
      pigments.set(color,rgb)
    }
    const dx=endX-x,dy=endY-y
    const len=Math.hypot(dx,dy)
    const margin=.75/mat.uniforms.density.value+diameter/2
    const cos=len ? dx/len : 1, sin=len ? dy/len : 0
    for(let i=0;i<4;i++){
      const px=(i&1 ? 1 : -1)*(len/2+margin),py=(i&2 ? 1 : -1)*margin
      data[n++]=(x+dx/2+px*cos-py*sin-origin)*2/w
      data[n++]=1-(y+dy/2+px*sin+py*cos)/400
      data[n++]=rgb[3]*alpha
      data[n++]=px
      data[n++]=py
      data[n++]=len/2
      data[n++]=rgb[0]
      data[n++]=rgb[1]
      data[n++]=rgb[2]
      data[n++]=diameter/2
    }
  }
  // Even an empty draw resolves the linked program's uniforms before combat.
  return {sprite,line,flush,prepare:submit,canvas:renderer.domElement,begin(width,offset){
    w=width
    origin=offset
    mat.uniforms.density.value=renderer.domElement.height/800
  }}
}

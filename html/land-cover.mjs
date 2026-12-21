import * as T from 'three'

// The atlas quadrants contain meadow, fractured rock, treetops and gravel.
// Mirror within the inset of each quadrant to keep the neighbouring tile out of its mip levels.
const atlas = new T.Texture()
atlas.flipY = false
atlas.colorSpace = T.SRGBColorSpace
atlas.anisotropy = 2

export async function loadSurface(source) {
  const image = new Image()
  image.src = source
  await image.decode()
  atlas.image = image
  atlas.needsUpdate = true
}

export function groundMaterial(districts) {
  const plan = new T.CanvasTexture(districts)
  plan.flipY = false
  plan.anisotropy = 2
  const climate={value:0}
  const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  material.onBeforeCompile = shader => {
    shader.uniforms.climate=climate
    shader.uniforms.cover = { value:atlas }
    shader.uniforms.plan = {value:plan}
    shader.vertexShader = `
      varying vec3 landPoint;
      varying float grade;
    ` + shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      landPoint=position;
      grade=1.-abs(normalize(normal).y);
    `)
    shader.fragmentShader = `
      uniform float climate;
      uniform sampler2D cover,plan;
      varying vec3 landPoint;
      varying float grade;
      vec2 tileUv(vec2 coord,vec2 origin){
        vec2 mirror=1.-abs(fract(coord*.5)*2.-1.);
        return origin+.009+.482*mirror;
      }
      vec3 tile(vec2 coord,vec2 origin){
        return texture2D(cover,tileUv(coord,origin)).rgb;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>',`
      vec2 ground=landPoint.xz;
      float y=landPoint.y;
      vec2 field=ground*mat2(.802,.597,-.597,.802);
      vec2 fold=vec2(sin(ground.y*.029),cos(ground.x*.021))*3.;
      vec3 vegetation=tile((field+fold)*.00216+.44,vec2(0.));
      vec3 soil=tile((ground+fold)*.0057,vec2(.5));
      float weather=dot(vegetation,vec3(.35,.5,.15));
      float exposed=smoothstep(.06,.41,grade+.11-1.2*weather);
      float beach=1.-smoothstep(5.,22.,y+weather*24.-soil.g*6.);
      float rock=max(exposed, smoothstep(43.,84.,y-110.*weather));
      rock=max(rock,(1.-smoothstep(12.,21.,y))*smoothstep(.04,.28,grade));
      vec3 scrub=vegetation*vec3(.79,1.04,.83)+vec3(.007,.011,.006);
      float drySand=smoothstep(1.,9.,y+soil.g*7.-2.);
      vec3 base=mix(scrub,soil*mix(vec3(.62,.72,.74),vec3(1.15,1.06,.88),drySand),beach);
      // Keep the mip footprint continuous at cliff edges while skipping the
      // rock sample and stratum shading over the broad, flat valley floor.
      vec2 cliff=tileUv((vec2(ground.x+.51*ground.y,ground.y-.44*ground.x-1.31*y)+fold*.39)*.006,vec2(.5,0.));
      vec2 dx=dFdx(cliff),dy=dFdy(cliff);
      if(rock>.001 || grade>.16) {
        vec3 stone=textureGrad(cover,cliff,dx,dy).rgb;
        float seam=sin(.68*y+.04*ground.x+.018*ground.y+stone.g*11.+soil.r*4.);
        stone*=1.+smoothstep(.16,.62,grade)*(.20*seam-.16);
        base=mix(base,stone*vec3(.89,.98,1.04),rock);
      }
      base*=.72+.28*drySand;
      // The plan encodes crop tint in RGB and the strength of paving in alpha.
      vec4 district=texture2D(plan,vec2(ground.x/1920.+.5,(640.-ground.y*.8660254)/10240.));
      // Modulate ground albedo on a second, skewed scale so that neighbouring
      // fields do not read as repeated mirror tiles of the same patch.
      vec3 speck=tile((field*.024+ground*.009)+.13,vec2(.5));
      vec3 growth=tile((ground*.00089-field*.00047)+.28,vec2(0.));
      float dry=smoothstep(.05,.24,growth.g-.15*growth.b);
      float tilled=smoothstep(.035,.29,district.r-district.b);
      vec3 pigment=pow(max(district.rgb*2.,vec3(.03)),vec3(1.56,1.21,1.));
      vec3 crop=base*pigment*mix(vec3(.80,.89,.86),vec3(1.08,1.02,.86),dry);
      crop=mix(crop,soil*vec3(1.2,.93,.54)*pigment,.19*tilled);
      vec3 paved=district.rgb*district.rgb*(.22+1.39*soil+.79*weather+.48*speck);
      paved*=.92+.09*dry;
      float plain=smoothstep(15.,24.,y)*(1.-smoothstep(26.,66.,y));
      vec3 fieldColor=mix(crop,paved,smoothstep(.61,.93,district.a));
      diffuseColor.rgb=mix(base,fieldColor,plain)*(.84+1.35*vColor.rgb);
      diffuseColor.rgb*=.83+.75*speck.g;
      if(climate>0.){
        float streak=sin((ground.y+.46*ground.x)*.083+growth.r*34.+soil.g*5.);
        float drift=streak*.12+(growth.g-.12)*.64;
        float accumulation=smoothstep(.15,.79,weather*1.8+climate-grade*1.7+drift);
        accumulation*=1.-.88*smoothstep(.64,.94,district.a);
        vec3 snow=vec3(.56,.67,.8)*(.49+vegetation.r*1.1+.64*soil.g+.18*speck.b);
        snow*=.91+.18*dry+.38*drift;
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.76,.69,.81),snow,accumulation);
      }
    `)
  }
  // Orthographic flight has a nearly square footprint on flat ground.
  material.setFiltering=level=>{
    for (const map of [atlas,plan]) {
      if (map.anisotropy===level) continue
      map.anisotropy=level
      map.needsUpdate=true
    }
  }
  material.setClimate=value=>{
    climate.value=value
    plan.needsUpdate=true
  }
  return material
}

export function canopyMaterial(mask) {
  const climate={value:0}
  const material = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide,map:mask,alphaTest:.46})
  material.onBeforeCompile = shader => {
    shader.uniforms.climate=climate
    shader.uniforms.cover = {value:atlas}
    shader.fragmentShader = 'uniform float climate; uniform sampler2D cover;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 shape=texture2D(map,vMapUv);
      // Outside this mask the final opacity can never pass the alpha test.
      if(shape.a<.46) discard;
      vec2 uv=vec2(vMapUv.x,1.-vMapUv.y)*.481+vec2(.009,.509);
      vec3 crown=texture2D(cover,uv).rgb;
      float sun=dot(crown,vec3(.28,.63,.09));
      diffuseColor.a=shape.a*min(1.,shape.g*1.78+sun*1.72+.08);
      diffuseColor.rgb=(crown*.91+vec3(.005,.01,.004))*(.59+.98*shape.g);
      float ice=smoothstep(.28,1.04,shape.g+sun*1.62)*climate;
      vec3 frost=vec3(.50,.61,.74)/max(vec3(.62),vColor.rgb);
      diffuseColor.rgb=mix(diffuseColor.rgb,frost,ice);
      // A shaded lower crown and brighter upper leaves give each tree depth.
      diffuseColor.rgb*=.45+.79*smoothstep(.03,.79,shape.g+sun);
      diffuseColor.rgb*=.84+.27*fract(vMapUv.y*4.);
    `)
  }
  material.setClimate=value=>{ climate.value=value }
  return material
}

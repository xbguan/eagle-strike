import * as T from 'three'
import { depth, height } from './terrain.mjs'

// Reconstruct world altitude in both projection modes for contact shadows and haze.
export function createLens(renderer,camera,cloudField) {
  const frame = new T.WebGLRenderTarget(1,1,{
    samples:4,
    depthTexture:new T.DepthTexture(1,1),
    colorSpace:T.SRGBColorSpace
  })
  const lights = Array.from({length:3}, () => new T.Vector4(0,0,0,0))
  const uniforms = {
    perspective:{value:false}, scroll:{value:0},
    groundGrade:{value:new T.Vector2(1,.94)},
    image:{value:frame.texture}, zMap:{value:frame.depthTexture},
    extents:{value:new T.Vector2()}, texel:{value:new T.Vector2()},
    distances:{value:new T.Vector3(camera.position.length(),camera.near,camera.far)},
    pitch:{value:new T.Vector2(height,depth)},
    cloudMotion:{value:new T.Vector2()}, lights:{value:lights}, menu:{value:0}, drift:{value:new T.Vector2()}, cloudField:{value:cloudField}
  }
  const lens={
    uniforms, depthTest:false, depthWrite:false,
    vertexShader:`
      varying vec2 screen;
      void main(){
        screen=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D image,zMap,cloudField;
      uniform vec2 drift,groundGrade,cloudMotion;
      uniform vec2 extents,texel,pitch;
      uniform vec3 distances;
      uniform vec4 lights[3];
      uniform float scroll;
      #ifdef FLIGHT_LENS
        const bool reduced=true;
        const bool perspective=false;
        const float menu=0.;
      #else
        const bool reduced=false;
        uniform bool perspective;
        uniform float menu;
      #endif
      varying vec2 screen;
      float altitude(vec2 xy){
        float z=texture2D(zMap,xy).x;
        float d=mix(distances.y,distances.z,z);
        float screenY=(xy.y-.5)*extents.y;
        if(perspective) {
          d=distances.y*distances.z/mix(distances.z,distances.y,z);
          screenY*=d/distances.x;
        }
        return (distances.x-d)*pitch.y+screenY*pitch.x;
      }
      float obscures(float diff){
        return smoothstep(1.,8.,diff)*(1.-smoothstep(19.,68.,diff));
      }
      float grain(vec2 uv){
        return fract(52.982*fract(dot(uv,vec2(.06711056,.00583715))));
      }
      void main(){
        vec2 p=screen;
        vec2 xy=(p-.5)*extents;
        float h=altitude(p);
        // Sample the scrolling surface once. Only independently moving
        // models and their edges need a second, unshifted sample.
        p.y+=scroll;
        vec4 surface=texture2D(image,p);
        if(surface.a<.999 && scroll!=0.) {
          p=screen;
          surface=texture2D(image,p);
        }
        float mist=(1.-smoothstep(28.,151.,h));
        float background=menu*(1.-smoothstep(164.,205.,h));
        vec3 color=surface.rgb;
        // Keep the subpixel ground resolve and light flashes at full size.
        // Neighbour depth and detail taps are only needed in the full lens.
        if(!reduced) {
          float ao=0.;
          float airEdge=0.;
          float relief=0.;
          vec3 soft=vec3(0.);
          vec2 dv=vec2(1.,.37);
          for(int k=0;k<4;k++) {
            vec2 dir=dv/extents;
            float nearHeight=altitude(p+dir*2.6);
            ao+=obscures(nearHeight-h);
            ao+=.55*obscures(altitude(p-dir*10.)-h);
            // Light catches the air-facing edges of roofs and projecting ledges.
            float silhouette=smoothstep(4.,22.,h-nearHeight);
            relief+=silhouette*(.33+.67*max(0.,dot(dv,vec2(-.86,.32))));
            airEdge+=smoothstep(61.,108.,nearHeight-h)*smoothstep(104.,144.,nearHeight);
            soft+=texture2D(image,p+dv*(texel*.92+background/extents*.54)).rgb;
            dv=vec2(-dv.y,dv.x);
          }
          // A bounded detail pass preserves panel seams without light halos.
          vec3 local=color-soft*.25;
          vec3 detail=clamp(local,vec3(-.034),vec3(.052));
          color+=detail*mix(.28,.18,menu)-local*.34*background;
          color*=1.-.095*ao;
          color+=min(1.2,relief)*mist*(.011+min(color,vec3(.3))*.24)*vec3(1.,.91,.76);
          color*=1.-.43*min(1.,airEdge*.74)*(1.-menu);
        }
        float lum=dot(color,vec3(.2126,.7152,.0722));
        // Compress the terrain palette without dimming airborne markings or tracers.
        vec2 grade=mix(vec2(1.,.94),groundGrade,mist);
        color=mix(vec3(lum),color,grade.y)*grade.x;
        // Project the slowly moving cloud layer onto the ground and ocean.
        vec2 path=(xy+drift-vec2(h,-h*.42))*.00039;
        vec4 wisps=texture2D(cloudField,reduced ? path+cloudMotion*.2 : path*2.63+cloudMotion);
        float veil=reduced ? wisps.b : texture2D(cloudField,path+wisps.rg*.014).b*.74+wisps.b*.26;
        float shade=smoothstep(.34,.8,veil)*mist;
        color*=mix(vec3(1.15,1.1,1.01),vec3(.45,.57,.71),shade);
        // Wind pushes a higher bank across the cloud shadow. Keep the central
        // flight lane clear and exclude the aircraft using its camera altitude.
        vec2 bank=path*1.64+cloudMotion*1.7+vec2(.28,.11);
        float vapour=reduced ? veil : texture2D(cloudField,bank+wisps.rg*.023).b;
        float side=smoothstep(.16,.53,abs(p.x-.5)+.13*p.y);
        float lit=smoothstep(.56,.89,vapour*.83+wisps.b*.34);
        color=mix(color,vec3(.58,.67,.75),lit*side*mist*.164);
        color+=vec3(.035,.016,.006)*smoothstep(.34,.92,p.y)*mist*(1.-shade);
        // Scattered cool skylight below the aircraft and a warm, sunlit upper edge.
        color+=vec3(.002,.006,.01)*(mist+.18);
        color=mix(color,vec3(.24,.34,.42),background*.035+mist*.022*p.y*p.y);
        color+=vec3(.94,.78,.52)*(.033+.115*menu)*pow(max(0.,p.y),4.)*(1.-.57*p.x);
        for (int i=0;i<3;i++){
          vec4 light=lights[i];
          if (light.w<=0.) continue;
          vec2 diff=(xy-light.xy)/light.z;
          float glow=light.w*exp(-dot(diff,diff)*1.8);
          color+=glow*vec3(1.,.254,.041)*(.16+min(color,vec3(.31))*1.08);
        }
        color=max(vec3(0.),color*1.24-.006);
        color=color*(1.07+color*.15)/(.99+color*.26);
        color*=1.-(.42+.27*menu)*dot(p-.5,p-.5);
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
        gl_FragColor.rgb+=(grain(gl_FragCoord.xy)-.5)*.011;
      }`
  }
  // Compile out unused depth taps and cloud layers for orthographic flight.
  const flight=new T.ShaderMaterial({...lens,defines:{FLIGHT_LENS:1}})
  const full=new T.ShaderMaterial(lens)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),flight)
  quad.frustumCulled=false
  let cursor=0
  function flash(e) {
    if (e.type==='salvo') {
      // Light the firing position briefly. A gun never displaces a blast.
      const light=lights.find(source=>source.w<=0)
      if (light) {
        const radius=e.pattern==='lock' ? 83 : e.weapon==='tracer' ? 38 : 64
        light.set(e.x,400-e.y,radius,radius*.011)
      }
      return
    }
    if (!['explode','blast','hurt','chain','crash'].includes(e.type)) return
    lights[cursor].set(e.x,400-e.y,Math.min(e.size*3.,228),e.size>100 ? 1.77 : 1.38)
    cursor=(cursor+1)%lights.length
  }
  function render(scene,menu,dt,travel,time,active=camera,reduced=false,scroll=0,home=false) {
    const {width,height}=renderer.domElement
    // Allocate the combat target at take-off so control does not begin
    // with a multisample resolve and a full-size depth buffer replacement.
    const samples = home ? 4 : 0
    if (frame.samples !== samples) {
      frame.dispose()
      frame.samples = samples
    }
    frame.setSize(width,height)
    uniforms.texel.value.set(1/width,1/height)
    uniforms.extents.value.set(camera.right*2,camera.top*2)
    uniforms.scroll.value=scroll
    quad.material=reduced && !menu ? flight : full
    uniforms.perspective.value=active!==camera
    uniforms.distances.value.set(active.position.length(),active.near,active.far)
    uniforms.menu.value=menu
    uniforms.drift.value.set(11*time,travel-7*time)
    uniforms.cloudMotion.value.set(.005*time,.009*time)
    for (const light of lights) light.w=menu ? 0 : Math.max(0,light.w-7*dt)
    renderer.setRenderTarget(frame)
    renderer.render(scene,active)
    renderer.setRenderTarget(null)
    renderer.render(quad,camera)
  }
  function setGroundGrade(exposure,saturation) {
    uniforms.groundGrade.value.set(exposure,saturation)
  }
  return {render,flash,setGroundGrade}
}

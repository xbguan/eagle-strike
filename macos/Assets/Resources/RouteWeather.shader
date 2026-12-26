Shader "Flight/RouteWeather"
{
  SubShader {
    Tags {"RenderType"="Transparent" "Queue"="Transparent+260" "RenderPipeline"="UniversalPipeline"}
    Pass {
      Tags {"LightMode"="SRPDefaultUnlit"}
      Cull Off ZWrite Off ZTest LEqual Blend SrcAlpha OneMinusSrcAlpha
      HLSLPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
      CBUFFER_START(UnityPerMaterial)
      float4 _Weather, _Lamp;
      CBUFFER_END
      struct Output { float4 pos:SV_POSITION; half2 corner:TEXCOORD0; half4 color:COLOR; };
      Output vert(float3 seed:POSITION){
        Output o;
        float i=seed.z,t=_Weather.x,w=_Weather.w;
        float2 p;
        o.corner=seed.xy;
        o.color=0;
        if(_Weather.z>2.5){
          // Three depth-tested layers share the animated lens centre.
          float2 along=_Lamp.zw,across=float2(-along.y,along.x);
          float u=.5+.5*seed.x;
          float2 lens=_Lamp.xy+float2(14*along.x,14*along.y*.8660254-12);
          float2 q=along*(u*440)+across*seed.y*lerp(9,62,u);
          float height=49+u*94;
          if(i==1){
            q=along*(225+seed.x*221)+across*seed.y*58;
            height=29;
          }else if(i==2){
            q=seed.xy*29;
            height=52;
          }else if(i>2){
            o.pos=float4(2,2,2,1);
            return o;
          }
          p=lens+float2(q.x,q.y*.8660254-(height-49)*.5);
          o.pos=TransformWorldToHClip(float3(p.x,height,(400-p.y-.5*height)*1.15470054));
          o.color=half4(.98,.946,.79,i+1);
          return o;
        }else{
          bool rain=_Weather.z>1.5;
          float speed=(rain?650:86)*(1+.52*sin(i*93));
          p=float2(fmod(i*267.37+t*speed*.27,w+32)-w*.5-16,fmod(i*139.72+t*(158+speed),876)-42);
          if(rain){
            p+=float2(seed.x*.81+seed.y*3,seed.y*9.5);
            o.color=half4(.64,.8,1,.32);
          }else{
            float scale=.55+.45*sin(i+t*3);
            p+=seed.xy*(1.1+scale*1.8)+float2(6*sin(i+.87*t),0);
            o.color=half4(.89,.95,1,.19+scale*.6);
            if(i>=270)p=0;
          }
        }
        o.pos=TransformWorldToHClip(float3(p.x,200,(300-p.y)*1.15470054));
        return o;
      }
      half4 frag(Output i):SV_Target{
        half a=saturate(1-dot(i.corner,i.corner));
        if(_Weather.z>2.5){
          half u=.5h+.5h*i.corner.x;
          half radial=saturate(1-i.corner.y*i.corner.y);
          half shaft=radial*radial*(.31h-.19h*u)*(1-smoothstep(.62h,1.h,u));
          half mist=.945h+.055h*sin(u*28.h+_Weather.x*1.5h+i.corner.y*4.h);
          half pool=.13h*a*a;
          half glow=.72h*a*a*a*a;
          return half4(i.color.rgb,i.color.a<1.5h?shaft*mist:i.color.a<2.5h?pool:glow);
        }
        return half4(i.color.rgb,i.color.a*a);
      }
      ENDHLSL
    }
  }
}

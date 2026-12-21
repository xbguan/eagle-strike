Shader "Flight/RouteWeather"
{
  SubShader {
    Tags {"RenderType"="Transparent" "Queue"="Transparent+260" "RenderPipeline"="UniversalPipeline"}
    Pass {
      Tags {"LightMode"="SRPDefaultUnlit"}
      Cull Off ZWrite Off ZTest Always Blend SrcAlpha OneMinusSrcAlpha
      HLSLPROGRAM
      #pragma vertex vert
      #pragma fragment frag
      #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
      CBUFFER_START(UnityPerMaterial)
      float4 _Weather;
      CBUFFER_END
      struct Output { float4 pos:SV_POSITION; half2 corner:TEXCOORD0; half4 color:COLOR; };
      Output vert(float3 seed:POSITION){
        Output o;
        float i=seed.z,t=_Weather.x,w=_Weather.w;
        float2 p;
        o.corner=seed.xy;
        o.color=0;
        if(_Weather.z>2.5){
          float side=i*2-1;
          float a=sin(.8*t+side)*.79;
          float2 q=float2(-side*410*(.5+.5*seed.x),seed.y*(27.5+24.5*seed.x));
          p=float2(side*390,fmod(_Weather.y+(i>0?285:675),1100)-135);
          p+=q.x*float2(cos(a),sin(a))+q.y*float2(-sin(a),cos(a));
          o.color=half4(1,.91,.57,.53);
          if(i>1)p=0;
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
        if(_Weather.z>2.5)a=saturate(1-abs(i.corner.y))*pow(saturate(.5-.5*i.corner.x),3);
        return half4(i.color.rgb,i.color.a*a);
      }
      ENDHLSL
    }
  }
}

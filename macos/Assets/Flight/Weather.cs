using UnityEngine;

public sealed partial class Sortie {
  Material weather;
  MeshRenderer weatherLayer;
  Mesh weatherMesh;
  Texture2D alert;
  float hurtAge,flashAge;
  static readonly int weatherParams=Shader.PropertyToID("_Weather");
  void PrepareWeather(){
    // Static seeds and corners. Metal moves the rain, flurries and searchlights.
    var sky=new GameObject("Route weather");
    sky.transform.SetParent(transform,false);
    weatherLayer=sky.AddComponent<MeshRenderer>();
    weatherLayer.shadowCastingMode=UnityEngine.Rendering.ShadowCastingMode.Off;
    weatherLayer.receiveShadows=false;
    weatherLayer.sortingOrder=170;
    weatherLayer.enabled=false;
    weather=new Material(Resources.Load<Shader>("RouteWeather"));
    weatherLayer.sharedMaterial=weather;
    const int count=560;
    var vertices=new Vector3[4*count];
    var indices=new int[6*count];
    for(int i=0;i<count;i++){
      int v=i*4,k=i*6;
      for(int j=0;j<4;j++)vertices[v+j]=new Vector3((j&1)*2-1,(j>>1)*2-1,i);
      indices[k]=indices[k+3]=v;
      indices[k+1]=v+1;indices[k+2]=indices[k+4]=v+3;indices[k+5]=v+2;
    }
    weatherMesh=new Mesh{name="Weather sprites",vertices=vertices,triangles=indices};
    weatherMesh.bounds=new Bounds(Vector3.zero,Vector3.one*5000);
    weatherMesh.UploadMeshData(true);
    sky.AddComponent<MeshFilter>().sharedMesh=weatherMesh;
    alert=Layer(128,72,(u,v)=>new Color(.66f,.008f,.001f,Mathf.Pow(Mathf.Max(Mathf.Abs(2*u-1),Mathf.Abs(2*v-1)),5)));
  }
  void Sky(FlightFrame f,float t){
    string theme=selected.theme;
    int layer=theme=="snow"||theme=="ice"||theme=="alpine"?1:theme=="storm"||theme=="delta"?2:theme=="night"||theme=="harbor"?3:0;
    bool on=layer!=0;
    if(weatherLayer.enabled!=on)weatherLayer.enabled=on;
    if(on)weather.SetVector(weatherParams,new Vector4(t,f.distance,layer,FlightSpace.Width));
  }
  void WeatherOverlay(FlightFrame f){
    if(Event.current.type!=EventType.Repaint)return;
    if(selected.theme=="cloud"||selected.theme=="estuary"||selected.theme=="dawn"){
      GUI.color=new Color(1,1,1,selected.theme=="cloud"?.54f:.28f);
      for(int i=0;i<7;i++){
        float y=(i*187+f.time*158)%1320-260;
        if(y< -169||y>969)continue;
        float x=800+Mathf.Sin(4*i+.18f*f.time)*720;
        GUI.DrawTexture(new Rect(x-310,y*1.125f-190,620,380),mist);
      }
      GUI.color=Color.white;
    }
    if(selected.theme=="storm"&&f.time%13<.25f)Box(0,0,1600,900,new Color(.55f,.76f,1,.16f*(1-f.time%13*4)));
    if(flashAge>0)Box(0,0,1600,900,new Color(1,.87f,.63f,flashAge*.76f));
    if(hurtAge>0 || f.player.hp==1 && f.status=="playing"){
      float alpha=hurtAge>0?Mathf.Min(.74f,hurtAge*2.5f):.14f+.055f*Mathf.Cos(f.time*5);
      GUI.color=new Color(1,1,1,alpha);
      GUI.DrawTexture(new Rect(0,0,1600,900),alert);
      GUI.color=Color.white;
    }
  }
}

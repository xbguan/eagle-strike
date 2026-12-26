using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

// One static draw for the service bay, including fixtures, scaffolding and field equipment.
public sealed class FlightBay : MonoBehaviour
{
  const int iron=0x353e43, edge=0x788486, gold=0xe6a73a, black=0x161d21, paint=0xcfd4bb;
  const int red=0xa74028, wood=0x926136, brass=0xb58a59, lamp=0xffdead;
  const float steel=.66f, lit=2f;
  Mesh mesh;
  Material material;

  void Awake()
  {
    var bay=new Builder();
    bay.Apron();
    bay.Wall();
    bay.side=true;
    bay.Wall();
    bay.side=false;
    bay.Workshop();
    mesh=bay.Bake();
    material=new Material(Resources.Load<Shader>("Hangar/ServiceBay"));
    gameObject.AddComponent<MeshFilter>().sharedMesh=mesh;
    var r=gameObject.AddComponent<MeshRenderer>();
    r.sharedMaterial=material;
    r.shadowCastingMode=ShadowCastingMode.Off;
    r.lightProbeUsage=LightProbeUsage.Off;
    r.reflectionProbeUsage=ReflectionProbeUsage.Off;
    r.motionVectorGenerationMode=MotionVectorGenerationMode.ForceNoMotion;
  }

  readonly Mesh[] gear=new Mesh[6];
  Transform carriage;
  MeshFilter wheels;
  MeshFilter load, lift;
  int airframe, serviced=-1, mounted, cannon;
  string equipment;
  float serviceStart;

  MeshFilter Fixture(string label)
  {
    var obj=new GameObject(label);
    obj.transform.SetParent(carriage,false);
    var r=obj.AddComponent<MeshRenderer>();
    r.sharedMaterial=material;
    r.shadowCastingMode=ShadowCastingMode.Off;
    r.lightProbeUsage=LightProbeUsage.Off;
    r.reflectionProbeUsage=ReflectionProbeUsage.Off;
    r.motionVectorGenerationMode=MotionVectorGenerationMode.ForceNoMotion;
    return obj.AddComponent<MeshFilter>();
  }

  public void Park(int id,float yaw)
  {
    if(!carriage){
      var root=new GameObject("Undercarriage");
      carriage=root.transform;
      carriage.SetParent(transform,false);
      wheels=root.AddComponent<MeshFilter>();
      root.AddComponent<MeshRenderer>().sharedMaterial=material;
    }
    if(!gear[id]){
      var b=new Builder();
      b.Chassis(id);
      gear[id]=b.Bake();
    }
    if(wheels.sharedMesh!=gear[id])wheels.sharedMesh=gear[id];
    carriage.localRotation=Quaternion.Euler(0,yaw,0);
    airframe=id;
  }

  void OnEnable() { serviceStart=Time.unscaledTime; }

  // Both jacks and stores rotate with the turntable. Build only on a refit.
  public void Service(int bombs,int gun,string support)
  {
    if(!carriage)return;
    if(!load){
      load=Fixture("Wing stations");
      load.transform.localRotation=Quaternion.Euler(-10.31f,0,0);
      lift=Fixture("Retractable ordnance lift");
    }
    if(serviced!=airframe || mounted!=bombs || cannon!=gun || equipment!=support){
      serviced=airframe;
      mounted=bombs;
      cannon=gun;
      equipment=support;
      if(load.sharedMesh)Destroy(load.sharedMesh);
      if(lift.sharedMesh)Destroy(lift.sharedMesh);
      var stores=new Builder();
      var jack=new Builder();
      stores.Stations(jack,airframe,bombs,gun,support);
      load.sharedMesh=stores.Bake();
      lift.sharedMesh=jack.Bake();
      serviceStart=Time.unscaledTime;
    }
    float elapsed=Time.unscaledTime-serviceStart;
    float drop=4.1f*Mathf.SmoothStep(1,0,elapsed/1.05f);
    load.transform.localPosition=Vector3.up*(16-drop);
    bool active=elapsed<2.3f;
    if(lift.gameObject.activeSelf!=active)lift.gameObject.SetActive(active);
    if(active)lift.transform.localPosition=Vector3.down*(drop+16*Mathf.SmoothStep(0,1,(elapsed-1.25f)/1.05f));
  }

  void OnDestroy()
  {
    foreach(var part in gear)if(part)Destroy(part);
    if(load && load.sharedMesh)Destroy(load.sharedMesh);
    if(lift && lift.sharedMesh)Destroy(lift.sharedMesh);
    if (mesh) Destroy(mesh);
    if (material) Destroy(material);
  }

  sealed class Builder
  {
    readonly List<Vector3> positions=new List<Vector3>();
    readonly List<Vector3> normals=new List<Vector3>();
    readonly List<Vector2> finish=new List<Vector2>();
    readonly List<Color32> colors=new List<Color32>();
    readonly List<int> tris=new List<int>();
    public bool side;
    static Vector3 V(float x,float y,float z) => new Vector3(x,y,z);
    static Vector3 Rad(float a) => V(Mathf.Sin(a),0,Mathf.Cos(a));

    public Mesh Bake()
    {
      var m=new Mesh {name="North light hangar", indexFormat=IndexFormat.UInt32};
      m.SetVertices(positions);
      m.SetNormals(normals);
      m.SetUVs(0,finish);
      m.SetColors(colors);
      m.SetTriangles(tris,0);
      m.UploadMeshData(true);
      return m;
    }

    void Face(Vector3 a,Vector3 b,Vector3 c,Vector3 d,int color,float gloss)
    {
      int k=positions.Count;
      Vector3 normal=Vector3.Cross(b-a,c-a).normalized;
      var tint=new Color32((byte)(color>>16),(byte)(color>>8),(byte)color,255);
      for(int i=0;i<4;i++)
      {
        var p=i==0?a:i==1?b:i==2?c:d;
        positions.Add(side?V(p.z,p.y,-p.x):p);
        normals.Add(side?V(normal.z,normal.y,-normal.x):normal);
        colors.Add(tint);
        finish.Add(new Vector2(gloss,0));
      }
      tris.Add(k); tris.Add(k+1); tris.Add(k+2);
      tris.Add(k); tris.Add(k+2); tris.Add(k+3);
    }

    void Block(Vector3 center,Vector3 a,Vector3 b,Vector3 c,int color,float gloss)
    {
      for (int i=0;i<3;i++)
      {
        Face(center+c-a-b,center+c+a-b,center+c+a+b,center+c-a+b,color,gloss);
        Face(center-c-a+b,center-c+a+b,center-c+a-b,center-c-a-b,color,gloss);
        var first=a; a=b; b=c; c=first;
      }
    }

    void Box(float x,float y,float z,float w,float h,float d,int color,float gloss=.32f)
    {
      Block(V(x,y,z),V(w*.5f,0,0),V(0,h*.5f,0),V(0,0,d*.5f),color,gloss);
    }

    void Bar(Vector3 a,Vector3 b,float width,int color,float gloss=steel)
    {
      Vector3 c=(b-a)*.5f;
      Vector3 x=Vector3.Cross(c,Mathf.Abs(c.normalized.y)>.96f?Vector3.right:Vector3.up).normalized;
      Vector3 y=Vector3.Cross(c,x).normalized;
      Block((a+b)*.5f,x*(width*.5f),y*(width*.5f),c,color,gloss);
    }

    void Drum(float x,float h,float z,float radius,float height,int color,bool top=true)
    {
      var p=V(x,h,z);
      var up=V(0,height,0);
      for (int i=0;i<24;i++)
      {
        var a=Rad(i*Mathf.PI/12)*radius;
        var b=Rad((i+1)*Mathf.PI/12)*radius;
        Face(p+a,p+b,p+b+up,p+a+up,color,steel);
        if (top) Face(p+up,p+a+up,p+b+up,p+up,color,steel);
      }
    }

    void Tube(Vector3 from,Vector3 to,float r,float end,int tint,float gloss=.25f,int segments=10)
    {
      Vector3 axis=(to-from).normalized;
      Vector3 u=Vector3.Cross(axis,Mathf.Abs(axis.y)>.95f?Vector3.right:Vector3.up).normalized;
      Vector3 v=Vector3.Cross(axis,u);
      Vector3 a=u;
      for(int i=1;i<=segments;i++){
        float angle=i*(2*Mathf.PI/segments);
        var b=Mathf.Cos(angle)*u+Mathf.Sin(angle)*v;
        Face(from+r*a,from+r*b,to+end*b,to+end*a,tint,gloss);
        Face(from,from+r*b,from+r*a,from,tint,gloss);
        Face(to,to+end*a,to+end*b,to,tint,gloss);
        a=b;
      }
    }

    void Ordnance(Builder jack,float x,float y,float z)
    {
      const int olive=0x64653c;
      Vector3 p=V(x,y,z);
      void Shell(float a,float b,float r,float end,int tint){
        Tube(p+Vector3.forward*a,p+Vector3.forward*b,r,end,tint,.43f,14);
      }
      Shell(-4.1f,-2.1f,.56f,1.4f,olive);
      Shell(-2.1f,2.4f,1.4f,1.4f,olive);
      Shell(2.4f,2.82f,1.4f,1.32f,gold);
      Shell(2.82f,3.87f,1.32f,.84f,olive);
      Shell(3.87f,4.35f,.84f,.32f,olive);
      Shell(4.35f,4.68f,.28f,.2f,brass);
      Shell(-5.9f,-4.1f,.39f,.56f,iron);
      Box(x,y,z-4.6f,3.25f,.16f,2.65f,olive);
      Box(x,y,z-4.6f,.16f,3.25f,2.65f,olive);
      float h=x==0?5.4f:5.1f;
      Box(x,y+h*.5f,z,1.16f,h,4.3f,iron,steel);
      for(int s=-1;s<=1;s+=2)Box(x,y+1.25f,z+1.38f*s,2.12f,.78f,.42f,edge,steel);
      // Project the saddle onto the tilted bomb axis at the jack crossbar.
      float saddle=16+y/.98385f+2.5f*.182f-1.48f;
      jack.Box(x,(saddle+5.6f)*.5f,2.5f,1.5f,saddle-5.6f,2.1f,edge,steel);
      jack.Box(x,saddle-.16f,2.5f,3.1f,.32f,2.6f,black);
    }

    public void Stations(Builder jack,int id,int bombs,int gun,string support)
    {
      // Keep the inner pair outside the nacelles, the outer pair inboard of
      // the wingtips and alternate odd loads onto the fuselage hardpoint.
      float inner=id>=3?26.3f:id==1?18:22;
      float spacing=id==1?5.4f:5.65f;
      float outer=inner+spacing*(bombs/2-1);
      jack.Box(0,5.18f,2.5f,outer*2+3,.9f,2.9f,gold,steel);
      if(bombs%2==1)Ordnance(jack,0,-8.48f,1.7f);
      for(int s=-1;s<=1;s+=2){
        jack.Drum(s*18,-11,2.5f,1.14f,16,edge);
        jack.Drum(s*18,-11,2.5f,1.65f,13.6f,iron);
        for(int i=0;i<bombs/2;i++){
          float x=inner+i*spacing;
          float rise=id==2?(x-22)*.27f:id==1?(x-18)*.13f:(x-inner)*.1f;
          Ordnance(jack,s*x,-4.7f+rise,4.3f);
        }
        float pod=s*(id==1?31:id==2?42.3f:41.5f);
        float h=id==2?3:id==1?-.35f:-.43f;
        Box(pod,h+.86f,3,1.27f,2.22f,4.3f,iron,steel);
        Tube(V(pod,h,1),V(pod,h,7.6f),.95f,.73f,iron,steel);
        Tube(V(pod,h,7.6f),V(pod,h,9+gun*.21f),.42f,.42f,black,steel);
        for(int j=0;j<gun-8;j++)
          Tube(V(pod,h,7.8f+j*.34f),V(pod,h,7.95f+j*.34f),.52f,.52f,edge,steel);
        if(support=="flame" || support=="laser"){
          int tint=support=="flame"?brass:edge;
          Tube(V(pod,h-1.33f,.9f),V(pod,h-1.33f,7),.81f,.93f,tint,steel);
          Tube(V(pod,h-1.33f,7),V(pod,h-1.33f,8),.98f,.41f,iron,steel);
          Tube(V(pod,h-1.33f,8),V(pod,h-1.33f,8.15f),.41f,.39f,support=="flame"?gold:0x75cced,1.18f);
        }
      }
      if(support=="tail" || id==4){
        Drum(0,2.4f,-15,2.23f,3.95f,iron);
        for(int s=-1;s<=1;s+=2)Tube(V(s*.76f,5,-15),V(s*.76f,6.93f,-22),.45f,.31f,black,steel);
      }
      if(support=="wing" || id==5){
        Tube(V(0,3,-12),V(0,11,-13),.44f,.17f,iron,steel);
        Bar(V(0,11,-13),V(0,10,-30),.095f,black);
      }
    }

    void Ring(float r,float width,float y,int color,int skips=0)
    {
      for (int i=0;i<192;i++)
      {
        if (skips>0 && (i/skips)%2>0) continue;
        var p=V(0,y,0);
        var a=Rad(i*Mathf.PI/96);
        var b=Rad((i+1)*Mathf.PI/96);
        Face(p+a*r,p+a*(r+width),p+b*(r+width),p+b*r,color,.45f);
      }
    }

    public void Apron()
    {
      Face(V(-200,0,200),V(200,0,200),V(200,0,-200),V(-200,0,-200),0x69777c,-1);
      for(int s=-1;s<=1;s+=2)
      {
        Box(63*s,.028f,0,.76f,.03f,196,gold);
        Box(64*s,.032f,0,.19f,.03f,196,paint);
        Box(0,.026f,61*s,126,.03f,.58f,gold);
        Box(69*s,.023f,0,2.8f,.02f,194,black);
        for(int k=-90;k<=90;k++)
          Box(69*s,.05f,k,2.7f,.055f,.32f,iron,steel);
        for(int i=0;i<18;i++)
          Box(1.65f*s,.04f,(17+i*4)*s,.52f,.03f,2.5f,paint);
      }
      Ring(52,.72f,.055f,paint);
      Ring(53.5f,1.4f,.058f,gold,3);
      Ring(48,.22f,.054f,paint);
    }

    void Wheel(float x,float z,float r,float h)
    {
      var hub=V(x,r+.09f,z);
      for(int j=0;j<4;j++){
        float radius=r*(j==0?1:j==1?.67f:j==2?.45f:.2f);
        var w=Vector3.right*r*(.32f+.037f*j);
        int tint=j==0?black:j==1?iron:j==2?edge:black;
        for(int i=0;i<24;i++){
          float a=i*Mathf.PI/12,b=a+Mathf.PI/12;
          var u=V(0,Mathf.Cos(a),Mathf.Sin(a))*radius;
          var v=V(0,Mathf.Cos(b),Mathf.Sin(b))*radius;
          Face(hub+u-w,hub+v-w,hub+v+w,hub+u+w,tint,j==0?.12f:steel);
          Face(hub+w,hub+u+w,hub+v+w,hub+w,tint,steel);
          Face(hub-w,hub+v-w,hub+u-w,hub-w,tint,steel);
        }
      }
      float arm=x+Mathf.Sign(x)*r*.43f;
      Drum(arm,r,z,.51f,h-r,edge);
      Drum(arm,r,z,.69f,3.6f,iron);
      Drum(arm,h-3,z,.81f,3.6f,black);
      if(r>2){
        Bar(V(arm,r+1,z),V(arm,h,z-5),.7f,edge);
        for(int side=-1;side<=1;side+=2){
          Box(x,.89f,z+side*r,1.36f*r,1.65f,1.75f,gold);
          Box(x,1.74f,z+side*r,.31f*r,.09f,1.8f,black);
        }
      }
    }

    public void Chassis(int id)
    {
      for(int side=-1;side<=1;side+=2){
        Wheel(side*(id>=4?17:12),9,id==1?3.4f:3.92f,18);
        if(id==5)Wheel(17*side,-29,1.73f,11);
      }
      if(id!=5)Wheel(0,-29,1.73f,11);
    }

    public void Wall()
    {
      Box(0,44,-99,264,90,2,0x354047);
      Box(0,9,-97.5f,264,18,.8f,0x536064);
      Box(0,16.6f,-97,264,.85f,1,gold);
      Box(0,2,-97,264,4,1,iron);
      for(int x=-120;x<=120;x+=24)
      {
        Box(x,40,-94,2,80,6,iron,steel);
        Box(x,40,-90.8f,3.6f,80,.58f,edge,steel);
        Box(x,4,-93,5,8,8,0x323c45);
        Box(x,8,-93,5.4f,.62f,8.2f,black);
        for(int j=0;j<5;j++)Box(x,1+j*1.4f,-88.78f,5,.72f,.3f,gold);
        if(x>=120)continue;
        Box(x+12,41,-97,21.5f,42,1,black);
        for(int y=0;y<6;y++)
          for(int k=0;k<4;k++)
            Box(x+4.95f+k*4.72f,23.8f+y*6.7f,-96.35f,4.44f,6.34f,.16f,
              (k+y+x+120)%7==0?0x97b1b9:0xc7e3ee,1.38f+y*.14f);
        for(int j=0;j<4;j++) Box(x+3+j*5.5f,40,-96, .18f,41,.7f,iron);
        Bar(V(x,34,-93),V(x+24,61,-93),.66f,iron);
        Bar(V(x,61,-92.8f),V(x+24,34,-92.8f),.66f,iron);
        Bar(V(x,15,-91),V(x,24,-80),.88f,black);
        Box(x+12,26,-84,17,1.2f,3,black);
        Box(x+12,25.5f,-82.6f,15,.6f,.35f,lamp,lit);
        for(int i=0;i<2;i++)Box(x+5+i*14,30,-84,.18f,9,.18f,black);
        Box(x+12,11,-95.4f,16,11,.7f,iron);
        for(int i=0;i<8;i++)Box(x+12,7+i,-95,14,.36f,.75f,edge);
      }
      for(int i=0;i<3;i++)Box(0,17.8f+i*.9f,-92.5f,248,.45f,.5f,i==1?red:iron,steel);
      Box(0,33.6f,-91,258,2,5,iron,steel);
      Box(0,34.6f,-90,258,.6f,6,edge,steel);
    }

    void Crate(float x,float y,float z)
    {
      Box(x,y+3,z,9.8f,6,7,wood);
      for(int i=-1;i<=1;i+=2)
      {
        Box(x+4*i,y+3.2f,z,1,6.4f,7.8f,brass);
        Box(x+3*i,y+3.2f,z,.32f,6.6f,7.9f,iron);
      }
      Bar(V(x-3.5f,y+.65f,z+3.66f),V(x+3.5f,y+5.5f,z+3.66f),.6f,brass);
      Box(x,y+4,z+3.52f,2.35f,1.23f,.22f,paint);
    }

    void Trolley(float x,float z)
    {
      Box(x,1.8f,z,13,1,7,iron,steel);
      Box(x,5.1f,z,12,6.2f,6.5f,red,steel);
      Box(x,8.4f,z,13,.55f,7,edge,steel);
      for(int i=0;i<5;i++)
      {
        Box(x,2.88f+i*1.11f,z+3.28f,11,.94f,.12f,0x8c3022);
        Box(x,3.24f+i*1.11f,z+3.4f,8,.17f,.22f,edge,steel);
      }
      for(int s=-1;s<=1;s+=2)
      {
        Box(x+s*5,.75f,z,1.3f,1.5f,5.8f,black);
        Bar(V(x+s*5,8.8f,z-1),V(x+s*3,8.8f,z+2),.31f,paint);
      }
      Box(x,9.8f,z,3,2.4f,3.1f,0x304757);
    }

    // Crew are 14 units tall against a 94-unit wingspan, facing the bench.
    // Taper the joints, bend the knees and bring both gloves onto the tools.
    void Mechanic(float x,float z,int uniform,float lean)
    {
      const int boots=0x292422, leather=0x614834, cloth=0x857354;
      var belt=V(x,7.35f,z);
      var shoulders=V(x,11.38f-lean*.44f,z-lean);
      for(int s=-1;s<=1;s+=2){
        var ankle=V(x+1.04f*s,.88f,z+.73f*s);
        var knee=V(x+.94f*s,3.92f,z+.35f*s-.65f);
        Tube(ankle,knee,.69f,.82f,uniform);
        Tube(knee,belt+s*.62f*Vector3.right,.8f,.99f,uniform);
        Tube(ankle-.76f*Vector3.up,ankle+.75f*Vector3.up,.8f,.68f,boots);
        Tube(ankle-.32f*Vector3.up,ankle-V(0,.32f,1.53f),.68f,.55f,boots);
        var elbow=V(x+2.24f*s,9.28f+s*.39f,z-lean-.63f);
        var hand=V(x+1.13f*s,9.03f,z-3.9f-s*.36f);
        Tube(shoulders+Vector3.right*(1.34f*s),elbow,.82f,.58f,uniform);
        Tube(elbow,hand,.59f,.39f,uniform);
        Tube(hand,hand-Vector3.forward*.81f,.49f,.39f,leather);
      }
      Tube(belt-Vector3.up*.46f,shoulders,1.38f,1.75f,uniform);
      Tube(belt,belt+Vector3.up*.49f,1.51f,1.58f,leather);
      Tube(shoulders,shoulders+V(0,.56f,-.25f),1.7f,.91f,uniform);
      var neck=shoulders+V(0,.46f,-.24f);
      Tube(neck,neck+V(0,1.49f,-.52f),.73f,.88f,cloth);
      var band=neck+V(0,1.29f,-.5f);
      Tube(band,band+Vector3.up*.58f,1.11f,.86f,uniform);
      Tube(band+Vector3.up*.58f,band+Vector3.up*.8f,.86f,.38f,uniform);
      Box(band.x,band.y,band.z-.92f,1.73f,.18f,1.32f,uniform);
      for(int s=-1;s<=1;s+=2)
        Tube(band+V(.86f*s,-.22f,0),band+V(1.12f*s,-.22f,0),.47f,.47f,black);
    }

    public void Workshop()
    {
      for(int i=0;i<5;i++)
      {
        Crate(-76,i/3*6.45f,-42+i%3*8.4f);
        Crate(-38+i*11,0,-78);
      }
      Trolley(-55,-21);
      Trolley(38,-59);
      Mechanic(-52,-15.28f,0x505b4b,1.18f);
      Mechanic(34.4f,-53.33f,0x444f55,1.62f);
      for(int i=0;i<7;i++)
      {
        float x=-73+i%3*6.8f,z=21+i/3*7;
        Drum(x,.06f,z,3,8,i%2==0?red:iron);
        for(int j=0;j<3;j++)Drum(x,.48f+j*3.5f,z,3.14f,.42f,j==1?gold:black,false);
      }
      for(int i=0;i<10;i++)
        Box(59,i*1.25f+1,-51-i*1.8f,10,.65f,2,edge,steel);
      for(int i=-1;i<=1;i+=2)
      {
        float x=59+i*4.5f;
        Bar(V(x,0,-50),V(x,11.9f,-68),.7f,iron);
        Bar(V(x,6,-50),V(x,18,-68),.45f,gold);
        for(int j=0;j<4;j++)Box(x,3.5f+j*4,-50-j*6,.48f,6,.48f,gold);
        Box(x,6,-77,1.2f,12,1.2f,iron);
      }
      Box(59,12.22f,-72,11,1,12,iron);
    }
  }
}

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
  }

  void OnDestroy()
  {
    foreach(var part in gear)if(part)Destroy(part);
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

    public void Workshop()
    {
      for(int i=0;i<5;i++)
      {
        Crate(-76,i/3*6.45f,-42+i%3*8.4f);
        Crate(-38+i*11,0,-78);
      }
      Trolley(-55,-21);
      Trolley(38,-59);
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

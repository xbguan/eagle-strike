using UnityEngine;
using UnityEngine.Rendering;

// One bounded dynamic batch. Fragments use map coordinates, not the moving camera.
public sealed partial class FlightWorld
{
  [System.NonSerialized] public FlightEffects effects;
  struct Fragment {
    public Vector3 origin, velocity, extent;
    public float birth, delay, yaw, spin, floor, groundTime, settle;
    public Color32 tint;
    public bool fresh;
  }
  const int Capacity=144;
  readonly Fragment[] pieces=new Fragment[Capacity];
  readonly Vector3[] broken=new Vector3[24*Capacity], facets=new Vector3[24*Capacity];
  readonly Color32[] tints=new Color32[24*Capacity];
  readonly int[] indices=new int[36*Capacity];
  Section fragments;
  int activePieces,cursor,lastSize;
  float previousDistance;
  uint random=95147;
  float Noise(){
    random=unchecked(1664525*random+1013904223);
    return (random>>8)*(1f/16777216);
  }
  void CreateFragments(){
    var mesh=new Mesh{name="Shattered masonry and timber"};
    mesh.MarkDynamic();
    mesh.SetVertexBufferParams(broken.Length,
      new VertexAttributeDescriptor(VertexAttribute.Position,VertexAttributeFormat.Float32,3,0),
      new VertexAttributeDescriptor(VertexAttribute.Normal,VertexAttributeFormat.Float32,3,1),
      new VertexAttributeDescriptor(VertexAttribute.Color,VertexAttributeFormat.UNorm8,4,2));
    mesh.bounds=new Bounds(Vector3.zero,new Vector3(2200,750,1800));
    fragments=Make(mesh.name,mesh);
    for(int i=0,k=0;i<broken.Length;i+=4){
      indices[k++]=i;indices[k++]=i+1;indices[k++]=i+2;
      indices[k++]=i;indices[k++]=i+2;indices[k++]=i+3;
    }
  }
  void ClearFragments(){
    activePieces=cursor=0;
    previousDistance=0;
    fragments.renderer.enabled=false;
  }
  void Scatter(Vector3 point,int type,float radius,float h,float angle,int count,float delay){
    bool tree=type==8,wood=type==2||tree,steel=type==3||type==5||type==6;
    for(int j=0;j<count;j++){
      float direction=angle+(tree?(Noise()-.5f)*1.6f:j*2.4f+Noise());
      var radial=new Vector3(Mathf.Cos(direction),0,Mathf.Sin(direction));
      float width=(wood?.55f:1.35f)+Noise()*(tree?.39f:1.48f);
      float length=tree?(j==0?radius*.68f:2+Noise()*3):width*(steel?3.2f:wood?5.8f:1.42f);
      float baseY=type==6?-.85f:point.y+width*.73f;
      float rise=Mathf.Max(.5f,point.y+h*(.3f+.58f*Noise())-baseY);
      float lift=(tree?57:91)*(1+Noise());
      int tint=wood?(j==0?0x47301a:0x644123):steel?(j%2==0?0x61554d:0x888888):
               j%3==0?0x88452d:j%3==1?0x56514a:0x957c64;
      pieces[cursor]=new Fragment {
        origin=point+radial*(radius*Noise())+Vector3.up*(baseY+rise-point.y),
        velocity=radial*((tree?20:41)*(1+Noise()))+Vector3.up*lift,
        extent=new Vector3(Mathf.Max(width,length),width*.65f,width),
        tint=new Color32((byte)(tint>>16),(byte)(tint>>8),(byte)tint,2),
        groundTime=(lift+Mathf.Sqrt(lift*lift+2*680*rise))/680,
        yaw=direction,spin=5+Noise()*10,floor=baseY,delay=delay,fresh=true
      };
      SeatPiece(ref pieces[cursor]);
      cursor=(cursor+1)%Capacity;
      activePieces=Mathf.Min(Capacity,activePieces+1);
    }
  }
  void SeatPiece(ref Fragment f){
    if(f.floor<0)return;
    float bounce=Mathf.Min(.22f,(680*f.groundTime-f.velocity.y)*.00055f);
    var p=f.origin+f.velocity*(f.groundTime+.42f*bounce);
    f.settle=MapOffset(p.x,p.z);
  }
  void Face(ref int k,Vector3 a,Vector3 b,Vector3 c,Vector3 d,Color32 tint){
    var n=Vector3.Cross(b-a,c-a).normalized;
    broken[k]=a;broken[k+1]=b;broken[k+2]=c;broken[k+3]=d;
    for(int i=0;i<4;i++){facets[k]=n;tints[k++]=tint;}
  }
  void DrawFragments(float distance,float time){
    if(Mathf.Abs(distance-previousDistance)>Loop*.5f)ClearFragments();
    previousDistance=distance;
    if(activePieces==0)return;
    int k=0;
    for(int i=activePieces-1;i>=0;i--){
      ref var f=ref pieces[i];
      if(f.fresh){f.birth=time+f.delay;f.fresh=false;}
      float t=time-f.birth;
      if(t<0)continue;
      if(t>9||distance-f.origin.z*Depth>700){
        pieces[i]=pieces[--activePieces];
        cursor=activePieces;
        continue;
      }
      // First free flight, then one short inelastic bounce. Rest in the same map location.
      float bounce=Mathf.Min(.22f,(680*f.groundTime-f.velocity.y)*.00055f);
      float u=Mathf.Clamp(t-f.groundTime,0,bounce);
      float air=Mathf.Min(f.groundTime,t);
      Vector3 p=f.origin+f.velocity*(air+.42f*u);
      p.z-=distance/Depth;
      p.y=t<f.groundTime?f.origin.y+(f.velocity.y-340*t)*t:f.floor+340*u*(bounce-u);
      p.y+=f.settle*Mathf.SmoothStep(0,1,air/f.groundTime);
      float spin=f.spin*(air+.5f*u);
      float tilt=spin*Mathf.Clamp01((f.groundTime+bounce-t)*4);
      var rot=Quaternion.Euler(0,(f.yaw+spin*.43f)*Mathf.Rad2Deg,tilt*Mathf.Rad2Deg);
      Vector3 x=rot*Vector3.right*f.extent.x,y=rot*Vector3.up*f.extent.y,z=rot*Vector3.forward*f.extent.z;
      var a=p-x-y-z;var b=p+x-y-z;var c=p+x-y+z;var d=p-x-y+z;
      var e=p-x+y-z;var g=p+x*.7f+y-z*.75f;var h=p+x+y+z;var l=p-x+y+z;
      Face(ref k,a,b,c,d,f.tint);Face(ref k,e,l,h,g,f.tint);
      Face(ref k,a,e,g,b,f.tint);Face(ref k,c,h,l,d,f.tint);
      Face(ref k,b,g,h,c,f.tint);Face(ref k,d,l,e,a,f.tint);
    }
    fragments.renderer.enabled=k>0;
    if(k==0)return;
    var m=fragments.mesh;
    const MeshUpdateFlags flags=MeshUpdateFlags.DontRecalculateBounds;
    m.SetVertexBufferData(broken,0,0,k,0,flags);
    m.SetVertexBufferData(facets,0,0,k,1,flags);
    m.SetVertexBufferData(tints,0,0,k,2,flags);
    if(k!=lastSize)m.SetTriangles(indices,0,k/4*6,0,false);
    lastSize=k;
  }
}

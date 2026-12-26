using UnityEngine;
using UnityEngine.Rendering;
using System.Collections.Generic;

// The imported road and field mesh uses 16 or 32 unit cells. Only cells
// disturbed by an impact are replaced, retaining the original triangle diagonal.
public sealed partial class FlightWorld
{
  public float CraterDepth {get;private set;}
  public float CraterLip {get;private set;}
  public int CraterVertices {get;private set;}

  sealed class Relief
  {
    public Mesh mesh;
    public MeshRenderer renderer;
    public ushort[] baseIndices,indices;
    public int[] starts;
    public ushort[] cells;
    public int step,width,height;
    public int firstIndex=int.MaxValue,endIndex;
    public bool dirty;
    public float origin;
    public Vector3 lastImpact;
    public readonly List<Vector3> positions=new List<Vector3>(6144);
    public readonly List<Vector3> normals=new List<Vector3>(6144);
    public readonly List<Color32> colors=new List<Color32>(6144);
    public readonly List<int> faces=new List<int>(30720);
  }

  void InitRelief(Section s,ushort[] ids)
  {
    int count=0;
    while(count+5<ids.Length && s.colors[ids[count]].a==0) count+=6;
    if(count==0)return;
    var mesh=new Mesh{name="Excavated ground", indexFormat=IndexFormat.UInt32};
    mesh.MarkDynamic();
    var patch=Make(mesh.name,mesh);
    patch.renderer.sharedMaterial=fields;
    patch.root.SetParent(s.root,false);
    patch.renderer.enabled=false;
    int step=Mathf.RoundToInt(s.vertices[ids[1]].x-s.vertices[ids[0]].x);
    int width=1920/step, height=1024/step;
    float origin=Mathf.Floor((s.vertices[ids[0]].z*Depth+640.5f)/1024)*1024-640;
    var r=s.relief=new Relief{baseIndices=ids,indices=(ushort[])ids.Clone(),starts=new int[count/6],
      cells=new ushort[width*height],step=step,width=width,height=height,origin=origin,
      mesh=mesh,renderer=patch.renderer};
    // Open water may omit whole cells. Zero means there is no terrain here.
    for(int k=0;k<count;k+=6){
      var a=s.vertices[ids[k]];
      int row=Mathf.RoundToInt((a.z*Depth-origin)/step), col=Mathf.RoundToInt((a.x+960)/step);
      r.cells[row*width+col]=(ushort)(k/6+1);
    }
  }
  void ReleaseRelief(Section s)
  {
    if(s.relief==null)return;
    s.relief.renderer.enabled=false;
    Destroy(s.relief.mesh);
  }
  static void ResetRelief(Section s)
  {
    var r=s.relief;
    if(r==null||r.positions.Count==0)return;
    System.Array.Copy(r.baseIndices,r.indices,r.indices.Length);
    System.Array.Clear(r.starts,0,r.starts.Length);
    s.mesh.SetIndexBufferData(r.indices,0,0,r.starts.Length*6,MeshUpdateFlags.DontValidateIndices);
    r.mesh.Clear();
    r.dirty=false;
    r.firstIndex=int.MaxValue;
    r.endIndex=0;
    r.lastImpact=Vector3.zero;
    r.renderer.enabled=false;
    r.positions.Clear();
    r.colors.Clear();
    r.normals.Clear();
    r.faces.Clear();
  }

  // Several impacts can land on the same patch in one simulation step.
  // Keep the CPU surface current for ruins and trees, but send the final
  // mesh and the corresponding holes together at the next draw.
  static void UploadRelief(Section s)
  {
    var r=s.relief;
    if(r==null || !r.dirty)return;
    r.mesh.SetVertices(r.positions);
    r.mesh.SetNormals(r.normals);
    r.mesh.SetColors(r.colors);
    if(r.endIndex>r.firstIndex){
      s.mesh.SetIndexBufferData(r.indices,r.firstIndex,r.firstIndex,r.endIndex-r.firstIndex,
        MeshUpdateFlags.DontValidateIndices);
      r.mesh.SetTriangles(r.faces,0,false);
      r.firstIndex=int.MaxValue;
      r.endIndex=0;
    }
    r.mesh.bounds=s.routeBounds;
    r.dirty=false;
  }

  static float TriangleHeight(float a,float b,float c,float d,float u,float v)
  {
    return a*(1-Mathf.Max(u,v))+c*Mathf.Min(u,v)+(u>=v?b:d)*Mathf.Abs(u-v);
  }

  // Read the same split as the visible triangles, including at the loop join.
  float CraterOffset(Section s,float x,float z)
  {
    float north=z*Depth;
    var r=s.relief;
    if(r==null || north<r.origin || north>=r.origin+1024){
      north-=Mathf.Floor((north+640)/Loop)*Loop;
      s=sections[Mathf.Clamp(Mathf.FloorToInt((north+640)/1024),0,sections.Length-1)];
      r=s.relief;
    }
    if(r==null||r.positions.Count==0||x< -960||x>=960)return 0;
    float gx=(x+960)/r.step,gz=(north-r.origin)/r.step;
    int ix=Mathf.Min(r.width-1,(int)gx),iz=Mathf.Clamp((int)gz,0,r.height-1);
    int cell=r.cells[iz*r.width+ix]-1;
    if(cell<0)return 0;
    int first=r.starts[cell]-1;
    if(first<0)return 0;
    var ids=r.baseIndices;
    int k=cell*6;
    float u=gx-ix,v=gz-iz;
    float original=TriangleHeight(s.original[ids[k]].y,s.original[ids[k+1]].y,
      s.original[ids[k+2]].y,s.original[ids[k+5]].y,u,v);
    int divisions=r.step/4,pitch=divisions+1;
    u*=divisions;v*=divisions;
    int col=Mathf.Min((int)u,divisions-1),row=Mathf.Min((int)v,divisions-1);
    int start=first+row*pitch+col;
    return TriangleHeight(r.positions[start].y,r.positions[start+1].y,r.positions[start+pitch+1].y,
      r.positions[start+pitch].y,u-col,v-row)-original;
  }

  // Retessellate using the original winding and split. A shared edge has
  // exactly the same samples in either adjacent cell, including section joins.
  static int SplitCell(Section s,int cell,int divisions)
  {
    var r=s.relief;
    int offset=cell*6;
    int ia=r.baseIndices[offset],ib=r.baseIndices[offset+1],ic=r.baseIndices[offset+2],id=r.baseIndices[offset+5];
    var a=s.original[ia];
    var c=s.original[ic];
    int first=r.positions.Count;
    int pitch=divisions+1;
    for(int row=0;row<=divisions;row++){
      float v=(float)row/divisions;
      for(int col=0;col<=divisions;col++){
        float u=(float)col/divisions;
        int corner=u>=v?ib:id;
        float x=1-Mathf.Max(u,v), y=Mathf.Min(u,v), z=1-x-y;
        var p=a*x+c*y+s.original[corner]*z;
        r.positions.Add(p);
        r.normals.Add(s.shading[ia]*x+s.shading[ic]*y+s.shading[corner]*z);
        r.colors.Add(Color32.Lerp(Color32.Lerp(s.pigment[ia],s.pigment[ib],u),
                                 Color32.Lerp(s.pigment[id],s.pigment[ic],u),v));
        if(row==0||col==0)continue;
        int n=first+row*pitch+col;
        r.faces.Add(n-pitch-1);r.faces.Add(n-pitch);r.faces.Add(n);
        r.faces.Add(n-pitch-1);r.faces.Add(n);r.faces.Add(n-1);
      }
    }
    for(int j=0;j<6;j++)r.indices[offset+j]=0;
    r.starts[cell]=first+1;
    return first;
  }

  // A charred bowl, torn rim and a band of ejecta. Angular irregularities
  // are locked to world space. Repeated hits cannot stack pits below bedrock.
  public void Excavate(Cue e,float distance)
  {
    bool bomb=e.type=="blast", crash=e.type=="crash";
    if(!e.ground || !(bomb||crash||e.type=="explode"&&e.bossType=="mech"))return;
    float scale=Mathf.Clamp(e.size*1.16f,23,158);
    float radius=bomb?106:crash?scale*1.35f:Mathf.Min(106,scale);
    float reach=radius*1.05f;
    bool reshape=false;
    for(int j=0;j<sections.Length;j++){
      var s=sections[j];
      var r=s.relief;
      if(r==null || !s.renderer.enabled)continue;
      float d=distance-Loop*Mathf.Round((distance-j*1024+128)/Loop);
      float north=d+400-e.y-12;
      if(Mathf.Abs(north-j*1024+128)>512+reach+65)continue;
      var impact=new Vector3(e.x,north,radius);
      if(r.lastImpact==impact)continue;
      r.lastImpact=impact;
      int before=CraterVertices;
      bool touched=false;
      int lo=r.indices.Length,hi=0;
      var ids=r.baseIndices;
      int divisions=r.step/4;
      int left=Mathf.Max(0,Mathf.FloorToInt((e.x-reach+960)/r.step));
      int right=Mathf.Min(r.width-1,Mathf.FloorToInt((e.x+reach+960)/r.step));
      int back=Mathf.Max(0,Mathf.FloorToInt((north-reach-80-r.origin)/r.step));
      int front=Mathf.Min(r.height-1,Mathf.FloorToInt((north+reach+12-r.origin)/r.step));
      for(int cy=back;cy<=front;cy++)for(int cx=left;cx<=right;cx++){
        int cell=r.cells[cy*r.width+cx]-1;
        if(cell<0)continue;
        int k=cell*6;
        var a=s.original[ids[k]];
        var c=s.original[ids[k+2]];
        if(a.x>e.x+reach||c.x<e.x-reach||a.z*Depth>north+reach+12||c.z*Depth<north-reach-80)continue;
        var b=s.original[ids[k+1]];
        var f=s.original[ids[k+5]];
        float low=Mathf.Min(Mathf.Min(a.y,b.y),Mathf.Min(c.y,f.y));
        float high=Mathf.Max(Mathf.Max(a.y,b.y),Mathf.Max(c.y,f.y));
        if(high<=0||a.z*Depth+.5f*low>north+12+reach||c.z*Depth+.5f*high<north+12-reach)continue;
        if(!touched){
          s.struck=distance;
          damaged=s.changed=touched=true;
        }
        int first=r.starts[cell]-1;
        if(first<0){
          first=SplitCell(s,cell,divisions);
          lo=Mathf.Min(lo,k);
          hi=Mathf.Max(hi,k+6);
        }
        for(int row=0;row<=divisions;row++){
          float v=(float)row/divisions;
          for(int col=0;col<=divisions;col++){
            int key=first+row*(divisions+1)+col;
            var p=r.positions[key];
            float u=(float)col/divisions;
            float h=TriangleHeight(a.y,b.y,c.y,f.y,u,v);
            if(h<=0)continue;
            // Reconstruct the unquantized route ordinate on either side of a seam.
            float route=r.origin+cy*r.step+row*4;
            float terrainZ=(route+(distance-d))/Depth;
            float dx=p.x-e.x,dz=(route+.5f*h-north-12)/Depth;
            float radial=Mathf.Sqrt(dx*dx+dz*dz);
            if(radial>=reach)continue;
            float t=radial/radius;
            float coarse=Mathf.PerlinNoise(.038f*p.x+81,.038f*terrainZ+349);
            float grain=Mathf.PerlinNoise(.18f*p.x+54,.18f*terrainZ+81);
            float band=t*(1.19f-.28f*coarse-.10f*grain);
            float wall=Mathf.SmoothStep(0,1,(band-.14f)*2.36f);
            float raised=Mathf.Clamp01(1-Mathf.Abs(band-.60f)*5.6f);
            float rim=raised*raised*(.54f+.6f*grain+.31f*coarse);
            float mask=Mathf.Clamp01((1.01f-t)*3.3f);
            float depth=Mathf.Min(.198f*radius,.88f*h);
            float shift=mask*(rim*radius*.083f-(1-wall)*depth*(.9f+.1f*grain)+(grain-.5f)*radius*.032f);
            float old=p.y-h;
            if(Mathf.Abs(shift-old)<.0001f || (old<0?shift>=old:shift>=0 && old>=shift))continue;
            p.y=h+shift;
            r.positions[key]=p;
            CraterDepth=Mathf.Max(CraterDepth,-shift);
            CraterLip=Mathf.Max(CraterLip,shift);
            CraterVertices++;
            float slope=mask*(((band>.14f&&band<.565f)?Mathf.Sqrt(wall*(1-wall))*1.74f:0)
              +raised*(band<.60f?.73f:-.83f));
            var n=(s.shading[ids[k]]+new Vector3(-dx,0,-dz)*(slope/Mathf.Max(radial,1))).normalized;
            r.normals[key]=n;
            r.colors[key]=new Color32((byte)(255*(1-wall)),(byte)(Mathf.Clamp01(rim)*255),(byte)(mask*255),254);
          }
        }
      }
      if(!touched || (hi<=lo && CraterVertices==before))continue;
      r.dirty=true;
      r.firstIndex=Mathf.Min(r.firstIndex,lo);
      r.endIndex=Mathf.Max(r.endIndex,hi);
      reshape=true;
    }
    if(reshape)SeatRuins(e.x,distance+400-e.y,reach,distance);
  }
}

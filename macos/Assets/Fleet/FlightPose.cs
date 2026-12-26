using System.Collections.Generic;
using UnityEngine;

// Look up movable parts once, including name-duplicated propellers on multi-engine aircraft.
public sealed class FlightPose : MonoBehaviour
{
  internal readonly List<Transform> props = new List<Transform>();
  internal readonly List<MeshRenderer> surfaces = new List<MeshRenderer>();
  internal float roll,pitch,yaw;
  internal Transform turret, cradle;
  Transform gunners;
  bool vacant;
  internal bool HasCrew => gunners!=null && !vacant;
  Transform bootL,bootR;
  float gait;
  GameObject roofCover, loadedRocket;
  // Only sprayers own variants. Pooled units retain their mesh filters,
  // materials, gun joints and draw count across changes of scenery.
  sealed class Facade {
    public MeshFilter shell,lid;
    public Mesh mill,industrialRoof,stone,slate;
    public bool chapel;
  }
  Facade facade;
  internal void RegisterChapel(string part,MeshFilter filter,Mesh industrial,Mesh chapel)
  {
    if(facade==null)facade=new Facade();
    if(part=="body"){
      facade.shell=filter;
      facade.mill=industrial;
      facade.stone=chapel;
    }else{
      facade.lid=filter;
      facade.industrialRoof=industrial;
      facade.slate=chapel;
    }
  }
  float cover, crewTime;
  Vector3 turretRest;
  float kickAt=-1;
  int owner;
  internal Transform rotor, rack, scanner, fanL, fanR, stepL, stepR, hull;
  internal GameObject missile, left, right, guard, plate;
  internal MeshRenderer trace;
  internal Transform payload, brakes, reflector, netL, netR;
  internal MeshRenderer signal;
  Vector3 payloadRest,netRest;
  internal bool hit;
  internal float tone;
  internal Vector2 impact;
  MeshRenderer port, starboard;
  Vector3 portRest, starboardRest;
  bool deckGuns;

  public bool HasBatteries => port && starboard;

  // Knees flex during swing. Counter-rotate the hips so the weapon recoil
  // never slides the planted foot, even when aiming across the road.
  internal void March(Actor unit,float time,Cue[] cues)
  {
    if(owner!=unit.id || time<crewTime){
      owner=unit.id;
      crewTime=time;
      gait=(unit.id%13)*.78f;
      kickAt=-1;
    }
    gait+=(time-crewTime)*Mathf.Min(20,unit.driveSpeed*.29f);
    crewTime=time;
    if(cues!=null)foreach(var cue in cues){
      if(cue.source==owner && cue.type=="salvo")kickAt=time;
    }
    float kick=kickAt<0?0:Mathf.Sin(Mathf.PI*Mathf.Clamp01((time-kickAt)/.16f));
    float run=Mathf.Clamp01(unit.driveSpeed/24);
    float swing=Mathf.Sin(gait)*run,lift=Mathf.Cos(gait)*run;
    float crouch=unit.suppressed?1:0;
    float rise=10-1.37f*swing*swing-2.6f*crouch;
    float brace=Mathf.Clamp01(unit.charge);
    hull.localPosition=new Vector3(0,rise,kick*1.1f);
    hull.localRotation=Quaternion.Euler(6*run+6*kick-23*crouch,8*swing,3*swing);
    float bend=8*(1-brace)+69*crouch;
    void Step(Transform hip,Transform boot,float side){
      float knee=bend+54*Mathf.Max(0,lift*side);
      hip.localRotation=Quaternion.Inverse(hull.localRotation)*
        Quaternion.AngleAxis(side*(29*swing+9*(1-run))+knee*.5f,Vector3.right);
      boot.localRotation=Quaternion.AngleAxis(-knee,Vector3.right);
    }
    Step(stepL,bootL,1);
    Step(stepR,bootR,-1);
  }

  // Pooled joints are evaluated from the current order and the baked rest
  // pose. A recovery, skipped frame or a fresh spawn cannot inherit a drop.
  internal void Deploy(Actor unit,float time)
  {
    float charge = Mathf.Clamp01(unit.charge);
    if(payload){
      if(payload.gameObject.activeSelf==unit.fired)payload.gameObject.SetActive(!unit.fired);
      payload.localPosition=payloadRest+Vector3.down*(charge*(brakes?4:7));
      if(brakes)brakes.localRotation=Quaternion.AngleAxis(64*charge,Vector3.right);
    }
    if(reflector){
      float tilt=unit.fired?16:charge>0?32+17*charge:29+7*Mathf.Sin(time*1.6f);
      reflector.localRotation=Quaternion.AngleAxis(tilt,Vector3.right);
    }else if(signal){
      float t=Mathf.Clamp01(unit.deploy);
      float swell=Mathf.Sin(time*3.1f+unit.id);
      hull.localPosition=Vector3.up*(Mathf.SmoothStep(-12,0,t)+swell*.91f);
      hull.localRotation=Quaternion.AngleAxis(6*swell,Vector3.forward);
      signal.transform.localRotation=Quaternion.AngleAxis(360*charge,Vector3.up);
    }
    if(netL){
      float open=Mathf.SmoothStep(0,1,unit.deploy);
      turret.localScale=new Vector3(1,1,Mathf.Lerp(.38f,1,open*open));
      netL.localRotation=Quaternion.AngleAxis(176*open,Vector3.forward);
      netR.localRotation=Quaternion.Inverse(netL.localRotation);
      var p=netRest+Vector3.down*(16*open*open);
      netL.localPosition=p;
      netR.localPosition=new Vector3(-p.x,p.y,p.z);
    }
  }

  // The muzzle event is emitted at full extension. Draw the recoil stroke
  // on the following frames, always relative to the original pivot.
  internal void Recoil(Actor unit,float time,Cue[] cues)
  {
    // The empty gun and the claimed gun keep the same id and traverse.
    // An arriving rifleman is its only crew. Never conjure a second loader.
    if(unit.model=="vacantMG"){
      vacant=true;
      if(gunners && gunners.gameObject.activeSelf)gunners.gameObject.SetActive(false);
      turret.localPosition=turretRest;
      kickAt=crewTime=-1;
      return;
    }
    vacant=false;
    if(roofCover){
      if(facade!=null && facade.chapel!=unit.chapel){
        facade.shell.sharedMesh=unit.chapel?facade.stone:facade.mill;
        facade.lid.sharedMesh=unit.chapel?facade.slate:facade.industrialRoof;
        facade.chapel=unit.chapel;
      }
      bool intact=!unit.roofBroken;
      if(roofCover.activeSelf!=intact){
        roofCover.SetActive(intact);
        turret.gameObject.SetActive(intact);
        turret.localPosition=turretRest;
        kickAt=crewTime=-1;
        cover=0;
      }
      if(!intact)return;
      if(loadedRocket && loadedRocket.activeSelf==unit.fired)loadedRocket.SetActive(!unit.fired);
    }
    bool reset=owner!=unit.id || time<kickAt || (gunners && time<crewTime);
    if(reset){
      owner=unit.id;
      kickAt=-1;
      turret.localPosition=turretRest;
    }
    if(cues!=null)foreach(var cue in cues){
      if(cue.type!="salvo" || cue.source!=owner)continue;
      kickAt=time;
      break;
    }
    if(gunners) WorkGun(unit,time,reset);
    if(kickAt<0)return;
    float duration=(unit.model=="twinMG"||unit.model=="fieldMG")?.11f:.24f;
    float t=(time-kickAt)/duration;
    if(t>=1){
      turret.localPosition=turretRest;
      kickAt=-1;
      return;
    }
    float stroke=t<.16f?Mathf.SmoothStep(0,1,t/.16f):Mathf.SmoothStep(1,0,(t-.16f)/.84f);
    float yaw=unit.angle-unit.aimAngle;
    float depth=(unit.model=="twinMG"||unit.model=="fieldMG")||unit.model=="cutter"?.72f:unit.model=="siege"?2.3f:1.48f;
    turret.localPosition=turretRest+new Vector3(Mathf.Sin(yaw),0,Mathf.Cos(yaw))*(stroke*depth);
  }

  // Duck behind the shield on impact, withdraw below deck only during a
  // real cease-fire. A new order or a recycled emplacement restores the crew.
  void WorkGun(Actor unit,float time,bool reset)
  {
    float step=Mathf.Max(0,time-crewTime);
    crewTime=time;
    bool firing=unit.jet.active || kickAt>=0;
    float brace=firing?1:Mathf.Clamp01(Mathf.Max(unit.charge,unit.jet.heat));
    bool damaged=unit.maxHp>0 && unit.hp*3<unit.maxHp;
    float duck=unit.suppressed?1:firing?0:unit.flash>.01f?.44f:damaged?.22f:0;
    if(reset || step>.45f || (firing && cover>.5f))cover=duck;
    else cover=Mathf.MoveTowards(cover,duck,step*(duck>cover?3.2f:4.5f));
    bool visible=cover<1;
    if(gunners.gameObject.activeSelf!=visible)gunners.gameObject.SetActive(visible);
    if(!visible)return;
    float idle=Mathf.Sin(time*3.8f+unit.id)*(1-brace);
    float crouch=Mathf.SmoothStep(0,1,Mathf.Min(1,cover*2));
    float descend=Mathf.SmoothStep(0,1,Mathf.Max(0,cover*2-1));
    // Rotate toward local -Z around the waist, independent of gun traverse.
    var pivot=unit.model=="burner"||unit.model=="roofRocket"?new Vector3(8,-6,16):(unit.model=="twinMG"||unit.model=="fieldMG")?
      new Vector3(0,8,12):new Vector3(0,14,5);
    var lean=Quaternion.AngleAxis(-10*brace-26*crouch+2*idle,Vector3.right);
    gunners.localRotation=lean;
    // Leave room behind the deep stone reveal when leaning into the grip.
    float setback=unit.chapel?4:0;
    gunners.localPosition=pivot-lean*pivot+new Vector3(0,.32f*idle-5*crouch-20*descend,setback+2*crouch-.8f*brace);
  }

  // The 60-degree flight camera projects a vertical screen unit along this axis.
  // Start at the authored socket each time, so banking and reuse never accumulate drift.
  static readonly Vector3 screenDown = new Vector3(0, -.5f, -.8660254f);
  float BatteryHeight(float x, float angle) => deckGuns ? -19 : 6 - angle * x;

  void Align(Transform joint, Vector3 rest, Vector3 origin, float x, float angle)
  {
    Vector3 offset = joint.parent.TransformPoint(rest) - origin;
    float dy = BatteryHeight(x,angle) - Vector3.Dot(offset, screenDown);
    offset.x = x;
    joint.position = origin + offset + screenDown * dy;
  }

  public void AlignBatteries(float span, float angle)
  {
    if (!HasBatteries) return;
    Vector3 origin = transform.position;
    Align(port.transform, portRest, origin, -span, angle);
    Align(starboard.transform, starboardRest, origin, span, angle);
  }

  bool CheckBattery(MeshRenderer surface, float x, float angle, bool alive)
  {
    if (surface.gameObject.activeSelf != alive || surface.gameObject.activeInHierarchy != alive) return false;
    if (alive && !surface.enabled) return false;
    Vector3 delta = surface.transform.position - transform.position;
    return Mathf.Abs(delta.x - x) < .01f && Mathf.Abs(-.5f * delta.y - .8660254f * delta.z - BatteryHeight(x,angle)) < .01f;
  }

  public bool VerifyBatteries(float span, float angle, bool leftAlive, bool rightAlive)
  {
    return HasBatteries && span > 0 &&
      CheckBattery(port, -span, angle, leftAlive) && CheckBattery(starboard, span, angle, rightAlive);
  }

  internal void Register(string part, Transform joint, MeshRenderer mesh)
  {
    if (part != "submergedHull") surfaces.Add(mesh);
    switch (part)
    {
      case "turret": turret=joint; turretRest=joint.localPosition; break;
      case "gunners": gunners=joint; break;
      case "roofCover": roofCover=joint.gameObject; break;
      case "loadedRocket": loadedRocket=joint.gameObject; break;
      case "cradle": cradle=joint; break;
      case "body": hull = joint; break;
      case "leftBoot": bootL=joint; break;
      case "rightBoot": bootR=joint; break;
      case "payload": payload=joint; payloadRest=joint.localPosition; break;
      case "brakes": brakes=joint; break;
      case "reflector": reflector=joint; break;
      case "lens": case "beacon": signal=mesh; break;
      case "netL": netL=joint;netRest=joint.localPosition;break;
      case "netR": netR=joint;break;
      case "propeller": props.Add(joint); break;
      case "rotorHub": rotor = joint; break;
      case "scanner": scanner = joint; break;
      case "rack": rack = joint; break;
      case "missile": missile = joint.gameObject; break;
      case "leftPod": left = joint.gameObject; break;
      case "rightPod": right = joint.gameObject; break;
      case "leftBattery":
        deckGuns = name=="ship" || name=="carrier" || name=="train" || name=="heavy-tank" || name=="heavy-fort";
        port = mesh; portRest = joint.localPosition; left = joint.gameObject; break;
      case "rightBattery": starboard = mesh; starboardRest = joint.localPosition; right = joint.gameObject; break;
      case "fan":
        if (joint.parent.name == "leftBattery") fanL = joint;
        else fanR = joint;
        break;
      case "leftStep": stepL = joint; break;
      case "rightStep": stepR = joint; break;
      case "shoulders": guard = joint.gameObject; break;
      case "breastplate": plate = joint.gameObject; break;
      case "submergedHull": trace = mesh; trace.enabled = false; break;
    }
  }
}

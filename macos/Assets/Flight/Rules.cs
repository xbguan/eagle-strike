using System;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using UnityEngine;
using Ptr = System.IntPtr;

[Serializable] public class Mission {
  public int id,duration,stars,chapter,seconds,score,sideDuration;
  public string title,theme,route,order,boss,goal,side,access,track,intel,bonus,sideOrder,sideTitle,branchHint;
  public string intro,sideRoute,bossModel;
  public string operation,gambit,tactic;
  public int medals,chain,valor;
  public float[] marks,sideMarks;
  public bool naval,cleared,armed;
}
[Serializable] public class Equipment {
  public string name,code,role,specialty,support;
  public int gun,armor,speed,bombs,livery;
}
[Serializable] public class Part {
  public string name,value,note,interval;
  public int price,level;
  public bool mounted;
}
[Serializable] public class Roster {
  public int index,next,checkpoint,parts,daily,day,best,active,count,wave,equipped;
  public Mission[] jobs;
  public string[] chapters,names,paints;
  public string trial,mount;
  public bool claimed;
  public Part[] mods,supports;
  public Equipment plane;
  public string paint;
}
[Serializable] public struct Pilot {
  public float x,y,bank,invuln,renderBank,lastY;
  public int hp,maxHp,bombs;
  public float power,auxiliary;
  public string weapon;
}
[Serializable] public struct FlameJet {
  public float dx,dy,reach,width,heat;
  public bool active;
}
[Serializable] public struct Actor {
  public FlameJet jet;
  public int id,phase,hp,maxHp;
  public bool broken,arming,missiles,cargo,suppressed,roofBroken,chapel;
  public float plunge,charge,span,aimX,aimY,aimAngle,driveSpeed,sortieAge;
  public int port,starboard,capacity,pulseSide;
  public string kind,model;
  public float x,y,altitude,angle,bank,flash,deploy,dive,fall,drift,spin;
  public bool fired,grounded,armored,@lock,left,right;
}
[Serializable] public struct Shot {
  public float x,y,vx,vy,life,turn,turnTime,age;
  public string weapon,pattern,kind;
  public bool enemy;
}
[Serializable] public struct Cue {
  public int points,source;
  public string type,kind,weapon,pattern,bossType,car,wreck;
  public float x,y,size,heading,scale;
  public bool ground,falling;
}
[Serializable] public struct WarningMark {
  public string kind;
  public float x,y,rx,ry,progress,opacity;
}
[Serializable] public struct SupportState {
  public string weapon;
  public float range,cooldown,interval;
}
[Serializable] public class FlightFrame {
  public SupportState support;
  public float recovery;
  public WarningMark[] warnings;
  public DebriefData debrief;
  public Pilot player;
  public float time,distance,progress,advance;
  public string status,phase,message,power,goal,task;
  public int score,kills,stars,reward,stage,sector;
  public int chain,bestChain,graze,precision,valor,newMedals;
  public string battleReport,orderResult,sabotage;
  public bool assault,diverted;
  public bool boss,practice,rescue,goalMet,incoming;
  public Actor[] units;
  public int shotCount;
  public Shot[] shots,pickups,bombs;
  public Cue[] events;
}

// The native player runs the campaign modules in the system JavaScript engine.
// Only input and a compact render snapshot cross this boundary each frame.
public sealed class Rules : IDisposable {
  const string Js="/System/Library/Frameworks/JavaScriptCore.framework/JavaScriptCore";
  [DllImport(Js)] static extern Ptr JSGlobalContextCreate(Ptr klass);
  [DllImport(Js)] static extern void JSGlobalContextRelease(Ptr context);
  [DllImport(Js)] static extern Ptr JSStringCreateWithCharacters([MarshalAs(UnmanagedType.LPWStr)] string chars, UIntPtr length);
  [DllImport(Js)] static extern void JSStringRelease(Ptr value);
  [DllImport(Js)] static extern Ptr JSStringGetCharactersPtr(Ptr value);
  [DllImport(Js)] static extern UIntPtr JSStringGetLength(Ptr value);
  [DllImport(Js)] static extern Ptr JSEvaluateScript(Ptr context,Ptr code,Ptr receiver,Ptr url,int line,out Ptr exception);
  [DllImport(Js)] static extern Ptr JSValueMakeNumber(Ptr context,double n);
  [DllImport(Js)] static extern Ptr JSValueMakeString(Ptr context,Ptr value);
  [DllImport(Js)] static extern Ptr JSValueToStringCopy(Ptr context,Ptr value,Ptr exception);
  [DllImport(Js)] static extern Ptr JSObjectCallAsFunction(Ptr context,Ptr function,Ptr receiver,UIntPtr count,[In] Ptr[] args,out Ptr exception);
  [DllImport(Js)] static extern void JSValueProtect(Ptr context,Ptr value);
  [DllImport(Js)] static extern void JSValueUnprotect(Ptr context,Ptr value);
  [DllImport(Js)] static extern Ptr JSObjectGetTypedArrayBytesPtr(Ptr context,Ptr array,out Ptr exception);
  [DllImport(Js)] static extern UIntPtr JSObjectGetTypedArrayByteLength(Ptr context,Ptr array,out Ptr exception);
  [Serializable] sealed class Codes {public string[] names;}
  Ptr projectiles;
  readonly float[] coordinates=new float[10*1024];
  readonly Shot[][] shotPools=new Shot[1025][];
  string[] tags;
  FlightFrame ProjectileFrame() {
    int n=Frame.shotCount;
    if(n<0)return Frame;
    if(n>=shotPools.Length)throw new InvalidOperationException("Invalid projectile count");
    Frame.shots=shotPools[n]??(shotPools[n]=new Shot[n]);
    if(n==0)return Frame;
    var address=JSObjectGetTypedArrayBytesPtr(context,projectiles,out var error);
    if(error!=Nil||address==Nil) throw new InvalidOperationException("Missing projectile buffer");
    // No intervening call into JavaScriptCore is allowed before this copy.
    Marshal.Copy(address,coordinates,0,n*10);
    for(int i=0,k=0;i<n;i++,k+=10){
      int weapon=(int)coordinates[k+4],pattern=(int)coordinates[k+5];
      Frame.shots[i]=new Shot{x=coordinates[k],y=coordinates[k+1],vx=coordinates[k+2],vy=coordinates[k+3],
        weapon=weapon==0?null:tags[weapon],pattern=pattern==0?null:tags[pattern],enemy=coordinates[k+6]!=0,
        turn=coordinates[k+7],turnTime=coordinates[k+8],age=coordinates[k+9]};
    }
    return Frame;
  }
  static readonly Ptr Nil=Ptr.Zero;
  Ptr context;
  readonly Ptr[] args=new Ptr[7];
  readonly Dictionary<string,Ptr> functions=new Dictionary<string,Ptr>();
  public Roster Menu {get;private set;}
  public FlightFrame Frame {get;private set;}
  static Ptr Text(string value) => JSStringCreateWithCharacters(value,(UIntPtr)value.Length);
  string Read(Ptr value) {
    var text=JSValueToStringCopy(context,value,Nil);
    if(text==Nil) throw new InvalidOperationException("Invalid rules response");
    try { return Marshal.PtrToStringUni(JSStringGetCharactersPtr(text),(int)JSStringGetLength(text).ToUInt32()); }
    finally { JSStringRelease(text); }
  }
  Ptr Eval(string source) {
    var text=Text(source);
    try {
      var result=JSEvaluateScript(context,text,Nil,Nil,1,out var error);
      if(error!=Nil) throw new InvalidOperationException(Read(error));
      return result;
    } finally { JSStringRelease(text); }
  }
  public Rules(string save) {
    context=JSGlobalContextCreate(Nil);
    try {
      Eval(Resources.Load<TextAsset>("FlightRules").text);
      foreach(var name in new[]{"load","change","start","tick","recover","save","pauseReport"}) {
        var fn=Eval("FlightRules."+name);
        JSValueProtect(context,fn);
        functions.Add(name,fn);
      }
      projectiles=Eval("FlightRules.shotBuffer()");
      JSValueProtect(context,projectiles);
      if(JSObjectGetTypedArrayByteLength(context,projectiles,out var error).ToUInt64()!=(ulong)coordinates.Length*4||error!=Nil)
        throw new InvalidOperationException("Projectile format mismatch");
      tags=JsonUtility.FromJson<Codes>(Read(Eval("FlightRules.shotNames()"))).names;
      var text=Text(save);
      try { args[0]=JSValueMakeString(context,text); Menu=JsonUtility.FromJson<Roster>(Call("load",1)); }
      finally { JSStringRelease(text); }
    } catch { Dispose(); throw; }
  }
  string Call(string key,int count) {
    var result=JSObjectCallAsFunction(context,functions[key],Nil,(UIntPtr)count,args,out var error);
    if(error!=Nil) throw new InvalidOperationException(Read(error));
    return Read(result);
  }
  void Arg(int i,double value) { args[i]=JSValueMakeNumber(context,value); }
  public string Save() => Call("save",0);
  public void ReadPauseReport() => Frame.debrief=JsonUtility.FromJson<DebriefData>(Call("pauseReport",0));
  public void Change(int action=0,int n=0) {
    Arg(0,action);Arg(1,n);
    Menu=JsonUtility.FromJson<Roster>(Call("change",2));
  }
  public FlightFrame Start(int id,int route) {
    Arg(0,id);Arg(1,route);Arg(2,FlightSpace.Width);
    Frame=JsonUtility.FromJson<FlightFrame>(Call("start",3));
    return ProjectileFrame();
  }
  public FlightFrame Rescue() { Frame=JsonUtility.FromJson<FlightFrame>(Call("recover",0));return ProjectileFrame(); }
  public FlightFrame Tick(double dt,double x,double y,bool bomb,int horizontal,int vertical,bool mouse) {
    Arg(0,dt);Arg(1,x);Arg(2,y);Arg(3,bomb?1:0);Arg(4,horizontal);Arg(5,vertical);Arg(6,mouse?1:0);
    JsonUtility.FromJsonOverwrite(Call("tick",7),Frame);
    return ProjectileFrame();
  }
  public void Dispose() {
    if(context==Nil) return;
    if(projectiles!=Nil)JSValueUnprotect(context,projectiles);
    foreach(var p in functions.Values) JSValueUnprotect(context,p);
    JSGlobalContextRelease(context);
    context=Nil;
  }
}
public static class FlightSpace {
  public const float Width=800f*16f/9f;
  public static Vector3 At(float x,float y,float h) => new Vector3(x,h,(400f-y-.5f*h)/.8660254f);
}

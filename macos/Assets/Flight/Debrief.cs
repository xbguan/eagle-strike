using System;
using UnityEngine;

[Serializable] public class DebriefData {
  public int seconds,wave,best,rescueCost;
  public string sideReport,progress,pilot,condition;
  public bool sideMet,pilotMet,objectiveMet;
}

public sealed partial class Sortie {
  void Medal(float center,float y,string caption,bool earned){
    var muted=Rgb(0xa1b2b6);
    if(earned)Text(center-45,y+2,90,69,"★",54,Rgb(0x9e4e12),true,TextAnchor.MiddleCenter);
    Text(center-45,y,90,69,earned?"★":"☆",54,earned?Rgb(0xffbd40):muted,true,TextAnchor.MiddleCenter);
    Text(center-165,y+66,330,28,caption,17,earned?Rgb(0xffe4ab):muted,false,TextAnchor.MiddleCenter);
  }
  bool ResultLink(float x,float y,string caption){
    int w=18*caption.Length;
    Box(x,y+34,w,1,Rgb(0xd2ebf9,.5f));
    return Tab(x-6,y-4,w+12,40,caption,18,Rgb(0xd2ebf9),Color.clear);
  }
  void RescueFlight(){
    if(rules.Rescue().status!="playing")return;
    rules.Change();
    Save();
    settling=0;
    effects.ResetFlight();
    hero.SetActive(true);
    sound.Select(selectedId);
    Resume();
    DrawModels();
  }
  void Dialog(){
    var d=frame.debrief;
    bool paused=page==Page.Pause,won=frame.status=="won";
    bool survival=route==2,branch=route==1,last=selectedId==menu.jobs.Length;
    bool medals=won&&!branch&&!frame.practice,hasTask=!string.IsNullOrEmpty(d.sideReport);
    bool cleared=medals&&Array.TrueForAll(menu.jobs,m=>m.stars>0);
    string prefix=branch?"支线 · ":frame.practice?"练习 · ":"";
    string mode=menu.index==1?"":difficulty[menu.index]+" · ";
    string mission=survival?"生存模式　/　第 "+d.wave+" 波　·　最高分 "+d.best:
      prefix+mode+selectedId.ToString("00")+"　/　"+selected.title+(medals?"　·　"+Totals():"");
    string title=paused?"任务暂停":survival?"生存结算":!won?"任务失败":
      frame.practice?"练习完成":branch?(d.sideMet?"支线达成":"支线目标未达成"):
      cleared?"全战役通关":last?"终战告捷":"任务完成";
    string again=paused?"继续飞行":!won?"再次出击":branch?"返回支线":
      frame.practice||last?"返回战役":"下一关　›";
    Box(0,0,1600,900,Rgb(0x00172c,.90f));
    float y=156+(medals?0:59)+(hasTask?0:25)+(paused?26:0)-(d.rescueCost>0?35:0);
    Text(100,y-18,1400,36,mission,20,Rgb(0xffcd73),true,TextAnchor.MiddleCenter);
    var old=GUI.matrix;
    var slant=Matrix4x4.identity;
    slant.m01=-.14f;slant.m03=(y+86)*.14f;
    GUI.matrix=old*slant;
    Text(200,y+35,1200,112,title,81,Rgb(0x342e25),true,TextAnchor.MiddleCenter);
    Text(200,y+30,1200,112,title,81,Color.white,true,TextAnchor.MiddleCenter);
    GUI.matrix=old;
    y+=159;
    if(medals){
      label.fontSize=17;label.fontStyle=FontStyle.Normal;
      float pilotWidth=label.CalcSize(new GUIContent(d.pilot)).x;
      float goalWidth=label.CalcSize(new GUIContent(d.condition)).x;
      float x=800-(68+pilotWidth+goalWidth+108)/2;
      Medal(x+34,y,"任务达成",true);
      Medal(x+122+pilotWidth/2,y,d.pilot,d.pilotMet);
      Medal(x+176+pilotWidth+goalWidth/2,y,d.condition,d.objectiveMet);
      y+=118;
    }
    if(hasTask){
      Text(100,y-5,1400,36,d.sideReport,20,Rgb(0xabecf0),true,TextAnchor.MiddleCenter);
      y+=50;
    }
    string report="得分 "+frame.score+"　·　摧毁 "+frame.kills+"　·　用时 "+d.seconds+" 秒";
    if(!string.IsNullOrEmpty(d.progress))report+=" · "+d.progress;
    Text(100,y+15,1400,40,report,22,Color.white,false,TextAnchor.MiddleCenter);
    y+=82;
    if(!paused){
      Text(100,y-15,1400,40,"零件 +"+frame.reward+"　·　库存 "+menu.parts,20,Rgb(0xffce78),false,TextAnchor.MiddleCenter);
      y+=52;
    }
    if(d.rescueCost>0){
      var color=Rgb(0xa6f9f2,frame.rescue?1f:.6f);
      EdgeBox(680,y,240,50,color);
      if(Tab(681,y+1,238,48,"呼叫救援 · "+d.rescueCost+" 零件",20,color,Rgb(0x10383e,.85f),frame.rescue)){
        RescueFlight();return;
      }
      y+=70;
    }
    GUI.DrawTexture(new Rect(682,y,236,80),launchArt);
    if(Tab(690,y,220,75,again,28,ink,Color.clear)){
      if(paused)Resume();
      else if(!won)Launch(selectedId,route);
      else if(frame.practice||branch||last){
        if(frame.practice)selectedId=menu.next;
        OpenMap();
      }else Launch(selectedId+1);
      return;
    }
    y+=108;
    float left=800-84-(won?48:0)-(paused?0:30);
    if(won){
      if(ResultLink(left,y,"重飞本关")){Launch(selectedId,route);return;}
      left+=96;
    }
    if(ResultLink(left,y,"选择关卡")){OpenMap();return;}
    left+=96;
    if(!paused){
      if(ResultLink(left,y,"机库")){Hangar();return;}
      left+=60;
    }
    if(ResultLink(left,y,"返回主页"))Brief();
  }
}

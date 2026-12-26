using UnityEngine;

public sealed partial class Sortie {
  // IDs 0–9 direct the sortie, 10–19 cover the pilot, 20–29 report from the ground.
  static readonly string[] operators={"灯塔·指挥","雨燕·僚机","山猫·前哨"};
  static readonly string[] voices={
    "猎鹰一号，这里是灯塔。准许起飞。",
    "前方发现敌军，准备接战。",
    "各机注意，目标正在接近。",
    "确认击毁，全队返航。",
    "截击成功！首领第一轮火力会有缺口。",
    "按简报行动，保持联络。",
    "注意防空火力，保持机动。",
    "优先打掉两侧的武器。",
    "最后一道防线，靠你们了。",
    "呼叫猎鹰一号，收到请回答。",
    "补给机击落！武器和炸弹已空投。",
    "左侧友机中弹，快掩护它！",
    "右侧友机中弹，快掩护它！",
    "漂亮，打掉一个炮位！",
    "它还在反击，当心！",
    "装甲快撑不住了，先避开火线！",
    "桥上清空了！猎鹰一号，我们回家。",
    "发现潜艇！留一枚炸弹对付它。",
    "敌方领机出现，优先击落！",
    "核心暴露，集中火力！",
    "前方发现车队。",
    "友机已穿过防线。收到它的信号了！",
    "看到维修伞了，注意避开炮火！",
    "发现敌方重炮，注意隐蔽。",
    "油库起火，调度车跑不快了。",
    "敌台失声，调度车的炮火会变慢。",
    "信号切断，专列过站时会减速。",
    "补给收齐了，保持航向。",
    "目标数已达标，留神后续火力。",
    "还剩最后一辆车！顶住这一轮炮火！"
  };
  // The same evacuation route is heard from the valley to the last crossing.
  static readonly string[] reports={
    "桥上全是车。重轰炸机正沿河找过来。",
    "听见了！迷航的友机还在山口盘旋。",
    "谷仓顶上有反光。伪装网下是跑道！",
    "闸门没开，补给船还压在水磨坊下游。",
    "黑烟后面有钢轨，跟着它找装卸线。",
    "扳道员在等信号，别让专列进站。",
    "雾里有三下短闪。是我们的引航船！",
    "扫雷船已经出港，别让它孤身过湾。",
    "防波堤只剩一盏灯了，守住回港航线。",
    "电台在礁石背面，从西边水道接近。",
    "风暴封住了北线，护航机正在穿云。",
    "雪地上有两道履带印，一直通往锯木场。",
    "碎冰在往南漂。破冰舰正向港口靠近。",
    "索道还在运人，山顶炮位已经转向！",
    "零点已过。街区断电，车站还有灯。",
    "最后几艘渡船在桥下，掩护他们离岸。",
    "石桥是城里仅剩的出口，守住它。",
    "收到了，断断续续。干扰来自林间跑道。",
    "船台正在放舰，别让它追上渡船。",
    "云上有个巨影。飞艇正冲向夜航机场！",
    "联合机场还没亮灯，撤离车队在等天亮。",
    "看见最后一辆车了。猎鹰，守住走廊！"
  };
  static readonly string[] returns={
    "河谷大桥保住了。车队将沿盘山公路北上。",
    "山口航线恢复。侦察照片里出现了一排伪装谷仓。",
    "农田上空恢复平静，第一批补给船已经驶向运河。",
    "船闸打开了。补给线穿过运河，直抵矿区。",
    "装甲平台停摆，敌军正在用铁路抢运剩余装备。",
    "专列没能出站。河口传来了断续的求援信号。",
    "信标重新点亮，扫雷船开始驶入双湾。",
    "海湾可以通航了。天黑前，还要接回外海的船。",
    "港灯下，第一批船员上岸了。敌台仍在追踪船队。",
    "孤礁电台沉默了，北面的风暴却截断了航道。",
    "船队驶出暴雨带，北方哨线还有人在等待救援。",
    "锯木场的炮声停了。湖面上出现了一条新的冰缝。",
    "破冰港恢复通航，下一批撤离人员仍困在山上。",
    "索道最后一班车越过山口。城里忽然熄灭了灯火。",
    "敌军专列停驶，渡口的引航灯重新亮起。",
    "撤离船只已过河。还有人困在石桥另一侧。",
    "石桥通道已打开。护航编队却收不到地面回音。",
    "干扰消失了。第一封电报来自正在撤离的船厂。",
    "外海防线打开，夜航机场正准备接应机群。",
    "飞艇坠毁。地勤在跑道两边点起了引导灯。",
    "机场已经开放。旧城最后一支车队请求空中掩护。",
    "最后一辆车驶过了桥。猎鹰一号，全队返航。"
  };
  static readonly string[] lastSignals={
    "河谷观察哨呼叫猎鹰一号。桥头的车队还在等你。",
    "护航队失去目视。请在下一处信标上空重新集结。",
    "港口收不到你的信号。引航灯会一直为你亮着。",
    "山口观察哨呼叫猎鹰一号。雪线以下还有人等着撤离。",
    "地面队已退回掩体。下一次突入，我们会再发信号。",
    "撤离队就地隐蔽。猎鹰一号，听到请回话。"
  };
  bool EscortSortie=>selectedId==2||selectedId==7||selectedId==11||selectedId==16||selectedId==20;
  string ReturnDispatch(){
    if(selectedId==6&&frame.diverted)return "扳道员收到了信号。专列减速后被击毁，河口急电求援。";
    if(selectedId==21){
      if(frame.sabotage=="fuel")return "油库烧了一夜。敌军追不上了，旧城车队正在向桥头集结。";
      if(frame.sabotage=="radio")return "敌台沉默了。我们终于听见了旧城最后一支车队的呼号。";
    }
    return returns[selectedId-1];
  }
  // One line in the existing debrief. Do not rebuild it on every IMGUI event.
  string telegram;
  string FlightTelegram(bool won){
    if(telegram!=null)return telegram;
    if(won){
      string lead=EscortSortie?(frame.goalMet?"护航达标。":"护航未达标。"):
        frame.player.hp==1?"只剩一层装甲，立即返航。":
        frame.stars==3?"三项目标全部达成。":frame.goalMet?"作战目标达成。":"沿途目标未达标。";
      telegram="灯塔 · 返航电报    /    "+lead+ReturnDispatch();
    }else{
      string last=frame.boss?(CoreExposed(frame)?"两侧武器已毁，本机失联。":"首领仍在交战，本机失联。"):
        frame.goalMet?"沿途目标已达成，本机失联。":"";
      telegram="山猫 · 最后电报    /    "+last+lastSignals[selected.chapter];
    }
    return telegram;
  }
  static readonly string[] fieldCalls={
    "俯冲机接近，留意航迹！",
    "测距车开灯了！先打掉探照灯。",
    "布雷机进入航道，赶在投放前截击。",
    "浮雷引信启动。扫掉它，或飞离标圈！",
    "那片网在动！下面藏着防空炮。",
    "装甲列车正在过站！瞄准车头。",
    "机车摧毁，留神沿线火力！",
    "车钩断开了！注意铁轨两侧。",
    "发现敌军快艇，提防连发点射。",
    "空爆弹！让开引信圈！",
    "横扫过来了！向上或向下脱离！",
    "纵向扫射！横移，避开火线！",
    "楼顶有火箭兵！横移躲弹，扫射屋顶。",
    "窗口有喷火器！避开正面，扫射楼顶。",
    "双联机枪楼！横移躲开点射，压住楼顶。",
    "屋顶塌了！这处火力点已停火。"
  };
  const string missedOrder="没截住！首领炮组仍在待命。";
  const string weakVolley="首轮已受阻！趁现在拆掉两侧炮位。";
  const string watchGuns="！盯紧两侧炮口。";
  const string rescueCall="猎鹰一号，装甲已补满。重新接战！";
  const string noContact="呼叫猎鹰一号！可以请求救援。";
  const string lowArmor="还剩一层装甲，别硬拼！";
  // The full reports stay on the HUD. Spoken orders must fit the contact window.
  static readonly string[] spokenReports={
    "轰炸机沿河逼近！","友机还在山口！","谷仓旁发现跑道！","船队困在闸门下游！",
    "沿钢轨找装卸线！","别让专列进站！","发现引航船！","掩护扫雷船过湾！",
    "守住回港航线！","从西侧水道接近！","护航机正在穿云！","履带印通往锯木场！",
    "破冰舰逼近港口！","山顶炮位转向了！","车站还有灯！","掩护渡船离岸！",
    "守住石桥！","干扰来自林间跑道！","拦住追兵，掩护渡船！","飞艇冲向机场！",
    "撤离车队在等天亮！","最后一辆车，守住走廊！"
  };
  static readonly string[] spokenField={
    "俯冲机接近！","打掉探照灯！","截击布雷机！","避开浮雷！",
    "网下有防空炮！","瞄准车头！","机车已毁，当心！","车钩断了！",
    "快艇点射！","空爆弹！快躲！","上下躲避！","拉开！横移！",
    "屋顶火箭兵！","避开喷火窗口！","机枪楼，拉开！横移！","火力点已停火！"
  };
  static string SpokenOrder(int index,string line){
    if(line==noContact)return "可救援！";
    if(line==lowArmor)return "只剩一层装甲！";
    if(line==rescueCall)return "装甲恢复，重新接战！";
    if(line==missedOrder)return "截击失败，当心炮火！";
    if(line==weakVolley)return "趁现在拆掉两侧炮位！";
    if(index==7&&line!=voices[7])return "盯紧两侧炮口！";
    switch(index){
      case 0:return "猎鹰一号，立即起飞！";
      case 1:return "敌机！准备接战！";
      case 2:return "目标逼近！各机注意！";
      case 3:return "全队返航！";
      case 4:return "截击成功，首轮受阻！";
      case 6:return "防空火力！别直飞！";
      case 7:return "先拆两翼炮位！";
      case 9:return "猎鹰一号，请回答！";
      case 10:return "补给已经空投！";
      case 11:return "左侧中弹！掩护！";
      case 12:return "右侧中弹！掩护！";
      case 15:return "装甲告急，避开火线！";
      case 16:return "我们回家！";
      case 17:return "发现潜艇，留一枚炸弹！";
      case 19:return "核心暴露！集中火力！";
      case 21:return "友机已穿过防线！";
      case 22:return "发现维修伞！";
      case 25:return "敌台已毁，炮火减弱！";
      case 26:return "信号切断，专列减速！";
      case 28:return "目标达成，当心炮火！";
      case 29:return "最后一辆车，顶住！";
      default:return line;
    }
  }
  static readonly string radioGlyphs=string.Concat(operators)+string.Concat(voices)+string.Concat(fieldCalls)+
    missedOrder+weakVolley+watchGuns+rescueCall+noContact+lowArmor;
  int fieldMask,activeWarning=-1,escortAlert,emplacementCall;
  string transmission;
  int callIndex=-1,reportedStage;
  float callEnd;
  bool spotted,warningSent,damaged,orderReported,groundReported,crewAlert;
  bool radioPaused,radioRight,goalReported;
  void ClearRadio(){
    callIndex=activeWarning=-1;
    reportedStage=fieldMask=escortAlert=emplacementCall=0;
    telegram=null;
    goalReported=false;
    callEnd=0;
    spotted=warningSent=damaged=orderReported=groundReported=crewAlert=radioPaused=false;
    EndTransmission();
  }
  void EndTransmission(){
    sound.Radio(false);
    if(!check)sound.CancelSpeech();
  }
  void RejoinFlight(){
    // Rescue continues this sortie. A previous interception is no longer news.
    spotted=frame.time>5;
    warningSent=frame.boss;
    reportedStage=frame.stage;
    orderReported=!string.IsNullOrEmpty(frame.orderResult);
    groundReported=frame.diverted||!string.IsNullOrEmpty(frame.sabotage);
    goalReported=frame.goalMet;
    Transmit(0,frame.time,rescueCall);
  }
  void PauseRadio(bool pause){
    radioPaused=pause;
    sound.Radio(!pause&&callIndex>=0&&radioLevel>0&&frame.time<callEnd);
  }
  void Transmit(int index,float time,string line=null,string spoken=null){
    activeWarning=-1;
    emplacementCall=0;
    transmission=line??voices[index];
    radioRight=frame.player.x<0;
    callIndex=index;
    callEnd=time+2.9f;
    if(radioLevel==0||radioPaused)return;
    sound.Dispatch(index/10,.2f*radioLevel);
    if(!check)sound.Speak(index/10,spoken??SpokenOrder(index,transmission),.2f*radioLevel);
    sound.Radio(true);
  }
  bool ReportField(FlightFrame f,int index,int sender){
    int bit=1<<index;
    if((fieldMask&bit)!=0)return false;
    fieldMask|=bit;
    Transmit(sender*10,f.time,fieldCalls[index],spokenField[index]);
    return true;
  }
  static bool CoreExposed(FlightFrame f){
    foreach(var u in f.units)if(u.kind=="boss")return u.capacity>0&&u.port<=0&&u.starboard<=0;
    return false;
  }
  bool WarnPilot(FlightFrame f){
    int danger=-1;
    foreach(var mark in f.warnings){
      if(mark.kind=="fuse")danger=9;
      if(mark.kind=="sweep"){danger=10;break;}
      if(mark.kind=="line"){danger=11;break;}
    }
    // A contact report is issued once. An avoidance order must rearm
    // as soon as the lane is clear, even for a repeat of the same attack.
    if(danger>=0){
      if(activeWarning!=danger){
        Transmit(10,f.time,fieldCalls[danger],spokenField[danger]);
        activeWarning=danger;
      }
      return true;
    }
    if(activeWarning>=0){
      activeWarning=callIndex=-1;
      callEnd=f.time;
      EndTransmission();
    }
    return false;
  }
  void RadioTraffic(FlightFrame f,bool wasBoss){
    if(f.player.x>207)radioRight=false;
    else if(f.player.x< -207)radioRight=true;
    if(f.status!="playing"){
      if(f.status=="won"&&selectedId==22&&!side&&!f.practice)Transmit(16,f.time);
      else if(f.status=="lost"&&f.rescue)Transmit(9,f.time,noContact);
      else Transmit(f.status=="won"?3:9,f.time);
      return;
    }
    if(f.time>=callEnd&&callIndex>=0){
      callIndex=-1;
      emplacementCall=0;
      EndTransmission();
    }
    if(f.assault&&WarnPilot(f))return;
    if(f.boss&&!wasBoss){
      if(f.orderResult=="intercept")Transmit(7,f.time,weakVolley);
      else if(f.assault)Transmit(7,f.time,selected.gambit+watchGuns);
      else Transmit(7,f.time);
      reportedStage=f.stage;
      return;
    }
    if(f.player.hp<=2&&!damaged){
      bool repair=false;
      if(f.pickups!=null)foreach(var item in f.pickups){
        if(item.kind=="repair"&&item.y>0&&item.y<800){repair=true;break;}
      }
      if(repair)Transmit(22,f.time);
      else Transmit(15,f.time,f.player.hp==1?lowArmor:null);
      damaged=true;
      return;
    }
    if(f.boss){
      foreach(var cue in f.events)if(cue.kind=="mount"&&cue.type=="chain"){
        Transmit(CoreExposed(f)?19:13,f.time);
        return;
      }
      if(f.stage>reportedStage&&f.stage==3&&selectedId==22&&!side&&!f.practice){
        reportedStage=f.stage;
        Transmit(29,f.time);
        return;
      }
      if(f.stage>reportedStage&&f.time>callEnd+.4f){
        Transmit(CoreExposed(f)?19:14,f.time);
        reportedStage=f.stage;
      }
      return;
    }
    if(f.time<.25f&&callIndex<0){Transmit(selectedId==22?8:0,f.time);return;}
    if(route!=2&&f.time>(side?selected.sideDuration:selected.duration)-3.5f&&!warningSent){warningSent=true;Transmit(2,f.time);return;}
    if(EscortSortie)foreach(var a in f.units){
      if(a.kind!="escort"||a.hp<=0||a.flash<=0||a.id==escortAlert)continue;
      escortAlert=a.id;
      Transmit(a.x<0?11:12,f.time);
      return;
    }
    if(f.assault){
      // Confirm a real roof collapse, not a temporary cease-fire. A report
      // can replace its own contact but never pre-empt a different call.
      if(f.events!=null)foreach(var cue in f.events){
        if(cue.type!="roof")continue;
        if(emplacementCall>0&&cue.source==emplacementCall){
          Transmit(20,f.time,fieldCalls[15],spokenField[15]);
          callEnd=f.time+2;
          emplacementCall=0;
          fieldMask|=1<<15;
          return;
        }
        if(f.time>=callEnd+1.2f&&f.warnings.Length==0&&ReportField(f,15,2))return;
      }
      if(f.message!=null){
        if(f.message.StartsWith("机车摧毁")&&ReportField(f,6,2))return;
        if(f.message.StartsWith("车钩断开")&&ReportField(f,7,2))return;
      }
    }
    if(f.time<callEnd+1.2f)return;
    if(f.assault){
      foreach(var unit in f.units){
        if(unit.y<0||unit.y>500||unit.fall>0||unit.hp<=0)continue;
        // A vehicle can enter, lose its supporting gun and leave without ever acquiring a lock.
        bool live=unit.charge>0&&!unit.fired&&!unit.suppressed;
        int line=unit.model=="diver"&&live?0:unit.model=="rangefinder"&&live?1:
          unit.model=="minelayer"&&live?2:unit.model=="buoy"&&live?3:
          unit.model=="ambush"&&live&&unit.deploy>0&&unit.deploy<1?4:
          unit.model=="railEngine"&&unit.driveSpeed>0?5:unit.model=="cutter"?8:-1;
        if(line>=0&&ReportField(f,line,line==1||line==4||line==5?2:1))return;
      }
      if(f.warnings.Length==0)foreach(var unit in f.units){
        int site=EmplacementIndex(unit);
        if(site<0||unit.y>500||!ReportField(f,12+site,2))continue;
        emplacementCall=unit.id;
        return;
      }
    }
    // A ground objective can resolve long after the airborne interception.
    if(!groundReported&&(f.diverted||!string.IsNullOrEmpty(f.sabotage))){
      groundReported=true;
      Transmit(f.diverted?26:f.sabotage=="fuel"?24:25,f.time);
      return;
    }
    if(!orderReported&&!string.IsNullOrEmpty(f.orderResult)){
      orderReported=true;
      if(f.orderResult=="intercept")Transmit(4,f.time);
      else if(f.orderResult=="supply")Transmit(10,f.time);
      else Transmit(18,f.time,missedOrder);
      return;
    }
    if(!goalReported&&f.goalMet&&route!=2&&route!=5){
      goalReported=true;
      Transmit(EscortSortie?21:selectedId==9||selectedId==13||selectedId==21?27:28,f.time);
      return;
    }
    if(!spotted&&f.time>5){
      spotted=true;
      if(route==0||route==4)Transmit(20,f.time,reports[selectedId-1],spokenReports[selectedId-1]);
      else Transmit(route==1?5:1,f.time);
      return;
    }
    if(!crewAlert&&f.time>5){
      foreach(var a in f.units){
        if(a.y<0||a.y>700||a.fall>0||a.hp<=0)continue;
        // The centre of a gun column shares the leader mesh but has no dependent wingmen.
        int id=a.model=="submarine"?17:a.model=="siege"?23:
          a.model=="leader"&&a.sortieAge>0?18:a.model=="launcher"&&!a.fired?6:-1;
        if(id<0)continue;
        crewAlert=true;
        Transmit(id,f.time);
        break;
      }
    }
  }
}

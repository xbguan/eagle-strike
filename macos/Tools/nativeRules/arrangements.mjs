// One entry per sector in flight order. Each pair of bars is heard over
// four successive roots. Percussion uses K (kick), S (snare), T (tom).
function cue(bpm,mode,lead,chords,phrase,rhythm,description) {
  return {bpm,mode,lead,chords,phrase,rhythm,description}
}

// The counterattack takes the first two bars after the boss loses half its hull.
// Low strings use scale degrees relative to the local bass. A dash leaves a gap.
// The two-bar instrumental answer supports the initial attack and its
// counterattack. The latter swaps the percussion pattern without changing BPM.
function sortie(title,pulse,scenes,finale,counter,instrument,answers,drive,coda) {
  return {pulse,scenes,boss:{title,...finale,counter,instrument,answers:answers.split(' '),drive,coda:coda?.split(' ')}}
}

export const arrangements = [
  // 01 · Valley
  sortie('重翼压境','111-1121',[
    cue(120,'phrygian','horn','1215','1...2.1- 5...4.21','K---K-TT','村口号角短暂上行半音后压回主音，军鼓催动编队。'),
    cue(124,'minor','cello','1124','1.-11.2- 2.1-15.-','K---T-K-','钟楼旁短弓反复敲出高低两声。'),
    cue(132,'phrygian','lowBrass','1216','1..521.- 4..-31.2','K--KK-T-','桥面上铜管先停半拍，再连续上冲。'),
    cue(136,'minor','cello','1145','1-115.1- 2-21-121','KT-TKT-T','货场低弦分两组模仿车轮撞轨。'),
    cue(140,'phrygian','strings','1241','5..45-21 2..121-5','K--TK-TT','防线前弦乐收紧音程，末拍军鼓连击。')
  ],cue(152,'minor','lowBrass','1412','1.-15..2 2.-21.15','K-TTKTKT','轰炸机压低机头，铜管把起飞号拆成急促的两次进攻。'),'1.5-3512 1-435.42',
    'horn','--5.3-21 1..-5.21','KTSK-SKK'),

  // 02 · Forest
  sortie('林下铁甲','11-121',[
    cue(118,'phrygian','cello','1145','1..21- 2.1-15','K--T-T','营地低弦压拍，第二组重音落在军鼓上。'),
    cue(126,'minor','strings','1241','2.11-2 4.32.1','K-TT-K','公路转弯处高弦连续回旋。'),
    cue(135,'phrygian','horn','1412','4.-21. 5.421-','K-TTTT','隘口圆号越过短促的战鼓。')
  ],cue(147,'phrygian','cello','1615','11-2.1 2-2115','KTKKTT','履带用两下重击压住低弦，小二度反复逼近。'),'1-2125 2-3234',
    'anvil','-1-15- 1-22--','KTKSTK'),

  // 03 · Fields
  sortie('双尾剪影','1-1112',[
    cue(130,'phrygian','cello','1615','1...21 2..-1.','K--T-K','麦浪低处传来小二度警讯，低弦分成两组三连音，号角只在远处应答。'),
    cue(138,'phrygian','cello','1214','121-15 21-11-','K-TKT-','果林中两组跳弓交错咬住军鼓，最后一拍为截击留出空隙。'),
    cue(146,'phrygian','horn','1152','5..21- 4.2-15','K-TKTK','跑道出现时圆号拉开五度，降二级提前引出双尾截击机的俯冲。')
  ],cue(158,'phrygian','strings','1415','5.421- 2-115.','KT-KKT','两次高弦俯冲之间留出短空拍，低铜管反向攀升。'),'1-1521 4-5212',
    'lowBrass','--1521 4-53-5','KKSTKT'),

  // 04 · Canal
  sortie('闸门震响','121-111',[
    cue(122,'phrygian','cello','1415','1..21.- 2..321-','K-T-T--','磨坊水轮以两短一长的七拍转动。'),
    cue(131,'phrygian','cello','1125','1-12.11 2-211-5','K-T-K-T','堤岸上断奏在每组重音后挤入半拍。'),
    cue(140,'phrygian','lowBrass','1215','5..42.1 4..32.1','K-TKTT-','船闸前铜管压低，战鼓连续敲响。')
  ],cue(148,'phrygian','lowBrass','1124','1-21-15 2-11.21','KKTTK-T','炮台以两次低击起句，短促铜管逐级上移。'),'1.5121- 2.4232-',
    'lowBrass','-11-5.- 2.-2-45','KTKS-KT'),

  // 05 · Foundry
  sortie('钢板回震','11-11121',[
    cue(128,'phrygian','lowBrass','1124','1.11-5.. 2.21-1..','K---KT-T','窑区同音铜管跟着汽锤顿挫。'),
    cue(134,'minor','cello','1216','1-115.21 2-21.15-','KK--T-T-','煤场的低弦以双重拍回应起落的吊斗。'),
    cue(142,'phrygian','cello','1145','5-542.1- 4-42.1-1','K--TK-TT','装卸线上短弓逐级拱起，末尾急落。')
  ],cue(150,'minor','horn','1241','1.11-15. 2.21-152','KK-TKTTT','装甲平台的低音一再回到原位，圆号压向低音。'),'151-311. 414-5412',
    'anvil','-15--5-1 4--441--','KKTSSKTK'),

  // 06 · Railway
  sortie('高速封锁','111-112-11',[
    cue(132,'phrygian','cello','1241','1.11-5211- 2.11-5215-','K---K-T-T-','矿区低弦用五拍模仿运矿车。'),
    cue(140,'minor','strings','1412','5..421-11. 4..321-15.','K---TK-T-T','弯道上每句提前半拍收起，再从高处折返。'),
    cue(146,'phrygian','cello','1615','21-115-211 11-215-121','KT-TKT-TKT','道岔前连续短弓与交替鼓点抢拍。')
  ],cue(158,'minor','lowBrass','1214','11-2115-21 21-1152-15','KTTKK-TTKT','铁甲专列将五拍切成两段短冲和一段长冲。'),'151-531513 242-522425',
    'cello','--315--531 2-2-52-225','KKSTKSTK-T'),

  // 07 · Estuary
  sortie('雾中舷炮','1-1112',[
    cue(110,'phrygian','horn','1214','1...2. 5..42-','K--T-T','河口圆号拉长低音，背后保留前进的鼓点。'),
    cue(120,'minor','cello','1152','2..11- 4..21-','K-TT-T','芦苇滩上低弦从长音切成跳音。'),
    cue(130,'phrygian','strings','1415','5.421- 2.115-','K-TT-K','信号灯船上空的高弦逐句抬升。')
  ],cue(144,'minor','lowBrass','1125','1.1-52 2.1-15','KKT-TT','巡洋舰左右交替开炮，短号令在每轮之间留出空拍。'),'1..515 2..524',
    'lowBrass','-5.-13 2..-22','K-SKTS'),

  // 08 · Bays
  sortie('雷区突围','1111-1112',[
    cue(121,'phrygian','strings','1125','1...21-5. 2...1.21-','K--T-TK--','海湾入口三组三拍，长弦越过波峰。'),
    cue(130,'minor','horn','1215','1..21-5.. 2..11-4..','K--T--KTT','外海圆号在第二组末尾收住，军鼓接替。'),
    cue(138,'phrygian','cello','1124','211-1.521 121-1.215','K--TK-T-T','船坞外沿的短弓和底鼓错开重音。')
  ],cue(153,'minor','lowBrass','1216','11.-215.2 21.-121.5','KTKT-TKTT','布雷母舰的号令用三连急击起步，最后一组下沉。'),'1-535-121 4-144-545',
    'horn','-51--351. 41-4.1-54','KSKTKK-ST'),

  // 09 · Harbor
  sortie('灯火停航','11211-',[
    cue(112,'phrygian','cello','1216','5...42 2.1..-','K--T--','码头的低弦缓慢滑落，低鼓保持三拍。'),
    cue(124,'minor','cello','1145','1.21-1 2.11-5','KT-T-T','防波堤处低弦用宽音程往返。'),
    cue(134,'phrygian','cello','1241','5-42.1 4-32.1','K-TTKT','夜航时短弓逐拍缩短休止。')
  ],cue(146,'minor','horn','1412','5.1-21 2.1-15','KTK-KT','哨戒舰的高低号声轮番起落，第三拍战鼓反击。'),'1-3115 5-2252',
    'cello','-1-51- 2-2-52','KTSTKS'),

  // 10 · Reef
  sortie('干扰源','112-111',[
    cue(127,'phrygian','cello','1412','1-11.-2 2-21.-1','K-T-K-T','礁石间低弦反复发出短短信号。'),
    cue(135,'minor','cello','1615','4-421.1 1-211.5','K-T-TKT','水道内断弓将信号接成长串。'),
    cue(144,'phrygian','horn','1214','4..-521 5..-421','KKT-T-T','电台上空号声逐级升高，强拍成对落下。')
  ],cue(157,'phrygian','cello','1152','1-121.5 2-211.1','KTK-TKT','母舰的电报码由相邻两音急切交替，战鼓打乱尾拍。'),'11-1512 22-2423',
    'horn','-1-511- 2-42--3','K-KSTKT'),

  // 11 · Storm
  sortie('穿过雷眼','111121',[
    cue(135,'phrygian','lowBrass','1152','1.15.2 5.421-','KT-TTT','雨带里铜管在战鼓声中向上冲。'),
    cue(144,'phrygian','cello','1415','11-215 21-115','KKTKTT','封锁线低弦连奏，小二度逼近重拍。'),
    cue(148,'phrygian','strings','1125','5...42 4.321-','K--TKT','云隙中拉长第一个高音，再俯冲回低音。')
  ],cue(162,'minor','lowBrass','1215','15-211 41-215','KTTKKT','巡航机俯冲时铜管冲上八度，后半句由双重鼓推动。'),'1.5212 1.4544',
    'cello','-152-5 444-14','KTSSKK'),

  // 12 · Snow
  sortie('冻土震击','11211-11',[
    cue(116,'phrygian','cello','1215','1.1.-2.. 2.1.-5..','K--TK-T-','冻土农庄里每两拍留出一道空隙。'),
    cue(126,'minor','cello','1124','121.-115 211.-215','K--TK-T-','白桦林中短弓沿同一节奏向上移位。'),
    cue(136,'phrygian','strings','1216','4.21-5.. 5.42-1..','K---KTTT','锯木场的高弦与切分军鼓反复交替。')
  ],cue(148,'phrygian','cello','1145','11-215.1 21-115.2','KK-TTK-T','重炮先以两个同音踩实重拍，再用低弦持续施压。'),'1-155121 2-244232',
    'anvil','--1-2-15 2-24-2--','KTKTKSKT'),

  // 13 · Ice
  sortie('冰脊断裂','1-2111',[
    cue(112,'phrygian','tremolo','1145','2...1- 5..21.','K--K-T','浮冰上的震弦保留小二度的长音，末拍军鼓打破平静。'),
    cue(124,'phrygian','cello','1241','2-11.5 1-21.1','K-TK-T','冰面航路的短弓在四级音前刻意停顿。'),
    cue(134,'phrygian','horn','1412','4..21. 5.421-','KT-TKT','破冰港短号从高处下沉，冰面下传来连鼓。')
  ],cue(146,'minor','lowBrass','1615','1..1-2 2-2115','K-TKKT','破冰舰先用长低音压住节奏，再以三次齐奏撞开浮冰。'),'1-1513 4-1442',
    'cello','--51-1 4.-14-','KTKSST'),

  // 14 · Alpine
  sortie('山巅火网','111121',[
    cue(123,'phrygian','horn','1615','5.1..2 4.21..','K-T-T-','山脚圆号在第三拍拉开长音。'),
    cue(133,'minor','cello','1214','2-2115 1-1215','KTT-T-','索道上短弓交替爬升，战鼓从弱拍接入。'),
    cue(142,'phrygian','strings','1152','5..421 4..321','K-TKTT','观测台上高弦从五级音快速向下折返。')
  ],cue(154,'minor','horn','1415','4-4211 5-5215','K-KTTT','火控站用两组向上攀升的短号锁住节拍。'),'14-441 22-522',
    'strings','-441-4 5-225-','KTSKST'),

  // 15 · Blackout
  sortie('午夜电弧','12111211-1',[
    cue(119,'phrygian','tremolo','1415','1...2.1-5. 2...1.2-1.','K---TT-K-T','停电街区由一声钟鸣引出低半音回响。'),
    cue(130,'phrygian','cello','1125','1.11-21-15 2.21-11-15','K--TK--TKT','水塔下低弦三音一组，隔拍向远处回荡。'),
    cue(142,'phrygian','cello','1215','211-15.211 115-21.115','KT--TK-TKT','车站的短弓模仿并排行驶的轮轴。')
  ],cue(152,'phrygian','lowBrass','1124','21.-211215 11.-121125','KTKTT-KTKT','电力专列两组三音交错，后四音连续撞向下一拍。'),'2.424-2324 1.515-1215',
    'cello','-2--24-245 1-15--5-15','KKTSKSTSKT'),

  // 16 · Delta
  sortie('水上堡垒','11-112',[
    cue(123,'phrygian','cello','1124','1..21. 5..42.','K--TT-','支流汇合时两组三连低弦此起彼伏。'),
    cue(132,'minor','cello','1216','211-15 121-21','K-TTKT','栈桥上断奏跳回低音，军鼓把两段接起来。'),
    cue(142,'phrygian','horn','1145','1.152- 4.211-','KTTK-T','疏散水道里的圆号逐拍上行。')
  ],cue(154,'minor','lowBrass','1241','1-21.5 4-21.1','KKTTKT','浮动要塞的两翼以宽音程对答，低鼓连续压拍。'),'151-35 144-41',
    'lowBrass','-51-35 4.-144','KTKSTK'),

  // 17 · City
  sortie('街垒反击','111112-1',[
    cue(128,'phrygian','lowBrass','1241','5..1-2.1 4..2-1.5','K---T-KT','坡路上铜管拖长首拍，切分后向上突进。'),
    cue(136,'minor','strings','1412','4.21.5.- 5.42.1.-','K--TT-KT','市场穹顶下两次回旋的高弦留下短暂回声。'),
    cue(146,'phrygian','cello','1615','11-215.1 21-115.2','KT--KTKT','石桥上的短弓沿两侧交错进入。')
  ],cue(156,'minor','lowBrass','1214','4-42-115 1-15-211','KTKKT-TT','城防炮口轮番发亮，铜管在两个休止之间蓄力。'),'4.41-144 1.51-153',
    'cello','-414-414 15-13-51','KKSTKS-T'),

  // 18 · Radar
  sortie('回旋频带','1-12111',[
    cue(132,'phrygian','cello','1214','1-11.-2 2-21.1-','K-T-T-K','壕沟里的低弦只发出半截信号。'),
    cue(142,'minor','cello','1152','4-421.1 1-121.5','KT-TK-T','跑道两侧的断弓补上信号缺口。'),
    cue(148,'phrygian','tremolo','1415','21-115. 11-215.','K-TKTTT','雷达旋转时震弦往复扫描同一音域。')
  ],cue(162,'phrygian','cello','1125','1-21-15 2-11-21','K-TK-TT','圆盘转动时高弦泛音左右应答，七拍低弦用半音交替逼近。'),'151-215 242-324',
    'strings','-151-51 2-422-4','KKSTKTS'),

  // 19 · Port
  sortie('破阵舰首','1111211-',[
    cue(126,'phrygian','lowBrass','1125','1..1-5.2 2..1-4.1','K--TK--T','仓区的号令下移一级，回到海战主题。'),
    cue(134,'minor','cello','1215','11.2-115 21.1-215','KT-KT-TT','船台下低弦紧咬鼓点，模仿装甲钢板的振动。'),
    cue(146,'phrygian','horn','1124','5.4-21.5 4.2-11.1','KT--KTTT','外海防线由圆号快速应答两次。')
  ],cue(158,'minor','lowBrass','1216','1-51.-21 2-41.-15','KKTTK-TK','护航舰以短促号角冲散队列，两次重拍分隔舷炮。'),'151-1335 252-2442',
    'horn','-1-35.11 2-2.2-54','KTKSKKST'),

  // 20 · Cloud
  sortie('云层巨影','1111-2111',[
    cue(120,'phrygian','cello','1216','1...21... 2..1-5...','K--T--K-T','丘陵上三组低弦长音随着风车回转。'),
    cue(130,'phrygian','horn','1145','2..11.5.- 5..42.1.-','K--K--T-T','云海上圆号越过小二度，收在短促的低音上。'),
    cue(142,'phrygian','cello','1241','211-15.21 115-21.15','KT-TK-TKT','夜间机场的跑道灯化为三组急促短弓。')
  ],cue(151,'minor','horn','1412','1..15.-21 2..11.-15','K--KT-KTT','低音铜管随飞艇起伏，圆号跨过三组重拍，反击时由高弦抢拍。'),'1-153-151 4-413-414',
    'lowBrass','-1.5.-1.5 4..-3.4-3','KKTK-STKS'),

  // 21 · Dawn
  sortie('最后调令','112111-121',[
    cue(134,'phrygian','cello','1412','1.11.-5..2 2.21.-1..5','K---KT-T-T','晨雾中低弦逐步堆高，在末拍提前抢入。'),
    cue(144,'minor','cello','1615','2-211.5211 1-115.2115','KT--KTT-KT','油库上方的短弓在低七级和主音间跳转。'),
    cue(150,'phrygian','lowBrass','1214','4..21-1152 1..52-2115','KT-T-TK-TT','联合机场的铜管连续上扬，向高音区集结。')
  ],cue(160,'phrygian','cello','1152','11-215.121 21-115.215','KKTTK-TKTT','调度车把五拍压成前短后长的急促履带声。'),'1-15121531 2-24232442',
    'anvil','-15-1--251 22--4-2-42','KTKTSKSKTS'),

  // 22 · Return
  sortie('钢铁终章','11111211',[
    cue(136,'phrygian','horn','1152','1...2.1- 5...42.1','K---KTTT','旧城重现首关起飞号，用低音半音下行回应战鼓。'),
    cue(142,'minor','strings','1415','4.21.5.- 5.42.1.-','KT-TK-TT','撤离走廊的高弦两次攀升，再向低音收束。'),
    cue(150,'phrygian','cello','1125','211.15-2 115.21-5','KT-T-KTT','最后防线把起飞号倒转，短弓在尾拍停顿。'),
    cue(154,'minor','lowBrass','1215','1.11-5.2 2.21-1.5','K--TKTKT','云隙里的铜管先拉开间距，再将末拍接成齐奏。')
  ],cue(166,'phrygian','lowBrass','1124','1.1-5.21 4.4-2.15','K-T-KTTT','铁砧与低铜管交替踏步，半血后弦乐冲锋，决战号令重现首关的起飞主题。'),'1-531351 1-444125',
    'anvil','-1-1--51 4--44--1','KKSTKTSK','1...2.1- 5..421.5')
]

// Route call, enemy answer and field-drum sticking. Each cell is an eighth.
// Uppercase strokes are accented, lowercase strokes are ghost notes.
// The call returns under a different bass on the approach to the objective.
export const fieldOrders=[
  ['horn',    '1...2.1-', 'lowBrass','1.1-5.21', 'L-r-Lrr-'], // valley / bomber engines
  ['cello',   '1-53-2',   'lowBrass','11-21-',   'L-rR-r'],   // forest / armoured car
  ['horn',    '1..-21',   'brass',   '1-25-1',   'L-rR-l'],   // wheat / twin booms
  ['cello',   '12-55.1',  'lowBrass','1.2.115',  'L-R-lrR'],  // canal gates
  ['lowBrass','1.51-3.5', 'cello',   '11-55-21', 'L-lRR-r-'], // furnaces / platform
  ['cello',   '15-315-315', 'lowBrass','11-211-251','L-rRL-rRll'], // railway
  ['horn',    '5..21.',   'lowBrass','1.55.1',   'L--R-l'],   // fog / broadside
  ['cello',   '1.53.15.3','brass',   '115-451.5','L-rR-rLlr'],// mine belts
  ['horn',    '1.52.2',   'cello',   '15-12-',   'L-lrR-'],   // harbour lights
  ['cello',   '12-11-5',  'horn',    '1-22115',  'Lr-R-Lr'],  // radio carrier
  ['brass',   '15.125',   'strings', '542211',   'LrrRl-'],   // cyclone / dive
  ['horn',    '1..31.5-', 'lowBrass','11-2-411', 'Llr-L-R-'], // birch / tracked artillery
  ['strings', '3.454.',   'horn',    '1..551',   'L--rlR'],   // icebreaker
  ['horn',    '5.11..',   'brass',   '45.51.',   'L-R-lr'],   // mountain fire control
  ['cello',   '1.21.211-5','lowBrass','12-12-1125','Lr-Rl-LrR-'], // night train
  ['cello',   '3.15.3',   'horn',    '15-15-',   'L-lRrr'],   // river fortress
  ['brass',   '5.-11.25', 'lowBrass','4-1.4415', 'L-rR-Lrl'], // street batteries
  ['strings', '1-351-2',  'cello',   '121-215',  'L-Rr-lR'],  // circling scout
  ['horn',    '15..1-25', 'brass',   '1-511-53', 'Lr-RL-rR'], // convoy
  ['strings', '1..5..2..','lowBrass','1..4.53.1','L--RrlR-l'],// airship
  ['cello',   '15-315-215','lowBrass','11-55-1152','LrL-Rrl-LR'], // command vehicle
  ['brass',   '1..21.15', 'horn',    '1...2.1-', 'LlrRLrrL']  // recall the opening call
]

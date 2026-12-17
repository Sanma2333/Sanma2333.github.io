(() => {
  "use strict";

  const labs = [
    ["01", "寄存器实验", "SW → DBUS → ER → RF → DBUS"],
    ["02", "运算器实验", "DR1 / DR2 → ALU → DBUS"],
    ["03", "双端口 RAM", "AR1 / AR2、左读写口、右取指口"],
    ["04", "数据通路实验", "RF、DR2、ALU、RAM、ER 共用总线"],
    ["05", "微程序控制器", "微地址、条件判断、下一地址"],
    ["06", "CPU 执行指令", "取指 → 译码 → 执行 → 写回"]
  ];
  const labInfo = [
    {title:"实验一：寄存器实验", summary:"把开关上的数经 DBUS、ER 写入 RF，再用 B 读口送回 DBUS。", note:"ER 是写 RF 前的暂存器；RF 内才是 R0～R3。模拟器在 QD 的 T4 更新 ER、T2 更新 RF。"},
    {title:"实验二：运算器实验", summary:"练习给 DR1/DR2 装数，选择 ALU 功能并观察 DBUS 与 C/Z。", note:"DR1、DR2 是运算器模块里 ALU 前的两个独立数据暂存寄存器：DR2 接 A，DR1 接 B；它们不属于 RF，也不在 74LS181 内。"},
    {title:"实验三：双端口存储器", summary:"分别操作 RAM 左端口数据、右端口指令通道，以及 AR1/AR2 地址寄存器。", note:"左口：CEL=1 时使能，LRW=1 读、0 写；右口 CER=1 只读并经 INS/IBUS 送 IR。AR1/AR2 保存地址，不保存数据。"},
    {title:"实验四：数据通路", summary:"连接 SW、RF、DR2、ALU、RAM 左口、AR1、ER，观察完整数据搬运。", note:"本实验固定 M2=0、ALU 直通 A；RF 的 A/RD 口先把数据送入 DR2，ALU 再把它送到 DBUS。注意 DBUS 同一时刻不能有多个输出源。"},
    {title:"实验五：微程序控制器", summary:"你在检查“自动指挥员怎样依次下命令”：假装输入一条机器指令，每按一次 QD，只查看它执行的下一条微指令。", note:"本实验主要看 μAR 微地址、下一地址和控制信号，不要求算出最终数据。微命令是一个控制动作，微指令是一组同时发出的微命令，微程序是完成一条机器指令所需的微指令序列。"},
    {title:"实验六：CPU 组成与机器指令", summary:"把实验五的“指挥员”真正接到 RF、ALU、RAM、PC、IR 上，运行 9 字节程序并观察取指、译码、执行和写回。", note:"DP 单拍每次只走一条微指令，适合看内部动作；DZ 单指每次完成一整条机器指令，适合看寄存器和 RAM 的变化。最终应得到 R0=A7H、R3=01H、RAM[60H]=01H。"}
  ];
  const names = ["SW_BUS","RS_BUS","WRD","WR0","WR1","RS0","RS1","RD0","RD1","CEL","LRW","LDAR1","LDAR2","LDIR","LDDR1","LDDR2"];
  const bit = (n, p) => (n >> p) & 1;
  const hex = n => (Number(n) & 255).toString(16).toUpperCase().padStart(2,"0") + "H";
  const binary = n => (Number(n) & 255).toString(2).padStart(8,"0");
  const hashLab=/^#lab([1-6])$/.exec(location.hash);
  const state = {lab:hashLab?Number(hashLab[1])-1:0,sw:0,k:Array(16).fill(0),regs:[0,0,0,0],er:0,dr1:0,dr2:0,ram:Array(256).fill(0),ar1:0,ar2:0,ir:0,pc:0,c:0,z:0,mu:0,log:[],mode:"micro",running:false,cpuReady:false,program:[0x58,0x5d,0x04,0x94,0x3e,0x1b,0x4b,0x60,0x84]};
  const $ = id => document.getElementById(id);
  const tabs = $("lab-tabs");
  const content = $("lab-content");

  function log(phase, message) {
    state.log.unshift({phase,message});
    state.log = state.log.slice(0,14);
  }
  function busFor(lab) {
    const s=state, sources=[];
    if(lab===0 || lab===1 || lab===2 || lab===3){
      if((lab===2?s.k[5]:s.k[0])) sources.push(["SW",s.sw]);
      if(lab===0 && s.k[1]) sources.push(["RF B口",s.regs[s.k[5]+2*s.k[6]]]);
      if(lab===1 && s.k[1]) sources.push(["ALU",alu().value]);
      if(lab===2 && s.k[0] && s.k[1]) sources.push(["RAM左口",s.ram[s.ar1]]);
      if(lab===3){
        if(s.k[1]) sources.push(["RF B口",s.regs[s.k[8]+2*s.k[9]]]);
        if(s.k[2]) sources.push(["ALU",s.dr2]);
        if(s.k[3] && s.k[4]) sources.push(["RAM左口",s.ram[s.ar1]]);
      }
    }
    const conflict=sources.length>1;
    return {sources,conflict,value:sources.length===1?sources[0][1]:null};
  }
  function alu(){
    const a=state.dr2&255,b=state.dr1&255,m=state.k[5]||0,s=state.k[6]+2*state.k[7]+4*state.k[8]+8*state.k[9],cn=state.k[4]||0;
    if(m){const ops=[a&b,a|b,a^b,(~(a|b))&255,a&(~b),a|(~b),(a^b)&255,~a,a,b,0,255,a&b,a|b,a^b,255];const value=ops[s]&255;return {value,carry:0};}
    const operations={0:()=>[a,0],9:()=>{const v=a+b;return [v&255,v>255?1:0]},6:()=>[(a-b)&255,a>=b?1:0],15:()=>[a,0]};
    const [value,carry]=(operations[s]||(()=>[a,0]))();return {value,carry};
  }
  function panel(rows){return `<div class="control-list">${rows.map(r=>`<div class="control"><span class="control-label">${r[0]}<small>${r[2]||""}</small></span>${r[1]}</div>`).join("")}</div>`;}
  function toggle(label,desc,key,group="k") {const value=group==="k"?state.k[key]:group==="swbit"?bit(state.sw,key):state[key];return `<button class="toggle ${value?"on":""}" data-toggle="${group}" data-key="${key}" aria-pressed="${!!value}">${value?"1 · ON":"0 · OFF"}</button>`;}
  function numberInput(label,value,attr,min=0,max=255){return `<label>${label}<input class="number" type="number" min="${min}" max="${max}" value="${value}" data-input="${attr}"></label>`;}
  function card(title,body,tag=""){return `<section class="card"><h3>${title}${tag?`<span class="tag ${tag.includes("固定")?"purple":""}">${tag}</span>`:""}</h3>${body}</section>`;}
  function device(name,value,detail,changed=false){return `<div class="device ${changed?"changed":""}"><b>${name}</b><strong>${value}</strong><small>${detail||""}</small></div>`;}
  function busPanel(lab){const bus=busFor(lab);const sourceNames=lab===0?["SW","RF B口"]:lab===1?["SW","ALU"]:lab===2?["SW","RAM左口"]:["SW","RF B口","ALU","RAM左口"];return `<div class="bus"><div class="bus-value">${bus.conflict?"冲突":bus.value===null?"— —H":hex(bus.value)}<small>${bus.conflict?"多个部件同时驱动 DBUS":bus.value===null?"DBUS 当前无有效驱动源":binary(bus.value)}</small></div><div><div class="bus-source">${sourceNames.map(n=>`<span class="${bus.conflict&&bus.sources.some(x=>x[0]===n)?"conflict":bus.sources.some(x=>x[0]===n)?"active":""}">${n}</span>`).join("")}</div><p class="help-text">公共总线：打开一个输出源，其他输出源保持关闭。</p></div></div>`;}
  function logPanel(){return `<div class="timeline"><div class="timeline-head"><h3>实验操作记录</h3><span class="tag">最近 ${state.log.length} 步</span></div><div class="log">${state.log.length?state.log.map(x=>`<div class="log-item"><b>${x.phase}</b><span>${x.message}</span></div>`).join(""):`<div class="empty">还没有操作记录。先拨一个开关或按 QD。</div>`}</div></div>`;}
  function registerPanel(lab){const extras=lab===0?device("ER",hex(state.er),"T4 暂存"):"";return `<div class="device-grid">${state.regs.map((v,i)=>device(`R${i}`,hex(v),`寄存器堆 RF · ${i.toString(2).padStart(2,"0")}`)).join("")}${extras}${lab===1?device("DR1 / B",hex(state.dr1),"运算器暂存")+device("DR2 / A",hex(state.dr2),"运算器暂存"):""}${lab===3?device("ER",hex(state.er),"RF 写回中转")+device("DR2",hex(state.dr2),"运算器暂存")+device("AR1",hex(state.ar1),"RAM 左口地址"):""}</div>`;}
  function switchesPanel(max=8){let html="<div class='switchbank'>";for(let i=max-1;i>=0;i--)html+=`<div class="switchkey"><b>SW${i}</b><small>位权 ${1<<i}</small>${toggle("","",i,"swbit")}</div>`;return html+"</div>";}
  function commonControls(){return `<div class="action-row"><button class="button button-primary" data-action="qd">按 QD · 单步执行</button><button class="button button-quiet" data-action="bus-test">读取当前 DBUS</button></div>`;}
  function renderExp1(){
    const controls=panel([["SW_BUS","", "SW 是否驱动 DBUS"],["RS_BUS","","RF B口是否驱动 DBUS"],["WRD","","T2 将 ER 写入 RF"],["WR 地址","", "选择目标 R0～R3"]].map((r,i)=>[r[0],i<3?toggle(r[0],r[2],i):`<select class="select" data-input="wr"><option>R0</option><option>R1</option><option>R2</option><option>R3</option></select>`,r[2]]));
    const kControls=`<div class="switchbank">${[[0,"SW_BUS"],[1,"RS_BUS"],[2,"WRD"],[3,"WR0"],[4,"WR1"],[5,"RS0"],[6,"RS1"],[7,"RD0"],[8,"RD1"]].map(([k,n])=>`<div class="switchkey"><b>K${k}</b><small>${n}</small>${toggle("","",k)}</div>`).join("")}</div>`;
    const left=card("数据开关 SW",`${numberInput("输入数值（十进制）",state.sw,"sw",0,255)}<p class="help-text">当前：${hex(state.sw)} · 二进制 ${binary(state.sw)}</p>${switchesPanel(8)}<div class="action-row"><button class="button button-quiet" data-action="set-pattern">填入示例：55H</button></div>`);
    const middle=card("共享总线与保存时序",busPanel(0)+`<div class="flow"><span>SW</span><i>→</i><span>DBUS</span><i>→ T4</i><span>ER</span><i>→ T2</i><span>RF</span></div>${commonControls()}${logPanel()}`);
    const right=card("实验一控制台",kControls+`<p class="help-text">固定说明：本模拟器按实验笔记，LDER 固定有效；ER 在每次 QD 的 T4 捕获 DBUS。先选 WR 地址并打开 WRD，再按 QD 在 T2 写入。</p>${registerPanel(0)}<div class="unit"><div class="unit-title">地址选择提示 <span>WR1:WR0</span></div><div class="unit-body"><span class="pill">00<em>R0</em></span><span class="pill">01<em>R1</em></span><span class="pill">10<em>R2</em></span><span class="pill">11<em>R3</em></span></div></div>`);
    return `<div class="grid">${left}${middle}${right}</div>`;
  }
  function renderExp2(){
    const kControls=`<div class="switchbank">${[[0,"SW_BUS"],[1,"ALU_BUS"],[2,"LDDR1"],[3,"LDDR2"],[4,"CN#"],[5,"M"],[6,"S0"],[7,"S1"],[8,"S2"],[9,"S3"]].map(([k,n])=>`<div class="switchkey"><b>K${k}</b><small>${n}</small>${toggle("","",k)}</div>`).join("")}</div>`;
    const left=card("给操作数装数",`${numberInput("SW 输入（十进制）",state.sw,"sw",0,255)}<p class="help-text">${hex(state.sw)} · ${binary(state.sw)}</p>${switchesPanel(8)}<p class="help-text">打开 SW_BUS，再打开对应 LDDR，按 QD：T3 下降沿锁存。</p><div class="action-row"><button class="button button-quiet" data-action="load-dr1">SW → DR1 = AAH</button><button class="button button-quiet" data-action="load-dr2">SW → DR2 = 55H</button></div>`);
    const operations=`<div class="unit"><div class="unit-title">ALU 功能速选 <span>M、S3:S0、CN#</span></div><div class="segmented">${[["直通 A",0,0,1],["A+B",0,9,1],["A−B",0,6,0],["A AND B",1,11,1]].map(([n,m,s,cn])=>`<button data-op="${n}">${n}</button>`).join("")}</div></div>`;
    const middle=card("运算器模块：DR1、DR2、ALU",registerPanel(1)+`<div class="unit"><div class="unit-title">ALU 输入约定 <span class="tag purple">运算器模块，不属于 RF</span></div><div class="unit-body"><span class="pill">DR2 → A<em>${hex(state.dr2)}</em></span><span class="pill">DR1 → B<em>${hex(state.dr1)}</em></span><span class="pill">A − B = DR2 − DR1</span></div></div>${operations}<div class="action-row"><button class="button button-primary" data-action="compute">计算并更新 C/Z</button></div>${busPanel(1)}<div class="unit-body"><span class="pill">C：${state.c}</span><span class="pill">Z：${state.z}</span><span class="pill">当前结果：${hex(alu().value)}</span></div>${logPanel()}`);
    const right=card("K 开关与时序",kControls+`<p class="help-text">K0=SW_BUS；K1=ALU_BUS；K2/K3=LDDR1/2；K4=CN#；K5=M；K9～K6=S3～S0。固定 M1=M2=1 时从 DBUS 装数。</p>${commonControls()}`);
    return `<div class="grid">${left}${middle}${right}</div>`;
  }
  function renderExp3(){
    const mem=Array.from({length:32},(_,i)=>`<div class="memory-cell ${i===state.ar1?"current":""}"><small>${hex(i)}</small><b>${hex(state.ram[i])}</b></div>`).join("");
    const controls=`<div class="switchbank">${[[0,"CEL"],[1,"LRW"],[2,"CER"],[3,"LDAR1"],[4,"LDAR2"],[5,"SW_BUS"],[6,"LDIR"]].map(([k,n])=>`<div class="switchkey"><b>K${k}</b><small>${n}</small>${toggle("","",k)}</div>`).join("")}</div>`;
    const left=card("面板输入 SW",`${numberInput("SW 地址/写入字节",state.sw,"sw",0,255)}<p class="help-text">当前 SW = ${hex(state.sw)}。通过 SW_BUS 送 DBUS，按 QD 装地址或触发保存。</p>${switchesPanel(8)}<div class="unit"><div class="unit-title">双端口地址</div><div class="unit-body"><span class="pill">AR1 = ${hex(state.ar1)}<em>左口数据</em></span><span class="pill">AR2 = ${hex(state.ar2)}<em>右口指令</em></span><span class="pill">IR = ${hex(state.ir)}<em>当前指令</em></span></div></div>`);
    const middle=card("双端口 RAM 与 DBUS",busPanel(2)+`<div class="device-grid">${device("RAM 左端口",state.k[9]?(state.k[10]?hex(state.ram[state.ar1]):"写入使能"):"未选中","CEL=1；LRW=1读、0写")}${device("RAM 右端口",state.k[2]?hex(state.ram[state.ar2]):"未选中","CER=1，只读")}${device("INS / IBUS",state.k[2]?hex(state.ram[state.ar2]):"— —H","右口输出")}${device("IR",hex(state.ir),"LDIR 时装入")}</div><div class="action-row"><button class="button button-primary" data-action="qd">按 QD · 执行一个时钟周期</button><button class="button button-quiet" data-action="bus-test">读取 DBUS</button></div>${logPanel()}`);
    const right=card("RAM 控制与存储内容",controls+`<p class="help-text">K0=CEL，K1=LRW，K2=CER，K3=LDAR1，K4=LDAR2，K5=SW_BUS，K6=LDIR。通过左口写控制信号改变 RAM 内容。</p><div class="unit"><div class="unit-title">RAM[00H～1FH] <span>当前地址橙色高亮</span></div><div class="memory-tools"><button class="button button-quiet" data-action="seed-ram">载入示例数据</button><button class="button button-quiet" data-action="clear-ram">清空 RAM</button></div><div class="memory">${mem}</div></div>`);
    return `<div class="grid">${left}${middle}${right}</div>`;
  }
  function renderExp4(){
    const controls=`<div class="switchbank">${[[0,"SW_BUS"],[1,"RS_BUS"],[2,"ALU_BUS"],[3,"CEL"],[4,"LRW"],[5,"LDAR1"],[6,"LDDR2"],[7,"LDER"],[8,"RS0"],[9,"RS1"],[10,"RD0"],[11,"RD1"],[12,"WR0"],[13,"WR1"],[14,"WRD"]].map(([k,n])=>`<div class="switchkey"><b>K${k}</b><small>${n}</small>${toggle("","",k)}</div>`).join("")}</div>`;
    const left=card("SW、RF 与 K 开关",`${numberInput("SW 输入值",state.sw,"sw",0,255)}<p class="help-text">${hex(state.sw)} · ${binary(state.sw)}</p>${switchesPanel(8)}<div class="unit"><div class="unit-title">K 开关映射</div>${controls}<p class="help-text">K8:K9 选择 B口；K10:K11 选择 A口；K12:K13 选择写寄存器。</p></div>`);
    const middle=card("中央数据通路",busPanel(3)+`<div class="flow"><span>RF B口</span><i>→</i><span>DBUS</span><i>→</i><span>RAM 写入</span></div><div class="flow"><span>RF A口</span><i>→</i><span>DR2</span><i>→</i><span>ALU 直通 A</span><i>→</i><span>DBUS</span></div><div class="flow"><span>RAM 读出</span><i>→</i><span>DBUS</span><i>→ T4</i><span>ER</span><i>→ T2</i><span>RF</span></div>${commonControls()}${logPanel()}`);
    const right=card("部件状态与 RAM",registerPanel(3)+`<div class="device-grid">${device("RAM[AR1]",hex(state.ram[state.ar1]),`AR1=${hex(state.ar1)}`)}${device("DBUS",busFor(3).value==null?"— —H":hex(busFor(3).value),"当前总线")}</div><div class="unit"><div class="unit-title">RAM 地址查看</div><div class="memory-tools">${numberInput("设置 AR1（可直接输入）",state.ar1,"ar1",0,255)}<button class="button button-quiet" data-action="set-ar1">设置 AR1</button></div><p class="help-text">简化观察窗口（AR1 周围地址）</p><div class="memory">${Array.from({length:16},(_,j)=>{const a=(state.ar1&0xf0)|j;return `<div class="memory-cell ${a===state.ar1?"current":""}"><small>${hex(a)}</small><b>${hex(state.ram[a])}</b></div>`}).join("")}</div></div>`);
    return `<div class="grid">${left}${middle}${right}</div>`;
  }
  const instrNames={0:"ADD",1:"SUB",3:"AND",4:"STA",5:"LDA",6:"STP",8:"JMP",9:"JC"};
  const instSeq={0:[0x10,0x3b,0x34,0x0f],1:[0x11,0x3a,0x34,0x0f],3:[0x13,0x38,0x34,0x0f],4:[0x14,0x35,0x0f],5:[0x15,0x36,0x34,0x0f],6:[0x16],8:[0x18,0x0f],9:[0x19,0x0f]};
  const controlAt={0x10:"LDDR1、LDDR2",0x3b:"M=0、S=1001（ADD）",0x11:"LDDR1、LDDR2",0x3a:"M=0、S=0110（SUB）",0x13:"LDDR1、LDDR2",0x38:"M=1、S=1011（AND）",0x15:"LDAR1：RF 地址 → AR1",0x36:"CEL/LRW=读 RAM；LDER",0x14:"LDAR1：RF 地址 → AR1",0x35:"CEL/LRW=写 RAM",0x34:"ALU_BUS、LDER、WRD：写回 RF",0x0f:"机器指令结束",0x16:"TJ=1：停机",0x18:"PC ← R[Rs]",0x19:"检查进位标志 C",0x1f:"PC ← PC + 位移量"};
  function guide5Steps(){return [
    {title:"先弄清实验目标",do:"这一实验先不关心最后算出多少，而是检查控制器能不能按顺序发出微指令。先看右侧的 μAR、下址和控制信号说明。",look:"看“当前微指令与转移”栏。μAR 表示现在执行到哪一条微指令。",why:"先把关注点从数据值切换到控制顺序，才不会把实验五误当成普通运算实验。"},
    {title:"复位到统一起点 00H",do:"点击控制面板里的“回到 00H”。真实实验机上对应先按 CLR#，并设置 DP=1、DZ=0。",look:`确认当前微地址显示 ${hex(state.mu)}；正确起点应为 00H。`,why:"控制器必须从已知入口开始，否则你无法判断后面的微地址为什么出现。"},
    {title:"选择一条测试指令",do:"保持“机器指令译码”，在下拉框先选择 ADD。页面会用 K3～K0 模拟 IR7～IR4。",look:"看 IR7～IR4 是否为 0000，并看路径中是否出现 ADD 的 10H、3BH、34H、0FH。",why:"机器指令的高四位操作码决定控制器进入哪一段微程序。"},
    {title:"走过公共入口",do:"连续按 QD，先观察 00H → 07H → 05H。每按一次只前进一步，不要连续猛按。",look:`当前 μAR=${hex(state.mu)}；同时看“下址”和下面的操作记录。`,why:"不同机器指令在进入各自执行段前，会先经过启动、取指或译码等公共步骤。"},
    {title:"跟踪 ADD 的四个微步骤",do:"继续按 QD，依次寻找 10H、3BH、34H、0FH。每到一个地址，读它旁边的控制动作。",look:"10H 装操作数；3BH 让 ALU 加法；34H 写回；0FH 表示本条机器指令结束。",why:"这一步证明一条 ADD 不是一个瞬间动作，而是多条微指令合作完成。"},
    {title:"验证 JC 的条件分支",do:"下拉框改选 JC。先让 K5(C)=0 走一次，再点击 K5 变成 1、回到 00H 后再走一次。",look:"C=0 时应为 19H→0FH；C=1 时中间多出 1FH。",why:"下一微地址不一定只是顺序加一，也可以由 C 等外部条件决定。"},
    {title:"观察 KRD 与 KWE 循环",do:"分别点击“KRD 读存储器”和“KWE 写存储器”，回到 00H 后逐次按 QD。",look:"KRD 看 00→17→3F→3E；KWE 看 00→27→3D→3C。",why:"微程序控制器不只执行机器指令，也负责控制台的读写存储器功能。"},
    {title:"完成实验五总结",do:"任选 ADD、LDA、STA、JC，尝试不看提示说出每个微地址正在命令哪个部件做什么。",look:"你应能同时说明“当前地址、主要控制动作、为什么转到下一地址”。",why:"能解释控制顺序，比死背一串十六进制地址更重要。"}
  ];}
  function guide6Steps(){return [
    {title:"先弄清整机实验目标",do:"实验六让实验五的控制器真正指挥 RF、ALU、RAM、PC 和 IR。先浏览中间的整机状态，不要急着连续运行。",look:"找到 PC、IR、μAR、R0～R3、AR1/AR2、DR1/DR2、ER 和 RAM[60H]。",why:"后面每一步的数据变化，都要在这些部件中找到原因。"},
    {title:"复位并装入样例",do:"点击“复位并重装样例”。这相当于完成真实实验中的寄存器设置、程序写入和数据写入。",look:"确认 PC=00H、R2=60H、R3=61H、RAM[60H]=24H、RAM[61H]=83H。",why:"程序把 R2、R3 当作数据地址；初值不正确，后面所有结果都会跟着错误。"},
    {title:"检查九个程序字节",do:"查看左侧 RAM[00H～08H]，先不要修改。核对开头 58H、5DH、04H，结尾 60H、84H。",look:"每行同时显示地址、机器码和译码名称；当前执行过的指令行会高亮。",why:"CPU 只认识机器码。先确认程序正确，才能把故障定位到执行过程而不是输入阶段。"},
    {title:"用 DP 单拍观察取指",do:"选择“DP·单微指令”，逐次按 QD。先慢慢走过公共的 00H、07H、05H。",look:`重点看 PC=${hex(state.pc)}、IR=${hex(state.ir)}、AR2 和 μAR=${hex(state.mu)}。IR 应先取得 58H。`,why:"取指就是 PC 给地址、RAM 右口读机器码、IR 保存机器码；所有机器指令都从这里开始。"},
    {title:"跟踪第一条 LDA",do:"继续按 QD，寻找 LDA 的 15H、36H、34H、0FH。",look:"AR1 应变成 60H；RAM[60H] 的 24H 经过 ER 写入 R0。",why:"这一步把实验三的 RAM、实验一的 ER/RF 与实验五的控制序列真正连在了一起。"},
    {title:"切换 DZ 单指观察结果",do:"选择“DZ·单机器指令”。现在每按一次 QD 会完成一整条机器指令，逐条执行并阅读操作记录。",look:"第二条 LDA 后 R1=83H；ADD 后 R0=A7H；AND 后 R2 仍为 60H；SUB 后 R3=01H。",why:"单指模式隐藏一条指令内部的微步骤，适合观察机器指令对数据的整体影响。"},
    {title:"观察 STA 与 STP",do:"继续单指直到执行 STA 和 STP。不要在看到停机前重复复位。",look:"STA 后 RAM[60H]=01H；STP 后操作记录显示 TJ=1、CPU 停机。",why:"STA 验证 RF→RAM 数据通路；STP 验证控制器能够结束程序。"},
    {title:"连续运行并核对终值",do:"复位并重装样例，然后点击“连续运行”，等程序停在 STP。",look:"最终应为 R0=A7H、R1=83H、R2=60H、R3=01H、RAM[60H]=01H。",why:"连续运行正确，说明取指、译码、执行、写回和程序转移能够整体配合。"}
  ];}
  function guidePanel(kind,steps){
    const key=kind===5?"guide5":"guide6",index=Math.max(0,Math.min(steps.length-1,state[key]||0)),step=steps[index];
    return `<aside class="guide-card"><div class="guide-title"><div><p class="eyebrow">BEGINNER GUIDE</p><h3>实验${kind===5?"五":"六"}新手指导</h3></div><span>${index+1} / ${steps.length}</span></div><div class="guide-progress"><i style="width:${((index+1)/steps.length)*100}%"></i></div><div class="guide-list">${steps.map((s,i)=>`<button class="${i===index?"active":""} ${i<index?"done":""}" data-guide-step="${kind}:${i}"><span>${i<index?"✓":i+1}</span><b>${s.title}</b></button>`).join("")}</div><div class="guide-detail"><span class="guide-label">现在要做什么</span><p>${step.do}</p><span class="guide-label blue">这一步看哪里</span><p>${step.look}</p><span class="guide-label orange">这一步的意义</span><p>${step.why}</p></div><div class="guide-nav"><button class="button button-quiet" data-guide-nav="${kind}:-1" ${index===0?"disabled":""}>← 上一步</button><button class="button button-primary" data-guide-nav="${kind}:1" ${index===steps.length-1?"disabled":""}>下一步 →</button></div><p class="guide-tip">提示：指导页不会自动替你操作。按照文字点击右侧实验面板，再回来进入下一步。</p></aside>`;
  }
  function renderExp5(){
    const seq=state.microSeq||[0x00];
    const operation=state.k[0]+2*state.k[1]+4*state.k[2]+8*state.k[3];
    const mode=state.consoleMode||"instr";
    const controls=`<div class="switchbank">${[[0,"IR4"],[1,"IR5"],[2,"IR6"],[3,"IR7"],[4,"TJI"],[5,"C"]].map(([k,n])=>`<div class="switchkey"><b>K${k}</b><small>${n}</small>${toggle("","",k)}</div>`).join("")}</div>`;
    const s=seq.map((m,i)=>`<span class="pill ${i===state.microIndex?"changed":""}">${hex(m)}${m===state.mu?" ← 当前":""}</span>`).join("");
    const left=card("控制台与测试输入",`<div class="unit-title">测试路径</div><div class="segmented"><button data-console="instr" class="${mode==="instr"?"selected":""}">机器指令译码</button><button data-console="krd" class="${mode==="krd"?"selected":""}">KRD 读存储器</button><button data-console="kwe" class="${mode==="kwe"?"selected":""}">KWE 写存储器</button></div><p class="help-text">机器指令操作码由 K3:K0 提供，K5 模拟 C。K4(TJI) 测试时保持 0。</p>${controls}<div class="action-row"><button class="button button-primary" data-action="qd">按 QD · 前进一步</button><button class="button button-quiet" data-action="reset-micro">回到 00H</button></div><div class="field-row">${numberInput("KRD/KWE 起始地址",state.sw,"sw",0,255)}<select class="select" data-input="micro-op">${Object.entries(instrNames).map(([op,n])=>`<option value="${op}" ${Number(state.testOpcode??0)===Number(op)?"selected":""}>${n}</option>`).join("")}</select></div>`);
    const middle=card("当前微指令与转移",`<div class="unit"><div class="unit-title">当前微地址 <span class="tag purple">CM4～CM0 概念模型</span></div><div class="micro">${hex(state.mu)}</div><p class="help-text">${controlAt[state.mu]||"此地址无本模型列出的控制输出"}</p><div class="unit-body">${s}</div></div><div class="device-grid">${device("IR7～IR4",(operation&15).toString(2).padStart(4,"0"),instrNames[operation]||"未知操作码")}${device("C 条件",String(state.k[5]||0),"JC 分支输入")}${device("微地址位置",`${Math.max(0,state.microIndex+1)} / ${seq.length}`,"当前跟踪序列")}${device("时序",state.dp?"单拍 DP":"单步","每次 QD 推进一条")}</div><div class="unit"><div class="unit-title">当前路径上的微地址</div><div class="unit-body">${s}</div></div>${logPanel()}`);
    const right=card("字段含义与序列",`<div class="device-grid">${device("μAR",hex(state.mu),"微地址寄存器")}${device("下址",hex(seq[Math.min(state.microIndex+1,seq.length-1)]||0),"P 字段和条件逻辑")}${device("IR 输入",hex(operation<<4),"K3:K0 模拟 IR7:IR4")}${device("DP / DZ",state.dp?"1 / 0":"0 / 1","单拍 / 单指")}</div><p class="help-text">指令微程序（按笔记）：ADD 10→3B→34→0F；SUB 11→3A→34→0F；AND 13→38→34→0F；LDA 15→36→34→0F；STA 14→35→0F；JC C=1 时 19→1F→0F，C=0 时 19→0F。</p><p class="help-text">KRD：00→17→3F→3E 循环；KWE：00→27→3D→3C 循环。每次 QD 推进当前序列。</p>`);
    return `<div class="guided-layout">${guidePanel(5,guide5Steps())}<div class="grid guided-main">${left}${middle}${right}</div></div>`;
  }
  function decode(ins){const op=(ins>>4)&15,rs=(ins>>2)&3,rd=ins&3;return {op,rs,rd,name:instrNames[op]||"未知",byte:ins&255};}
  function buildMicroSequence(d){const base=(instSeq[d.op]||[0x0f]).slice();if(d.op===9&&state.c)base.splice(1,0,0x1f);return [0x00,0x07,0x05,...base,0x05];}
  function executeCpuInstruction(){
    const s=state,pending=s.pendingInstruction||{pc:s.pc&255,ins:s.ram[s.pc&255]&255},pc=pending.pc&255,ins=pending.ins&255,d=decode(ins);s.ir=ins;s.pc=(pc+1)&255;
    const a=s.regs[d.rd]&255,b=s.regs[d.rs]&255;let result=0,desc="";
    if(d.op===5){const address=b;s.ar1=address;result=s.ram[address]&255;s.er=result;s.regs[d.rd]=s.er;desc=`LDA R${d.rd},[R${d.rs}]：AR1=${hex(address)}，RAM[${hex(address)}] → ER → R${d.rd}，值 ${hex(result)}`;}
    else if(d.op===0){const wide=a+b;result=wide&255;s.c=wide>255?1:0;s.z=result===0?1:0;s.dr2=a;s.dr1=b;s.er=result;s.regs[d.rd]=s.er;desc=`ADD R${d.rd},R${d.rs}：DR2(A)=${hex(a)} + DR1(B)=${hex(b)} → DBUS → ER → ${hex(result)}；C=${s.c}, Z=${s.z}`;}
    else if(d.op===1){result=(a-b)&255;s.c=a>=b?1:0;s.z=result===0?1:0;s.dr2=a;s.dr1=b;s.er=result;s.regs[d.rd]=s.er;desc=`SUB R${d.rd},R${d.rs}：${hex(a)} − ${hex(b)} → DBUS → ER → ${hex(result)}；C=${s.c}, Z=${s.z}`;}
    else if(d.op===3){result=a&b;s.z=result===0?1:0;s.dr2=a;s.dr1=b;s.er=result;s.regs[d.rd]=s.er;desc=`AND R${d.rd},R${d.rs}：${hex(a)} AND ${hex(b)} → DBUS → ER → ${hex(result)}；Z=${s.z}`;}
    else if(d.op===4){const address=b,value=a;s.ar1=address;s.ram[address]=value;desc=`STA R${d.rd},[R${d.rs}]：RAM[${hex(address)}] ← ${hex(value)}`;}
    else if(d.op===9){const displacement=ins&15;if(s.c){s.pc=(s.pc+displacement)&255;desc=`JC +${displacement}：C=1，跳转到 ${hex(s.pc)}`;}else desc=`JC +${displacement}：C=0，不跳转，PC=${hex(s.pc)}`;}
    else if(d.op===8){const target=b;s.pc=target;desc=`JMP [R${d.rs}]：PC ← ${hex(target)}`;}
    else if(d.op===6){s.stopped=true;desc="STP：TJ=1，CPU 停机。按复位可重新运行。";}
    else desc=`未知操作码 ${hex(ins)}，跳过。`;
    s.lastInstruction=desc;s.lastDecoded=`${d.name} · ${hex(ins)} · PC=${hex(pc)}`;log("执行",desc);
  }
  function renderExp6(){
    const mode=state.cpuMode||"micro";
    const prog=state.program.map((v,i)=>`<div class="program-row ${i===((state.pc-1)&255)?"current":""}"><span>${hex(i)}</span><input class="number" type="number" min="0" max="255" value="${v}" data-program="${i}" aria-label="地址 ${hex(i)} 的机器码"><span class="machine-code">${decode(v).name} · ${decode(v).rs}${decode(v).rd}</span><span>${hex(v)}</span></div>`).join("");
    const left=card("运行模式与程序",`<div class="segmented"><button data-cpumode="micro" class="${mode==="micro"?"selected":""}">DP · 单微指令</button><button data-cpumode="instruction" class="${mode==="instruction"?"selected":""}">DZ · 单机器指令</button></div><div class="action-row"><button class="button button-primary" data-action="qd">按 QD · ${mode==="micro"?"推进微步骤":"执行一条指令"}</button><button class="button button-quiet" data-action="run">连续运行</button><button class="button button-quiet" data-action="stop">停止</button></div><div class="action-row"><button class="button button-quiet" data-action="reset-cpu">复位并重装样例</button><button class="button button-quiet" data-action="seed-cpu">恢复程序字节</button></div><div class="unit"><div class="unit-title">样例程序 RAM[00H～08H] <span>点输入框编辑机器码</span></div>${prog}</div><p class="help-text">程序地址 00H～08H；示例寄存器 R2=60H、R3=61H，RAM[60H]=24H、RAM[61H]=83H。</p>`);
    const middle=card("整机状态",`<div class="cpu-state"><span class="pill">PC = ${hex(state.pc)}<em>下一条指令</em></span><span class="pill">IR = ${hex(state.ir)}<em>${state.lastDecoded||"当前指令"}</em></span><span class="pill">μAR = ${hex(state.mu)}<em>${controlAt[state.mu]||"微程序状态"}</em></span><span class="pill">C=${state.c} · Z=${state.z}</span></div>${registerPanel(1)}<div class="device-grid">${device("AR1",hex(state.ar1),"RAM 左口地址")}${device("AR2",hex((state.pc-1)&255),"取指地址")}${device("DR1 / B",hex(state.dr1),"运算器暂存")}${device("DR2 / A",hex(state.dr2),"运算器暂存")}${device("ER",hex(state.er),"写回暂存")}${device("RAM[60H]",hex(state.ram[0x60]),"结果数据")}</div><div class="unit"><div class="unit-title">当前数据路径</div><p class="help-text">PC → AR2 → RAM 右口 → IR → 控制器 → RF → DR1/DR2 → ALU → DBUS → ER → RF；LDA/STA 还会使用 AR1 与 RAM 左口。</p></div><div class="action-row"><button class="button button-quiet" data-action="qd">执行一次 QD</button></div>${logPanel()}`);
    const right=card("部件归属（别混淆）",`<div class="device-grid">${device("RF",state.regs.map((v,i)=>`R${i}:${hex(v)}`).join(" "),"只有 R0～R3")}${device("DR1",hex(state.dr1),"运算器暂存器；接 ALU B")}${device("DR2",hex(state.dr2),"运算器暂存器；接 ALU A")}${device("ER",hex(state.er),"RF 写回前的中转")}</div><div class="unit"><div class="unit-title">最近一次指令结果</div><p class="help-text">${state.lastInstruction||"尚未执行。选择单微指令可逐拍看微地址，选择单机器指令可一次完成一条指令。"}</p></div><div class="unit"><div class="unit-title">数据示例</div><div class="unit-body"><span class="pill">R2 = ${hex(state.regs[2])}</span><span class="pill">R3 = ${hex(state.regs[3])}</span><span class="pill">RAM[60H] = ${hex(state.ram[0x60])}</span><span class="pill">RAM[61H] = ${hex(state.ram[0x61])}</span></div></div><p class="help-text">若 JC 发现 C=1，会跳过 STP 去执行 JMP [R1]。样例默认 C=0，因此在 STP 停机。</p>`);
    return `<div class="guided-layout">${guidePanel(6,guide6Steps())}<div class="grid guided-main">${left}${middle}${right}</div></div>`;
  }

  function render(){
    tabs.innerHTML=labs.map((x,i)=>`<button class="tab ${state.lab===i?"active":""}" data-lab="${i}"><b>${x[0]} · ${x[1]}</b><small>${x[2]}</small></button>`).join("");
    const info=labInfo[state.lab];$("lab-kicker").textContent=`LAB 0${state.lab+1} / TEC-9`;$("lab-title").textContent=info.title;$("lab-summary").textContent=info.summary;$("lab-note").textContent=info.note;
    content.innerHTML=[renderExp1,renderExp2,renderExp3,renderExp4,renderExp5,renderExp6][state.lab]();
    $("reset-button").textContent=state.lab===5?"复位 CPU 与样例":"复位本实验";
  }
  function resetLab(){const lab=state.lab;state.sw=0;state.k.fill(0);state.log=[];state.mu=0;state.microIndex=0;state.microSeq=[0];state.consoleMode="instr";state.dp=1;state.cpuMode="micro";if(lab===0){state.regs=[0,0,0,0];state.er=0;}if(lab===1){state.dr1=0;state.dr2=0;state.c=0;state.z=0;state.regs=[0,0,0,0];}if(lab===2){state.ar1=0;state.ar2=0;state.ir=0;state.ram.fill(0);}if(lab===3){state.regs=[0,0,0,0];state.dr2=0;state.er=0;state.ar1=0;state.ram.fill(0);}if(lab===4){state.mu=0;state.k[5]=0;state.guide5=0;}if(lab===5){resetCpu();state.guide6=0;}log("复位","本实验模拟状态已清零。按 QD 可观察下一步。");render();}
  function resetCpu(){state.pc=0;state.ir=0;state.mu=0;state.regs=[0,0,0x60,0x61];state.ram.fill(0);state.program=[0x58,0x5d,0x04,0x94,0x3e,0x1b,0x4b,0x60,0x84];state.program.forEach((v,i)=>state.ram[i]=v);state.ram[0x60]=0x24;state.ram[0x61]=0x83;state.c=0;state.z=0;state.dr1=0;state.dr2=0;state.er=0;state.ar1=0;state.mu=0;state.cpuQueue=null;state.cpuIndex=0;state.stopped=false;state.running=false;state.cpuReady=true;state.lastInstruction="";state.lastDecoded="";}
  function opDecode(){const op=state.k[0]+2*state.k[1]+4*state.k[2]+8*state.k[3];return op;}
  function setupMicroSequence(){let mode=state.consoleMode||"instr",seq;if(mode==="krd")seq=[0x00,0x17,0x3f,0x3e,0x3f];else if(mode==="kwe")seq=[0x00,0x27,0x3d,0x3c,0x3d];else{const op=opDecode();seq=[0x00,0x07,0x05,...(instSeq[op]||[0x0f])];if(op===9&&state.k[5])seq.splice(seq.indexOf(0x0f),0,0x1f);}
    state.microSeq=seq;state.microIndex=0;state.mu=seq[0];log("控制器",`装入测试序列：${seq.map(x=>x.toString(16).toUpperCase().padStart(2,"0")).join(" → ")}。`);
  }
  function stepMicroController(){const seq=state.microSeq||[0];if(state.microIndex>=seq.length-1){setupMicroSequence();return;}state.microIndex++;state.mu=seq[state.microIndex];const desc=controlAt[state.mu]||"当前微地址输出控制字段，并由 P 字段计算下一地址";log(`μ${hex(state.mu)}`,desc);}
  function stepCpu(){if(state.stopped){log("CPU 已停机","点击复位并重装样例后可以重新运行。");return;}if(!state.cpuQueue||state.cpuIndex>=state.cpuQueue.length){const pc=state.pc&255,ins=state.ram[pc]&255,d=decode(ins);state.ir=ins;state.ar2=pc;state.cpuQueue=buildMicroSequence(d);state.cpuIndex=0;state.pendingInstruction={pc,ins};}
    if(state.cpuMode==="instruction") {state.mu=state.cpuQueue[state.cpuQueue.length-2]||state.cpuQueue[0];executeCpuInstruction();state.cpuQueue=null;state.cpuIndex=0;return;}
    state.mu=state.cpuQueue[state.cpuIndex];log(`μ${hex(state.mu)}`,controlAt[state.mu]||`取指/执行微步骤：当前指令 ${hex(state.ir)}，PC=${hex(state.pc)}`);state.cpuIndex++;
    if(state.cpuIndex>=state.cpuQueue.length){executeCpuInstruction();state.cpuQueue=null;state.cpuIndex=0;}
  }
  function qd(){const l=state.lab,bus=busFor(l);if(bus.conflict){log("QD 被阻止","总线争用：请先关闭多余的输出源，再按 QD。");render();return;}
    if(l===0){if(state.k[2]){const r=state.k[3]+2*state.k[4];state.regs[r]=state.er;log("T2",`WRD=1：ER(${hex(state.er)}) 写入 RF 的 R${r}。`);}if(bus.value!==null){state.er=bus.value;log("T4",`LDER=1：DBUS(${hex(bus.value)}) 装入 ER。`);}else log("时钟","T2/T4 到达；没有有效 DBUS 数据可装入 ER。");}
    if(l===1){if(state.k[2]&&state.k[0]&&bus.value!==null){state.dr1=bus.value;log("T3↓",`LDDR1=1：${hex(bus.value)} 装入 DR1（B）。`);}if(state.k[3]&&state.k[0]&&bus.value!==null){state.dr2=bus.value;log("T3↓",`LDDR2=1：${hex(bus.value)} 装入 DR2（A）。`);}const a=alu();state.c=a.carry;state.z=a.value===0?1:0;if(state.k[1])log("T4",`ALU 结果 ${hex(a.value)} 驱动 DBUS；保存 C=${state.c}、Z=${state.z}。`);}
    if(l===2){if(state.k[4]&&state.k[5]){state.ar2=state.sw;log("T2",`LDAR2：AR2 ← ${hex(state.sw)}。`);}if(state.k[0]&&!state.k[1]&&bus.value!==null){state.ram[state.ar1]=bus.value;log("T3↑",`CEL=1、LRW=0：RAM[${hex(state.ar1)}] ← DBUS(${hex(bus.value)})。`);}if(state.k[3]&&state.k[5]){state.ar1=state.sw;log("T4",`LDAR1：AR1 ← ${hex(state.sw)}。`);}if(state.k[6]&&state.k[2]){state.ir=state.ram[state.ar2];log("T4",`右端口读出 ${hex(state.ram[state.ar2])}，LDIR 装入 IR。`);}if(!state.k[3]&&!state.k[4]&&!state.k[6]&&!(state.k[0]&&!state.k[1]&&bus.value!==null))log("时钟","地址或数据按当前控制信号保持；RAM 读值可直接观察。");}
    if(l===3){if(state.k[14]){const r=state.k[12]+2*state.k[13];state.regs[r]=state.er;log("T2",`WRD：ER(${hex(state.er)}) → RF.R${r}。`);}if(state.k[6]){state.dr2=state.regs[state.k[10]+2*state.k[11]];log("T3↓",`LDDR2：RF A口 → DR2，值 ${hex(state.dr2)}。`);}if(state.k[3]&&state.k[4]===0&&state.k[1]){const v=state.regs[state.k[8]+2*state.k[9]];state.ram[state.ar1]=v;log("T3↑",`CEL=1、LRW=0：RF B口 ${hex(v)} 写入 RAM[${hex(state.ar1)}]。`);}if(state.k[7]&&bus.value!==null){state.er=bus.value;log("T4",`LDER：DBUS(${hex(bus.value)}) → ER。`);}if(state.k[5]&&state.k[0]){state.ar1=state.sw;log("T4",`LDAR1：AR1 ← ${hex(state.sw)}。`);}if(!state.k[14]&&!state.k[6]&&!state.k[7]&&!state.k[5])log("時钟","时钟到达，但当前没有打开锁存/写入控制。");}
    if(l===4)stepMicroController();if(l===5)stepCpu();render();
  }
  function loadDr(which){state.k[0]=1;state.k[1]=0;state.k[which===1?2:3]=1;state.k[which===1?3:2]=0;state.sw=which===1?0xaa:0x55;qd();state.k[which===1?2:3]=0;}
  function chooseOp(name){let values={"直通 A":[0,0,1],"A+B":[0,9,1],"A−B":[0,6,0],"A AND B":[1,11,1]};const [m,s,cn]=values[name];state.k[5]=m;state.k[4]=cn;for(let i=0;i<4;i++)state.k[6+i]=bit(s,i);}
  function act(action){
    if(action==="qd"){qd();return;}if(action==="bus-test"){const b=busFor(state.lab);log("观察 DBUS",b.conflict?"多个输出源争用总线。":b.value===null?"当前无输出源。":`DBUS = ${hex(b.value)}。`);render();return;}
    if(action==="set-pattern"){state.sw=0x55;render();return;}if(action==="load-dr1"){loadDr(1);render();return;}if(action==="load-dr2"){loadDr(2);render();return;}
    if(action==="compute"){if(state.k[1]&&state.k[0]){log("ALU_BUS","SW 与 ALU 同时驱动 DBUS，先关闭 SW_BUS。");}else{const a=alu();state.c=a.carry;state.z=a.value===0?1:0;log("ALU",`DR2(A)=${hex(state.dr2)}，DR1(B)=${hex(state.dr1)}；结果 ${hex(a.value)}，C=${state.c}，Z=${state.z}。`);}render();return;}
    if(action==="seed-ram"){state.ram[0]=0x55;state.ram[1]=0xaa;state.ram[0x10]=0x0f;state.ram[0x20]=0xf0;log("初始化","示例数据写入 RAM[00H]、[01H]、[10H]、[20H]。");render();return;}if(action==="clear-ram"){state.ram.fill(0);log("RAM","256 个存储单元已清零。");render();return;}
    if(action==="set-ar1"){state.ar1=Number(document.querySelector('[data-input="ar1"]').value)&255;render();return;}
    if(action==="reset-micro"){state.mu=0;state.microIndex=0;setupMicroSequence();render();return;}
    if(action==="reset-cpu"){resetCpu();state.log=[];log("复位","样例程序、R2/R3 和 RAM 数据已恢复到初始状态。");render();return;}
    if(action==="seed-cpu"){state.program=[0x58,0x5d,0x04,0x94,0x3e,0x1b,0x4b,0x60,0x84];state.program.forEach((v,i)=>state.ram[i]=v);log("程序","00H～08H 的示例机器码已恢复。");render();return;}
    if(action==="run"){state.running=true;render();runLoop();return;}if(action==="stop"){state.running=false;render();return;}
  }
  function runLoop(){if(!state.running)return;if(state.lab!==5){state.running=false;render();return;}if(state.cpuMode==="instruction")stepCpu();else stepCpu();if(state.stopped||!state.running){state.running=false;render();return;}render();window.setTimeout(runLoop,650);}
  tabs.addEventListener("click",e=>{const b=e.target.closest("[data-lab]");if(!b)return;state.running=false;state.lab=Number(b.dataset.lab);history.replaceState(null,"",`#lab${state.lab+1}`);state.log=[];if(state.lab===4)setupMicroSequence();if(state.lab===5&&!state.cpuReady)resetCpu();render();});
  content.addEventListener("click",e=>{
    const step=e.target.closest("[data-guide-step]");if(step){const [kind,index]=step.dataset.guideStep.split(":").map(Number);state[kind===5?"guide5":"guide6"]=index;render();return;}
    const nav=e.target.closest("[data-guide-nav]");if(nav&&!nav.disabled){const [kind,direction]=nav.dataset.guideNav.split(":").map(Number),key=kind===5?"guide5":"guide6",steps=kind===5?guide5Steps():guide6Steps();state[key]=Math.max(0,Math.min(steps.length-1,(state[key]||0)+direction));render();return;}
    const t=e.target.closest("[data-toggle]");if(t){const group=t.dataset.toggle,key=Number(t.dataset.key);if(group==="k")state.k[key]^=1;else if(group==="swbit")state.sw^=(1<<key);if(state.lab===4)setupMicroSequence();render();return;}
    const action=e.target.closest("[data-action]");if(action){act(action.dataset.action);return;}
    const lab=e.target.closest("[data-console]");if(lab){state.consoleMode=lab.dataset.console;setupMicroSequence();render();return;}
    const mode=e.target.closest("[data-cpumode]");if(mode){state.cpuMode=mode.dataset.cpumode;render();return;}
    const op=e.target.closest("[data-op]");if(op){chooseOp(op.dataset.op);render();return;}
  });
  content.addEventListener("change",e=>{const input=e.target;if(input.matches('[data-input="sw"]'))state.sw=Math.max(0,Math.min(255,Number(input.value)||0));if(input.matches('[data-input="ar1"]'))state.ar1=Math.max(0,Math.min(255,Number(input.value)||0));if(input.matches('[data-input="micro-op"]')){const v=Number(input.value);state.testOpcode=v;for(let i=0;i<4;i++)state.k[i]=bit(v,i);setupMicroSequence();}if(input.matches('[data-input="wr"]'))state.writeSelect=Number(input.value.slice(1));if(input.matches('[data-program]')){const i=Number(input.dataset.program),v=Math.max(0,Math.min(255,Number(input.value)||0));state.program[i]=v;state.ram[i]=v;log("编辑程序",`RAM[${hex(i)}] ← ${hex(v)}。`);}render();});
  $("reset-button").addEventListener("click",()=>resetLab());
  document.addEventListener("keydown",e=>{if((e.code==="Space"||e.key==="Enter")&&e.target===document.body){e.preventDefault();qd();}});
  state.microSeq=[0x00];if(state.lab===4)setupMicroSequence();if(state.lab===5)resetCpu();render();
})();

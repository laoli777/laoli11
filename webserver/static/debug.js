/* 开发场景直达面板。
 * 入口仅在剧本选择页有效：2 秒内点击展示卡 5 次，或 Ctrl+Shift+D / `。
 * BrowserSceneBridge 使用无标记的接近触发区模拟引擎 Trigger；正式 3D 客户端可注入同名 bridge。
 */
(() => {
  "use strict";

  const clue = (name, text, pos) => ({ id: name, name, important: true, text, pos });
  const junk = (name) => ({ id: name, name, important: false, text: "" });
  const npc = (name, text, pos) => ({ name, text, pos });
  const SCENES = [
    { id: "xinghui-xuegong", title: "星辉学宫：曜晶失窃案", layout: "map", objects: [
      clue("破碎的曜晶碎片", "碎片断口残留逆向流动的银蓝星尘，方向正对秘典图书馆的维护槽。", [39, 52]),
      clue("逆向星尘", "星尘由陈列室西墙向中央逆流，证明曜晶是经维护密道被牵引移走。", [58, 52]),
      clue("被改动的校准环", "星象仪被向后校准四分之一刻，改动处使用了藏书阁校勘符号。", [69, 29]),
      clue("缺失的第七码钥匙", "钥匙串出现新鲜断环；第七码正是维护密道旧锁的钥匙。", [7, 54]),
      clue("事故卷宗断页", "十年前事故卷宗少了一页，断口能与顾夜白古籍夹层中的残边拼合。", [27, 54]),
      clue("古籍夹层药瓶", "《逆星录》夹层藏有空忘忧散瓶，瓶塞残留旧书防蠹香。", [23, 67]),
      clue("伪造巡令", "巡令使用副队旧印，墨水却含图书馆修复室特有的松烟胶。", [69, 55]),
      clue("顾星宁病历", "病历证明顾夜白之女在十年前事故中被星轨抹除了记忆。", [84, 59]),
      clue("防蠹香纤维", "纤维含防蠹香与金线，只用于秘典图书馆管理员保管的星图古籍。", [49, 81]),
      clue("匿名收购信", "邀请收购曜晶碎屑的信留有底稿，纸张和笔迹均来自修复室。", [17, 25]),
    ], npcs: [
      npc("校长", "祭典开始前必须找回曜晶。请从陈列室的碎片和昨夜的巡令查起。", [24, 18]),
      npc("嫌疑人A · 顾夜白", "我只是来归还古籍。至于维护密道，我已经很多年没有打开过它了。", [14, 49]),
      npc("卫队长陆沉", "我昏迷前听见铜钥匙碰撞，还闻到了很浓的旧书防蠹香。", [54, 34]),
      npc("星象导师苏月", "校准环被人为拨慢了四分之一刻，这制造了短暂的观测盲区。", [59, 18]),
    ] },
    { id: "qingyunmen-duanjian", title: "青云门·断剑", layout: "map", objects: [
      clue("安神香残渣", "香炉残渣混有草木腥气；昨夜送香入静室的是执法长老莫怀古。", [53, 24]),
      clue("剑柄血手印", "血手印握向别扭，无法从这个角度自行刺入心脏，现场是他人伪造。", [42, 38]),
      clue("完好门窗", "门闩与窗扣均无撬动，来者必是掌门愿意开门相迎的熟人。", [44, 47]),
      clue("缺失醉仙草", "药圃泥土新翻，能炼制软筋散的醉仙草缺了数株。", [69, 25]),
      clue("药圃竹牌", "近一月只有莫怀古与沈惊鸿登记进入过药圃。", [79, 42]),
      clue("兄长遗书", "二十年前前任掌门留下“若我横死，疑顾”，揭开杀兄夺位旧案。", [23, 59]),
      clue("捣药臼青汁", "西厢捣药臼残留醉仙草青汁，坐实软筋散的提炼地点。", [18, 76]),
      clue("练功记录", "掌门近半月体力与吐纳次数持续下降，符合慢性软筋散中毒。", [24, 21]),
      clue("柳叶飞镖", "迎客亭的魔教暗器证明沈惊鸿昨夜密会，却与静室杀人手法无关。", [13, 36]),
      clue("提灯行踪证词", "守夜弟子目睹莫怀古亥时提灯独自前往后山静室。", [84, 75]),
    ], npcs: [
      npc("大师兄沈惊鸿", "我昨夜确实去了迎客亭，但那场密会是为了保住师门。", [22, 30]),
      npc("小师妹柳如烟", "我与师父争吵是因为联姻，哭过之后便回房了。", [76, 82]),
      npc("执法长老莫怀古", "昨夜只是例行送香查夜，掌门当时尚能自行运功。", [19, 64]),
      npc("游方郎中江一帆", "这股草木腥气来自醉仙草，久服会使练武之人筋骨渐软。", [67, 36]),
    ] },
    { id: "wusuo-shanzhuang", title: "雾锁山庄", layout: "map", objects: [
      clue("药酒杯残留", "死者每晚服用的安神药酒带有异常苦味，毒物载体就在杯中。", [53, 22]),
      clue("遗嘱修正案", "沈崇山拟将大半遗产捐给基金会，独子并不能因死亡获得预期遗产。", [39, 23]),
      clue("体检报告", "死者心肺健康优于同龄人，所谓心脏病猝发并不可信。", [16, 41]),
      clue("藏酒登记册", "珍藏红酒少了一瓶，但药酒早在偷酒之前便已配好。", [15, 68]),
      clue("配药记录", "十九点的安神药酒由顾明谦亲自配制，十年来从未假手他人。", [68, 55]),
      clue("乌头碱送检报告", "药酒瓶残液含足量乌头碱，发作症状与心脏病高度相似。", [83, 52]),
      clue("川乌草乌", "顾明谦药箱藏有乌头属药材和提取工具，正是乌头碱来源。", [82, 64]),
      clue("旧剪报", "山区医院因基金撤资关闭，顾明谦的妹妹随后自尽，复仇动机浮现。", [61, 29]),
      clue("陌生小瓷瓶", "花园垃圾桶中的瓷瓶残留褐色苦涩药渍，与药酒残液一致。", [66, 85]),
      clue("棋局记录", "顾明谦在死者服药后与赵忠下棋，制造无需离席的延时毒杀不在场证明。", [79, 40]),
    ], npcs: [
      npc("管家赵忠", "二十一点零五分我送热水时老爷尚能应答，之后一直与顾医生下棋。", [68, 28]),
      npc("沈砚舟", "我确实去酒窖偷了父亲的珍藏，但没有碰过他的安神药酒。", [25, 58]),
      npc("林书瑶", "我进入书房时老爷已经没有呼吸，发卡也是那时掉下的。", [38, 38]),
      npc("顾明谦", "药酒按十年旧方配制，我整晚都在客厅与赵管家对弈。", [60, 49]),
    ] },
    { id: "wuye-zhibojian", title: "午夜直播间", layout: "map", objects: [
      clue("保温杯残液", "胖大海茶水检出氰化物，锁定毒物载体。", [51, 38]),
      clue("21:00直播回放", "死者二十一点喝水，五分钟后倒地，毒发窗口被精确锁定。", [37, 24]),
      clue("重要决定提词卡", "死者准备在下播前宣布重要决定，多人的秘密因此受到威胁。", [59, 22]),
      clue("氰化物粉末", "茶水间台面检出微量氰化物，证明下毒发生在这里。", [54, 60]),
      clue("胖大海包装", "当天拆封的包装与杯中泡料一致，备料者可以接触保温杯。", [55, 78]),
      clue("银行流水", "徐子豪挪用三百万元，但监控证明毒发前他未进入茶水间。", [6, 39]),
      clue("解约协议", "死者准备解约并举报资金亏空，解释徐子豪在走廊徘徊的原因。", [20, 48]),
      clue("切换台日志", "二十一点十五分陈默人为断信号，是掩盖后门程序而非下毒。", [72, 39]),
      clue("18:00监控", "苏雨晴独自在茶水间停留六分钟，并端走之后无人接触的保温杯。", [17, 77]),
      clue("快递盒与创作原稿", "电镀材料盒坐实毒物来源，早期企划与歌曲原稿揭开长期剽窃压榨。", [86, 80]),
    ], npcs: [
      npc("经纪人徐子豪", "我在门外是想求她别举报资金问题，但没有进入茶水间。", [18, 28]),
      npc("导播陈默", "信号是我切断的，我害怕系统里的私人后门被警方发现。", [76, 26]),
      npc("助理苏雨晴", "保温杯一直由我准备，可胖大海和蜂蜜都是公司的公共物资。", [40, 67]),
      npc("运营总监何芳", "她是公司的摇钱树，突然死亡只会让平台承受损失。", [24, 69]),
    ] },
    { id: "xinyue-lieche", title: "新月号列车", layout: "map", objects: [
      clue("门栓细线纤维", "门栓槽留下灰白棉线与横向磨痕，证明反锁是从门外拉动。", [10, 21]),
      clue("腋下针孔", "死者左腋下有隐蔽注射针孔，直接推翻心脏病猝发。", [11, 40]),
      clue("未寄出的信", "死者准备取消女儿继承份额，是重要嫌疑动机却无法解释医学杀人手法。", [8, 73]),
      clue("乘务日志", "二十二点顾维钧携药箱进入2号包厢，是最后登记接触死者的人。", [52, 41]),
      clue("胰岛素缺失", "医生药箱内数支胰岛素去向不明，补上注射毒杀的药物来源。", [24, 41]),
      clue("冷藏袋", "锡箔冷藏袋中的碎冰用于低温保存胰岛素。", [72, 32]),
      clue("旧报纸剪报", "十年前济世堂被侵吞、顾父破产自尽，揭开顾维钧的复仇动机。", [23, 74]),
      clue("少一截的细线卷", "顾维钧针线包中的灰白线卷与门栓纤维颜色、粗细完全一致。", [84, 41]),
      clue("观察笔记", "二十三点走廊尽头出现白大褂身影，医生在死亡窗口仍有异常活动。", [40, 75]),
      clue("藏匿银票", "行李车藤箱藏有巨额银票，证明列车员受贿并为时间线作伪证。", [83, 74]),
    ], npcs: [
      npc("列车员马六", "二十二点后我没有看见任何人再进入2号包厢。", [43, 29]),
      npc("医生顾维钧", "我只做了例行查体，离开时郑先生仍在休息。", [66, 20]),
      npc("郑文茵", "父亲要取消我的继承权，但我昨夜只在门外徘徊，没有进去。", [13, 61]),
      npc("小说家陆文轩", "我在二十三点看见走廊尽头掠过一身白影。", [47, 62]),
    ] },
  ];

  const byId = (id) => document.getElementById(id);
  let active = null;
  let investigated = new Set();
  let collected = new Set();
  let keys = new Set();
  let player = { x: 50, y: 82 };
  let cameraYaw = 0;
  let popupOpen = false;
  let currentObjectIndex = -1;
  let insideTriggers = new Set();
  let playerAction = "idle";
  let actionTimer = 0;
  let navigationTarget = null;
  let moveSpeed = 0;
  let moveHeading = -90;
  let turnLead = 0;
  let cameraBobPhase = 0;
  let cameraBobAmount = 0;
  let raf = 0;
  let fpsRaf = 0;
  let lastFrame = 0;
  let fpsWindowStart = 0;
  let fpsFrames = 0;
  let coverClicks = [];
  const MOVE = {
    walkSpeed: 2.5,
    runSpeed: 6,
    accelerationTime: 0.35,
    decelerationTime: 0.32,
    turnSpeed: 720,
    slowRadius: 4.5,
    stopDistance: 0.35,
  };

  function escapeHtml(value) {
    return String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function lobbyVisible() {
    const lobby = byId("view-lobby");
    return lobby && !lobby.classList.contains("hidden");
  }

  function updateMetrics() {
    byId("debug-object-count").textContent = active ? active.objects.length : 0;
    byId("debug-investigated-count").textContent = investigated.size;
  }

  function objectPosition(index) {
    if (active?.objects[index]?.pos) return active.objects[index].pos;
    const positions = [
      [48, 43], [35, 54], [66, 32], [72, 58], [24, 38],
      [80, 43], [18, 62], [58, 70], [39, 27], [61, 22],
    ];
    return positions[index % positions.length];
  }

  function renderObjects() {
    const plane = byId("debug-scene-plane");
    const evidence = active.objects.map((object, index) => {
      const [x, y] = objectPosition(index);
      return `<span class="debug-trigger" style="left:${x}%;top:${y}%"
        data-index="${index}" aria-hidden="true"></span>`;
    }).join("");
    const npcs = (active.npcs || []).map((character, index) =>
      `<button class="debug-npc-trigger" style="left:${character.pos[0]}%;top:${character.pos[1]}%"
        data-npc-index="${index}" aria-label="与${escapeHtml(character.name)}交谈">💬</button>`).join("");
    plane.innerHTML = evidence + npcs;
    plane.querySelectorAll("[data-npc-index]").forEach((button) => {
      button.addEventListener("click", () => openNpcDialog(Number(button.dataset.npcIndex)));
    });
  }

  function openNpcDialog(index) {
    const character = active?.npcs?.[index];
    if (!character) return;
    byId("xinghui-dialog-name").textContent = character.name;
    byId("xinghui-dialog-text").textContent = character.text;
    byId("xinghui-dialog").classList.remove("hidden");
  }

  function setPlayerAction(action) {
    if (playerAction === action) return;
    playerAction = action;
    byId("debug-test-player").dataset.action = action;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function moveTowards(current, target, maxDelta) {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  function deltaAngle(current, target) {
    return (target - current + 540) % 360 - 180;
  }

  function smoothStep01(value) {
    const t = clamp(value, 0, 1);
    return t * t * (3 - 2 * t);
  }

  function cancelNavigation() {
    navigationTarget = null;
    moveSpeed = 0;
    turnLead = 0;
  }

  function setNavigationTargetPercent(x, y) {
    if (!active || popupOpen) return;
    navigationTarget = { x: clamp(x, 7, 93), y: clamp(y, 12, 88) };
    keys.clear();
  }

  function setNavigationTargetFromPointer(event) {
    if (event.button !== 0 || !active || popupOpen) return;
    if (event.target.closest(".debug-clue-popup, .debug-help, button")) return;
    const viewport = byId("debug-scene-viewport").getBoundingClientRect();
    setNavigationTargetPercent(
      (event.clientX - viewport.left) / viewport.width * 100,
      (event.clientY - viewport.top) / viewport.height * 100,
    );
    window.SceneDynamics?.pulse(event.clientX, event.clientY);
    byId("debug-scene-viewport").focus();
  }

  function objectScreenPosition(index) {
    const [x, y] = objectPosition(index);
    if (active?.layout === "map") return { x, y };
    // debug-scene-plane: inset 8%，再以中心缩放 .92；最后随 cameraYaw 旋转。
    const baseX = 50 + (8 + x * 0.84 - 50) * 0.92;
    const baseY = 50 + (8 + y * 0.84 - 50) * 0.92;
    const radians = cameraYaw * Math.PI / 180;
    const dx = baseX - 50;
    const dy = baseY - 50;
    return {
      x: 50 + dx * Math.cos(radians) - dy * Math.sin(radians),
      y: 50 + dx * Math.sin(radians) + dy * Math.cos(radians),
    };
  }

  function checkProximityTrigger() {
    if (!active || popupOpen) return;
    const viewport = byId("debug-scene-viewport").getBoundingClientRect();
    const triggerRadius = Math.max(46, Math.min(viewport.width, viewport.height) * 0.09);
    let nearest = -1;
    let nearestDistance = Infinity;
    const nowInside = new Set();
    active.objects.forEach((object, index) => {
      const point = objectScreenPosition(index);
      const dx = (player.x - point.x) / 100 * viewport.width;
      const dy = (player.y - point.y) / 100 * viewport.height;
      const distance = Math.hypot(dx, dy);
      if (distance <= triggerRadius) nowInside.add(object.id);
      if (!investigated.has(object.id) && !insideTriggers.has(object.id)
          && distance <= triggerRadius && distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    });
    insideTriggers = nowInside;
    if (nearest >= 0) openCluePopup(nearest);
  }

  function openCluePopup(index) {
    if (!active || popupOpen || !active.objects[index]
        || investigated.has(active.objects[index].id)) return;
    const object = active.objects[index];
    window.SceneDynamics?.react(index);
    popupOpen = true;
    currentObjectIndex = index;
    keys.clear();
    cancelNavigation();
    clearTimeout(actionTimer);
    setPlayerAction("investigate");
    byId("debug-clue-title").textContent = object.important ? object.name : "【空】";
    byId("debug-clue-text").textContent = object.important
      ? object.text : "这里没有有用的线索……";
    const action = byId("btn-debug-clue-action");
    action.textContent = object.important ? "【收录至线索簿】" : "继续调查";
    action.classList.toggle("btn-accent", object.important);
    action.classList.toggle("btn-ghost", !object.important);
    byId("debug-clue-popup").classList.remove("hidden");
    action.focus();
  }

  function resolveCluePopup() {
    if (!popupOpen || !active || currentObjectIndex < 0) return;
    const index = currentObjectIndex;
    const object = active.objects[index];
    investigated.add(object.id);
    if (object.important) collected.add(object.id);
    popupOpen = false;
    currentObjectIndex = -1;
    byId("debug-clue-popup").classList.add("hidden");
    updateMetrics();
    clearTimeout(actionTimer);
    if (object.important) {
      setPlayerAction("pickup");
      actionTimer = setTimeout(() => {
        actionTimer = 0;
        setPlayerAction("idle");
      }, 620);
      if (window.toast) window.toast(`《${object.name}》已收录至线索簿`);
    } else {
      setPlayerAction("idle");
    }
    byId("debug-scene-viewport").focus();
  }

  function closeCluePopupWithoutSaving() {
    clearTimeout(actionTimer);
    actionTimer = 0;
    popupOpen = false;
    currentObjectIndex = -1;
    byId("debug-clue-popup").classList.add("hidden");
    setPlayerAction("idle");
  }

  function resetClues() {
    investigated.clear();
    collected.clear();
    closeCluePopupWithoutSaving();
    updateMetrics();
    if (window.toast) window.toast("当前场景的所有交互物已重置");
  }

  function updatePlayer() {
    const el = byId("debug-test-player");
    el.style.left = `${player.x}%`;
    el.style.top = `${player.y}%`;
    el.style.transform = `translate(-50%, -50%) rotate(${-cameraYaw}deg)`;
    const facing = Math.cos(moveHeading * Math.PI / 180) < 0 ? "left" : "right";
    el.dataset.facing = facing;
    el.style.setProperty("--turn-lead", `${turnLead.toFixed(2)}deg`);
    el.style.setProperty("--forward-lean", facing === "left" ? "-5deg" : "5deg");
  }

  function movementFrame(now) {
    const dt = Math.min((now - lastFrame) / 1000 || 0, 0.05);
    lastFrame = now;
    let moving = false;
    if (!popupOpen) {
      const viewport = byId("debug-scene-viewport").getBoundingClientRect();
      const unitPixels = Math.min(viewport.width, viewport.height) / 30;
      let keyboardX = 0;
      let keyboardY = 0;
      if (keys.has("w") || keys.has("arrowup")) keyboardY -= 1;
      if (keys.has("s") || keys.has("arrowdown")) keyboardY += 1;
      if (keys.has("a") || keys.has("arrowleft")) keyboardX -= 1;
      if (keys.has("d") || keys.has("arrowright")) keyboardX += 1;
      if (active?.layout !== "map") {
        if (keys.has("q")) cameraYaw -= 55 * dt;
        if (keys.has("e")) cameraYaw += 55 * dt;
      }

      if (keyboardX || keyboardY) {
        cancelNavigation();
        const length = Math.hypot(keyboardX, keyboardY);
        keyboardX /= length;
        keyboardY /= length;
        const desiredHeading = Math.atan2(keyboardY, keyboardX) * 180 / Math.PI;
        const turnDelta = deltaAngle(moveHeading, desiredHeading);
        turnLead = clamp(turnDelta * 0.12, -10, 10);
        moveHeading += clamp(turnDelta, -MOVE.turnSpeed * dt, MOVE.turnSpeed * dt);
        const stepPixels = MOVE.walkSpeed * unitPixels * dt;
        player.x += keyboardX * stepPixels / viewport.width * 100;
        player.y += keyboardY * stepPixels / viewport.height * 100;
        moving = true;
      } else if (navigationTarget) {
        const dxPixels = (navigationTarget.x - player.x) / 100 * viewport.width;
        const dyPixels = (navigationTarget.y - player.y) / 100 * viewport.height;
        const distancePixels = Math.hypot(dxPixels, dyPixels);
        const distanceUnits = distancePixels / unitPixels;
        if (distanceUnits <= MOVE.stopDistance) {
          player = { ...navigationTarget };
          cancelNavigation();
        } else {
          const desiredHeading = Math.atan2(dyPixels, dxPixels) * 180 / Math.PI;
          const turnDelta = deltaAngle(moveHeading, desiredHeading);
          turnLead = clamp(turnDelta * 0.12, -10, 10);
          moveHeading += clamp(turnDelta, -MOVE.turnSpeed * dt, MOVE.turnSpeed * dt);

          // 起步慢、中段加速、抵达前减速；转弯越急，瞬时速度越低以形成弧形轨迹。
          const arrival = smoothStep01((distanceUnits - MOVE.stopDistance)
            / (MOVE.slowRadius - MOVE.stopDistance));
          const alignment = 0.72 + 0.28 * (1 - Math.min(Math.abs(turnDelta) / 180, 1));
          const desiredSpeed = Math.max(0.65, MOVE.runSpeed * arrival) * alignment;
          const changeTime = desiredSpeed > moveSpeed ? MOVE.accelerationTime : MOVE.decelerationTime;
          moveSpeed = moveTowards(moveSpeed, desiredSpeed, MOVE.runSpeed / changeTime * dt);
          const stepPixels = Math.min(moveSpeed * unitPixels * dt, distancePixels);
          const radians = moveHeading * Math.PI / 180;
          player.x += Math.cos(radians) * stepPixels / viewport.width * 100;
          player.y += Math.sin(radians) * stepPixels / viewport.height * 100;
          moving = moveSpeed > 0.08;
        }
      } else {
        moveSpeed = moveTowards(moveSpeed, 0, MOVE.runSpeed / MOVE.decelerationTime * dt);
        turnLead = moveTowards(turnLead, 0, 24 * dt);
      }

      player.x = Math.max(7, Math.min(93, player.x));
      player.y = Math.max(12, Math.min(88, player.y));
      if (!actionTimer) setPlayerAction(moving ? "walk" : "idle");
      checkProximityTrigger();
    }
    const bobTarget = moving ? Math.max(0.35, moveSpeed / MOVE.runSpeed) : 0;
    const bobResponse = bobTarget > cameraBobAmount ? 3.5 : 5.5;
    cameraBobAmount = moveTowards(cameraBobAmount, bobTarget, bobResponse * dt);
    cameraBobPhase += dt * (6.5 + cameraBobAmount * 4.5);
    const viewport = byId("debug-scene-viewport");
    viewport.style.setProperty("--camera-bob-x",
      `${(Math.sin(cameraBobPhase * 0.5) * 0.7 * cameraBobAmount).toFixed(2)}px`);
    viewport.style.setProperty("--camera-bob-y",
      `${(Math.sin(cameraBobPhase) * 2.2 * cameraBobAmount).toFixed(2)}px`);
    viewport.style.setProperty("--camera-bob-roll",
      `${(Math.sin(cameraBobPhase * 0.5) * 0.35 * cameraBobAmount).toFixed(3)}deg`);
    byId("debug-scene-plane").style.transform = active?.layout === "map"
      ? "none" : `rotate(${cameraYaw}deg) scale(.92)`;
    updatePlayer();
    raf = requestAnimationFrame(movementFrame);
  }

  function fpsFrame(now) {
    if (!fpsWindowStart) fpsWindowStart = now;
    fpsFrames += 1;
    if (now - fpsWindowStart >= 500) {
      byId("debug-fps").textContent = Math.round(fpsFrames * 1000 / (now - fpsWindowStart));
      fpsWindowStart = now;
      fpsFrames = 0;
    }
    fpsRaf = requestAnimationFrame(fpsFrame);
  }

  function startLoops() {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(fpsRaf);
    lastFrame = performance.now();
    fpsWindowStart = 0;
    fpsFrames = 0;
    raf = requestAnimationFrame(movementFrame);
    fpsRaf = requestAnimationFrame(fpsFrame);
  }

  function stopLoops() {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(fpsRaf);
    clearTimeout(actionTimer);
    raf = fpsRaf = actionTimer = 0;
    keys.clear();
    cancelNavigation();
  }

  const BrowserSceneBridge = {
    load(scene) {
      active = scene;
      investigated = new Set();
      collected = new Set();
      insideTriggers = new Set();
      player = scene.layout === "map" ? { x: 52, y: 76 } : { x: 50, y: 82 };
      cameraYaw = 0;
      navigationTarget = null;
      moveSpeed = 0;
      moveHeading = -90;
      turnLead = 0;
      closeCluePopupWithoutSaving();
      if (window.show) window.show("view-debug-scene");
      if (window.setTheme) window.setTheme(scene.id);
      document.body.classList.add("debug-scene-active");
      document.body.classList.remove("game-3d-mode");
      byId("debug-scene-viewport").dataset.mode = "preview";
      byId("debug-current-scene").previousElementSibling.textContent = "DEV";
      byId("btn-debug-reset").textContent = "重置所有线索";
      byId("btn-debug-reset").onclick = () => bridge.resetInteractables();
      byId("btn-debug-back").textContent = "返回选本";
      window.Xinghui3D?.stop();
      window.SceneDynamics?.load(scene.id);
      byId("debug-current-scene").textContent = `《${scene.title}》`;
      renderObjects();
      updateMetrics();
      updatePlayer();
      closePanel();
      startLoops();
      byId("btn-debug-back").onclick = () => bridge.leave();
      byId("debug-scene-viewport").focus();
    },
    resetInteractables: resetClues,
    getStats() {
      return {
        total: active ? active.objects.length : 0,
        investigated: investigated.size,
        collected: collected.size,
      };
    },
    leave() {
      stopLoops();
      closeCluePopupWithoutSaving();
      active = null;
      investigated.clear();
      collected.clear();
      insideTriggers.clear();
      document.body.classList.remove("debug-scene-active");
      window.Xinghui3D?.stop();
      window.SceneDynamics?.stop();
      if (window.enterLobby) window.enterLobby();
    },
  };

  const bridge = window.Game3DSceneBridge || BrowserSceneBridge;
  window.DebugScene = {
    scenes: SCENES,
    open: openPanel,
    load: (id) => {
      const scene = SCENES.find((item) => item.id === id);
      if (scene) bridge.load(scene);
    },
    reset: () => bridge.resetInteractables(),
    stats: () => bridge.getStats(),
    trigger: (index) => openCluePopup(index),
    moveTo: (x, y) => setNavigationTargetPercent(x, y),
    navigation: () => ({ target: navigationTarget, speed: moveSpeed, heading: moveHeading }),
    leave: () => bridge.leave(),
  };

  function renderPanel() {
    byId("debug-script-list").innerHTML = SCENES.map((scene) =>
      `<button class="debug-script-button" data-scene-id="${scene.id}">
        <span>《${escapeHtml(scene.title)}》</span><small>${scene.objects.length} 个交互物</small>
      </button>`).join("");
    byId("debug-script-list").querySelectorAll("[data-scene-id]").forEach((button) => {
      button.addEventListener("click", () => window.DebugScene.load(button.dataset.sceneId));
    });
  }

  function openPanel() {
    if (!lobbyVisible()) return;
    byId("debug-modal").classList.remove("hidden");
  }

  function closePanel() {
    byId("debug-modal").classList.add("hidden");
  }

  function handleKey(event, down) {
    const key = event.key.toLowerCase();
    if (down && lobbyVisible() && ((event.ctrlKey && event.shiftKey && key === "d") || key === "`")) {
      event.preventDefault();
      openPanel();
      return;
    }
    if (!active || popupOpen) return;
    if (["w", "a", "s", "d", "q", "e", "arrowup", "arrowdown", "arrowleft", "arrowright"].includes(key)) {
      event.preventDefault();
      if (down) keys.add(key); else keys.delete(key);
    }
  }

  window.addEventListener("DOMContentLoaded", () => {
    renderPanel();
    byId("btn-debug-close").onclick = closePanel;
    byId("btn-debug-panel-back").onclick = closePanel;
    byId("btn-debug-reset").onclick = () => bridge.resetInteractables();
    byId("btn-debug-back").onclick = () => bridge.leave();
    byId("btn-debug-clue-action").onclick = resolveCluePopup;
    byId("btn-enter-xinghui-3d").onclick = () => window.DebugScene.load("xinghui-xuegong");
    byId("btn-xinghui-dialog-close").addEventListener("click", () => {
      byId("xinghui-dialog").classList.add("hidden");
    });
    byId("debug-scene-viewport").addEventListener("pointerdown", setNavigationTargetFromPointer);
    byId("debug-modal").addEventListener("click", (event) => {
      if (event.target === byId("debug-modal")) closePanel();
    });
    const cover = byId("char-carousel");
    cover.addEventListener("click", () => {
      const now = Date.now();
      coverClicks = coverClicks.filter((at) => now - at <= 2000);
      coverClicks.push(now);
      if (coverClicks.length >= 5) {
        coverClicks = [];
        openPanel();
      }
    });
    window.addEventListener("keydown", (event) => handleKey(event, true));
    window.addEventListener("keyup", (event) => handleKey(event, false));
    window.addEventListener("blur", () => keys.clear());
  });
})();

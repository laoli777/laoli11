/* jubensha Web 前端（纯 vanilla JS）：fetch + 2s 轮询，token 存 localStorage */
"use strict";

const $ = (id) => document.getElementById(id);
const LS_TOKEN = "jubensha_token";
const LS_NICK = "jubensha_nick";

const S = {
  token: localStorage.getItem(LS_TOKEN) || "",
  me: null,
  code: null,          // 当前房间码
  roomState: null,     // 最近一次房间 state
  lastStateStr: "",    // 用于 diff 防闪烁
  revealCache: null,   // 复盘数据（按 code+status 缓存）
  voted: false,
  lastPhase: null,   // 上一次渲染的阶段（夜晚 3D 过渡只在切入时播一次）
  nightSceneId: null,  // 夜晚 UI 当前场景（变化时重置选择）
  nightChoice: null,   // 女巫用药选择
  nightTarget: null,   // 夜晚/毒药目标
  dawnDismissed: "",   // 已关闭的天亮公告 key
};

/* ---------------- 基础 ---------------- */

async function api(method, path, body) {
  const opt = { method, headers: { "Content-Type": "application/json" } };
  if (S.token) opt.headers["Authorization"] = "Bearer " + S.token;
  if (body !== undefined) opt.body = JSON.stringify(body);
  let res;
  try {
    res = await fetch(path, opt);
  } catch (e) {
    throw new Error("网络连接失败，请检查与主机的连接");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

let toastTimer = null;
function toast(msg, ms = 3200) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
}

function show(viewId) {
  document.querySelectorAll(".view").forEach((v) => v.classList.add("hidden"));
  $(viewId).classList.remove("hidden");
  window.scrollTo(0, 0);
}

function esc(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* 剧本专属主题：进入房间/游戏/复盘页时切换 body theme-<剧本id>，回大厅恢复默认 */
function setTheme(scriptId) {
  const sid = scriptId || "xingqiong-xueyuan";
  const toRemove = [];
  document.body.classList.forEach((c) => { if (c.startsWith("theme-")) toRemove.push(c); });
  toRemove.forEach((c) => document.body.classList.remove(c));
  document.body.classList.add("theme-" + sid);
  if (window.avatarSetScript) avatarSetScript(sid);
}

/* ---------------- 剧本 BGM ---------------- */

const bgm = { audio: null, scriptId: null, wanted: false, started: false };

function bgmPrefKey(id) { return "jubensha_bgm_" + id; }

function ensureAudio() {
  if (!bgm.audio) {
    bgm.audio = new Audio();
    bgm.audio.loop = true;
    bgm.audio.volume = 0.4;
  }
  if (bgm.audio.dataset.sid !== bgm.scriptId) {
    bgm.audio.src = `/api/stories/${bgm.scriptId}/bgm`;
    bgm.audio.dataset.sid = bgm.scriptId;
  }
}

async function playBgm() {
  ensureAudio();
  try {
    await bgm.audio.play();
    bgm.started = true;
  } catch (e) { /* 浏览器拒绝（无手势）时静默等待下一次点击 */ }
  updateBgmBtn();
}

function pauseBgm() {
  if (bgm.audio) bgm.audio.pause();
  bgm.started = false;
  updateBgmBtn();
}

function stopBgm() {
  if (bgm.audio) bgm.audio.pause();
  bgm.started = false;
  bgm.scriptId = null;
}

function updateBgmBtn() {
  const btn = $("btn-bgm");
  if (!btn) return;
  btn.textContent = bgm.started ? "🎵" : "🔇";
  btn.classList.toggle("bgm-on", bgm.started);
  btn.title = bgm.started ? "暂停音乐" : "播放音乐";
}

function armBgmGesture() {
  // 恢复"开"偏好时，等待首个用户手势再播放（符合浏览器自动播放策略）
  const start = () => {
    if (bgm.wanted && !bgm.started) playBgm();
    document.removeEventListener("pointerdown", start);
  };
  document.addEventListener("pointerdown", start);
}

function setupBgm(st) {
  const btn = $("btn-bgm");
  if (!st.bgm || !st.script_id) {
    btn.classList.add("hidden");
    if (bgm.scriptId) stopBgm();
    return;
  }
  if (bgm.scriptId !== st.script_id) {
    stopBgm();
    bgm.scriptId = st.script_id;
  }
  bgm.wanted = localStorage.getItem(bgmPrefKey(st.script_id)) === "on";
  btn.classList.remove("hidden");
  updateBgmBtn();
  if (bgm.wanted && !bgm.started) armBgmGesture();
}

async function toggleBgm() {
  if (!bgm.scriptId) return;
  if (bgm.started) {
    pauseBgm();
    bgm.wanted = false;
  } else {
    bgm.wanted = true;
    await playBgm();
  }
  localStorage.setItem(bgmPrefKey(bgm.scriptId), bgm.wanted ? "on" : "off");
  updateBgmBtn();
}

/* ---------------- 登录 ---------------- */

async function doLogin() {
  const nick = $("login-nickname").value.trim();
  if (!nick) { $("login-error").textContent = "请输入昵称"; return; }
  try {
    const data = await api("POST", "/api/auth", { nickname: nick });
    S.token = data.token;
    localStorage.setItem(LS_TOKEN, data.token);
    localStorage.setItem(LS_NICK, data.nickname);
    S.me = data;
    toast(data.registered ? `欢迎回来，${data.nickname}！` : `注册成功，欢迎 ${data.nickname}！`);
    enterLobby();
  } catch (e) {
    $("login-error").textContent = e.message;
  }
}

/* ---------------- 大厅 ---------------- */

function renderStats(stats, el) {
  const items = [
    [stats.games_played, "总场次"],
    [Math.round(stats.win_rate * 100) + "%", "投凶正确率"],
    [stats.best_score, "单局最佳"],
    [stats.total_score, "累计得分"],
  ];
  el.innerHTML = items.map(([n, c]) =>
    `<div class="stat"><div class="num">${n}</div><div class="cap">${c}</div></div>`).join("");
}

async function enterLobby() {
  S.code = null; S.roomState = null; S.lastStateStr = ""; S.revealCache = null; S.voted = false;
  S.nightSceneId = null; S.nightChoice = null; S.nightTarget = null; S.dawnDismissed = "";
  S.lastPhase = null;
  document.body.classList.remove("night-mode");
  setTheme("xingqiong-xueyuan");   // 大厅/登录用默认星穹主题
  stopBgm();
  $("btn-bgm").classList.add("hidden");
  $("whoami").textContent = S.me ? S.me.nickname : "";
  $("whoami").classList.remove("hidden");
  show("view-lobby");
  try {
    const me = await api("GET", "/api/me");
    S.me = me;
    renderStats(me.stats, $("stats-body"));
    const { scripts } = await api("GET", "/api/scripts");
    $("create-script").innerHTML = scripts.map((s) =>
      `<option value="${esc(s.id)}">《${esc(s.title)}》 ${s.players.min}–${s.players.max}人 · ${esc(s.difficulty)}${s.bgm ? " 🎵" : ""}</option>`).join("");
    const { rooms } = await api("GET", "/api/rooms");
    $("open-rooms").innerHTML = rooms.length
      ? rooms.map((r) =>
        `<div class="seat"><div><div class="name">${esc(r.script_title)} · ${esc(r.mode_name)}</div>
         <div class="badges">${esc(r.code)} · ${r.seats}/${r.players_max} 人</div></div>
         <button class="btn btn-primary" onclick="joinRoom('${esc(r.code)}')">加入</button></div>`).join("")
      : `<div class="dim">暂无开放房间，创建一个吧</div>`;
  } catch (e) {
    toast(e.message);
  }
}

async function createRoom() {
  try {
    const room = await api("POST", "/api/rooms", {
      script_id: $("create-script").value,
      assignment_mode: $("create-mode").value,
    });
    S.code = room.code;
    S.lastStateStr = "";
    toast(`房间已创建，房间码 ${room.code}`);
    pollNow();
  } catch (e) { toast(e.message); }
}

async function joinRoom(code) {
  code = (code || $("join-code").value).trim().toUpperCase();
  if (!code) { toast("请输入房间码"); return; }
  try {
    const room = await api("POST", `/api/rooms/${code}/join`);
    S.code = room.code;
    S.lastStateStr = "";
    toast(`已加入房间 ${room.code}`);
    pollNow();
  } catch (e) { toast(e.message); }
}

/* ---------------- 轮询 ---------------- */

async function pollNow() {
  if (!S.code) return;
  let st;
  try {
    st = await api("GET", `/api/rooms/${S.code}/state`);
  } catch (e) {
    if (/不在这个房间|不存在/.test(e.message)) { toast(e.message); enterLobby(); }
    return;
  }
  const str = JSON.stringify(st);
  if (str === S.lastStateStr) return;  // 无变化不重渲染，防闪烁
  S.lastStateStr = str;
  S.roomState = st;
  if (st.status === "finished" || st.phase === "reveal" || st.phase === "end") {
    loadReveal();
  } else if (st.status === "playing") {
    renderGame(st);
  } else {
    renderRoom(st);
  }
}

setInterval(() => { if (S.code) pollNow(); }, 2000);

/* ---------------- 房间（等待） ---------------- */

function renderRoom(st) {
  show("view-room");
  document.body.classList.remove("night-mode");
  setTheme(st.script_id);
  setupBgm(st);
  $("room-code").textContent = st.code;
  $("room-meta").textContent =
    `《${st.script.title}》 · ${st.mode_name} · ${st.seats.length}/${st.script.players.max} 人（至少 ${st.script.players.min} 人开局）`;

  $("seat-list").innerHTML = st.seats.map((s) => {
    const badges = [
      s.is_host ? '<span class="badge-host">★房主</span>' : "",
      s.is_me ? '<span class="badge-me">（我）</span>' : "",
      s.character ? esc(s.character.name) : "未分配角色",
      s.ready ? '<span class="badge-ready">已准备 ✓</span>' : "未准备",
    ].filter(Boolean).join(" · ");
    const kick = (st.me.is_host && !s.is_me)
      ? `<button class="kick" onclick="kickPlayer('${esc(s.player_id)}')" title="踢出">✕</button>` : "";
    return `<div class="seat"><div><div class="name">${avatarBadge(s.character && s.character.character_id, "sm")}${esc(s.nickname)}</div>
            <div class="badges">${badges}</div></div>${kick}</div>`;
  }).join("");

  // 角色选择区
  const card = $("character-card");
  if (st.assignment_mode === "choice") {
    card.classList.remove("hidden");
    const mine = st.seats.find((s) => s.is_me);
    const takenByOther = new Set(st.seats.filter((s) => !s.is_me && s.character)
      .map((s) => s.character.character_id));
    $("character-list").innerHTML = st.characters.map((c) => {
      const taken = takenByOther.has(c.character_id);
      const selected = mine.character && mine.character.character_id === c.character_id;
      return `<button class="char-btn ${selected ? "selected" : ""} ${taken ? "taken" : ""}"
        ${taken ? "disabled" : ""} onclick="chooseCharacter('${esc(c.character_id)}')">
        <div class="cname">${avatarBadge(c.character_id, "sm")}${esc(c.name)}（${c.age} 岁 · ${esc(c.gender)}）${selected ? " ✓" : ""}</div>
        <div class="cintro">${esc(c.public_intro || "")}</div></button>`;
    }).join("");
  } else {
    card.classList.add("hidden");
  }

  const mySeat = st.seats.find((s) => s.is_me);
  $("btn-ready").textContent = mySeat.ready ? "取消准备" : "准备";
  $("btn-start").classList.toggle("hidden", !st.me.is_host);
}

async function toggleReady() {
  if (!S.roomState) return;
  const mine = S.roomState.seats.find((s) => s.is_me);
  try {
    await api("POST", `/api/rooms/${S.code}/ready`, { ready: !mine.ready });
    pollNow();
  } catch (e) { toast(e.message); }
}

async function chooseCharacter(cid) {
  try {
    await api("POST", `/api/rooms/${S.code}/character`, { character_id: cid });
    pollNow();
  } catch (e) { toast(e.message); }
}

async function kickPlayer(pid) {
  try {
    await api("POST", `/api/rooms/${S.code}/kick`, { target_player_id: pid });
    pollNow();
  } catch (e) { toast(e.message); }
}

async function leaveRoom() {
  try { await api("POST", `/api/rooms/${S.code}/leave`); } catch (e) { /* 忽略 */ }
  enterLobby();
}

async function startGame() {
  try {
    await api("POST", `/api/rooms/${S.code}/start`);
    toast("游戏开始！");
    pollNow();
  } catch (e) { toast(e.message); }
}

/* ---------------- 游戏页 ---------------- */

function switchTab(name) {
  document.querySelectorAll(".tab").forEach((t) =>
    t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll(".tabpane").forEach((p) =>
    p.classList.toggle("hidden", p.id !== "tab-" + name));
}

function renderGame(st) {
  if (!window.Xinghui3D?.isGameMode()) show("view-game");
  setupBgm(st);
  setTheme(st.script_id);
  // 昼夜 3D 过渡：仅当阶段从其他切入 night 时播放（刷新/重进不 replay）
  if (st.phase === "night" && S.lastPhase && S.lastPhase !== "night" && window.playNightIntro) {
    playNightIntro();
  }
  S.lastPhase = st.phase;
  document.body.classList.toggle("night-mode", st.phase === "night");
  $("phase-text").textContent = st.phase_text;
  const sub = [];
  if (st.phase === "search") sub.push(`剩余行动点 ${st.me.searches_left}`);
  sub.push(`${st.seats.length} 名玩家`);
  if (st.me.alive === false) sub.push("你已出局，旁观中");
  $("phase-sub").textContent = sub.join(" · ");
  $("btn-advance").classList.toggle("hidden", !st.me.is_host);
  $("tab-night").classList.toggle("hidden", st.phase !== "night");
  $("tab-vote").classList.toggle("hidden", st.phase !== "vote");

  renderMyScript(st);
  renderSearch(st);
  renderClues(st);
  renderChat(st);
  renderDawn(st);
  renderShoot(st);
  if (st.phase === "night") renderNight(st);
  if (st.phase === "vote") renderVote(st);
  window.Xinghui3D?.updateGameState(st);
}

/* ---------------- 夜晚 ---------------- */

function renderDawn(st) {
  const el = $("dawn-banner");
  const n = st.night;
  if (!n || !n.report || !n.report.length || st.phase === "night") {
    el.classList.add("hidden");
    return;
  }
  const key = `${n.night_no}:${n.report.length}`;
  if (S.dawnDismissed === key) { el.classList.add("hidden"); return; }
  el.classList.remove("hidden");
  el.innerHTML = `<div class="dawn-lines">` +
    n.report.map((l) => `<div>${esc(l)}</div>`).join("") +
    `</div><button class="dawn-close" onclick="dismissDawn('${key}')">知道了</button>`;
}

function dismissDawn(key) {
  S.dawnDismissed = key;
  $("dawn-banner").classList.add("hidden");
}

function renderShoot(st) {
  const card = $("shoot-card");
  const n = st.night || {};
  if (!n.can_shoot) { card.classList.add("hidden"); return; }
  card.classList.remove("hidden");
  $("shoot-targets").innerHTML = (n.shoot_targets || []).map((t, i) =>
    `<button class="target-btn" onclick="nightShoot(${i})">${esc(t)}</button>`).join("");
}

async function nightShoot(i) {
  const t = ((S.roomState.night || {}).shoot_targets || [])[i];
  if (!t) return;
  try {
    const res = await api("POST", `/api/rooms/${S.code}/night/shoot`, { target: t });
    toast(res.message, 5000);
    pollNow();
  } catch (e) { toast(e.message); }
}

/* 夜晚目标按钮是昵称字符串，反查座位里的 character_id 以渲染 Q 版头像 */
function targetCharId(st, nick) {
  const seat = (st.seats || []).find((s) => s.nickname === nick);
  return seat && seat.character ? seat.character.character_id : "";
}

/* 复盘结果只带角色名，反查 character_id（查不到则用哈希默认头像） */
function charIdByName(name) {
  const chars = (S.roomState && S.roomState.characters) || [];
  const c = chars.find((x) => x.name === name);
  return c ? c.character_id : "";
}

function renderNight(st) {  const n = st.night || {};
  $("night-title").textContent = `🌙 第 ${n.night_no || "?"} 夜`;

  // 在场情况（出局灰化）
  $("night-roster").innerHTML = st.seats.map((s) => {
    const dead = s.alive === false;
    return `<div class="roster-item ${dead ? "dead" : ""}">${avatarBadge(s.character && s.character.character_id, "sm")}<span>${esc(s.nickname)}${dead ? " 💀 出局" : ""}</span></div>`;
  }).join("");

  // 夜晚事件（公开）
  const lines = (n.events || []).slice();
  if (n.settled && n.report) lines.push(...n.report);
  $("night-events").innerHTML = lines.length
    ? lines.map((e) => `<div class="report-line">${esc(e)}</div>`).join("")
    : `<div class="dim">今夜风平浪静。</div>`;

  // 私密信息（仅本人可见）：阵营 / 狼队名单 / 药水余量
  const priv = [];
  if (n.my_faction) priv.push(`<div class="report-line">你的阵营：【${esc(n.my_faction)}】</div>`);
  if (n.faction_mates) priv.push(`<div class="report-line">你的同伴：${n.faction_mates.map(esc).join("、")}</div>`);
  if (n.potions) priv.push(`<div class="report-line">药剂余量：解药 ×${n.potions.antidote} · 毒药 ×${n.potions.poison}</div>`);
  $("night-private-card").classList.toggle("hidden", !priv.length);
  $("night-private").innerHTML = priv.join("");

  // 当前行动场景
  const box = $("night-scene");
  const scene = n.scene;
  if (!scene) {
    box.innerHTML = `<div class="night-wait">夜更深了……<br>${
      n.settled ? "今晚的行动已全部结束，等待房主推进到天亮。" : "今夜没有需要你行动的时刻，请耐心等待。"
    }</div>`;
    return;
  }
  if (!n.is_my_turn) {
    box.innerHTML = `<div class="night-wait">「${esc(scene.name)}」进行中……<br>夜晚进行中，请闭眼等待，不要交头接耳。</div>`;
    return;
  }
  // 轮到我行动
  if (S.nightSceneId !== scene.id) {
    S.nightSceneId = scene.id;
    S.nightChoice = null;
    S.nightTarget = null;
  }
  const targets = n.valid_targets || [];
  let html = `<div class="night-prompt">${esc(scene.prompt || scene.name)}</div>`;
  if (scene.action === "kill") {
    html += `<div class="dim">与同伴协商后，由任意一名同伴提交即可。</div>`;
  }
  if (scene.action === "potion") {
    const choices = [["antidote", "用解药"], ["poison", "用毒药"], ["both", "两个都用"], ["none", "都不用"]];
    html += `<div class="choice-row">` + choices.map(([v, label]) =>
      `<button class="choice-btn ${S.nightChoice === v ? "selected" : ""}" onclick="nightPickChoice('${v}')">${label}</button>`).join("") + `</div>`;
    if (S.nightChoice === "poison" || S.nightChoice === "both") {
      html += `<div class="label">选择毒药目标</div><div class="grid">` + targets.map((t, i) =>
        `<button class="target-btn ${S.nightTarget === t ? "selected" : ""}" onclick="nightPickTarget(${i})">${avatarBadge(targetCharId(st, t), "md")}<span>${esc(t)}</span></button>`).join("") + `</div>`;
    }
    html += `<button class="btn btn-accent btn-block" onclick="nightSubmit()">确认用药</button>`;
  } else {
    html += `<div class="grid">` + targets.map((t, i) =>
      `<button class="target-btn" onclick="nightActTarget(${i})">${avatarBadge(targetCharId(st, t), "md")}<span>${esc(t)}</span></button>`).join("") + `</div>`;
  }
  html += `<button class="btn btn-ghost btn-block" onclick="nightSkip()">放弃行动</button>`;
  box.innerHTML = html;
}

function nightPickChoice(v) {
  S.nightChoice = v;
  if (v === "antidote" || v === "none") S.nightTarget = null;
  renderNight(S.roomState);
}

function nightPickTarget(i) {
  S.nightTarget = ((S.roomState.night || {}).valid_targets || [])[i] || null;
  renderNight(S.roomState);
}

async function nightAct(body) {
  try {
    const res = await api("POST", `/api/rooms/${S.code}/night/action`, body);
    S.nightChoice = null; S.nightTarget = null; S.nightSceneId = null;
    // 私密反馈（查验结果等）只展示在本机弹层，不写入任何共享状态
    const fb = $("night-feedback");
    fb.textContent = res.message;
    fb.classList.remove("hidden");
    switchTab("night");
    pollNow();
  } catch (e) { toast(e.message); }
}

async function nightActTarget(i) {
  const t = ((S.roomState.night || {}).valid_targets || [])[i];
  if (!t) return;
  await nightAct({ scene_id: S.roomState.night.scene.id, target: t });
}

async function nightSubmit() {
  const scene = (S.roomState.night || {}).scene;
  if (!scene) return;
  const body = { scene_id: scene.id, choice: S.nightChoice || "none" };
  if (S.nightChoice === "poison" || S.nightChoice === "both") {
    if (!S.nightTarget) { toast("请选择毒药目标"); return; }
    body.target = S.nightTarget;
  }
  await nightAct(body);
}

async function nightSkip() {
  const scene = (S.roomState.night || {}).scene;
  if (!scene) return;
  try {
    const res = await api("POST", `/api/rooms/${S.code}/night/skip`, { scene_id: scene.id });
    toast(res.message);
    pollNow();
  } catch (e) { toast(e.message); }
}

function renderMyScript(st) {
  const c = st.me.character;
  if (!c) return;
  $("my-character").innerHTML =
    `<h3 class="serif">${avatarBadge(c.character_id, "lg")} ${esc(c.name)}（${c.age} 岁 · ${esc(c.gender)}）</h3>
     <p class="dim">${esc(c.public_intro)}</p>`;
  const secrets = (c.secrets || []).map((s) => `<li>${esc(s)}</li>`).join("");
  const goals = (c.goals || []).map((g) => `<li>${esc(g)}</li>`).join("");
  $("my-private").innerHTML =
    `<p>${esc(c.private_script).replace(/\n/g, "<br>")}</p>
     ${secrets ? `<h4 class="dim-title">我的秘密</h4><ul>${secrets}</ul>` : ""}
     ${goals ? `<h4 class="dim-title">我的目标</h4><ul>${goals}</ul>` : ""}`;
}

function renderSearch(st) {
  const canSearch = st.phase === "search" && st.me.searches_left > 0;
  $("btn-open-game-3d").disabled = !canSearch;
  $("search-status").textContent = st.phase === "search"
    ? `第 ${st.round}/${st.search_rounds} 轮 · 你的剩余行动点：${st.me.searches_left}`
    : "当前不是搜证阶段，请等待房主推进。";
  $("location-grid").innerHTML = st.locations.map((l) =>
    `<button class="loc-btn" ${canSearch ? "" : "disabled"}
      onclick="doSearch('${esc(l.id)}')">
      <div class="lname">${esc(l.name)}</div>
      <div class="lsub">${esc(l.description)}${l.found_count ? ` · 已发现 ${l.found_count} 条` : ""}</div>
    </button>`).join("");
}

async function doSearch(locId) {
  try {
    const res = await api("POST", `/api/rooms/${S.code}/search`, { location_id: locId });
    const box = $("search-result");
    box.classList.remove("hidden");
    box.innerHTML = res.clue
      ? `<div class="clue-name">发现线索《${esc(res.clue.name)}》${res.clue.is_key_evidence ? '<span class="key-tag">关键</span>' : ""}</div><div>${esc(res.clue.content)}</div>`
      : `<div class="dim">${esc(res.message)}</div>`;
    switchTab("search");
    pollNow();
  } catch (e) { toast(e.message); }
}

function openGame3D() {
  const st = S.roomState;
  if (!st || st.phase !== "search" || st.me.searches_left <= 0) {
    toast("当前没有可用的搜证行动点");
    return;
  }
  window.DebugScene?.load(st.script_id);
  document.body.classList.add("game-3d-mode");
  $("debug-scene-viewport").dataset.mode = "game";
  $("debug-current-scene").textContent = `《${st.script?.title || "场景搜证"}》`;
  $("debug-current-scene").previousElementSibling.textContent = "搜证";
  $("btn-debug-reset").textContent = st.me?.is_host ? "推进至下一阶段" : "打开线索板";
  $("btn-debug-reset").onclick = st.me?.is_host
    ? () => advancePhase()
    : () => { closeGame3D(); switchTab("clues"); };
  $("game-3d-round").textContent = st.round || 1;
  $("game-3d-actions").textContent = st.me?.searches_left ?? 0;
  $("btn-debug-back").onclick = closeGame3D;
}

function closeGame3D() {
  window.Xinghui3D?.closeGame();
  window.SceneDynamics?.stop();
  document.body.classList.remove("debug-scene-active", "game-3d-mode");
  show("view-game");
  if (S.roomState) setTheme(S.roomState.script_id);
}

window.doSearch = doSearch;
window.openGame3D = openGame3D;
window.closeGame3D = closeGame3D;
window.switchTab = switchTab;
window.advancePhase = advancePhase;

function renderClues(st) {
  const found = st.found_clues || [];
  $("found-list").innerHTML = found.length ? found.map((c) => {
    const mine = c.is_mine;
    const detail = mine && st.me.my_clues
      ? (st.me.my_clues.find((x) => x.id === c.id) || {}) : {};
    return `<div class="clue-item ${mine ? "mine" : ""}">
      <div class="cname">《${esc(c.name)}》${mine && detail.is_key_evidence ? '<span class="key-tag">关键</span>' : ""}</div>
      <div class="cmeta">${esc(c.location_name)} · ${esc(c.found_by)} 发现</div>
      ${mine && detail.content ? `<div class="cbody">${esc(detail.content)}</div>` : ""}
    </div>`;
  }).join("") : `<div class="dim">还没有人发现线索</div>`;

  $("timeline-list").innerHTML = (st.public_timeline || []).map((e) =>
    `<div class="tl-item"><span class="cname">${esc(e.time)}</span> ${esc(e.event)}</div>`).join("");
}

function renderChat(st) {
  const list = $("chat-list");
  const atBottom = list.scrollTop + list.clientHeight >= list.scrollHeight - 40;
  list.innerHTML = (st.chat || []).map((m) =>
    `<div class="chat-item ${m.nickname === S.me.nickname ? "me" : ""}">
      <span class="cwho">${esc(m.nickname)}</span><span class="ctime">${esc(m.time)}</span>
      <div>${esc(m.message)}</div></div>`).join("") ||
    `<div class="dim">还没有发言，来打破沉默吧</div>`;
  if (atBottom) list.scrollTop = list.scrollHeight;
}

async function sendChat() {
  const input = $("chat-input");
  const msg = input.value.trim();
  if (!msg) return;
  try {
    await api("POST", `/api/rooms/${S.code}/chat`, { message: msg });
    input.value = "";
    pollNow();
  } catch (e) { toast(e.message); }
}

function renderVote(st) {
  const fm = !!st.faction_mode;
  const n = st.night || {};
  $("vote-progress").textContent = fm
    ? `放逐投票进度：${st.votes.submitted}/${st.votes.total}（只需选出要放逐的人）`
    : `投票进度：${st.votes.submitted}/${st.votes.total}（投票内容保密，复盘公布）`;
  $("vote-suspect-label").textContent = fm ? "你要放逐的人" : "你认为的凶手";
  $("vote-mm").classList.toggle("hidden", fm);
  $("btn-vote").textContent = fm ? "提交放逐投票" : "提交投票（保密，复盘公布）";
  const w = n.my_vote_weight;
  $("vote-weight").textContent = (fm && w && w !== 1) ? `你的放逐票权重为 ×${w}` : "";

  // 候选人：放逐投票只能选仍在场的玩家；普通投票按角色卡
  const options = fm
    ? st.seats.filter((s) => s.alive !== false && !s.is_me && s.character)
        .map((s) => ({ id: s.character.character_id, label: `${s.character.name}（${s.nickname}）` }))
    : st.characters.map((c) => ({ id: c.character_id, label: `${c.name}（${c.gender} ${c.age} 岁）` }));
  const sel = $("vote-suspect");
  const want = JSON.stringify(options.map((o) => o.id));
  if (sel.dataset.filled !== want) {  // 选项没变就不重建，避免打断选择
    sel.dataset.filled = want;
    sel.innerHTML = options.map((o) =>
      `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("");
  }
  // 下拉旁的候选人 Q 版头像预览
  const vav = $("vote-suspect-avatar");
  if (vav) {
    const updAv = () => { vav.innerHTML = avatarBadge(sel.value, "md"); };
    sel.onchange = updAv;
    updAv();
  }

  const dead = st.me.alive === false;
  const done = !!st.me.my_vote;
  $("btn-vote").classList.toggle("hidden", done || dead);
  const doneBox = $("vote-done");
  if (done) {
    doneBox.textContent = "你已完成投票，等待其他玩家…";
    doneBox.classList.remove("hidden");
  } else if (dead) {
    doneBox.textContent = "你已出局，只能旁观投票。";
    doneBox.classList.remove("hidden");
  } else {
    doneBox.classList.add("hidden");
  }

  // 放逐结算：房主触发；结果（含平票）公布在投票页
  if (fm) {
    const resolved = !!n.exile_resolved;
    $("btn-exile").classList.toggle("hidden", !(st.me.is_host && !resolved));
    $("exile-result").innerHTML = (n.report || [])
      .map((l) => `<div class="report-line">${esc(l)}</div>`).join("");
  } else {
    $("btn-exile").classList.add("hidden");
    $("exile-result").innerHTML = "";
  }
}

async function submitVote() {
  const fm = !!(S.roomState && S.roomState.faction_mode);
  const method = fm ? "" : $("vote-method").value.trim();
  const motive = fm ? "" : $("vote-motive").value.trim();
  try {
    await api("POST", `/api/rooms/${S.code}/vote`, {
      suspect: $("vote-suspect").value, method, motive,
    });
    toast(fm ? "放逐投票已提交" : "投票完成，复盘阶段统一公布");
    pollNow();
  } catch (e) { toast(e.message); }
}

async function doExile() {
  try {
    const res = await api("POST", `/api/rooms/${S.code}/exile`);
    toast(res.message, 5000);
    pollNow();
  } catch (e) { toast(e.message); }
}

async function advancePhase() {
  try {
    await api("POST", `/api/rooms/${S.code}/advance`);
    pollNow();
  } catch (e) { toast(e.message); }
}

/* ---------------- 复盘 ---------------- */

async function loadReveal() {
  if (S.revealCache && S.revealCache.code === S.code) {
    renderReveal(S.revealCache.data);
    return;
  }
  try {
    const data = await api("GET", `/api/rooms/${S.code}/reveal`);
    S.revealCache = { code: S.code, data };
    renderReveal(data);
  } catch (e) { toast(e.message); }
}

function renderReveal(data) {
  show("view-reveal");
  document.body.classList.remove("night-mode");
  setTheme(S.roomState && S.roomState.script_id);
  const t = data.truth;
  $("reveal-truth").innerHTML =
    `<div class="truth-block">
      <p><span class="tlabel">凶手：</span>${esc(t.murderer_name)}</p>
      <p><span class="tlabel">作案手法：</span>${esc(t.method)}</p>
      <p><span class="tlabel">作案动机：</span>${esc(t.motive)}</p>
      <p><span class="tlabel">完整复盘：</span><br>${esc(t.full_story).replace(/\n/g, "<br>")}</p>
    </div>`;
  // 阵营夜晚模式：胜负与全员阵营分布（复盘后才公开）
  if (data.night) {
    $("reveal-night-card").classList.remove("hidden");
    const winners = (data.night.winners || []);
    let html = `<div class="truth-block">
      <p><span class="tlabel">获胜阵营：</span>${winners.length ? winners.map(esc).join("、") : "无"}</p>
      <p>${esc(data.night.win_reason || "")}</p></div>
      <h4 class="dim-title">全员阵营分布</h4>`;
    html += data.results.map((r) =>
      `<div class="roster-item ${r.alive === false ? "dead" : ""}">${avatarBadge(charIdByName(r.character_name), "sm")}<span>${esc(r.nickname)}（${esc(r.character_name)}）— ${esc(r.faction_name || "无阵营")}${r.alive === false ? " 💀" : ""}</span></div>`).join("");
    $("reveal-night").innerHTML = html;
  } else {
    $("reveal-night-card").classList.add("hidden");
  }
  $("reveal-results").innerHTML = data.results.map((r, i) => {
    const marks = r.hits.map((h) => (h ? "✓" : "✗"));
    const vote = r.vote
      ? `投：${esc(r.vote.suspect_name)} · ${esc(r.vote.method)} · ${esc(r.vote.motive)}`
      : "未投票";
    return `<div class="result-row ${r.alive === false ? "dead" : ""}">
      <div class="rhead"><span>${avatarBadge(charIdByName(r.character_name), "md")}第${i + 1}名 ${esc(r.nickname)}（${esc(r.character_name)}）
        ${r.faction_name ? `<span class="faction-tag">${esc(r.faction_name)}</span>` : ""}
        ${r.was_murderer ? '<span class="murderer-tag">〔本局凶手〕</span>' : ""}
        ${r.alive === false ? "💀" : ""}</span>
        <span class="rscore">${r.score} 分</span></div>
      <div class="rvote">凶手${marks[0]} 手法${marks[1]} 动机${marks[2]}　${vote}</div>
    </div>`;
  }).join("");
  $("reveal-evidence").innerHTML = data.key_evidence.map((c, i) =>
    `<div class="clue-item"><div class="cname">${i + 1}. 《${esc(c.name)}》</div>
     <div class="cbody">${esc(c.content)}</div></div>`).join("");
  renderStats(data.me_stats, $("reveal-stats"));
  const isHost = S.roomState && S.roomState.me.is_host;
  $("btn-restart").classList.toggle("hidden", !isHost);
}

async function restartRoom() {
  try {
    await api("POST", `/api/rooms/${S.code}/restart`);
    S.revealCache = null;
    S.lastStateStr = "";
    toast("房间已重置，等待大家重新准备");
    pollNow();
  } catch (e) { toast(e.message); }
}

/* ---------------- 启动 ---------------- */

window.addEventListener("DOMContentLoaded", async () => {
  $("btn-login").onclick = doLogin;
  $("login-nickname").addEventListener("keydown", (e) => { if (e.key === "Enter") doLogin(); });
  $("btn-create").onclick = createRoom;
  $("btn-join").onclick = () => joinRoom();
  $("btn-ready").onclick = toggleReady;
  $("btn-start").onclick = startGame;
  $("btn-leave").onclick = leaveRoom;
  $("btn-chat").onclick = sendChat;
  $("chat-input").addEventListener("keydown", (e) => { if (e.key === "Enter") sendChat(); });
  $("btn-vote").onclick = submitVote;
  $("btn-open-game-3d").onclick = openGame3D;
  $("btn-exile").onclick = doExile;
  $("btn-advance").onclick = advancePhase;
  $("btn-restart").onclick = restartRoom;
  $("btn-back-lobby").onclick = enterLobby;
  $("btn-bgm").onclick = toggleBgm;
  document.querySelectorAll(".tab").forEach((t) =>
    t.addEventListener("click", () => switchTab(t.dataset.tab)));

  const savedNick = localStorage.getItem(LS_NICK);
  if (savedNick) $("login-nickname").value = savedNick;
  if (S.token) {
    try {
      S.me = await api("GET", "/api/me");
      enterLobby();
      return;
    } catch (e) {
      localStorage.removeItem(LS_TOKEN);
      S.token = "";
    }
  }
  show("view-login");
});

/* -------- URL hash 直达：#token=..&nick=..&code=..&tab=..&nighttarget=.. -------- */
/* 用于分享链接/自动化演示：写入会话、自动进房、切 tab、可选自动完成一次夜晚行动 */
(() => {
  if (!location.hash || location.hash.length < 2) return;
  const h = new URLSearchParams(location.hash.slice(1));
  const tk = h.get("token");
  if (tk) { S.token = tk; try { localStorage.setItem(LS_TOKEN, tk); } catch (e) {} }
  const nk = h.get("nick");
  if (nk) { try { localStorage.setItem(LS_NICK, nk); } catch (e) {} }
  const code = h.get("code"), tab = h.get("tab"), nt = h.get("nighttarget");
  let tabDone = false, actDone = false;
  const timer = setInterval(() => {
    try {
      if (code && !S.code && S.me) { S.code = code; pollNow(); }
      if (tab && !tabDone && S.roomState) { switchTab(tab); tabDone = true; }
      if (nt && !actDone && S.roomState && S.roomState.night) {
        const n = S.roomState.night;
        if (n.is_my_turn && n.scene && Array.isArray(n.valid_targets)) {
          const i = n.valid_targets.indexOf(nt);
          if (i >= 0) { actDone = true; nightActTarget(i); }
        }
      }
      if (S.code && (tabDone || !tab) && (actDone || !nt)) clearInterval(timer);
    } catch (e) { /* 忽略轮询中的瞬时错误 */ }
  }, 400);
})();

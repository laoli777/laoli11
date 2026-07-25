/* Q 版角色头像徽章（统一三头身素材 PNG 优先，emoji 渐变兜底，零外部资源）
 * 用法：window.avatarBadge(characterId, size)  其中 size ∈ "sm" | "md" | "lg"
 *       window.avatarSetScript(scriptId)      进入房间/游戏时设置当前剧本 id
 * 返回一段 HTML 字符串（<span class="qava ...">），可插入昵称旁。
 * 立绘路径：assets/avatars/<剧本id>/<角色id>.png（透明通道，cover 裁切进徽章）。
 * 新素材必须遵守 docs/art-direction.md；未生成时自动使用 emoji，避免混用旧画风。
 * <img> 加载失败（onerror 自移除）时露出下层渐变底 + emoji 徽章。
 */
(() => {
  "use strict";

  // 星穹学院角色专属：[emoji, 渐变起, 渐变止, 描边光色]
  const CAST = {
    "cen-xinglan":      ["🔮", "#b388ff", "#5e35b1", "rgba(179,136,255,.55)"],  // 岑星澜导师·占卜师
    "wen-yanqing":      ["🧪", "#7ee8fa", "#1976b8", "rgba(126,232,250,.55)"],  // 闻砚青导师·炼金术
    "yan-qiong":     ["🦉", "#ffd76e", "#9c7a1a", "rgba(255,215,110,.55)"],  // 晏穹院长
    "ling-lan":     ["🏹", "#8fd694", "#2e7d32", "rgba(143,214,148,.55)"],  // 凌岚·猎人
    "pei-yaoting":      ["👑", "#ffcf6e", "#d35400", "rgba(255,207,110,.55)"],  // 裴曜庭理事长
    "liang-xingye":        ["✨", "#fff3a0", "#e6a417", "rgba(255,243,160,.6)"],   // 梁星野·光系宠物
    "ye-milu":         ["🌸", "#ffb3d9", "#d6336c", "rgba(255,179,217,.55)"],  // 叶弥露
    "zhu-zhaolin":      ["🔥", "#ff8a65", "#bf360c", "rgba(255,138,101,.55)"],  // 祝照临
    "shen-chengyin":        ["💧", "#81d4fa", "#0d47a1", "rgba(129,212,250,.55)"],  // 沈澄音
    "mo-yu":        ["🐺", "#8a7cb8", "#2a1657", "rgba(138,124,184,.55)"],  // 墨谕·蚀曜领主
    "jin-ya":     ["🌫️", "#b0bec5", "#37474f", "rgba(176,190,197,.5)"],   // 烬鸦
    "qi-yehang":       ["⚔️", "#9fa8da", "#1a237e", "rgba(159,168,218,.55)"],  // 祁夜航·蚀曜骑士
    "gu-xingheng":         ["🌟", "#fff176", "#e65100", "rgba(255,241,118,.55)"],  // 顾星衡·占星师
    "lin-yinluo":       ["🎵", "#f48fb1", "#6a1b9a", "rgba(244,143,177,.55)"],  // 林音萝·歌者
    "qiao-yu":        ["🌿", "#a5d6a7", "#1b5e20", "rgba(165,214,167,.55)"],  // 乔羽·游侠
    "wuzhou": ["😈", "#ef5350", "#3e0000", "rgba(239,83,80,.55)"],    // 无昼贤者
    "wuzhou":  ["😈", "#ef5350", "#3e0000", "rgba(239,83,80,.55)"],    // 兼容写法
    "wen-zhili":       ["🎭", "#80deea", "#004d5c", "rgba(128,222,234,.55)"],  // 温执礼
  };

  // 其他剧本角色的哈希渐变池（立绘加载失败时兜底）
  const POOL = [
    ["#b388ff", "#4a148c", "rgba(179,136,255,.5)"],
    ["#7ee8fa", "#006064", "rgba(126,232,250,.5)"],
    ["#ffd76e", "#7a4a00", "rgba(255,215,110,.5)"],
    ["#f48fb1", "#880e4f", "rgba(244,143,177,.5)"],
    ["#a5d6a7", "#1b5e20", "rgba(165,214,167,.5)"],
    ["#ffab91", "#bf360c", "rgba(255,171,145,.5)"],
    ["#9fa8da", "#1a237e", "rgba(159,168,218,.5)"],
    ["#80cbc4", "#004d40", "rgba(128,203,196,.5)"],
  ];

  let currentScript = "xingqiong-xueyuan";   // 默认剧本（登录/大厅）

  function avatarSetScript(sid) {
    if (sid) currentScript = String(sid);
  }

  function hashStr(s) {
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h;
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * 生成头像徽章 HTML。
   * @param {string} cid  角色 id（可为空，空则用默认面具、不请求图片）
   * @param {string} size "sm"（座位表）| "md"（夜晚目标/投票）| "lg"（复盘/角色卡）
   */
  function avatarBadge(cid, size) {
    const key = String(cid || "").toLowerCase();
    const conf = CAST[key] || POOL[hashStr(key || "?") % POOL.length];
    const [emoji, c1, c2, glow] = CAST[key] ? CAST[key] : ["🎭", ...conf];
    const sz = ["sm", "md", "lg"].includes(size) ? size : "sm";
    // 按 character_id 哈希错开呼吸相位（负延迟立即进入动画周期）
    const delay = (-(hashStr(key || "x") % 70) / 10).toFixed(1);
    const img = key
      ? `<img class="qava-img" src="assets/avatars/${encodeURIComponent(currentScript)}/${encodeURIComponent(key)}.png" alt="" loading="lazy" onerror="this.remove()">`
      : "";
    return `<span class="qava qava-${sz}" style="--qava-c1:${c1};--qava-c2:${c2};--qava-glow:${glow};--qava-delay:${delay}s" aria-hidden="true"><span class="qava-emo">${esc(emoji)}</span>${img}</span>`;
  }

  window.avatarBadge = avatarBadge;
  window.avatarSetScript = avatarSetScript;
})();

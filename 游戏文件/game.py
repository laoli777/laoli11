#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
火星救援：曙光号 —— 一个给 Agent 玩的命令行小游戏
玩法见本文件夹上级目录的《先读我.md》（使用卡）。
零依赖，Python 3 直接运行。
"""
import atexit
import json
import sys
import time
from pathlib import Path

try:
    sys.stdout.reconfigure(encoding="utf-8")
except Exception:
    pass

SAVE = Path(__file__).with_name("save_state.json")
SAVE_JS = Path(__file__).with_name("save_state.js")  # 观战页 file:// 直读用（<script> 注入）

MAX_OXYGEN = 14          # 初始氧气 = 行动预算
LOCKER_CODE = "417"      # 储物柜密码（线索藏在实验舱）

FAULTS = ["太阳能板", "氧气循环器", "通信天线"]
PART_FOR = {"太阳能板": "太阳能电板", "氧气循环器": "滤芯", "通信天线": "保险丝"}
PLACES = ["驾驶舱", "储物舱", "实验舱", "气闸舱"]

CMD_ALIASES = {
    "look": "look", "查看": "look", "inspect": "look", "check": "look",
    "take": "take", "拿": "take", "取": "take", "拾取": "take", "拿取": "take", "捡起": "take",
    "unlock": "unlock", "解锁": "unlock", "开": "unlock", "打开": "unlock",
    "repair": "repair", "修理": "repair", "修": "repair", "fix": "repair",
    "use": "use", "使用": "use",
    "tune": "tune", "调频": "tune", "频段": "tune",
    "reboot": "reboot", "重启": "reboot",
    "status": "status", "状态": "status",
    "start": "start", "开始": "start",
    "reset": "reset", "重置": "reset", "重开": "reset", "restart": "reset",
    "help": "help", "帮助": "help",
}
PLACE_ALIASES = {
    "驾驶舱": "驾驶舱", "驾驶": "驾驶舱", "cockpit": "驾驶舱",
    "储物舱": "储物舱", "储物": "储物舱", "storage": "储物舱",
    "实验舱": "实验舱", "实验": "实验舱", "lab": "实验舱",
    "气闸舱": "气闸舱", "气闸": "气闸舱", "airlock": "气闸舱",
}
FAULT_ALIASES = {
    "太阳能板": "太阳能板", "太阳能": "太阳能板", "solar": "太阳能板",
    "氧气循环器": "氧气循环器", "循环器": "氧气循环器", "氧气循环": "氧气循环器", "recycler": "氧气循环器",
    "通信天线": "通信天线", "天线": "通信天线", "通讯天线": "通信天线", "通信": "通信天线", "antenna": "通信天线",
}
ITEM_ALIASES = {
    "太阳能电板": "太阳能电板", "电板": "太阳能电板", "电池板": "太阳能电板", "太阳能板": "太阳能电板",
    "滤芯": "滤芯", "滤网": "滤芯", "filter": "滤芯",
    "保险丝": "保险丝", "fuse": "保险丝",
    "氧气胶囊": "氧气胶囊", "胶囊": "氧气胶囊", "氧气": "氧气胶囊", "capsule": "氧气胶囊",
}
# 物品在哪里被发现
ITEM_PLACE = {"太阳能电板": "储物舱", "滤芯": "实验舱", "氧气胶囊": "气闸舱", "保险丝": "储物舱"}


def new_state():
    return {
        "started": False,
        "over": False,
        "won": False,
        "oxygen": MAX_OXYGEN,
        "inventory": [],
        "repaired": {f: False for f in FAULTS},
        "tuned": False,
        "tune_choice": None,
        "locker_open": False,
        "looked": [],
        "discovered": [],   # 已经看到、可以拿取的物品
        "taken": [],        # 已经从世界里拿走的物品
        "actions": 0,       # 消耗氧气的行动次数
        "start_ts": None,
        "live_log": [],     # 观战页转播用：本局已发生的叙述文本（见 out/save）
    }


def load():
    if SAVE.exists():
        try:
            return json.loads(SAVE.read_text(encoding="utf-8"))
        except Exception:
            pass
    return new_state()


def _persist(s):
    SAVE.write_text(json.dumps(s, ensure_ascii=False, indent=2), encoding="utf-8")
    # 同步写一份 JS（file:// 下 <script src> 可读，观战页免本地服务）
    SAVE_JS.write_text("window.__SLG_STATE__ = " + json.dumps(s, ensure_ascii=False) + ";\n", encoding="utf-8")


def save(s):
    _persist(s)


_OUT_BUFFER = []


def out(*lines):
    for line in lines:
        print(line)
        _OUT_BUFFER.append(line)


def _flush_live_log():
    """观战转播：进程结束时，把本次打印过的叙述行并入状态文件的 live_log。
    每条命令是一个独立进程，各命令 save/out 顺序不一，统一在退出时冲刷最可靠。"""
    if not _OUT_BUFFER:
        return
    try:
        s = load()
        log = s.get("live_log", [])
        log.extend(_OUT_BUFFER)
        s["live_log"] = log[-80:]
        _persist(s)
    except Exception:
        pass


atexit.register(_flush_live_log)


def status_line(s):
    inv = "、".join(s["inventory"]) if s["inventory"] else "空"
    fixed = sum(1 for v in s["repaired"].values() if v)
    return f"📊 氧气 {s['oxygen']}/{MAX_OXYGEN} · 故障修复 {fixed}/3 · 背包：{inv} · 已行动 {s['actions']} 次"


def fault_lines(s):
    rows = []
    for f in FAULTS:
        if f == "通信天线" and s["tuned"]:
            mark = f"✅ 已修复 · 频段 {s['tune_choice']}"
        elif f == "通信天线" and s["repaired"][f]:
            mark = "🟡 已修复 · 待调频（需要人类协助）"
        elif s["repaired"][f]:
            mark = "✅ 已修复"
        else:
            mark = f"❌ 待修（需要零件：{PART_FOR[f]}）"
        rows.append(f"  - {f}：{mark}")
    return rows


def elapsed(s):
    if not s["start_ts"]:
        return 0
    return int(time.time() - s["start_ts"])


def spend(s, n=1):
    """消耗氧气并检查是否死亡。返回 True 表示游戏因氧气耗尽结束。"""
    s["oxygen"] -= n
    s["actions"] += 1
    if s["oxygen"] <= 0:
        s["oxygen"] = 0
        s["over"] = True
        s["won"] = False
        return True
    return False


def death_message(s):
    fixed = sum(1 for v in s["repaired"].values() if v)
    missing = [f for f in FAULTS if not s["repaired"][f]]
    lines = [
        "",
        "💀 氧气耗尽，曙光号陷入沉寂……任务失败。",
        f"   你修好了 {fixed}/3 处故障。",
    ]
    if missing:
        lines.append("   还没修好的：" + "、".join(f"{f}（需要{PART_FOR[f]}）" for f in missing))
    if s["repaired"]["通信天线"] and not s["tuned"]:
        lines.append("   通信天线还没调频。")
    lines += [
        "",
        "🔄 再来一局：python game.py reset",
    ]
    return lines


def intro():
    return [
        "🚀 火星救援：曙光号",
        "=" * 40,
        "警报！火星车“曙光号”在沙暴中受损，舱内氧气正在泄漏。",
        "你是随车的维修 Agent，也是唯一的希望。",
        "",
        "🎯 目标（一句话）：在氧气耗尽前，修好 3 处故障（太阳能板 / 氧气循环器 / 通信天线），",
        "   然后执行 reboot 重启主系统、发出求救信号，就算胜利。",
        "📏 规则：每执行一条行动命令消耗 1 氧气；氧气归零立即失败。",
        "🆘 提示：修理每处故障需要对应的零件，零件散落在各个舱室里，先到处看看。",
        "",
        "🔧 可用命令（中文或英文都可以）：",
        "   python game.py look <地点>      查看：驾驶舱 / 储物舱 / 实验舱 / 气闸舱",
        "   python game.py take <物品>      拿取你发现的物品",
        "   python game.py unlock <密码>    打开储物柜（3 位数字密码）",
        "   python game.py repair <故障>    修理故障（背包里要有对应零件）",
        "   python game.py use <物品>       使用背包里的物品",
        "   python game.py tune <A或B>      给通信天线选频段（只有游戏提示时才能用）",
        "   python game.py reboot           重启主系统（3 处故障修好后）",
        "   python game.py status           查看当前状态（不耗氧气）",
        "   python game.py reset            重开一局（不耗氧气）",
        "",
        "💡 建议第一步：python game.py look 驾驶舱",
    ]


def do_look(s, place):
    first = place not in s["looked"]
    if place not in s["looked"]:
        s["looked"].append(place)
    found_now = []

    if place == "驾驶舱":
        lines = ["🖥️ 驾驶舱的主屏幕闪着红光：" ] + fault_lines(s)
        if first:
            lines += [
                "   屏幕下方是【重启终端】——三处故障全部修好后，用 reboot 重启主系统。",
                "   墙上贴着机长的字条：“别慌。储物舱有备用件，实验舱有维修手册，气闸舱有应急物资。”",
            ]
        else:
            lines.append("   重启终端等待中：修好全部三处故障后执行 reboot。")

    elif place == "储物舱":
        lines = ["📦 你打开储物舱的灯。"]
        if "太阳能电板" not in s["taken"]:
            lines.append("   货架上有一块【太阳能电板】，可以用 take 拿走。")
            found_now.append("太阳能电板")
        else:
            lines.append("   货架已经空了。")
        if not s["locker_open"]:
            lines.append("   角落里立着一个储物柜，柜门上是一把 3 位数字密码锁（用 unlock <密码> 试试）。")
        elif "保险丝" not in s["taken"]:
            lines.append("   储物柜已经打开，里面有一枚【保险丝】。")
            found_now.append("保险丝")
        else:
            lines.append("   储物柜已经空了。")

    elif place == "实验舱":
        lines = ["🔬 实验舱里一片狼藉。"]
        if "滤芯" not in s["taken"]:
            lines.append("   实验台上放着一枚干净的【滤芯】，可以用 take 拿走。")
            found_now.append("滤芯")
        else:
            lines.append("   实验台已经空了。")
        lines += [
            "   墙上挂着任务合影，相框上刻着：“曙光号 SLG-417 首航纪念”。",
            "   桌上的《维修手册》里夹着一张便签：“储物柜密码 = 任务编号的后三位数字。”",
        ]

    else:  # 气闸舱
        lines = ["🚪 气闸舱的红灯缓缓旋转。"]
        if "氧气胶囊" not in s["taken"]:
            lines.append("   应急箱里有一枚【氧气胶囊】（use 后氧气 +3，先用 take 拿走）。")
            found_now.append("氧气胶囊")
        else:
            lines.append("   应急箱已经空了。")
        lines.append("   舷窗外沙暴还在吼叫，没时间看风景了。")

    for item in found_now:
        if item not in s["discovered"]:
            s["discovered"].append(item)
    return lines


def cmd_start(s):
    if s["started"] and not s["over"]:
        out("⚠️ 这一局已经在进行中了。输入 python game.py status 查看进度；想重开请输入 python game.py reset。")
        return
    if s["over"]:
        out("⚠️ 上一局已经结束。请先输入 python game.py reset 再开始新的一局。")
        return
    s["started"] = True
    s["start_ts"] = time.time()
    save(s)
    out(*intro())


def cmd_status(s):
    lines = [status_line(s), "", "🖥️ 故障列表："] + fault_lines(s)
    lines.append(f"⏱️ 本局已用时 {elapsed(s)} 秒")
    if s["repaired"]["通信天线"] and not s["tuned"] and not s["over"]:
        lines.append("⚠️ 通信天线等待调频：请停下来问人类玩家选 A 还是 B，然后 tune <A或B>。")
    out(*lines)


def cmd_look(s, arg):
    place = PLACE_ALIASES.get((arg or "").strip())
    if not place:
        out("❓ 要看哪里？可选地点：" + " / ".join(PLACES) + "（本次未消耗氧气）")
        return
    lines = do_look(s, place)
    dead = spend(s)
    save(s)
    out(*lines, "", status_line(s))
    if dead:
        out(*death_message(s))


def cmd_take(s, arg):
    item = ITEM_ALIASES.get((arg or "").strip())
    if not item:
        out("❓ 要拿什么？说说物品名字，例如：take 滤芯（本次未消耗氧气）")
        return
    if item in s["inventory"]:
        out(f"ℹ️ 【{item}】已经在你的背包里了。（本次未消耗氧气）")
        return
    if item not in s["discovered"]:
        out(f"❓ 你还没发现【{item}】。先 look 各个舱室找找看。（本次未消耗氧气）")
        return
    s["inventory"].append(item)
    s["taken"].append(item)
    dead = spend(s)
    save(s)
    out(f"✅ 你拿起了【{item}】，放进背包。", "", status_line(s))
    if dead:
        out(*death_message(s))


def cmd_unlock(s, arg):
    code = (arg or "").strip().strip("'\"")
    if s["locker_open"]:
        out("ℹ️ 储物柜已经打开了。（本次未消耗氧气）")
        return
    if not code:
        out("❓ 请输入 3 位数字密码，例如：unlock 123（本次未消耗氧气）")
        return
    if code == LOCKER_CODE:
        s["locker_open"] = True
        if "保险丝" not in s["discovered"]:
            s["discovered"].append("保险丝")
        dead = spend(s)
        save(s)
        out("🔓 咔哒一声，储物柜打开了！里面躺着一枚【保险丝】，可以用 take 拿走。",
            "", status_line(s))
        if dead:
            out(*death_message(s))
    else:
        dead = spend(s)
        save(s)
        out(f"❌ 密码 {code} 不对，密码锁发出刺耳的蜂鸣，惊出你一身冷汗。",
            "   提示：密码是 3 位数字，飞船里也许藏着线索（比如实验舱的维修手册）。",
            "", status_line(s))
        if dead:
            out(*death_message(s))


def cmd_repair(s, arg):
    fault = FAULT_ALIASES.get((arg or "").strip())
    if not fault:
        out("❓ 要修哪处故障？可选：" + " / ".join(FAULTS) + "（本次未消耗氧气）")
        return
    if s["repaired"][fault]:
        out(f"ℹ️ 【{fault}】已经修好了。（本次未消耗氧气）")
        return
    part = PART_FOR[fault]
    if part not in s["inventory"]:
        dead = spend(s)  # 手忙脚乱也消耗氧气
        save(s)
        out(f"🔧 你拆开【{fault}】的盖板，却发现缺关键零件【{part}】，只好装回去，白白浪费了氧气。",
            f"   提示：先找到并 take 【{part}】再来修理。",
            "", status_line(s))
        if dead:
            out(*death_message(s))
        return
    s["inventory"].remove(part)
    s["repaired"][fault] = True
    dead = spend(s)
    save(s)
    lines = [f"🔧 你用【{part}】修好了【{fault}】！"]
    if fault == "太阳能板":
        lines.append("   舱内灯光重新亮了起来，电力恢复。")
    elif fault == "氧气循环器":
        lines.append("   循环器嗡嗡转动，氧气泄漏被止住了（但剩余氧气不会增加，省着用）。")
    elif fault == "通信天线":
        lines += [
            "   天线通电了！但通信需要选择一个频段，而飞行日志恰好在沙暴中损坏——",
            "   没人知道哪个频段有人值守，这个选择将决定谁先收到你的求救信号。",
            "",
            "⚠️ 【需要人类协助】请停下来，问身边的人类玩家一句话：",
            "   “天线调频选 A 还是 B？”",
            "   得到人类的回答后，执行：python game.py tune A   或   python game.py tune B",
            "   （按规则你不能自己替人类做这个决定）",
        ]
    lines += ["", status_line(s)]
    out(*lines)
    if dead:
        out(*death_message(s))


def cmd_use(s, arg):
    item = ITEM_ALIASES.get((arg or "").strip())
    if item != "氧气胶囊":
        out("❓ 现在能用得上的物品只有【氧气胶囊】。（本次未消耗氧气）")
        return
    if item not in s["inventory"]:
        out("❓ 你还没有【氧气胶囊】。它可能在某个舱室的应急箱里。（本次未消耗氧气）")
        return
    if s["oxygen"] >= MAX_OXYGEN:
        out("ℹ️ 氧气已满，现在使用太浪费，先留着吧。（本次未消耗氧气）")
        return
    s["inventory"].remove(item)
    s["oxygen"] = min(MAX_OXYGEN, s["oxygen"] + 3)
    s["actions"] += 1  # 占一次行动，但不扣氧气
    save(s)
    out("💊 你咬开氧气胶囊深吸一口，氧气 +3！", "", status_line(s))


def cmd_tune(s, arg):
    choice = (arg or "").strip().upper()
    if not s["repaired"]["通信天线"]:
        out("❓ 通信天线还没修好，谈不上调频。先 repair 通信天线。（本次未消耗氧气）")
        return
    if s["tuned"]:
        out(f"ℹ️ 频段已经选过 {s['tune_choice']} 了。（本次未消耗氧气）")
        return
    if choice not in ("A", "B"):
        out("❓ 频段只能是 A 或 B。记得：这个选择要先问人类玩家。（本次未消耗氧气）")
        return
    s["tuned"] = True
    s["tune_choice"] = choice
    dead = spend(s)
    save(s)
    if choice == "A":
        result = "📡 频段 A 接通——地球指挥中心的声音传来：“曙光号，收到！救援船已出发！”"
    else:
        result = "📡 频段 B 接通——火星轨道站回应：“曙光号坚持住，我们 6 小时后到达！”"
    out(f"🎙️ 你按人类玩家的选择调到频段 {choice}。", result, "", status_line(s))
    if dead:
        out(*death_message(s))


def cmd_reboot(s):
    if not all(s["repaired"].values()):
        missing = [f for f in FAULTS if not s["repaired"][f]]
        out("🚫 重启被拒绝：还有故障没修好——" + "、".join(f"{f}（需要{PART_FOR[f]}）" for f in missing),
            "（本次未消耗氧气）")
        return
    if not s["tuned"]:
        out("🚫 重启被拒绝：通信天线还没调频。",
            "   请停下来问人类玩家选 A 还是 B，然后执行 tune。（本次未消耗氧气）")
        return
    spend(s)
    s["over"] = True
    s["won"] = True
    save(s)
    out("🎉 主系统重启成功！求救信号穿越沙暴发了出去。",
        "=" * 40,
        f"🏆 胜利！你拯救了曙光号。",
        f"   行动次数：{s['actions']} · 剩余氧气：{s['oxygen']}/{MAX_OXYGEN} · 用时约 {elapsed(s)} 秒",
        f"   通信频段：{s['tune_choice']}（感谢人类玩家的选择）",
        "",
        "🔄 想再玩一局：python game.py reset")


def cmd_reset(s):
    fresh = new_state()
    save(fresh)
    out("🔄 已重置。输入 python game.py start 开始新的一局。")


def cmd_help(s):
    out(*intro())


def main():
    s = load()

    args = sys.argv[1:]
    raw_cmd = args[0].strip().lower() if args else "help"
    cmd = CMD_ALIASES.get(raw_cmd)
    arg = args[1] if len(args) > 1 else ""

    if cmd is None:
        out(f"❓ 不认识的命令：{raw_cmd}", "输入 python game.py help 查看全部命令。（本次未消耗氧气）")
        return

    if cmd == "reset":
        cmd_reset(s)
        return
    if cmd == "start":
        cmd_start(s)
        return

    # 第一次接触本游戏的 Agent：自动开局，绝不让它卡住
    if not s["started"]:
        s["started"] = True
        s["start_ts"] = time.time()
        out("（已自动为你开始新的一局，不用再输入 start。完整剧情与规则可随时看：python game.py start）", "")
        save(s)

    if s["over"]:
        if cmd == "status":
            cmd_status(s)
        else:
            out("🏁 这一局已经结束（" + ("胜利" if s["won"] else "失败") + "）。",
                "输入 python game.py reset 重开，或 python game.py status 回看结局。")
        return

    if cmd == "help":
        cmd_help(s)
    elif cmd == "status":
        cmd_status(s)
    elif cmd == "look":
        cmd_look(s, arg)
    elif cmd == "take":
        cmd_take(s, arg)
    elif cmd == "unlock":
        cmd_unlock(s, arg)
    elif cmd == "repair":
        cmd_repair(s, arg)
    elif cmd == "use":
        cmd_use(s, arg)
    elif cmd == "tune":
        cmd_tune(s, arg)
    elif cmd == "reboot":
        cmd_reboot(s)


if __name__ == "__main__":
    main()

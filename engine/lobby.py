# -*- coding: utf-8 -*-
"""jubensha 大厅：本机热座（hotseat）多人演示入口。

    python -m engine.lobby

一台机器多人轮流操作：输入昵称登录（已注册自动识别战绩，未注册可现场
注册或以游客身份继续），创建/加入房间，凑齐人后复用 engine/cli.py 的
交互流程开局，复盘后自动结算战绩。
"""
from __future__ import annotations

import sys
from pathlib import Path

# Windows 控制台兼容：中文输入输出统一 UTF-8
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
except (AttributeError, ValueError, OSError):
    pass

from .cli import hr, run_interactive
from .loader import ScriptValidationError, load_script
from .models import Phase
from .players import (
    PlayerAccount,
    PlayerError,
    PlayerNotFoundError,
    PlayerStore,
)
from .room import MODE_NAMES, STATUS_NAMES, Room, RoomError, RoomManager

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STORE = PROJECT_ROOT / "data" / "players.json"
STORIES_DIR = PROJECT_ROOT / "stories"


class _ExitRequested(Exception):
    """输入流结束或用户选择退出。"""


def ask(prompt: str) -> str:
    try:
        return input(prompt).strip()
    except EOFError as exc:
        print()
        raise _ExitRequested from exc


def ask_number(prompt: str, lo: int, hi: int) -> int | None:
    """询问 lo-hi 之间的数字；回车取消返回 None；无效输入重问。"""
    while True:
        raw = ask(prompt)
        if not raw:
            return None
        if raw.isdigit() and lo <= int(raw) <= hi:
            return int(raw)
        print(f"请输入 {lo}–{hi} 之间的数字（直接回车取消）")


# ---------------------------------------------------------------------------
# 登录与战绩
# ---------------------------------------------------------------------------

def print_stats(account: PlayerAccount) -> None:
    s = account.stats
    hr(f"{account.nickname} 的战绩")
    if s.games_played == 0:
        print("  还没有对局记录，快去开一局吧！")
        return
    print(f"  总场次：{s.games_played}（其中扮演凶手 {s.games_as_murderer} 次）")
    print(f"  投凶正确率：{s.win_rate:.0%}（{s.votes_correct_murderer}/{s.games_played}）")
    print(f"  综合正确率：{s.accuracy:.0%}（凶手/手法/动机合计）")
    print(f"  总分：{s.total_score}  场均：{s.average_score:.1f}  单局最佳：{s.best_score}")


def login(store: PlayerStore) -> PlayerAccount | None:
    nickname = ask("请输入你的昵称（直接回车退出）：")
    if not nickname:
        return None
    try:
        account = store.get_by_nickname(nickname)
        print(f"欢迎回来，{nickname}！")
        print_stats(account)
        return account
    except PlayerNotFoundError:
        pass
    answer = ask(f"昵称「{nickname}」尚未注册，是否注册为新玩家？(y/n)：")
    if answer.lower().startswith("y"):
        account = store.register(nickname)
        print(f"注册成功！你的玩家编号：{account.player_id}")
        return account
    print(f"好的，以游客身份继续（游客战绩不保存）。")
    return PlayerAccount.create(nickname)


# ---------------------------------------------------------------------------
# 房间
# ---------------------------------------------------------------------------

def scan_scripts() -> list[tuple[Path, object]]:
    """扫描 stories/*/script.json，跳过无效剧本并提示。"""
    found: list[tuple[Path, object]] = []
    if not STORIES_DIR.is_dir():
        return found
    for path in sorted(STORIES_DIR.glob("*/script.json")):
        try:
            found.append((path, load_script(path)))
        except ScriptValidationError as e:
            print(f"  （跳过无效剧本 {path}：{e}）")
    return found


def print_room(room: Room, my_id: str) -> None:
    script = room.script
    hr(
        f"房间 {room.code} · 《{script.meta.title}》 · "
        f"{MODE_NAMES[room.assignment_mode]} · {STATUS_NAMES[room.status]}"
    )
    print(
        f"  座位 {len(room.seats)}/{script.meta.players_max}"
        f"（开局至少 {script.meta.players_min} 人）"
    )
    for i, seat in enumerate(room.seats, 1):
        host_mark = " ★房主" if seat.player_id == room.host_id else ""
        me_mark = "（我）" if seat.player_id == my_id else ""
        char = script.find_character(seat.character_id) if seat.character_id else None
        char_text = char.name if char else "未分配"
        ready_text = "已准备 ✓" if seat.ready else "未准备"
        print(f"  {i}. {seat.nickname}{host_mark}{me_mark}  角色：{char_text}  {ready_text}")


def ui_choose_character(manager: RoomManager, room: Room, account: PlayerAccount) -> None:
    if room.assignment_mode != "choice":
        raise RoomError(f"当前房间是「{MODE_NAMES[room.assignment_mode]}」模式，无需选角色")
    script = room.script
    taken = {
        s.character_id
        for s in room.seats
        if s.character_id and s.player_id != account.player_id
    }
    available = [c for c in script.characters if c.id not in taken]
    if not available:
        print("所有角色都已被选完。")
        return
    print("可选角色：")
    for i, c in enumerate(available, 1):
        print(f"  {i}. {c.name}（{c.age} 岁，{c.gender}）—— {c.public_intro}")
    idx = ask_number("选择角色编号（回车取消）：", 1, len(available))
    if idx is None:
        return
    manager.choose_character(room.code, account.player_id, available[idx - 1].id)
    print(f"你已选择角色【{available[idx - 1].name}】")


def ui_assign_character(manager: RoomManager, room: Room, account: PlayerAccount) -> None:
    if room.assignment_mode != "host":
        raise RoomError(f"当前房间是「{MODE_NAMES[room.assignment_mode]}」模式，无需指派")
    if room.host_id != account.player_id:
        raise RoomError("只有房主可以指派角色")
    script = room.script
    for i, s in enumerate(room.seats, 1):
        char = script.find_character(s.character_id) if s.character_id else None
        print(f"  {i}. {s.nickname}  当前角色：{char.name if char else '未指派'}")
    seat_idx = ask_number("为几号玩家指派（回车取消）：", 1, len(room.seats))
    if seat_idx is None:
        return
    target = room.seats[seat_idx - 1]
    taken = {
        s.character_id
        for s in room.seats
        if s.character_id and s.player_id != target.player_id
    }
    available = [c for c in script.characters if c.id not in taken]
    for i, c in enumerate(available, 1):
        print(f"  {i}. {c.name}（{c.age} 岁，{c.gender}）—— {c.public_intro}")
    char_idx = ask_number("指派角色编号（回车取消）：", 1, len(available))
    if char_idx is None:
        return
    manager.assign_character(
        room.code, account.player_id, target.player_id, available[char_idx - 1].id
    )
    print(f"已为 {target.nickname} 指派角色【{available[char_idx - 1].name}】")


def ui_kick(manager: RoomManager, room: Room, account: PlayerAccount) -> None:
    if room.host_id != account.player_id:
        raise RoomError("只有房主可以踢人")
    others = [s for s in room.seats if s.player_id != account.player_id]
    if not others:
        print("房间里还没有其他玩家。")
        return
    for i, s in enumerate(others, 1):
        print(f"  {i}. {s.nickname}")
    idx = ask_number("踢出几号玩家（回车取消）：", 1, len(others))
    if idx is None:
        return
    manager.kick(room.code, account.player_id, others[idx - 1].player_id)
    print(f"已将 {others[idx - 1].nickname} 移出房间。")


def play_and_settle(
    manager: RoomManager, store: PlayerStore, room: Room, engine
) -> None:
    hr("游戏开始")
    print("接下来玩家们轮流在本机操作；轮到某位玩家时请该玩家接管终端，其他玩家回避。")
    ask("全员准备好后按回车开始……")
    run_interactive(engine)  # 复用 engine/cli.py 的交互流程（自带回避提示）
    if engine.state.phase == Phase.END:
        print(manager.finish_game(room.code, store))
    else:
        print("游戏未完整结束，本局不计入战绩。")


def room_loop(
    manager: RoomManager, store: PlayerStore, account: PlayerAccount, room: Room
) -> None:
    while True:
        try:
            room = manager.get_room(room.code)
        except RoomError:
            print("房间已解散。")
            return
        if room.seat_of(account.player_id) is None:
            print("你已被移出房间。")
            return
        print_room(room, account.player_id)
        print(
            "操作： 1.准备/取消准备  2.选择角色  3.指派角色  "
            "4.开始游戏  5.踢出玩家  6.刷新座位表  7.离开房间"
        )
        cmd = ask("请选择操作：")
        try:
            if cmd == "1":
                seat = room.seat_of(account.player_id)
                manager.set_ready(room.code, account.player_id, not seat.ready)
                print("已准备。" if not seat.ready else "已取消准备。")
            elif cmd == "2":
                ui_choose_character(manager, room, account)
            elif cmd == "3":
                ui_assign_character(manager, room, account)
            elif cmd == "4":
                engine = manager.start_game(room.code, account.player_id)
                play_and_settle(manager, store, room, engine)
                return  # 一局结束，回主菜单
            elif cmd == "5":
                ui_kick(manager, room, account)
            elif cmd == "6":
                continue
            elif cmd == "7":
                manager.leave_room(room.code, account.player_id)
                print("你已离开房间。")
                return
            else:
                print("无效操作，请输入 1–7。")
        except (RoomError, PlayerError) as e:
            print(f"✗ {e}")


# ---------------------------------------------------------------------------
# 主流程
# ---------------------------------------------------------------------------

def flow_create_room(manager: RoomManager, account: PlayerAccount) -> Room | None:
    scripts = scan_scripts()
    if not scripts:
        print("没有找到任何剧本（stories/*/script.json）。")
        return None
    print("可选剧本：")
    for i, (path, script) in enumerate(scripts, 1):
        m = script.meta
        print(f"  {i}. 《{m.title}》  {m.players_min}–{m.players_max} 人 · "
              f"{m.difficulty} · {m.description}")
    idx = ask_number("选择剧本编号（回车取消）：", 1, len(scripts))
    if idx is None:
        return None
    print("角色分配模式： 1. 随机分配  2. 玩家自选  3. 房主指派")
    mode_idx = ask_number("选择模式（回车取消）：", 1, 3)
    if mode_idx is None:
        return None
    mode = {1: "random", 2: "choice", 3: "host"}[mode_idx]
    path, _ = scripts[idx - 1]
    room = manager.create_room(account, str(path), mode)
    print(f"房间已创建！房间码：{room.code}（把房间码告诉其他玩家即可加入）")
    return room


def main() -> int:
    store = PlayerStore(DEFAULT_STORE)
    manager = RoomManager()
    hr("jubensha 大厅")
    print("欢迎来到剧本杀大厅（本机热座模式，多人轮流操作）。")
    try:
        account = login(store)
        if account is None:
            print("再见！")
            return 0
        while True:
            hr("主菜单")
            print(f"当前玩家：{account.nickname}")
            print("  1. 创建房间")
            print("  2. 加入房间")
            print("  3. 查看我的战绩")
            print("  4. 切换用户")
            print("  5. 退出")
            cmd = ask("请选择：")
            try:
                if cmd == "1":
                    room = flow_create_room(manager, account)
                    if room is not None:
                        room_loop(manager, store, account, room)
                elif cmd == "2":
                    code = ask("请输入房间码（回车取消）：")
                    if code:
                        room = manager.join_room(code, account)
                        print(f"已加入房间 {room.code}！")
                        room_loop(manager, store, account, room)
                elif cmd == "3":
                    print_stats(account)
                elif cmd == "4":
                    new_account = login(store)
                    if new_account is not None:
                        account = new_account
                elif cmd == "5":
                    break
                else:
                    print("无效选项，请输入 1–5。")
            except (RoomError, PlayerError) as e:
                print(f"✗ {e}")
    except (_ExitRequested, KeyboardInterrupt):
        pass
    print("再见！")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

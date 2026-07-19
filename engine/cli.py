# -*- coding: utf-8 -*-
"""jubensha 命令行入口。

用法：
    # 自动演示模式（AI 占位玩家自动跑完一整局，seed 保证可复现）
    python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5 --demo --seed 42

    # 交互模式（人类玩家轮流在同一终端操作）
    python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5
"""
from __future__ import annotations

import argparse
import random
import sys

# Windows 控制台默认编码不是 UTF-8，开头先修正，避免中文乱码
try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except (AttributeError, ValueError, OSError):
    pass

from .engine import GameError, MurderMysteryEngine
from .loader import ScriptValidationError, load_script
from .models import PHASE_NAMES, Phase, Script

LINE = "=" * 64
THIN = "-" * 64

def naive_vote(script: Script) -> tuple[str, str, str]:
    """demo 模式下“被表象迷惑”的占位玩家会投出的错误结论。

    动态选取当前剧本中第一个非凶手角色（即红鲱鱼）作为嫌疑人，
    用于演示计分规则；对任何剧本都成立，不再硬编码角色 id。
    """
    for c in script.characters:
        if not c.is_murderer:
            return (c.id, "无确证，仅凭当晚行迹与表面动机推测", "与死者素有积怨，疑为临时起意")
    # 防御：理论上不会发生（剧本校验保证有非凶手角色）
    raise GameError("剧本中没有可作为红鲱鱼的非凶手角色")


def hr(title: str = "") -> None:
    if title:
        print(f"\n{LINE}\n  {title}\n{LINE}")
    else:
        print(LINE)


def print_script_header(script: Script) -> None:
    m = script.meta
    hr()
    print(f"  《{m.title}》  v{m.version}  作者：{m.author}")
    print(f"  {m.players_min}–{m.players_max} 人本 · 约 {m.duration_minutes} 分钟 · 难度：{m.difficulty}")
    print(f"  {m.description}")
    hr()


def print_intro(engine: MurderMysteryEngine) -> None:
    script = engine.script
    hr("背景故事")
    print(script.meta.background)
    hr("死者")
    print(f"{script.victim.name} —— {script.victim.description}")
    public = engine.public_timeline()
    if public:
        hr("公开时间线（所有人都知道的事实）")
        for e in public:
            print(f"  {e.time}  {e.event}")


def print_reveal(engine: MurderMysteryEngine) -> None:
    reveal = engine.get_reveal()
    script = engine.script
    truth = reveal.truth
    hr("复盘 · 计分")
    for p in engine.state.players:
        char = script.find_character(p.character_id)
        hits = reveal.vote_hits.get(p.name, (False, False, False))
        marks = "".join("✓" if h else "✗" for h in hits)
        score = reveal.scores.get(p.name, 0)
        if p.vote is None:
            print(f"  {p.name}（{char.name}）：未投票，0 分")
            continue
        suspect = script.find_character(p.vote.suspect)
        print(f"  {p.name}（{char.name}）：{score} 分  凶手{marks[0]} 手法{marks[1]} 动机{marks[2]}")
        print(f"      投票：嫌疑人={suspect.name}；手法={p.vote.method}；动机={p.vote.motive}")
    hr("真相")
    murderer = script.find_character(truth.murderer)
    print(f"  凶手：{murderer.name}")
    print(f"  作案手法：{truth.method}")
    print(f"  作案动机：{truth.motive}")
    hr("完整复盘")
    print(truth.full_story)
    hr("关键证据链")
    for i, clue in enumerate(reveal.key_evidence, 1):
        print(f"  {i}. 《{clue.name}》 —— {clue.content}")


# ---------------------------------------------------------------------------
# demo 模式：AI 占位玩家自动跑完一整局
# ---------------------------------------------------------------------------

def run_demo(engine: MurderMysteryEngine, seed: int | None) -> None:
    script = engine.script
    rng = random.Random(None if seed is None else seed + 1000)

    print_script_header(script)
    print("（demo 模式：所有玩家由 AI 占位玩家扮演，自动完成整局游戏）")

    print(f"\n▶ 进入：{engine.advance()}")  # LOBBY → INTRO
    print_intro(engine)

    print(f"\n▶ 进入：{engine.advance()}")  # INTRO → SELF_INTRO
    for p in engine.state.players:
        char = script.find_character(p.character_id)
        print(f"\n  我是{p.name}，扮演【{char.name}】（{char.age} 岁，{char.gender}）。")
        print(f"  {char.public_intro}")

    while True:
        desc = engine.advance()
        if engine.state.phase == Phase.SEARCH:
            hr(f"▶ 进入：{desc}")
            for p in engine.state.players:
                char = script.find_character(p.character_id)
                while p.searches_left > 0:
                    loc = rng.choice(script.locations)
                    result = engine.search(p.name, loc.id)
                    print(f"  [{char.name}] {result.message}（剩余行动点 {result.searches_left}）")
        elif engine.state.phase == Phase.DISCUSS:
            hr(f"▶ 进入：{desc}")
            for p in engine.state.players:
                char = script.find_character(p.character_id)
                clues = engine.clues_of(p.name)
                if not clues:
                    print(f"  [{char.name}]：我这轮毫无收获，先听听大家的。")
                    continue
                clue = rng.choice(clues)
                loc = script.find_location(clue.location)
                print(f"  [{char.name}]：我在【{loc.name}】发现了《{clue.name}》——{clue.content}")
        elif engine.state.phase == Phase.VOTE:
            hr(f"▶ 进入：{desc}")
            break

    for p in engine.state.players:
        char = script.find_character(p.character_id)
        key_count = sum(1 for c in engine.clues_of(p.name) if c.is_key_evidence)
        if key_count >= 2:
            # 找到至少 2 条关键证据的占位玩家，才能串起证据链推出真相
            vote = (script.truth.murderer, script.truth.method, script.truth.motive)
        else:
            vote = naive_vote(script)
        msg = engine.submit_vote(p.name, *vote)
        print(f"  [{char.name}] {msg}")

    hr(f"▶ 进入：{engine.advance()}")  # VOTE → REVEAL
    print_reveal(engine)

    engine.advance()  # REVEAL → END
    hr("游戏结束")
    print("感谢游玩《{}》！".format(script.meta.title))


# ---------------------------------------------------------------------------
# 交互模式
# ---------------------------------------------------------------------------

HELP_TEXT = """可用命令：
  search <地点>   搜查指定地点（消耗 1 行动点），地点可用名称或 id
  clues           查看你已发现的线索
  locations       查看所有可搜证地点
  me              查看你的角色信息（含私密剧本）
  timeline        查看公开时间线
  players         查看所有玩家与角色
  pass            结束你本轮的搜证行动
  help            显示本帮助"""


def _input(prompt: str) -> str:
    return input(prompt).strip()


def _interactive_self_intro(engine: MurderMysteryEngine) -> None:
    script = engine.script
    for p in engine.state.players:
        char = script.find_character(p.character_id)
        hr()
        print(f"请【{p.name}】独自查看终端（扮演 {char.name}），其他玩家请回避。")
        _input("准备好后按回车查看你的私密剧本……")
        hr(f"{p.name} 的私密剧本（切勿展示给他人）")
        print(f"你的角色：【{char.name}】（{char.age} 岁，{char.gender}）")
        print(f"\n公开介绍（可以念给大家听）：\n{char.public_intro}")
        print(f"\n私密剧本（只有你能看）：\n{char.private_script}")
        if char.secrets:
            print("\n你的秘密：")
            for s in char.secrets:
                print(f"  - {s}")
        if char.goals:
            print("\n你的目标：")
            for g in char.goals:
                print(f"  - {g}")
        _input("\n记住以上内容后按回车继续（请不要让旁人看到屏幕）……")


def _interactive_player_turn(engine: MurderMysteryEngine, player_name: str) -> None:
    script = engine.script
    p = engine.get_player(player_name)
    char = script.find_character(p.character_id)
    hr(f"轮到 {player_name}（{char.name}）搜证 · 本轮剩余行动点 {p.searches_left}")
    print("输入 help 查看可用命令。")
    while p.searches_left > 0:
        try:
            raw = _input(f"[{player_name} 行动点 {p.searches_left}] > ")
        except EOFError:
            print()
            return
        if not raw:
            continue
        cmd, _, arg = raw.partition(" ")
        cmd = cmd.strip().lower()
        arg = arg.strip()
        try:
            if cmd == "search":
                if not arg:
                    print("请指定地点，例如：search 书房")
                    continue
                result = engine.search(player_name, arg)
                print(result.message)
            elif cmd == "clues":
                clues = engine.clues_of(player_name)
                if not clues:
                    print("你还没有发现任何线索。")
                for c in clues:
                    loc = script.find_location(c.location)
                    print(f"  《{c.name}》（{loc.name}）{c.content}")
            elif cmd == "locations":
                for loc in script.locations:
                    print(f"  【{loc.name}】{loc.description}")
            elif cmd == "me":
                print(f"你是【{char.name}】（{char.age} 岁，{char.gender}）")
                print(f"公开介绍：{char.public_intro}")
                print(f"私密剧本：{char.private_script}")
            elif cmd == "timeline":
                for e in engine.public_timeline():
                    print(f"  {e.time}  {e.event}")
            elif cmd == "players":
                for q in engine.state.players:
                    qc = script.find_character(q.character_id)
                    print(f"  {q.name} 扮演【{qc.name}】")
            elif cmd == "pass":
                print(f"{player_name} 结束了本轮搜证。")
                return
            elif cmd == "help":
                print(HELP_TEXT)
            else:
                print(f"未知命令: {cmd}（输入 help 查看帮助）")
        except GameError as e:
            print(f"✗ {e}")
    print(f"{player_name} 本轮行动点已用完。")


def _interactive_vote(engine: MurderMysteryEngine) -> None:
    for p in engine.state.players:
        char = engine.script.find_character(p.character_id)
        hr(f"请 {p.name}（{char.name}）投票（其他玩家请回避）")
        while True:
            try:
                suspect = _input("  你认为的凶手（姓名）：")
                method = _input("  作案手法：")
                motive = _input("  作案动机：")
                print(engine.submit_vote(p.name, suspect, method, motive))
                break
            except GameError as e:
                print(f"✗ {e}，请重新投票")
            except EOFError:
                print()
                return


def run_interactive(engine: MurderMysteryEngine) -> None:
    print_script_header(engine.script)
    print("（交互模式：玩家轮流在同一终端操作，查看私密信息时请他人回避）")
    try:
        print(f"\n▶ 进入：{engine.advance()}")  # → INTRO
        print_intro(engine)
        print(f"\n▶ 进入：{engine.advance()}")  # → SELF_INTRO
        _interactive_self_intro(engine)

        while True:
            desc = engine.advance()
            hr(f"▶ 进入：{desc}")
            if engine.state.phase == Phase.SEARCH:
                for p in engine.state.players:
                    _interactive_player_turn(engine, p.name)
            elif engine.state.phase == Phase.DISCUSS:
                print("请大家自由讨论已发现的线索。")
                _input("讨论结束后按回车继续……")
            elif engine.state.phase == Phase.VOTE:
                break

        _interactive_vote(engine)
        hr(f"▶ 进入：{engine.advance()}")  # → REVEAL
        print_reveal(engine)
        engine.advance()  # → END
        hr("游戏结束")
    except (KeyboardInterrupt, EOFError):
        print("\n游戏被中止。")


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m engine.cli",
        description="jubensha —— 基于 Hermes Agent 的开源 AI 剧本杀引擎",
    )
    parser.add_argument("script", help="剧本 script.json 的路径")
    parser.add_argument("--players", type=int, default=None,
                        help="玩家人数（默认为剧本角色数）")
    parser.add_argument("--names", default=None,
                        help="逗号分隔的玩家名，例如 --names 小明,小红,小刚")
    parser.add_argument("--demo", action="store_true",
                        help="自动演示模式：AI 占位玩家自动跑完一整局")
    parser.add_argument("--seed", type=int, default=None,
                        help="随机种子，让搜证结果可复现")
    args = parser.parse_args(argv)

    try:
        script = load_script(args.script)
    except ScriptValidationError as e:
        print(f"剧本加载失败：\n{e}", file=sys.stderr)
        return 2

    if args.names:
        names = [n.strip() for n in args.names.split(",") if n.strip()]
    else:
        count = args.players if args.players is not None else len(script.characters)
        names = [f"玩家{i + 1}" for i in range(count)]
        if not args.demo:
            print(f"本剧本需要 {len(names)} 名玩家。")
            for i in range(len(names)):
                try:
                    entered = _input(f"请输入第 {i + 1} 位玩家的名字（回车默认 {names[i]}）：")
                except EOFError:
                    entered = ""
                if entered:
                    names[i] = entered

    try:
        engine = MurderMysteryEngine.create_game(script, names, seed=args.seed)
    except GameError as e:
        print(f"开局失败：{e}", file=sys.stderr)
        return 2

    if args.demo:
        run_demo(engine, seed=args.seed)
    else:
        run_interactive(engine)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

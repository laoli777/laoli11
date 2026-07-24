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
        alive_mark = "" if p.alive else "（已出局）"
        if p.vote is None:
            print(f"  {p.name}（{char.name}）{alive_mark}：未投票，0 分")
            continue
        suspect = script.find_character(p.vote.suspect)
        print(f"  {p.name}（{char.name}）{alive_mark}：{score} 分  凶手{marks[0]} 手法{marks[1]} 动机{marks[2]}")
        if p.vote.method or p.vote.motive:
            print(f"      投票：嫌疑人={suspect.name}；手法={p.vote.method}；动机={p.vote.motive}")
        else:
            print(f"      投票：放逐 {suspect.name}")
    if reveal.night_winners:
        hr("阵营胜负")
        print(f"  获胜方：{'、'.join(reveal.night_winners)}")
        if reveal.night_win_reason:
            print(f"  {reveal.night_win_reason}")
        hr("阵营分布（此刻起不再保密）")
        for p in engine.state.players:
            char = script.find_character(p.character_id)
            faction = reveal.night_factions.get(char.id)
            if faction:
                alive_mark = "存活" if p.alive else "出局"
                extras = []
                if char.night_role:
                    extras.append(f"夜晚身份 {char.night_role}")
                if char.vote_weight != 1:
                    extras.append(f"票权 {char.vote_weight}")
                if char.on_death:
                    extras.append("淘汰技能「带走」")
                suffix = f"（{'，'.join(extras)}）" if extras else ""
                print(f"  {p.name}（{char.name}）—— 【{faction}】{suffix}，{alive_mark}")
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

def demo_shots(engine: MurderMysteryEngine, rng: random.Random) -> None:
    """demo：被淘汰的玩家随机发动「带走」技能。"""
    while engine.pending_shooter():
        shooter = engine.pending_shooter()
        targets = [q.name for q in engine.alive_players()]
        if not targets:
            break
        msg = engine.submit_death_shot(shooter, rng.choice(targets))
        print(f"  {msg}")


def demo_night(engine: MurderMysteryEngine, rng: random.Random) -> None:
    """demo：夜晚各场景用 rng 做合法随机行动，保证整局能跑完。"""
    for line in engine.night_event_report():
        print(f"  {line}")
    while True:
        info = engine.current_night_scene()
        if info is None:
            break
        scene = info.scene
        actor = rng.choice(info.actors)
        if scene.action == "protect":
            targets = engine.valid_targets(actor, scene.id)
            if targets and rng.random() < 0.85:
                msg = engine.submit_night_action(actor, scene.id, target=rng.choice(targets))
            else:
                msg = engine.skip_night_scene(scene.id)
        elif scene.action == "inspect":
            targets = engine.valid_targets(actor, scene.id)
            msg = engine.submit_night_action(actor, scene.id, target=rng.choice(targets))
        elif scene.action == "potion":
            ns = engine.state.night
            targets = engine.valid_targets(actor, scene.id)
            use_antidote = ns.potions_left.get("antidote", 0) > 0 and rng.random() < 0.5
            use_poison = (ns.potions_left.get("poison", 0) > 0
                          and bool(targets) and rng.random() < 0.3)
            if use_antidote and use_poison:
                choice, target = "both", rng.choice(targets)
            elif use_antidote:
                choice, target = "antidote", None
            elif use_poison:
                choice, target = "poison", rng.choice(targets)
            else:
                choice, target = "none", None
            msg = engine.submit_night_action(actor, scene.id, target=target, choice=choice)
        else:  # kill
            targets = engine.valid_targets(actor, scene.id)
            if targets:
                msg = engine.submit_night_action(actor, scene.id, target=rng.choice(targets))
            else:
                msg = engine.skip_night_scene(scene.id)
        print(f"  [{scene.name}] {actor} 已行动（私密 → {actor}：{msg}）")
    for line in engine.night_report():
        print(f"  {line}")
    demo_shots(engine, rng)


def demo_vote_faction(engine: MurderMysteryEngine, rng: random.Random) -> None:
    """demo：阵营模式的放逐投票（狼投好人，好人凭线索投票）。"""
    script = engine.script
    truth = script.truth
    for p in engine.alive_players():
        char = script.find_character(p.character_id)
        others = [q for q in engine.alive_players() if q.name != p.name]
        faction = script.night.factions.get(char.faction) if char.faction else None
        if faction is not None and faction.win == "massacre":
            # 暗黑势力知道自己的队友，票投给非本阵营玩家
            pool = [q for q in others
                    if script.find_character(q.character_id).faction != char.faction]
            vote = (rng.choice(pool or others).character_id, "", "")
        else:
            key_count = sum(1 for c in engine.clues_of(p.name) if c.is_key_evidence)
            murderer = engine.player_of_character(truth.murderer)
            if key_count >= 2 and murderer is not None and murderer.alive:
                # 找到至少 2 条关键证据的占位玩家，才能串起证据链推出真相
                vote = (truth.murderer, truth.method, truth.motive)
            else:
                vote = (rng.choice(others).character_id, "", "")
        msg = engine.submit_vote(p.name, *vote)
        print(f"  [{char.name}] {msg}")
    hr("放逐投票结算")
    print(f"  {engine.resolve_exile()}")
    demo_shots(engine, rng)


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

    game_over_early = False
    while True:
        desc = engine.advance()
        if engine.state.phase == Phase.SEARCH:
            hr(f"▶ 进入：{desc}")
            for p in engine.state.players:
                if not p.alive:
                    continue
                char = script.find_character(p.character_id)
                while p.searches_left > 0:
                    loc = rng.choice(script.locations)
                    result = engine.search(p.name, loc.id)
                    print(f"  [{char.name}] {result.message}（剩余行动点 {result.searches_left}）")
        elif engine.state.phase == Phase.DISCUSS:
            hr(f"▶ 进入：{desc}")
            for p in engine.state.players:
                if not p.alive:
                    continue
                char = script.find_character(p.character_id)
                clues = engine.clues_of(p.name)
                if not clues:
                    print(f"  [{char.name}]：我这轮毫无收获，先听听大家的。")
                    continue
                clue = rng.choice(clues)
                loc = script.find_location(clue.location)
                print(f"  [{char.name}]：我在【{loc.name}】发现了《{clue.name}》——{clue.content}")
        elif engine.state.phase == Phase.NIGHT:
            hr(f"▶ 进入：{desc}")
            demo_night(engine, rng)
        elif engine.state.phase == Phase.VOTE:
            hr(f"▶ 进入：{desc}")
            break
        elif engine.state.phase == Phase.REVEAL:
            # 夜晚/放逐已分出阵营胜负，提前进入复盘
            game_over_early = True
            break

    if not game_over_early:
        if engine.faction_mode:
            demo_vote_faction(engine, rng)
        else:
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
                    mark = "" if q.alive else "（已出局）"
                    print(f"  {q.name} 扮演【{qc.name}】{mark}")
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


def _interactive_shots(engine: MurderMysteryEngine) -> None:
    """被淘汰的玩家依次发动「带走」技能。"""
    while engine.pending_shooter():
        shooter = engine.pending_shooter()
        hr("淘汰技能「带走」")
        alive = "、".join(q.name for q in engine.alive_players())
        print(f"请 {shooter} 独自查看终端。仍在场的玩家：{alive}")
        while True:
            try:
                target = _input(f"{shooter}，你要带走谁（输入玩家名）：")
                print(engine.submit_death_shot(shooter, target))
                break
            except GameError as e:
                print(f"✗ {e}")
            except EOFError:
                print()
                return


def _interactive_night(engine: MurderMysteryEngine) -> None:
    for line in engine.night_event_report():
        print(f"  {line}")
    while True:
        info = engine.current_night_scene()
        if info is None:
            break
        scene = info.scene
        hr(f"夜晚 · {scene.name}")
        print(f"请以下玩家中的一人独自查看终端并行动：{'、'.join(info.actors)}")
        print("（其他人请回避；行动结果只有行动者本人能看到）")
        while True:
            try:
                actor = _input("行动者姓名（直接回车放弃本场景）：")
            except EOFError:
                print()
                return
            if not actor:
                print(engine.skip_night_scene(scene.id))
                break
            try:
                targets = engine.valid_targets(actor, scene.id)
            except GameError as e:
                print(f"✗ {e}")
                continue
            try:
                if scene.action in ("protect", "inspect", "kill"):
                    print(f"可选目标：{'、'.join(targets)}")
                    target = _input(f"{info.prompt}（输入玩家名）：")
                    msg = engine.submit_night_action(actor, scene.id, target=target)
                else:  # potion
                    ns = engine.state.night
                    print(f"剩余药剂：解药 {ns.potions_left.get('antidote', 0)}，"
                          f"毒药 {ns.potions_left.get('poison', 0)}")
                    choice = _input(
                        "请选择（antidote=解药 / poison=毒药 / both=都用 / none=不用）："
                    ) or "none"
                    target = None
                    if choice in ("poison", "both"):
                        print(f"可选目标：{'、'.join(targets)}")
                        target = _input("毒药目标（输入玩家名）：")
                    msg = engine.submit_night_action(
                        actor, scene.id, target=target or None, choice=choice)
                print(f"（以下内容仅 {actor} 本人可见）{msg}")
                _input("记住后按回车继续……")
                break
            except GameError as e:
                print(f"✗ {e}")
    for line in engine.night_report():
        print(f"  {line}")
    _interactive_shots(engine)


def _interactive_vote(engine: MurderMysteryEngine) -> None:
    faction = engine.faction_mode
    voters = engine.alive_players() if faction else engine.state.players
    for p in voters:
        char = engine.script.find_character(p.character_id)
        hr(f"请 {p.name}（{char.name}）投票（其他玩家请回避）")
        while True:
            try:
                if faction:
                    suspect = _input("  你要放逐谁（姓名）：")
                    method = _input("  （可选）你认为的作案手法，回车跳过：")
                    motive = _input("  （可选）你认为的作案动机，回车跳过：")
                else:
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
    if faction:
        hr("放逐投票结算")
        print(engine.resolve_exile())
        _interactive_shots(engine)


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
                    if p.alive:
                        _interactive_player_turn(engine, p.name)
            elif engine.state.phase == Phase.DISCUSS:
                print("请大家自由讨论已发现的线索。")
                _input("讨论结束后按回车继续……")
            elif engine.state.phase == Phase.NIGHT:
                _interactive_night(engine)
            elif engine.state.phase == Phase.VOTE:
                break
            elif engine.state.phase == Phase.REVEAL:
                break  # 夜晚已分出阵营胜负，直接复盘

        if engine.state.phase == Phase.VOTE:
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

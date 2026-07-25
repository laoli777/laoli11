# -*- coding: utf-8 -*-
"""夜晚机制单元测试（标准库 unittest）。

覆盖：loader 对 night 字段的校验、protect/inspect/potion/kill 四种场景行动、
药水次数、不连续守同人、on_death「带走」技能、警长票权、放逐平票、
两种胜利条件、夜晚事件各 effect 类型、星穹学院 demo 夜局、旧剧本回归。
"""
from __future__ import annotations

import copy
import io
import unittest
from contextlib import redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

import sys
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine import (  # noqa: E402
    GameError,
    MurderMysteryEngine,
    Phase,
    ScriptValidationError,
    load_script,
    validate_script,
)
from engine.cli import run_demo  # noqa: E402

# 玩家顺序即角色顺序：守卫/预言家/女巫/猎人/警长/狼王/狼人/平民/中立
NAMES9 = [f"玩家{i}" for i in range(1, 10)]
NAMES8 = NAMES9[:8]  # 8 人局：中立角色「阿丑」成为 NPC


def night_script_dict(events: list | None = None,
                      search_rounds: int = 3) -> dict:
    """用于单元测试的 9 人狼人杀式剧本（6 好 2 狼 1 中立）。"""
    if events is None:
        events = [
            {"id": "quiet", "name": "平静的夜晚", "weight": 1,
             "description": "什么都没发生。", "effect": {"type": "nothing"}},
        ]

    def char(cid, name, **kw):
        c = {
            "id": cid, "name": name, "age": 30, "gender": "男",
            "public_intro": f"{name}的公开介绍", "private_script": f"{name}的私密剧本",
            "secrets": [], "goals": [], "is_murderer": False,
        }
        c.update(kw)
        return c

    return {
        "meta": {
            "id": "night-test", "title": "夜晚测试剧本", "author": "tester",
            "version": "1.0.0", "players": {"min": 8, "max": 9},
            "duration_minutes": 30, "difficulty": "简单", "tags": ["测试"],
            "description": "夜晚机制单元测试", "background": "测试背景",
        },
        "victim": {"name": "死者", "description": "开局前已死的NPC"},
        "characters": [
            char("guard", "阿卫", faction="good", night_role="guard"),
            char("seer", "阿预", faction="good", night_role="seer"),
            char("witch", "阿巫", faction="good", night_role="witch"),
            char("hunter", "阿猎", faction="good", on_death="shoot"),
            char("sheriff", "阿警", faction="good", vote_weight=1.5),
            char("wolfking", "阿狼", faction="dark", on_death="shoot",
                 is_murderer=True),
            char("wolf2", "阿狈", faction="dark"),
            char("villager", "阿民", faction="good"),
            char("joker", "阿丑", faction="neutral"),
        ],
        "locations": [
            {"id": "square", "name": "广场", "description": "中央广场"},
        ],
        "clues": [
            {"id": "clue-1", "location": "square", "name": "线索一",
             "content": "普通线索", "round_available": 1,
             "is_key_evidence": True, "related_characters": []},
            {"id": "clue-2", "location": "square", "name": "线索二",
             "content": "另一条线索", "round_available": 1,
             "is_key_evidence": False, "related_characters": []},
        ],
        "timeline": [
            {"time": "20:00", "event": "公开事件", "public": True,
             "characters_involved": []},
        ],
        "rules": {
            "search_rounds": search_rounds,
            "searches_per_round": 2,
            "discussion_after_search": True,
            "vote_requires_method_and_motive": True,
        },
        "truth": {
            "murderer": "wolfking", "method": "刀杀", "motive": "屠边",
            "full_story": "完整复盘", "key_evidence_chain": ["clue-1"],
        },
        "night": {
            "factions": {
                "good": {"name": "好人阵营", "win": "eliminate:dark"},
                "dark": {"name": "暗黑势力", "win": "massacre"},
                "neutral": {"name": "中立", "win": "survive"},
            },
            "scenes": [
                {"id": "guard", "name": "守卫守护", "actor_role": "guard",
                 "action": "protect",
                 "params": {"no_consecutive_same_target": True}},
                {"id": "seer", "name": "预言家查验", "actor_role": "seer",
                 "action": "inspect"},
                {"id": "witch", "name": "女巫用药", "actor_role": "witch",
                 "action": "potion", "params": {"antidote": 1, "poison": 1}},
                {"id": "wolves", "name": "狼人行动", "actor_faction": "dark",
                 "action": "kill"},
            ],
            "events": events,
        },
    }


def make_engine(names=NAMES9, seed=7, **kw) -> MurderMysteryEngine:
    script = validate_script(night_script_dict(**kw))
    return MurderMysteryEngine.create_game(script, names, seed=seed)


def enter_night(engine: MurderMysteryEngine) -> None:
    """从 LOBBY 推进到第 1 夜。"""
    engine.advance()  # INTRO
    engine.advance()  # SELF_INTRO
    engine.advance()  # SEARCH 1
    engine.advance()  # DISCUSS
    engine.advance()  # NIGHT 1
    assert engine.state.phase == Phase.NIGHT


def next_night(engine: MurderMysteryEngine) -> None:
    """结算当前夜晚后推进到下一夜。"""
    engine.advance()  # NIGHT → SEARCH
    engine.advance()  # SEARCH → DISCUSS
    engine.advance()  # DISCUSS → NIGHT
    assert engine.state.phase == Phase.NIGHT


def play_night(engine: MurderMysteryEngine, actions: dict) -> None:
    """按场景顺序执行夜晚行动；actions[scene_id] 为 None 表示放弃。"""
    while True:
        info = engine.current_night_scene()
        if info is None:
            break
        act = actions.get(info.scene.id)
        if act is None:
            engine.skip_night_scene(info.scene.id)
        else:
            engine.submit_night_action(
                info.actors[0], info.scene.id,
                target=act.get("target"), choice=act.get("choice"))


class TestNightLoaderValidation(unittest.TestCase):
    """loader 对 night 字段的中文校验。"""

    def test_valid_night_script_passes(self):
        script = validate_script(night_script_dict())
        self.assertEqual(len(script.night.factions), 3)
        self.assertEqual(len(script.night.scenes), 4)
        self.assertEqual(script.characters[4].vote_weight, 1.5)

    def test_no_night_block_is_none(self):
        data = night_script_dict()
        del data["night"]
        for c in data["characters"]:
            for key in ("faction", "night_role", "on_death"):
                c.pop(key, None)
        script = validate_script(data)
        self.assertIsNone(script.night)

    def _expect(self, data: dict, *fragments: str):
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        for f in fragments:
            self.assertIn(f, str(cm.exception))

    def test_unknown_faction_reference(self):
        data = night_script_dict()
        data["characters"][0]["faction"] = "ghost"
        self._expect(data, "ghost", "night.factions 中不存在")

    def test_faction_without_night_block(self):
        data = night_script_dict()
        del data["night"]
        data["characters"][0]["faction"] = "good"
        self._expect(data, "未配置 night")

    def test_unknown_night_role(self):
        data = night_script_dict()
        data["characters"][0]["night_role"] = "wizard"
        self._expect(data, "wizard", "没有对应的夜晚场景")

    def test_illegal_action(self):
        data = night_script_dict()
        data["night"]["scenes"][0]["action"] = "fly"
        self._expect(data, "fly", "不支持")

    def test_illegal_win(self):
        data = night_script_dict()
        data["night"]["factions"]["good"]["win"] = "conquer"
        self._expect(data, "conquer", "不合法")

    def test_eliminate_unknown_faction(self):
        data = night_script_dict()
        data["night"]["factions"]["good"]["win"] = "eliminate:ghost"
        self._expect(data, "ghost", "不存在的阵营")

    def test_scene_actor_conflict(self):
        data = night_script_dict()
        data["night"]["scenes"][0]["actor_faction"] = "good"
        self._expect(data, "二选一")

    def test_block_scene_unknown(self):
        data = night_script_dict(events=[
            {"id": "e", "name": "事件", "weight": 1,
             "effect": {"type": "block_scene", "scene": "nosuch"}},
        ])
        self._expect(data, "nosuch", "night.scenes 中不存在")

    def test_potion_negative_params(self):
        data = night_script_dict()
        data["night"]["scenes"][2]["params"]["poison"] = -1
        self._expect(data, "poison", "不小于 0")

    def test_actor_role_without_character(self):
        data = night_script_dict()
        for c in data["characters"]:
            if c.get("night_role") == "guard":
                del c["night_role"]
        self._expect(data, "guard", "没有任何角色声明")

    def test_faction_without_characters(self):
        data = night_script_dict()
        for c in data["characters"]:
            if c.get("faction") == "neutral":
                del c["faction"]
        self._expect(data, "neutral", "没有任何角色")

    def test_illegal_on_death(self):
        data = night_script_dict()
        data["characters"][3]["on_death"] = "explode"
        self._expect(data, "explode", "不支持")

    def test_night_must_be_dict(self):
        data = night_script_dict()
        data["night"] = ["not", "a", "dict"]
        self._expect(data, "night 必须是对象")

    def test_illegal_effect_type(self):
        data = night_script_dict(events=[
            {"id": "e", "name": "事件", "weight": 1,
             "effect": {"type": "meteor"}},
        ])
        self._expect(data, "meteor", "不支持")


class TestNightPhaseFlow(unittest.TestCase):
    """夜晚阶段嵌入阶段机。"""

    def test_night_phase_inserted(self):
        engine = make_engine()
        engine.advance()  # INTRO
        engine.advance()  # SELF_INTRO
        seq = []
        for _ in range(20):
            engine.advance()
            seq.append(engine.state.phase)
            if engine.state.phase == Phase.VOTE:
                break
        self.assertEqual(seq[:3], [Phase.SEARCH, Phase.DISCUSS, Phase.NIGHT])
        # 最后一轮讨论后直接投票，不进夜晚
        self.assertEqual(seq[-2], Phase.DISCUSS)
        self.assertEqual(seq[-1], Phase.VOTE)
        self.assertNotIn(Phase.NIGHT, seq[-2:])

    def test_old_script_without_night_unchanged(self):
        data = night_script_dict()
        del data["night"]
        for c in data["characters"]:
            for key in ("faction", "night_role", "on_death"):
                c.pop(key, None)
        script = validate_script(data)
        engine = MurderMysteryEngine.create_game(script, NAMES8, seed=7)
        engine.advance()
        engine.advance()
        seq = []
        while engine.state.phase != Phase.VOTE:
            engine.advance()
            seq.append(engine.state.phase)
        self.assertNotIn(Phase.NIGHT, seq)


class TestNightScenes(unittest.TestCase):
    """四种场景行动的结算。"""

    def test_protect_blocks_kill(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": {"target": "villager"},
            "seer": None,
            "witch": None,
            "wolves": {"target": "villager"},
        })
        self.assertTrue(engine.get_player("玩家8").alive)
        self.assertIn("平安夜", "".join(engine.night_report()))

    def test_inspect_reveals_faction(self):
        engine = make_engine()
        enter_night(engine)
        info = engine.current_night_scene()
        self.assertEqual(info.scene.id, "guard")
        engine.skip_night_scene("guard")
        msg = engine.submit_night_action("玩家2", "seer", target="wolfking")
        self.assertIn("暗黑势力", msg)
        self.assertIn("仅你可见", msg)

    def test_wrong_actor_rejected(self):
        engine = make_engine()
        enter_night(engine)
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家8", "guard", target="villager")
        self.assertIn("不是「守卫守护」的行动者", str(cm.exception))

    def test_kill_out_of_order_rejected(self):
        engine = make_engine()
        enter_night(engine)
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家6", "wolves", target="villager")
        self.assertIn("当前进行的是", str(cm.exception))

    def test_kill_causes_death(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "villager"},
        })
        p = engine.get_player("玩家8")
        self.assertFalse(p.alive)
        self.assertIn("阿民", "".join(engine.night_report()))

    def test_wolves_cannot_kill_own_faction(self):
        engine = make_engine()
        enter_night(engine)
        engine.skip_night_scene("guard")
        engine.skip_night_scene("seer")
        engine.skip_night_scene("witch")
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家6", "wolves", target="wolf2")
        self.assertIn("同阵营", str(cm.exception))

    def test_dead_player_cannot_search_or_vote(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "villager"},
        })
        engine.advance()  # → SEARCH 2
        with self.assertRaises(GameError) as cm:
            engine.search("玩家8", "广场")
        self.assertIn("已经出局", str(cm.exception))

    def test_no_consecutive_same_protect(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": {"target": "villager"},
            "seer": None, "witch": None, "wolves": None,
        })
        next_night(engine)
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家1", "guard", target="villager")
        self.assertIn("连续两晚", str(cm.exception))
        # 换一个人守即可
        msg = engine.submit_night_action("玩家1", "guard", target="seer")
        self.assertIn("阿预", msg)


class TestWitchPotions(unittest.TestCase):
    """女巫解药与毒药。"""

    def test_antidote_saves_kill(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None,
            "witch": {"choice": "antidote"},
            "wolves": {"target": "villager"},
        })
        self.assertTrue(engine.get_player("玩家8").alive)
        self.assertIn("平安夜", "".join(engine.night_report()))

    def test_poison_kills(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None,
            "witch": {"choice": "poison", "target": "wolf2"},
            "wolves": None,
        })
        self.assertFalse(engine.get_player("玩家7").alive)
        self.assertIn("阿狈", "".join(engine.night_report()))

    def test_potions_exhausted(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None,
            "witch": {"choice": "both", "target": "villager"},
            "wolves": None,
        })
        next_night(engine)
        engine.skip_night_scene("guard")
        engine.skip_night_scene("seer")
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家3", "witch", choice="antidote")
        self.assertIn("解药已经用完", str(cm.exception))
        with self.assertRaises(GameError) as cm:
            engine.submit_night_action("玩家3", "witch",
                                       choice="poison", target="wolf2")
        self.assertIn("毒药已经用完", str(cm.exception))


class TestDeathShot(unittest.TestCase):
    """on_death=shoot 的「带走」技能。"""

    def test_hunter_shoots_back(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "hunter"},
        })
        self.assertEqual(engine.pending_shooter(), "玩家4")
        msg = engine.submit_death_shot("玩家4", "wolf2")
        self.assertIn("阿狈", msg)
        self.assertFalse(engine.get_player("玩家7").alive)
        self.assertIsNone(engine.pending_shooter())

    def test_shoot_chains_to_wolfking(self):
        """猎人带走狼王，狼王临死还能再带走一人。"""
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "hunter"},
        })
        engine.submit_death_shot("玩家4", "wolfking")
        self.assertEqual(engine.pending_shooter(), "玩家6")
        engine.submit_death_shot("玩家6", "villager")
        self.assertFalse(engine.get_player("玩家8").alive)
        self.assertIsNone(engine.pending_shooter())

    def test_advance_blocked_until_shot_resolved(self):
        engine = make_engine()
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "hunter"},
        })
        with self.assertRaises(GameError) as cm:
            engine.advance()
        self.assertIn("带走", str(cm.exception))


class TestExileVote(unittest.TestCase):
    """放逐投票：票权、平票、豁免手法动机。"""

    def _enter_vote(self, engine: MurderMysteryEngine) -> None:
        """跳过全部夜晚行动，推进到投票阶段。"""
        enter_night(engine)
        while engine.state.phase != Phase.VOTE:
            if engine.state.phase == Phase.NIGHT:
                play_night(engine, {})  # 全部放弃
            engine.advance()

    def test_method_motive_exempted(self):
        engine = make_engine()
        self._enter_vote(engine)
        msg = engine.submit_vote("玩家1", "wolfking", "", "")
        self.assertIn("已完成投票", msg)

    def test_sheriff_weighted_exile(self):
        engine = make_engine()
        self._enter_vote(engine)
        # 警长(1.5)+守卫(1) 投阿狈 = 2.5 票；三狼+女巫投阿民 = 3 票
        engine.submit_vote("玩家5", "wolf2", "", "")
        engine.submit_vote("玩家1", "wolf2", "", "")
        for name in ("玩家3", "玩家6", "玩家7"):
            engine.submit_vote(name, "villager", "", "")
        msg = engine.resolve_exile()
        self.assertIn("阿民", msg)
        self.assertIn("3", msg)
        self.assertFalse(engine.get_player("玩家8").alive)

    def test_tie_no_exile(self):
        engine = make_engine()
        self._enter_vote(engine)
        engine.submit_vote("玩家1", "wolfking", "", "")
        engine.submit_vote("玩家2", "wolfking", "", "")
        engine.submit_vote("玩家6", "villager", "", "")
        engine.submit_vote("玩家7", "villager", "", "")
        msg = engine.resolve_exile()
        self.assertIn("平票", msg)
        self.assertIn("无人出局", msg)
        self.assertTrue(engine.get_player("玩家6").alive)
        self.assertTrue(engine.get_player("玩家8").alive)

    def test_cannot_vote_dead_or_npc(self):
        engine = make_engine(names=NAMES8)  # 阿丑是 NPC
        enter_night(engine)
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "villager"},
        })
        while engine.state.phase != Phase.VOTE:
            if engine.state.phase == Phase.NIGHT:
                play_night(engine, {})
            engine.advance()
        with self.assertRaises(GameError) as cm:
            engine.submit_vote("玩家1", "villager", "", "")
        self.assertIn("仍在场", str(cm.exception))
        with self.assertRaises(GameError) as cm:
            engine.submit_vote("玩家1", "joker", "", "")
        self.assertIn("仍在场", str(cm.exception))
        with self.assertRaises(GameError) as cm:
            engine.submit_vote("玩家8", "wolfking", "", "")
        self.assertIn("已经出局", str(cm.exception))


class TestFactionVictory(unittest.TestCase):
    """两种胜利条件与终局判定。"""

    def test_eliminate_dark_wins(self):
        """狼王被放逐后带走队友 → 暗黑势力全灭，好人胜。"""
        engine = make_engine(names=NAMES8)  # 中立为 NPC，不参与胜负
        enter_night(engine)
        while engine.state.phase != Phase.VOTE:
            if engine.state.phase == Phase.NIGHT:
                play_night(engine, {})
            engine.advance()
        for name in NAMES8:
            engine.submit_vote(name, "wolfking", "", "")
        engine.resolve_exile()
        # 狼王的「带走」技能带走了自己的队友
        engine.submit_death_shot("玩家6", "wolf2")
        engine.advance()  # VOTE → REVEAL
        reveal = engine.get_reveal()
        self.assertIn("好人阵营", reveal.night_winners)
        self.assertNotIn("中立", reveal.night_winners)  # 阿丑是 NPC，不算存活
        self.assertIn("全员消灭", reveal.night_win_reason)
        # 游戏结束：狼王出局也挡不住复盘
        self.assertEqual(engine.state.phase, Phase.REVEAL)

    def test_massacre_wins(self):
        """夜晚连刀带毒把好人压到与狼同数 → 屠边。"""
        engine = make_engine(search_rounds=4)  # 3 个夜晚
        enter_night(engine)
        # 第 1 夜：刀平民
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "villager"},
        })
        next_night(engine)
        # 第 2 夜：女巫（受控测试）毒守卫，狼刀预言家
        play_night(engine, {
            "guard": None, "seer": None,
            "witch": {"choice": "poison", "target": "guard"},
            "wolves": {"target": "seer"},
        })
        next_night(engine)
        # 第 3 夜：狼刀女巫 → 好人剩 2 = 狼 2，屠边
        play_night(engine, {
            "guard": None, "seer": None, "witch": None,
            "wolves": {"target": "witch"},
        })
        desc = engine.advance()  # NIGHT → 直接 REVEAL
        self.assertEqual(engine.state.phase, Phase.REVEAL)
        reveal = engine.get_reveal()
        self.assertIn("暗黑势力", reveal.night_winners)
        self.assertIn("屠边", reveal.night_win_reason)
        # 中立阿丑存活，并列获胜
        self.assertIn("中立", reveal.night_winners)

    def test_holdout_victory_at_deadline(self):
        """期限已到双方都没达成条件 → 防守方（eliminate）获胜。"""
        engine = make_engine(names=NAMES8)
        enter_night(engine)
        while engine.state.phase != Phase.VOTE:
            if engine.state.phase == Phase.NIGHT:
                play_night(engine, {})
            engine.advance()
        for name in NAMES8:
            engine.submit_vote(name, "villager", "", "")
        engine.resolve_exile()  # 平民被放逐：好 5 狼 2，仍无胜负
        engine.advance()
        reveal = engine.get_reveal()
        self.assertIn("好人阵营", reveal.night_winners)
        self.assertIn("守到了最后", reveal.night_win_reason)


class TestNightEvents(unittest.TestCase):
    """夜晚事件的各种 effect。"""

    def _engine_with_event(self, effect: dict) -> MurderMysteryEngine:
        return make_engine(events=[
            {"id": "ev", "name": "测试事件", "weight": 1,
             "description": "事件描述", "effect": effect},
        ])

    def test_extra_search_all(self):
        engine = self._engine_with_event(
            {"type": "extra_search", "count": 1, "target": "all"})
        enter_night(engine)
        self.assertIn("全员", "".join(engine.night_event_report()))
        play_night(engine, {})
        engine.advance()  # → SEARCH 2
        self.assertEqual(engine.get_player("玩家1").searches_left, 3)

    def test_extra_search_random(self):
        engine = self._engine_with_event(
            {"type": "extra_search", "count": 1, "target": "random"})
        enter_night(engine)
        play_night(engine, {})
        engine.advance()
        totals = [p.searches_left for p in engine.alive_players()]
        self.assertEqual(sorted(totals), [2] * 8 + [3])

    def test_block_scene(self):
        engine = self._engine_with_event({"type": "block_scene", "scene": "seer"})
        enter_night(engine)
        self.assertIn("预言家查验", "".join(engine.night_event_report()))
        seq = []
        while True:
            info = engine.current_night_scene()
            if info is None:
                break
            seq.append(info.scene.id)
            engine.skip_night_scene(info.scene.id)
        self.assertEqual(seq, ["guard", "witch", "wolves"])

    def test_reveal_clue(self):
        engine = self._engine_with_event({"type": "reveal_clue"})
        enter_night(engine)
        report = "".join(engine.night_event_report())
        self.assertIn("公开", report)
        self.assertEqual(len(engine.state.found_clue_ids), 1)

    def test_nothing_event(self):
        engine = make_engine()  # 默认就是 nothing 事件
        enter_night(engine)
        self.assertTrue(engine.night_event_report())
        play_night(engine, {"guard": None, "seer": None, "witch": None,
                            "wolves": None})
        self.assertIn("平安夜", "".join(engine.night_report()))


@unittest.skip("旧版星穹学院阵营本已从在线剧本库归档")
class TestXingqiongDemoGames(unittest.TestCase):
    """星穹学院剧本的 demo 夜局（固定 seed 自动跑完）。"""

    def _run(self, players: int, seed: int) -> str:
        script = load_script(ROOT / "stories" / "xingqiong-xueyuan" / "script.json")
        engine = MurderMysteryEngine.create_game(
            script, [f"测试玩家{i + 1}" for i in range(players)], seed=seed)
        buf = io.StringIO()
        with redirect_stdout(buf):
            run_demo(engine, seed=seed)
        return buf.getvalue()

    def test_xingqiong_12_players(self):
        out = self._run(12, 42)
        self.assertIn("游戏结束", out)
        self.assertIn("夜晚事件", out)
        self.assertIn("天亮了", out)
        self.assertIn("获胜方", out)

    def test_xingqiong_17_players(self):
        out = self._run(17, 7)
        self.assertIn("游戏结束", out)
        self.assertIn("获胜方", out)


class TestOldStoriesRegression(unittest.TestCase):
    """四个旧剧本接入轻量夜晚后 demo 不卡死。"""

    OLD = [
        ("qingyunmen-duanjian", 4),
        ("wusuo-shanzhuang", 5),
        ("wuye-zhibojian", 5),
        ("xinyue-lieche", 6),
    ]

    def test_old_stories_demo(self):
        for story_id, players in self.OLD:
            with self.subTest(story=story_id):
                script = load_script(ROOT / "stories" / story_id / "script.json")
                self.assertIsNotNone(script.night)
                self.assertFalse(script.night.factions)  # 无阵营
                self.assertFalse(script.night.scenes)  # 无刀人场景
                engine = MurderMysteryEngine.create_game(
                    script, [f"回归玩家{i + 1}" for i in range(players)], seed=1)
                buf = io.StringIO()
                with redirect_stdout(buf):
                    run_demo(engine, seed=1)
                out = buf.getvalue()
                self.assertIn("游戏结束", out)
                self.assertIn("夜晚事件", out)
                self.assertIn("平安夜", out)  # 无场景夜晚必是平安夜
                # 原有指凶计分仍然有效
                reveal = engine.get_reveal()
                self.assertTrue(any(s > 0 for s in reveal.scores.values()))


if __name__ == "__main__":
    unittest.main()

# -*- coding: utf-8 -*-
"""jubensha 引擎单元测试（标准库 unittest）。

运行：
    python -m unittest discover -s tests -v
"""
from __future__ import annotations

import copy
import json
import sys
import unittest
from pathlib import Path

# 保证从项目根目录导入 engine 包（无论从哪里运行 unittest）
ROOT = Path(__file__).resolve().parent.parent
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

SCRIPT_PATH = ROOT / "stories" / "wusuo-shanzhuang" / "script.json"


def minimal_script_dict() -> dict:
    """一个用于单元测试的最小合法剧本（3 人、2 轮搜证）。"""
    return {
        "meta": {
            "id": "test-script",
            "title": "测试剧本",
            "author": "tester",
            "version": "1.0.0",
            "players": {"min": 3, "max": 3},
            "duration_minutes": 30,
            "difficulty": "简单",
            "tags": ["测试"],
            "description": "用于单元测试的最小剧本",
            "background": "测试背景",
        },
        "victim": {"name": "死者甲", "description": "测试死者"},
        "characters": [
            {
                "id": "char-a", "name": "甲", "age": 30, "gender": "男",
                "public_intro": "甲的公开介绍", "private_script": "甲的私密剧本",
                "secrets": ["甲的秘密"], "goals": ["甲的目标"],
                "is_murderer": True,
            },
            {
                "id": "char-b", "name": "乙", "age": 28, "gender": "女",
                "public_intro": "乙的公开介绍", "private_script": "乙的私密剧本",
                "secrets": [], "goals": [],
                "is_murderer": False,
            },
            {
                "id": "char-c", "name": "丙", "age": 40, "gender": "男",
                "public_intro": "丙的公开介绍", "private_script": "丙的私密剧本",
                "secrets": [], "goals": [],
                "is_murderer": False,
            },
        ],
        "locations": [
            {"id": "room1", "name": "房间一", "description": "一号房间"},
            {"id": "cellar", "name": "地窖", "description": "只有第二轮线索的地点"},
        ],
        "clues": [
            {
                "id": "clue-1", "location": "room1", "name": "线索一",
                "content": "第一轮的关键线索", "round_available": 1,
                "is_key_evidence": True, "related_characters": ["char-a"],
            },
            {
                "id": "clue-2", "location": "room1", "name": "线索二",
                "content": "第一轮的普通线索", "round_available": 1,
                "is_key_evidence": False, "related_characters": [],
            },
            {
                "id": "clue-3", "location": "cellar", "name": "线索三",
                "content": "第二轮才能搜到的线索", "round_available": 2,
                "is_key_evidence": False, "related_characters": [],
            },
        ],
        "timeline": [
            {"time": "20:00", "event": "公开事件", "public": True,
             "characters_involved": ["char-a"]},
            {"time": "21:00", "event": "私密事件", "public": False,
             "characters_involved": ["char-a"]},
        ],
        "rules": {
            "search_rounds": 2,
            "searches_per_round": 2,
            "discussion_after_search": True,
            "vote_requires_method_and_motive": True,
        },
        "truth": {
            "murderer": "char-a",
            "method": "毒杀",
            "motive": "复仇",
            "full_story": "完整复盘故事",
            "key_evidence_chain": ["clue-1"],
        },
    }


def make_engine(seed: int = 7) -> MurderMysteryEngine:
    script = validate_script(minimal_script_dict())
    return MurderMysteryEngine.create_game(script, ["小明", "小红", "小刚"], seed=seed)


class TestRealScript(unittest.TestCase):
    """示例剧本《雾锁山庄》自身的合法性。"""

    @classmethod
    def setUpClass(cls):
        cls.script = load_script(SCRIPT_PATH)

    def test_load_ok(self):
        self.assertEqual(self.script.meta.title, "雾锁山庄")
        self.assertEqual(len(self.script.characters), 5)

    def test_murderer_is_gu_mingqian(self):
        self.assertEqual(self.script.truth.murderer, "gu-mingqian")
        murderer = self.script.find_character("gu-mingqian")
        self.assertIsNotNone(murderer)
        self.assertTrue(murderer.is_murderer)

    def test_clue_round_gating_design(self):
        expect = {
            "yizhu-xiuzheng": 1, "yaojiu-beican": 1, "faka": 2,
            "chezi-wenjian": 3, "tijian-baogao": 1, "jianding-weituoshu": 2,
            "hongjiu-jilu": 2, "peiyao-jilu": 1, "songjian-baogao": 3,
            "chuanwu-caowu": 2, "jiu-jianbao": 3, "xiao-ciping": 2,
            "qiju-jilu": 1,
        }
        actual = {c.id: c.round_available for c in self.script.clues}
        self.assertEqual(actual, expect)

    def test_key_evidence_chain(self):
        chain = self.script.truth.key_evidence_chain
        self.assertEqual(len(chain), 8)
        for cid in chain:
            clue = self.script.find_clue(cid)
            self.assertIsNotNone(clue)
            self.assertTrue(clue.is_key_evidence)


class TestLoaderValidation(unittest.TestCase):
    """剧本加载校验：合法剧本通过，缺字段/不一致报错。"""

    def test_valid_minimal_script_passes(self):
        script = validate_script(minimal_script_dict())
        self.assertEqual(script.meta.id, "test-script")
        self.assertEqual(script.rules.search_rounds, 2)

    def test_missing_field_reports_friendly_error(self):
        data = minimal_script_dict()
        del data["meta"]["title"]
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        self.assertIn("meta", str(cm.exception))
        self.assertIn("title", str(cm.exception))

    def test_missing_top_level_field(self):
        data = minimal_script_dict()
        del data["truth"]
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        self.assertIn("truth", str(cm.exception))

    def test_bad_json_message(self):
        bad = ROOT / "tests" / "_bad_tmp.json"
        try:
            bad.write_text("{ not json ", encoding="utf-8")
            with self.assertRaises(ScriptValidationError) as cm:
                load_script(bad)
            self.assertIn("JSON", str(cm.exception))
        finally:
            bad.unlink(missing_ok=True)

    def test_missing_file(self):
        with self.assertRaises(ScriptValidationError) as cm:
            load_script(ROOT / "tests" / "_no_such_file.json")
        self.assertIn("不存在", str(cm.exception))

    def test_murderer_consistency(self):
        data = minimal_script_dict()
        data["characters"][0]["is_murderer"] = False
        data["characters"][1]["is_murderer"] = True  # 乙成了凶手，但 truth 仍指甲
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        self.assertIn("is_murderer", str(cm.exception))

    def test_bad_location_reference(self):
        data = minimal_script_dict()
        data["clues"][0]["location"] = "nowhere"
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        self.assertIn("nowhere", str(cm.exception))

    def test_round_available_beyond_search_rounds(self):
        data = minimal_script_dict()
        data["clues"][0]["round_available"] = 9
        with self.assertRaises(ScriptValidationError) as cm:
            validate_script(data)
        self.assertIn("round_available", str(cm.exception))


class TestGameCreation(unittest.TestCase):
    def test_wrong_player_count(self):
        script = validate_script(minimal_script_dict())
        with self.assertRaises(GameError):
            MurderMysteryEngine.create_game(script, ["只有一个人"], seed=1)

    def test_duplicate_player_names(self):
        script = validate_script(minimal_script_dict())
        with self.assertRaises(GameError):
            MurderMysteryEngine.create_game(script, ["小明", "小明", "小刚"], seed=1)

    def test_initial_state(self):
        engine = make_engine()
        self.assertEqual(engine.state.phase, Phase.LOBBY)
        self.assertEqual(len(engine.state.players), 3)
        self.assertEqual(engine.state.players[0].character_id, "char-a")


class TestPhaseFlow(unittest.TestCase):
    """完整流程推进到 REVEAL 再到 END。"""

    def test_full_flow_reaches_end(self):
        engine = make_engine()
        self.assertEqual(engine.advance(), "背景介绍阶段")
        engine.advance()  # → SELF_INTRO
        # (SEARCH → DISCUSS) × 2 → VOTE → REVEAL → END
        expected = [
            (Phase.SEARCH, 1), (Phase.DISCUSS, 1),
            (Phase.SEARCH, 2), (Phase.DISCUSS, 2),
            Phase.VOTE, Phase.REVEAL, Phase.END,
        ]
        for step in expected:
            engine.advance()
            if isinstance(step, tuple):
                self.assertEqual(engine.state.phase, step[0])
                self.assertEqual(engine.state.round, step[1])
            else:
                self.assertEqual(engine.state.phase, step)

    def test_cannot_advance_after_end(self):
        engine = make_engine()
        while engine.state.phase != Phase.END:
            engine.advance()
        with self.assertRaises(GameError):
            engine.advance()

    def test_real_script_full_game(self):
        """用示例剧本完整跑一局：搜证 → 投票 → 复盘计分。"""
        script = load_script(SCRIPT_PATH)
        names = ["玩家1", "玩家2", "玩家3", "玩家4", "玩家5"]
        engine = MurderMysteryEngine.create_game(script, names, seed=42)
        engine.advance()  # INTRO
        engine.advance()  # SELF_INTRO
        while engine.state.phase not in (Phase.VOTE,):
            engine.advance()
            if engine.state.phase == Phase.SEARCH:
                for p in engine.state.players:
                    while p.searches_left > 0:
                        engine.search(p.name, script.locations[0].id)
        for p in engine.state.players:
            engine.submit_vote(p.name, script.truth.murderer,
                               script.truth.method, script.truth.motive)
        engine.advance()  # REVEAL
        reveal = engine.get_reveal()
        self.assertTrue(all(s == 3 for s in reveal.scores.values()))
        engine.advance()  # END
        self.assertEqual(engine.state.phase, Phase.END)


class TestSearch(unittest.TestCase):
    """搜证规则。"""

    def _enter_round1(self) -> MurderMysteryEngine:
        engine = make_engine()
        engine.advance()  # INTRO
        engine.advance()  # SELF_INTRO
        engine.advance()  # SEARCH round 1
        self.assertEqual(engine.state.phase, Phase.SEARCH)
        self.assertEqual(engine.state.round, 1)
        return engine

    def test_action_point_limit(self):
        engine = self._enter_round1()
        engine.search("小明", "room1")
        engine.search("小明", "room1")
        self.assertEqual(engine.get_player("小明").searches_left, 0)
        with self.assertRaises(GameError) as cm:
            engine.search("小明", "room1")
        self.assertIn("行动点", str(cm.exception))

    def test_round_available_gating(self):
        """第 1 轮搜不到 round_available=2 的线索。"""
        engine = self._enter_round1()
        result = engine.search("小明", "cellar")  # 地窖只有第 2 轮线索
        self.assertIsNone(result.clue)
        self.assertIn("没有发现", result.message)
        # 进入第 2 轮后可以搜到
        engine.advance()  # DISCUSS
        engine.advance()  # SEARCH round 2
        result = engine.search("小明", "cellar")
        self.assertIsNotNone(result.clue)
        self.assertEqual(result.clue.id, "clue-3")

    def test_no_duplicate_clue_globally(self):
        """一条线索被某人发现后，其他人不能再发现它。"""
        engine = self._enter_round1()
        # 小明把房间一的两条第一轮线索都搜走
        engine.search("小明", "room1")
        engine.search("小明", "room1")
        self.assertEqual(len(engine.state.found_clue_ids), 2)
        # 小红再搜房间一一无所获
        result = engine.search("小红", "room1")
        self.assertIsNone(result.clue)

    def test_search_wrong_phase(self):
        engine = make_engine()
        with self.assertRaises(GameError):
            engine.search("小明", "room1")

    def test_search_unknown_location(self):
        engine = self._enter_round1()
        with self.assertRaises(GameError) as cm:
            engine.search("小明", "不存在的地方")
        self.assertIn("地点不存在", str(cm.exception))

    def test_searches_left_reset_each_round(self):
        engine = self._enter_round1()
        engine.search("小明", "room1")
        self.assertEqual(engine.get_player("小明").searches_left, 1)
        engine.advance()  # DISCUSS
        engine.advance()  # SEARCH round 2
        self.assertEqual(engine.get_player("小明").searches_left, 2)


class TestVote(unittest.TestCase):
    """投票与计分。"""

    def _enter_vote(self) -> MurderMysteryEngine:
        engine = make_engine()
        while engine.state.phase != Phase.VOTE:
            engine.advance()
        return engine

    def test_scoring_full_partial_zero(self):
        engine = self._enter_vote()
        # 小明全对：3 分
        engine.submit_vote("小明", "char-a", "毒杀", "复仇")
        # 小红只对凶手：1 分
        engine.submit_vote("小红", "char-a", "刀杀", "谋财")
        # 小刚全错：0 分
        engine.submit_vote("小刚", "char-b", "刀杀", "谋财")
        engine.advance()  # REVEAL
        reveal = engine.get_reveal()
        self.assertEqual(reveal.scores["小明"], 3)
        self.assertEqual(reveal.scores["小红"], 1)
        self.assertEqual(reveal.scores["小刚"], 0)
        self.assertEqual(reveal.vote_hits["小红"], (True, False, False))

    def test_vote_by_character_name(self):
        engine = self._enter_vote()
        engine.submit_vote("小明", "甲", "毒杀", "复仇")  # 用姓名而非 id
        engine.advance()
        self.assertEqual(engine.get_reveal().scores["小明"], 3)

    def test_vote_requires_method_and_motive(self):
        engine = self._enter_vote()
        with self.assertRaises(GameError) as cm:
            engine.submit_vote("小明", "char-a", "", "复仇")
        self.assertIn("作案手法", str(cm.exception))

    def test_vote_unknown_suspect(self):
        engine = self._enter_vote()
        with self.assertRaises(GameError) as cm:
            engine.submit_vote("小明", "不存在的人", "毒杀", "复仇")
        self.assertIn("嫌疑人不存在", str(cm.exception))

    def test_vote_wrong_phase(self):
        engine = make_engine()
        with self.assertRaises(GameError):
            engine.submit_vote("小明", "char-a", "毒杀", "复仇")

    def test_reveal_before_vote_forbidden(self):
        engine = make_engine()
        with self.assertRaises(GameError):
            engine.get_reveal()


if __name__ == "__main__":
    unittest.main()

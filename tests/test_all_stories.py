"""stories/ 剧本库全量校验测试。

保证仓库内每一个剧本：
1. 通过引擎加载校验（load_script）
2. 角色数与 meta.players 一致、恰好一名凶手
3. 私密剧本与复盘文本达到分量要求
4. 证据链完整且全部为关键证据
5. 能以最小人数用引擎完整跑完一局（开局→搜证→投票→复盘）
"""

from __future__ import annotations

import io
import unittest
from contextlib import redirect_stdout
from pathlib import Path

from engine import MurderMysteryEngine, load_script
from engine.cli import run_demo

STORIES_DIR = Path(__file__).resolve().parent.parent / "stories"


def story_dirs() -> list[Path]:
    return sorted(p for p in STORIES_DIR.iterdir() if (p / "script.json").is_file())


class TestAllStories(unittest.TestCase):
    """对 stories/ 下每个剧本做全量校验。"""

    def test_at_least_one_story(self):
        self.assertTrue(story_dirs(), "stories/ 下没有任何剧本")

    def test_every_story_loads_and_is_consistent(self):
        for d in story_dirs():
            with self.subTest(story=d.name):
                script = load_script(d / "script.json")
                self.assertEqual(
                    len(script.characters),
                    script.meta.players_max,
                    f"{d.name}: 角色数应与 players.max 一致",
                )
                murderers = [c for c in script.characters if c.is_murderer]
                self.assertEqual(len(murderers), 1, f"{d.name}: 必须恰好一名凶手")
                self.assertEqual(script.truth.murderer, murderers[0].id)
                for c in script.characters:
                    self.assertGreaterEqual(
                        len(c.private_script), 300,
                        f"{d.name}/{c.id}: private_script 不足 300 字",
                    )
                self.assertGreaterEqual(len(script.truth.full_story), 300)
                clue_ids = {c.id for c in script.clues}
                key_ids = {c.id for c in script.clues if c.is_key_evidence}
                self.assertTrue(script.truth.key_evidence_chain)
                for cid in script.truth.key_evidence_chain:
                    self.assertIn(cid, clue_ids, f"{d.name}: 证据链 {cid} 不存在")
                    self.assertIn(cid, key_ids, f"{d.name}: 证据链 {cid} 未标记关键证据")

    def test_every_story_plays_full_demo_game(self):
        for d in story_dirs():
            with self.subTest(story=d.name):
                script = load_script(d / "script.json")
                players = [f"测试玩家{i + 1}" for i in range(script.meta.players_min)]
                engine = MurderMysteryEngine.create_game(script, players, seed=42)
                buf = io.StringIO()
                with redirect_stdout(buf):
                    run_demo(engine, seed=42)
                output = buf.getvalue()
                self.assertIn("游戏结束", output, f"{d.name}: demo 未完整跑完")
                reveal = engine.get_reveal()
                self.assertEqual(reveal.truth.murderer, script.truth.murderer)


if __name__ == "__main__":
    unittest.main()

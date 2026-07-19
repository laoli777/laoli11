# -*- coding: utf-8 -*-
"""玩家系统（账户/战绩/房间大厅）单元测试（标准库 unittest）。

运行：
    python -m unittest discover -s tests -v
"""
from __future__ import annotations

import json
import random
import sys
import tempfile
import unittest
from pathlib import Path

# 保证从项目根目录导入 engine 包（无论从哪里运行 unittest）
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from engine import (  # noqa: E402
    MurderMysteryEngine,
    NicknameTakenError,
    Phase,
    PlayerAccount,
    PlayerNotFoundError,
    PlayerStats,
    PlayerStore,
    RoomError,
    RoomManager,
    load_script,
)
from engine.room import CODE_ALPHABET  # noqa: E402

from test_engine import SCRIPT_PATH, minimal_script_dict  # noqa: E402


def fake_players(n: int) -> list[PlayerAccount]:
    """不落库的临时账户（房间只读 player_id / nickname）。"""
    return [PlayerAccount.create(f"玩家{i}") for i in range(1, n + 1)]


def write_minimal_script(directory: str) -> Path:
    path = Path(directory) / "mini-script.json"
    path.write_text(
        json.dumps(minimal_script_dict(), ensure_ascii=False), encoding="utf-8"
    )
    return path


def ready_all(manager: RoomManager, code: str, players: list[PlayerAccount]) -> None:
    for p in players:
        manager.set_ready(code, p.player_id, True)


class TestPlayerStore(unittest.TestCase):
    """注册 / 查询 / 删除 / 持久化 / 战绩累计。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.store_path = Path(self._tmp.name) / "data" / "players.json"

    def tearDown(self):
        self._tmp.cleanup()

    def test_register_creates_account(self):
        store = PlayerStore(self.store_path)
        acc = store.register("小明")
        self.assertEqual(len(acc.player_id), 8)
        self.assertEqual(acc.nickname, "小明")
        self.assertTrue(acc.created_at)
        self.assertEqual(acc.stats.games_played, 0)
        # 目录自动创建且文件已落盘，无临时文件残留
        self.assertTrue(self.store_path.is_file())
        self.assertFalse((self.store_path.parent / "players.json.tmp").exists())

    def test_duplicate_nickname_rejected(self):
        store = PlayerStore(self.store_path)
        store.register("小明")
        with self.assertRaises(NicknameTakenError):
            store.register("小明")

    def test_empty_nickname_rejected(self):
        store = PlayerStore(self.store_path)
        with self.assertRaises(Exception):
            store.register("   ")

    def test_get_by_id_and_nickname(self):
        store = PlayerStore(self.store_path)
        acc = store.register("小红")
        self.assertEqual(store.get_by_id(acc.player_id).nickname, "小红")
        self.assertEqual(store.get_by_nickname("小红").player_id, acc.player_id)
        with self.assertRaises(PlayerNotFoundError):
            store.get_by_id("deadbeef")
        with self.assertRaises(PlayerNotFoundError):
            store.get_by_nickname("不存在的人")

    def test_delete(self):
        store = PlayerStore(self.store_path)
        acc = store.register("小刚")
        store.delete(acc.player_id)
        with self.assertRaises(PlayerNotFoundError):
            store.get_by_id(acc.player_id)
        with self.assertRaises(PlayerNotFoundError):
            store.delete(acc.player_id)

    def test_persistence_across_reload(self):
        store = PlayerStore(self.store_path)
        acc = store.register("小明")
        store.record_result(
            acc.player_id, score=3, was_murderer=True,
            hit_murderer=True, hit_method=True, hit_motive=True,
        )
        # 用同一文件重建 PlayerStore，数据仍在
        store2 = PlayerStore(self.store_path)
        acc2 = store2.get_by_nickname("小明")
        self.assertEqual(acc2.stats.games_played, 1)
        self.assertEqual(acc2.stats.games_as_murderer, 1)
        self.assertEqual(acc2.stats.total_score, 3)
        self.assertEqual(acc2.stats.best_score, 3)

    def test_record_result_accumulates_and_best_score(self):
        store = PlayerStore(self.store_path)
        acc = store.register("小明")
        store.record_result(
            acc.player_id, score=3, was_murderer=False,
            hit_murderer=True, hit_method=True, hit_motive=True,
        )
        acc = store.record_result(
            acc.player_id, score=1, was_murderer=True,
            hit_murderer=True, hit_method=False, hit_motive=False,
        )
        s = acc.stats
        self.assertEqual(s.games_played, 2)
        self.assertEqual(s.games_as_murderer, 1)
        self.assertEqual(s.votes_correct_murderer, 2)
        self.assertEqual(s.votes_correct_method, 1)
        self.assertEqual(s.votes_correct_motive, 1)
        self.assertEqual(s.total_score, 4)
        self.assertEqual(s.best_score, 3)  # 第二局 1 分不拉低最佳

    def test_record_result_unknown_player(self):
        store = PlayerStore(self.store_path)
        with self.assertRaises(PlayerNotFoundError):
            store.record_result(
                "deadbeef", score=1, was_murderer=False,
                hit_murderer=False, hit_method=False, hit_motive=False,
            )


class TestPlayerStatsDerived(unittest.TestCase):
    """派生属性与除零保护。"""

    def test_zero_games(self):
        s = PlayerStats()
        self.assertEqual(s.win_rate, 0.0)
        self.assertEqual(s.accuracy, 0.0)
        self.assertEqual(s.average_score, 0.0)

    def test_rates(self):
        s = PlayerStats(
            games_played=2,
            votes_correct_murderer=1,
            votes_correct_method=2,
            votes_correct_motive=1,
            total_score=4,
            best_score=3,
        )
        self.assertAlmostEqual(s.win_rate, 0.5)          # 投凶正确率 1/2
        self.assertAlmostEqual(s.accuracy, 4 / 6)        # 综合 (1+2+1)/(2*3)
        self.assertAlmostEqual(s.average_score, 2.0)


class RoomTestBase(unittest.TestCase):
    """提供 3 人测试剧本与建房辅助。"""

    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.script_path = write_minimal_script(self._tmp.name)

    def tearDown(self):
        self._tmp.cleanup()

    def make_manager(self, seed: int = 7) -> RoomManager:
        return RoomManager(random.Random(seed))


class TestRoomLifecycle(RoomTestBase):
    """建房 / 加入 / 离开 / 房主迁移 / 销毁。"""

    def test_room_code_format(self):
        manager = self.make_manager()
        players = fake_players(3)
        for i in range(5):  # 多建几间，充分采样字符集
            room = manager.create_room(players[0], self.script_path)
            self.assertEqual(len(room.code), 6)
            for ch in room.code:
                self.assertIn(ch, CODE_ALPHABET)
                self.assertNotIn(ch, "0O1IL")
            manager.leave_room(room.code, players[0].player_id)

    def test_create_room_seats_host(self):
        manager = self.make_manager()
        host = fake_players(1)[0]
        room = manager.create_room(host, self.script_path)
        self.assertEqual(room.host_id, host.player_id)
        self.assertEqual(len(room.seats), 1)
        self.assertEqual(room.seats[0].nickname, host.nickname)
        self.assertEqual(room.status, "waiting")
        self.assertEqual(room.assignment_mode, "random")

    def test_create_room_bad_mode(self):
        manager = self.make_manager()
        with self.assertRaises(RoomError):
            manager.create_room(fake_players(1)[0], self.script_path, "骰子分配")

    def test_join_and_idempotent_rejoin(self):
        manager = self.make_manager()
        p1, p2 = fake_players(2)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        self.assertEqual(len(room.seats), 2)
        manager.join_room(room.code, p2)  # 幂等：重复加入不产生新座位
        self.assertEqual(len(room.seats), 2)

    def test_join_unknown_code(self):
        manager = self.make_manager()
        with self.assertRaises(RoomError) as cm:
            manager.join_room("XXXXXX", fake_players(1)[0])
        self.assertIn("房间不存在", str(cm.exception))

    def test_join_full_room_rejected(self):
        manager = self.make_manager()
        players = fake_players(4)
        room = manager.create_room(players[0], self.script_path)  # max=3
        manager.join_room(room.code, players[1])
        manager.join_room(room.code, players[2])
        with self.assertRaises(RoomError) as cm:
            manager.join_room(room.code, players[3])
        self.assertIn("已满", str(cm.exception))

    def test_host_migration_on_leave(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        manager.leave_room(room.code, p1.player_id)  # 房主离开
        room = manager.get_room(room.code)
        self.assertEqual(room.host_id, p2.player_id)  # 最早入座者接任

    def test_room_destroyed_when_empty(self):
        manager = self.make_manager()
        p1, p2 = fake_players(2)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.leave_room(room.code, p1.player_id)
        result = manager.leave_room(room.code, p2.player_id)
        self.assertIsNone(result)
        self.assertEqual(manager.list_rooms(), [])
        with self.assertRaises(RoomError):
            manager.get_room(room.code)

    def test_leave_not_in_room(self):
        manager = self.make_manager()
        p1, p2 = fake_players(2)
        room = manager.create_room(p1, self.script_path)
        with self.assertRaises(RoomError):
            manager.leave_room(room.code, p2.player_id)


class TestReadyAndKick(RoomTestBase):
    def test_ready_toggle(self):
        manager = self.make_manager()
        p1 = fake_players(1)[0]
        room = manager.create_room(p1, self.script_path)
        manager.set_ready(room.code, p1.player_id, True)
        self.assertTrue(room.seats[0].ready)
        manager.set_ready(room.code, p1.player_id, False)
        self.assertFalse(room.seats[0].ready)

    def test_kick(self):
        manager = self.make_manager()
        p1, p2 = fake_players(2)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.kick(room.code, p1.player_id, p2.player_id)
        self.assertEqual(len(room.seats), 1)
        with self.assertRaises(RoomError):
            manager.set_ready(room.code, p2.player_id, True)  # 已被踢出

    def test_kick_requires_host(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        with self.assertRaises(RoomError) as cm:
            manager.kick(room.code, p2.player_id, p3.player_id)
        self.assertIn("房主", str(cm.exception))


class TestStartGameValidation(RoomTestBase):
    def test_start_requires_host(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        ready_all(manager, room.code, [p1, p2, p3])
        with self.assertRaises(RoomError) as cm:
            manager.start_game(room.code, p2.player_id)
        self.assertIn("房主", str(cm.exception))

    def test_start_requires_all_ready(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path)
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        manager.set_ready(room.code, p1.player_id, True)
        manager.set_ready(room.code, p2.player_id, True)  # p3 未准备
        with self.assertRaises(RoomError) as cm:
            manager.start_game(room.code, p1.player_id)
        self.assertIn("未准备", str(cm.exception))

    def test_start_requires_min_players(self):
        manager = self.make_manager()
        p1 = fake_players(1)[0]
        room = manager.create_room(p1, self.script_path)  # min=3
        manager.set_ready(room.code, p1.player_id, True)
        with self.assertRaises(RoomError) as cm:
            manager.start_game(room.code, p1.player_id)
        self.assertIn("至少需要", str(cm.exception))

    def test_join_after_start_rejected(self):
        manager = self.make_manager()
        players = fake_players(4)
        room = manager.create_room(players[0], self.script_path)
        manager.join_room(room.code, players[1])
        manager.join_room(room.code, players[2])
        ready_all(manager, room.code, players[:3])
        manager.start_game(room.code, players[0].player_id)
        self.assertEqual(room.status, "playing")
        with self.assertRaises(RoomError) as cm:
            manager.join_room(room.code, players[3])
        self.assertIn("已经开始", str(cm.exception))


class TestAssignmentModes(RoomTestBase):
    """三种角色分配模式。"""

    def test_random_mode_reproducible_and_unique(self):
        def assignments(seed: int) -> list[str]:
            manager = RoomManager(random.Random(seed))
            players = fake_players(3)
            room = manager.create_room(players[0], self.script_path)
            manager.join_room(room.code, players[1])
            manager.join_room(room.code, players[2])
            ready_all(manager, room.code, players)
            engine = manager.start_game(room.code, players[0].player_id)
            return [p.character_id for p in engine.state.players]

        a1 = assignments(99)
        a2 = assignments(99)
        self.assertEqual(a1, a2)  # 固定 seed 可复现
        self.assertEqual(len(set(a1)), 3)  # 每人角色唯一
        self.assertEqual(set(a1), {"char-a", "char-b", "char-c"})

    def test_choice_mode(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path, "choice")
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        manager.choose_character(room.code, p1.player_id, "char-b")
        # 冲突：char-b 已被选
        with self.assertRaises(RoomError) as cm:
            manager.choose_character(room.code, p2.player_id, "char-b")
        self.assertIn("已被", str(cm.exception))
        # 未选齐不能开局
        ready_all(manager, room.code, [p1, p2, p3])
        with self.assertRaises(RoomError) as cm:
            manager.start_game(room.code, p1.player_id)
        self.assertIn("未分配", str(cm.exception))
        manager.choose_character(room.code, p2.player_id, "char-c")
        manager.choose_character(room.code, p3.player_id, "char-a")
        engine = manager.start_game(room.code, p1.player_id)
        got = {p.name: p.character_id for p in engine.state.players}
        self.assertEqual(got, {"玩家1": "char-b", "玩家2": "char-c", "玩家3": "char-a"})
        self.assertEqual(len(engine.npcs), 0)

    def test_choice_mode_rejected_in_random_mode(self):
        manager = self.make_manager()
        p1 = fake_players(1)[0]
        room = manager.create_room(p1, self.script_path)  # random
        with self.assertRaises(RoomError) as cm:
            manager.choose_character(room.code, p1.player_id, "char-a")
        self.assertIn("随机分配", str(cm.exception))

    def test_host_mode_assign(self):
        manager = self.make_manager()
        p1, p2, p3 = fake_players(3)
        room = manager.create_room(p1, self.script_path, "host")
        manager.join_room(room.code, p2)
        manager.join_room(room.code, p3)
        # 非房主指派被拒绝
        with self.assertRaises(RoomError):
            manager.assign_character(room.code, p2.player_id, p3.player_id, "char-a")
        manager.assign_character(room.code, p1.player_id, p1.player_id, "char-c")
        manager.assign_character(room.code, p1.player_id, p2.player_id, "char-a")
        manager.assign_character(room.code, p1.player_id, p3.player_id, "char-b")
        ready_all(manager, room.code, [p1, p2, p3])
        engine = manager.start_game(room.code, p1.player_id)
        got = [p.character_id for p in engine.state.players]
        self.assertEqual(got, ["char-c", "char-a", "char-b"])

    def test_player_choose_rejected_in_host_mode(self):
        manager = self.make_manager()
        p1 = fake_players(1)[0]
        room = manager.create_room(p1, self.script_path, "host")
        with self.assertRaises(RoomError) as cm:
            manager.choose_character(room.code, p1.player_id, "char-a")
        self.assertIn("房主指派", str(cm.exception))


class TestEndToEnd(unittest.TestCase):
    """5 人房间完整打完一局并结算战绩。"""

    def test_full_room_game_and_settlement(self):
        with tempfile.TemporaryDirectory() as td:
            store = PlayerStore(Path(td) / "players.json")
            accounts = [store.register(f"玩家{i}") for i in range(1, 6)]
            manager = RoomManager(random.Random(2024))
            room = manager.create_room(accounts[0], SCRIPT_PATH)
            for a in accounts[1:]:
                manager.join_room(room.code, a)
            ready_all(manager, room.code, accounts)
            engine = manager.start_game(room.code, accounts[0].player_id)
            self.assertEqual(room.status, "playing")

            # 用引擎 API 模拟打完一局：搜证（都搜书房）→ 全票投真相
            engine.advance()  # INTRO
            engine.advance()  # SELF_INTRO
            while engine.state.phase != Phase.VOTE:
                engine.advance()
                if engine.state.phase == Phase.SEARCH:
                    for p in engine.state.players:
                        while p.searches_left > 0:
                            engine.search(p.name, "study")
            truth = engine.script.truth
            for p in engine.state.players:
                engine.submit_vote(
                    p.name, truth.murderer, truth.method, truth.motive
                )
            engine.advance()  # REVEAL

            summary = manager.finish_game(room.code, store)
            self.assertEqual(manager.get_room(room.code).status, "finished")
            self.assertIn("本局结算", summary)
            self.assertIn("〔本局凶手〕", summary)

            # 战绩正确写入：全员 1 场、全投对 3 分、凶手位记录 games_as_murderer
            for acc in accounts:
                saved = store.get_by_id(acc.player_id)
                self.assertEqual(saved.stats.games_played, 1)
                self.assertEqual(saved.stats.total_score, 3)
                self.assertEqual(saved.stats.best_score, 3)
                self.assertEqual(saved.stats.votes_correct_murderer, 1)
            murderer_seat = next(
                s for s in room.seats if s.character_id == "gu-mingqian"
            )
            self.assertEqual(
                store.get_by_id(murderer_seat.player_id).stats.games_as_murderer, 1
            )
            others = [s for s in room.seats if s.character_id != "gu-mingqian"]
            for s in others:
                self.assertEqual(store.get_by_id(s.player_id).stats.games_as_murderer, 0)

            # 已结算的房间不能重复结算
            with self.assertRaises(RoomError):
                manager.finish_game(room.code, store)

    def test_finish_before_reveal_rejected(self):
        with tempfile.TemporaryDirectory() as td:
            store = PlayerStore(Path(td) / "players.json")
            script_path = write_minimal_script(td)
            accounts = [store.register(f"玩家{i}") for i in range(1, 4)]
            manager = RoomManager(random.Random(1))
            room = manager.create_room(accounts[0], script_path)
            manager.join_room(room.code, accounts[1])
            manager.join_room(room.code, accounts[2])
            ready_all(manager, room.code, accounts)
            manager.start_game(room.code, accounts[0].player_id)
            with self.assertRaises(RoomError) as cm:
                manager.finish_game(room.code, store)
            self.assertIn("复盘", str(cm.exception))
            # 结算失败后战绩未被写入
            self.assertEqual(store.get_by_id(accounts[0].player_id).stats.games_played, 0)


if __name__ == "__main__":
    unittest.main()

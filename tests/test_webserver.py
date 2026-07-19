# -*- coding: utf-8 -*-
"""Web 房间服务器测试（unittest + http.client）。

setUpClass 在 127.0.0.1 的临时端口（port=0）起服务器线程，
数据目录使用临时目录隔离；tearDownClass 关闭服务器，不留后台进程。

运行：
    python -m unittest discover -s tests -v
"""
from __future__ import annotations

import http.client
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path

# 保证从项目根目录导入 engine / webserver 包
ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from webserver import create_server  # noqa: E402

SCRIPT_PATH = ROOT / "stories" / "wusuo-shanzhuang" / "script.json"


class WebServerTestBase(unittest.TestCase):
    """共享一台临时服务器；每个用例使用独立昵称避免相互干扰。"""

    server = None
    port = None
    _tmp = None
    _thread = None
    _counter = 0

    @classmethod
    def setUpClass(cls):
        cls._tmp = tempfile.TemporaryDirectory()
        cls.server = create_server(
            "127.0.0.1", 0, data_dir=cls._tmp.name, seed=2025
        )
        cls.port = cls.server.httpd.server_address[1]
        cls._thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls._thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls._thread.join(timeout=5)
        cls._tmp.cleanup()

    # ------------------------------------------------------------------
    # HTTP 辅助
    # ------------------------------------------------------------------

    def request(self, method, path, body=None, token=None, raw=False):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=10)
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        payload = json.dumps(body) if body is not None else None
        conn.request(method, path, body=payload, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
        conn.close()
        if raw:
            return resp.status, resp.getheader("Content-Type"), data
        return resp.status, json.loads(data.decode("utf-8"))

    def auth(self, nickname):
        status, data = self.request("POST", "/api/auth", {"nickname": nickname})
        self.assertEqual(status, 200, data)
        return data["token"], data["player_id"]

    def unique_nick(self, base):
        type(self)._counter += 1
        return f"{base}{type(self)._counter}"


class TestAuth(WebServerTestBase):
    def test_register_and_login(self):
        nick = self.unique_nick("侦探")
        status, data = self.request("POST", "/api/auth", {"nickname": nick})
        self.assertEqual(status, 200)
        self.assertFalse(data["registered"])  # 首次：自动注册
        self.assertEqual(len(data["token"]), 32)
        self.assertEqual(data["stats"]["games_played"], 0)

        status, data2 = self.request("POST", "/api/auth", {"nickname": nick})
        self.assertEqual(status, 200)
        self.assertTrue(data2["registered"])  # 再次：直接登录
        self.assertEqual(data2["player_id"], data["player_id"])

    def test_auth_empty_nickname(self):
        status, data = self.request("POST", "/api/auth", {"nickname": "  "})
        self.assertEqual(status, 400)
        self.assertIn("error", data)

    def test_401_without_token(self):
        status, data = self.request("GET", "/api/me")
        self.assertEqual(status, 401)
        self.assertIn("error", data)

    def test_401_with_bad_token(self):
        status, _ = self.request("GET", "/api/me", token="deadbeef" * 4)
        self.assertEqual(status, 401)

    def test_me(self):
        token, pid = self.auth(self.unique_nick("老玩家"))
        status, data = self.request("GET", "/api/me", token=token)
        self.assertEqual(status, 200)
        self.assertEqual(data["player_id"], pid)
        self.assertIn("win_rate", data["stats"])


class TestScripts(WebServerTestBase):
    def test_scripts_list_no_truth(self):
        token, _ = self.auth(self.unique_nick("看剧本"))
        status, data = self.request("GET", "/api/scripts", token=token)
        self.assertEqual(status, 200)
        ids = [s["id"] for s in data["scripts"]]
        self.assertIn("wusuo-shanzhuang", ids)
        text = json.dumps(data, ensure_ascii=False)
        self.assertNotIn("truth", text)
        self.assertNotIn("乌头碱", text)  # truth.method 的内容不得泄露


class TestBgm(WebServerTestBase):
    """剧本 BGM 音频路由（免认证）。"""

    def test_bgm_ok(self):
        status, ctype, body = self.request(
            "GET", "/api/stories/wusuo-shanzhuang/bgm", raw=True)
        self.assertEqual(status, 200)
        self.assertEqual(ctype, "audio/mpeg")
        src = (ROOT / "stories" / "wusuo-shanzhuang" / "bgm.mp3").read_bytes()
        self.assertEqual(len(body), len(src))  # 字节数与源文件一致
        self.assertGreater(len(body), 0)
        self.assertEqual(body, src)

    def test_bgm_all_four_stories(self):
        for sid in ("wusuo-shanzhuang", "qingyunmen-duanjian",
                    "wuye-zhibojian", "xinyue-lieche"):
            status, ctype, _ = self.request(
                "GET", f"/api/stories/{sid}/bgm", raw=True)
            self.assertEqual(status, 200, sid)
            self.assertEqual(ctype, "audio/mpeg", sid)

    def test_bgm_unknown_script_404(self):
        status, data = self.request("GET", "/api/stories/bu-cunzai/bgm")
        self.assertEqual(status, 404)
        self.assertIn("error", data)

    def test_bgm_path_traversal_blocked(self):
        status, _ = self.request("GET", "/api/stories/..%2F..%2Fengine/bgm")
        self.assertIn(status, (400, 404))
        status, _ = self.request("GET", "/api/stories/../bgm")
        self.assertIn(status, (400, 404))

    def test_scripts_include_bgm_flag(self):
        token, _ = self.auth(self.unique_nick("听音乐"))
        status, data = self.request("GET", "/api/scripts", token=token)
        self.assertEqual(status, 200)
        by_id = {s["id"]: s for s in data["scripts"]}
        self.assertTrue(by_id["wusuo-shanzhuang"]["bgm"])
        for s in data["scripts"]:
            self.assertIn("bgm", s)


class TestRoomFlow(WebServerTestBase):
    """5 名测试玩家完整打一局《雾锁山庄》。"""

    def setUp(self):
        self.players = []
        for i in range(1, 6):
            nick = self.unique_nick(f"玩家{i}")
            token, pid = self.auth(nick)
            self.players.append({"nick": nick, "token": token, "pid": pid})
        self.host = self.players[0]
        # 建房
        status, room = self.request("POST", "/api/rooms", {
            "script_id": "wusuo-shanzhuang", "assignment_mode": "random",
        }, token=self.host["token"])
        self.assertEqual(status, 201, room)
        self.code = room["code"]
        self.assertEqual(len(self.code), 6)
        # 加入 + 准备
        for p in self.players[1:]:
            status, _ = self.request("POST", f"/api/rooms/{self.code}/join",
                                     token=p["token"])
            self.assertEqual(status, 200)
        for p in self.players:
            status, _ = self.request("POST", f"/api/rooms/{self.code}/ready",
                                     {"ready": True}, token=p["token"])
            self.assertEqual(status, 200)

    def state(self, player):
        status, data = self.request("GET", f"/api/rooms/{self.code}/state",
                                    token=player["token"])
        self.assertEqual(status, 200, data)
        return data

    def advance(self):
        status, data = self.request("POST", f"/api/rooms/{self.code}/advance",
                                    token=self.host["token"])
        self.assertEqual(status, 200, data)
        return data

    def advance_until(self, phase):
        for _ in range(20):
            st = self.state(self.host)
            if st["phase"] == phase:
                return st
            self.advance()
        self.fail(f"未能推进到 {phase}")

    def test_00_waiting_state_and_start_validation(self):
        st = self.state(self.host)
        self.assertEqual(st["phase"], "waiting")
        self.assertEqual(len(st["seats"]), 5)
        # state 带剧本 id 与 BGM 标记（前端据此决定放哪首）
        self.assertEqual(st["script_id"], "wusuo-shanzhuang")
        self.assertTrue(st["bgm"])
        # 非房主开局 → 403
        status, data = self.request("POST", f"/api/rooms/{self.code}/start",
                                    token=self.players[1]["token"])
        self.assertEqual(status, 403)
        self.assertIn("error", data)

    def test_full_game(self):
        truth = json.loads(SCRIPT_PATH.read_text(encoding="utf-8"))["truth"]

        # 非房主推进 → 403
        status, _ = self.request("POST", f"/api/rooms/{self.code}/advance",
                                 token=self.players[1]["token"])
        self.assertEqual(status, 403)

        # 开局
        status, data = self.request("POST", f"/api/rooms/{self.code}/start",
                                    token=self.host["token"])
        self.assertEqual(status, 200, data)

        # 开局后加入 → 409
        token6, _ = self.auth(self.unique_nick("迟到者"))
        status, _ = self.request("POST", f"/api/rooms/{self.code}/join",
                                 token=token6)
        self.assertEqual(status, 409)

        # ---- 隐私：开局后检查各玩家 state ----
        states = {p["pid"]: self.state(p) for p in self.players}
        for p in self.players:
            st = states[p["pid"]]
            text = json.dumps(st, ensure_ascii=False)
            # 不得包含 truth 字段内容与凶手标记
            self.assertNotIn("full_story", text)
            self.assertNotIn("is_murderer", text)
            self.assertNotIn(truth["method"], text)
            self.assertNotIn(truth["motive"], text)
            # 自己可见 private_script
            self.assertIn("private_script", json.dumps(st["me"], ensure_ascii=False))
            # 他人 private_script 不可见
            for q in self.players:
                if q["pid"] == p["pid"]:
                    continue
                other_private = states[q["pid"]]["me"]["character"]["private_script"]
                self.assertNotIn(other_private, text)

        # 未推进到搜证阶段时搜证 → 400
        status, _ = self.request("POST", f"/api/rooms/{self.code}/search",
                                 {"location_id": "study"}, token=self.host["token"])
        self.assertEqual(status, 400)

        # ---- 第 1 轮搜证 ----
        self.advance_until("search")
        st = self.state(self.host)
        self.assertEqual(st["round"], 1)
        self.assertEqual(st["me"]["searches_left"], 2)

        # 酒窖只有第 2 轮线索：第 1 轮搜不到（越轮门控），但行动点照扣
        status, res = self.request("POST", f"/api/rooms/{self.code}/search",
                                   {"location_id": "cellar"}, token=self.host["token"])
        self.assertEqual(status, 200)
        self.assertIsNone(res["clue"])
        self.assertEqual(res["searches_left"], 1)

        # 搜书房：拿到线索并扣行动点
        status, res = self.request("POST", f"/api/rooms/{self.code}/search",
                                   {"location_id": "study"}, token=self.host["token"])
        self.assertEqual(status, 200)
        self.assertIsNotNone(res["clue"])
        self.assertEqual(res["searches_left"], 0)

        # 行动点用完再搜 → 400
        status, res = self.request("POST", f"/api/rooms/{self.code}/search",
                                   {"location_id": "study"}, token=self.host["token"])
        self.assertEqual(status, 400)
        self.assertIn("行动点", res["error"])

        # ---- 聊天 ----
        status, res = self.request("POST", f"/api/rooms/{self.code}/chat",
                                   {"message": "我觉得药酒很可疑"},
                                   token=self.players[1]["token"])
        self.assertEqual(status, 200)
        st = self.state(self.players[2])
        msgs = [m["message"] for m in st["chat"]]
        self.assertIn("我觉得药酒很可疑", msgs)

        # ---- 推进到投票 ----
        self.advance_until("vote")

        # 玩家2 投与众不同的错误票，其余玩家投真相
        status, res = self.request("POST", f"/api/rooms/{self.code}/vote", {
            "suspect": "shen-yanzhou",
            "method": "独特错误手法XYZ",
            "motive": "独特错误动机XYZ",
        }, token=self.players[1]["token"])
        self.assertEqual(status, 200, res)
        for p in [self.players[0]] + self.players[2:]:
            status, res = self.request("POST", f"/api/rooms/{self.code}/vote", {
                "suspect": truth["murderer"],
                "method": truth["method"],
                "motive": truth["motive"],
            }, token=p["token"])
            self.assertEqual(status, 200, res)
        st = self.state(self.players[0])
        self.assertEqual(st["votes"]["submitted"], 5)
        # 他人投票内容不出现在 state 里（自己的 my_vote 可见）
        text = json.dumps(st, ensure_ascii=False)
        self.assertNotIn("独特错误手法XYZ", text)
        self.assertNotIn("独特错误动机XYZ", text)
        self.assertIn("my_vote", json.dumps(st["me"], ensure_ascii=False))

        # ---- 复盘 ----
        self.advance()  # → REVEAL
        status, reveal = self.request("GET", f"/api/rooms/{self.code}/reveal",
                                      token=self.players[1]["token"])
        self.assertEqual(status, 200, reveal)
        self.assertEqual(reveal["truth"]["murderer_name"], "顾明谦")
        scores = {r["nickname"]: r["score"] for r in reveal["results"]}
        self.assertEqual(scores[self.players[1]["nick"]], 0)   # 错误票 0 分
        for p in [self.players[0]] + self.players[2:]:
            self.assertEqual(scores[p["nick"]], 3)             # 真相票 3 分
        murderer_row = [r for r in reveal["results"] if r["was_murderer"]]
        self.assertEqual(len(murderer_row), 1)
        self.assertEqual(murderer_row[0]["character_name"], "顾明谦")
        # 战绩已结算（首次调用自动 finish_game）
        self.assertEqual(reveal["me_stats"]["games_played"], 1)

        # 再次获取 reveal：不重复结算
        status, reveal2 = self.request("GET", f"/api/rooms/{self.code}/reveal",
                                       token=self.players[1]["token"])
        self.assertEqual(status, 200)
        self.assertEqual(reveal2["me_stats"]["games_played"], 1)

        # 房间已 finished，重开后回 waiting
        status, room = self.request("POST", f"/api/rooms/{self.code}/restart",
                                    token=self.host["token"])
        self.assertEqual(status, 200, room)
        self.assertEqual(room["status"], "waiting")
        st = self.state(self.host)
        self.assertTrue(all(not s["ready"] for s in st["seats"]))

    def test_vote_rejected_before_vote_phase(self):
        self.request("POST", f"/api/rooms/{self.code}/start",
                     token=self.host["token"])
        status, res = self.request("POST", f"/api/rooms/{self.code}/vote", {
            "suspect": "gu-mingqian", "method": "x", "motive": "y",
        }, token=self.host["token"])
        self.assertEqual(status, 400)
        self.assertIn("投票", res["error"])

    def test_state_requires_membership(self):
        outsider_token, _ = self.auth(self.unique_nick("局外人"))
        status, res = self.request("GET", f"/api/rooms/{self.code}/state",
                                   token=outsider_token)
        self.assertEqual(status, 403)


class TestStatic(WebServerTestBase):
    def test_index_page(self):
        status, ctype, body = self.request("GET", "/", raw=True)
        self.assertEqual(status, 200)
        self.assertIn("text/html", ctype)
        self.assertIn("剧本杀".encode("utf-8"), body)

    def test_static_assets(self):
        for path, frag in (("/app.js", b"fetch"), ("/style.css", b"--bg")):
            status, _, body = self.request("GET", path, raw=True)
            self.assertEqual(status, 200)
            self.assertIn(frag, body)

    def test_path_traversal_blocked(self):
        status, _, _ = self.request("GET", "/../engine/models.py", raw=True)
        self.assertEqual(status, 404)


if __name__ == "__main__":
    unittest.main()

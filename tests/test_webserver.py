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
        for path, frag in (("/app.js", b"fetch"), ("/style.css", b"--bg"),
                           ("/debug.js", b"Game3DSceneBridge"),
                           ("/scene-dynamics.js", b"SceneDynamics")):
            status, _, body = self.request("GET", path, raw=True)
            self.assertEqual(status, 200)
            self.assertIn(frag, body)

    def test_debug_scene_entry_is_wired(self):
        status, _, page = self.request("GET", "/", raw=True)
        self.assertEqual(status, 200)
        self.assertIn(b'id="debug-modal"', page)
        self.assertIn(b'<script src="debug.js?v=20260725-map-v1"></script>', page)
        self.assertIn(b'<script src="scene-dynamics.js"></script>', page)
        self.assertIn(b'id="debug-scene-fx"', page)
        self.assertIn(b'id="xinghui-webgl"', page)
        self.assertIn(b'<script type="module" src="xinghui-3d.js"></script>', page)
        status, ctype, map_image = self.request(
            "GET", "/assets/bg/xinghui-academy-investigation-map-v1.png", raw=True)
        self.assertEqual(status, 200)
        self.assertIn("image/png", ctype)
        self.assertGreater(len(map_image), 1_000_000)
        self.assertIn(b'id="btn-enter-xinghui-3d"', page)
        self.assertIn(b'id="btn-open-game-3d"', page)
        status, _, script = self.request("GET", "/debug.js", raw=True)
        self.assertEqual(status, 200)
        for title in ("星辉学宫：曜晶失窃案", "青云门·断剑", "雾锁山庄",
                      "午夜直播间", "新月号列车"):
            self.assertIn(title.encode("utf-8"), script)
        self.assertIn("这里没有有用的线索……".encode("utf-8"), script)
        self.assertIn("【收录至线索簿】".encode("utf-8"), script)
        self.assertIn(b'class="debug-trigger"', script)
        self.assertNotIn(b"debug-interactable", script)
        self.assertNotIn(b"addEventListener(\"click\", () => investigate", script)
        for filename in ("default-investigator.png", "default-investigator-walk.png",
                         "default-investigator-investigate.png", "default-investigator-pickup.png"):
            status, ctype, avatar = self.request(
                "GET", f"/assets/avatars/debug/{filename}", raw=True)
            self.assertEqual(status, 200, filename)
            self.assertIn("image/png", ctype)
            self.assertGreater(len(avatar), 10_000)

        self.assertIn(b'id="debug-clue-popup"', page)
        self.assertIn("鼠标左键点击移动".encode("utf-8"), page)
        self.assertIn("点击人物交谈".encode("utf-8"), page)
        self.assertIn(b'class="debug-motion-ribbon"', page)
        self.assertIn(b"runSpeed: 6", script)
        self.assertIn(b"turnSpeed: 720", script)
        self.assertIn(b"setNavigationTargetFromPointer", script)
        self.assertNotIn("点击金色标记调查".encode("utf-8"), page)

    def test_path_traversal_blocked(self):
        status, _, _ = self.request("GET", "/../engine/models.py", raw=True)
        self.assertEqual(status, 404)


# 《星穹学院》choice 模式下 12 名玩家与角色的固定对应关系：
# cen-xinglan=观星者 wen-yanqing=星药师 yan-qiong=守卫 ling-lan=巡迹师(shoot) pei-yaoting=理事长(票权1.5)
# mo-yu/jin-ya/qi-yehang=蚀曜密社(mo-yu shoot) 其余为护星同盟平民
XINGQIONG_CHARS = ["cen-xinglan", "wen-yanqing", "yan-qiong", "ling-lan", "pei-yaoting", "liang-xingye",
               "ye-milu", "zhu-zhaolin", "mo-yu", "jin-ya", "qi-yehang", "gu-xingheng"]


@unittest.skip("旧版星穹学院阵营本已从在线剧本库归档")
class TestNightWeb(WebServerTestBase):
    """12 人阵营本《星穹学院》的夜晚机制 Web 端集成测试。"""

    def setUp(self):
        self.players = []
        for i in range(12):
            nick = self.unique_nick(f"夜玩家{i}")
            token, pid = self.auth(nick)
            self.players.append({"nick": nick, "token": token, "pid": pid})
        self.host = self.players[0]
        status, room = self.request("POST", "/api/rooms", {
            "script_id": "xingqiong-xueyuan", "assignment_mode": "choice",
        }, token=self.host["token"])
        self.assertEqual(status, 201, room)
        self.code = room["code"]
        for p in self.players[1:]:
            status, _ = self.request("POST", f"/api/rooms/{self.code}/join",
                                     token=p["token"])
            self.assertEqual(status, 200)
        for i, p in enumerate(self.players):
            status, res = self.request("POST", f"/api/rooms/{self.code}/character",
                                       {"character_id": XINGQIONG_CHARS[i]},
                                       token=p["token"])
            self.assertEqual(status, 200, res)
        for p in self.players:
            self.request("POST", f"/api/rooms/{self.code}/ready",
                         {"ready": True}, token=p["token"])
        status, res = self.request("POST", f"/api/rooms/{self.code}/start",
                                   token=self.host["token"])
        self.assertEqual(status, 200, res)
        self.by_char = {XINGQIONG_CHARS[i]: self.players[i] for i in range(12)}

    def state(self, player):
        status, data = self.request("GET", f"/api/rooms/{self.code}/state",
                                    token=player["token"])
        self.assertEqual(status, 200, data)
        return data

    def seat_of(self, st, nick):
        return next(s for s in st["seats"] if s["nickname"] == nick)

    def advance_raw(self):
        return self.request("POST", f"/api/rooms/{self.code}/advance",
                            token=self.host["token"])

    def advance(self):
        status, data = self.advance_raw()
        self.assertEqual(status, 200, data)
        return data

    def advance_until(self, phase, limit=40):
        for _ in range(limit):
            st = self.state(self.host)
            if st["phase"] == phase:
                return st
            self.advance()
        self.fail(f"未能推进到 {phase}")

    def night_action(self, player, scene_id, **kw):
        body = {"scene_id": scene_id}
        body.update(kw)
        return self.request("POST", f"/api/rooms/{self.code}/night/action",
                            body, token=player["token"])

    def current_scene(self):
        return (self.state(self.host).get("night") or {}).get("scene")

    def current_actors(self):
        return [p for p in self.players
                if (self.state(p).get("night") or {}).get("is_my_turn")]

    def vote(self, player, suspect):
        return self.request("POST", f"/api/rooms/{self.code}/vote",
                            {"suspect": suspect}, token=player["token"])

    def test_night_full_flow_privacy_exile_shoot(self):
        p = self.by_char
        self.advance_until("night")

        # ---- 夜晚视图：公开信息与私密信息 ----
        st = self.state(self.host)
        n = st["night"]
        self.assertTrue(st["night_enabled"])
        self.assertTrue(st["faction_mode"])
        self.assertEqual(n["night_no"], 1)
        self.assertGreaterEqual(len(n["events"]), 1)  # 夜晚事件公告全员可见
        # 阵营只告诉本人；队友名单仅蚀曜密社成员可见
        self.assertEqual(n["my_faction"], "护星同盟")
        self.assertNotIn("faction_mates", n)
        mo_yu_night = self.state(p["mo-yu"])["night"]
        self.assertEqual(mo_yu_night["my_faction"], "蚀曜密社")
        self.assertEqual(sorted(mo_yu_night["faction_mates"]),
                         sorted([p["mo-yu"]["nick"], p["jin-ya"]["nick"],
                                 p["qi-yehang"]["nick"]]))
        # 药水余量只有星药师本人可见
        self.assertNotIn("potions", self.state(p["gu-xingheng"])["night"])
        self.assertEqual(self.state(p["wen-yanqing"])["night"].get("potions"),
                         {"antidote": 1, "poison": 1})

        # ---- 逐场景行动（守卫/观星者可能被事件封锁，循环自适应）----
        inspected_msg = None
        seen = set()
        for _ in range(10):
            scene = self.current_scene()
            if scene is None:
                break
            sid = scene["id"]
            seen.add(sid)
            actors = self.current_actors()
            self.assertTrue(actors, f"场景 {sid} 没有行动者")
            if len(seen) == 1:
                # 权限：非行动者 403、场景 id 错误 400、非房间成员 403
                non_actor = next(pl for pl in self.players if pl not in actors)
                status, res = self.night_action(non_actor, sid,
                                                target=non_actor["nick"])
                self.assertEqual(status, 403, res)
                status, res = self.night_action(actors[0], "not-a-scene",
                                                target="x")
                self.assertEqual(status, 400, res)
                outsider, _ = self.auth(self.unique_nick("夜路人"))
                status, res = self.request(
                    "POST", f"/api/rooms/{self.code}/night/action",
                    {"scene_id": sid}, token=outsider)
                self.assertEqual(status, 403, res)
                # 行动者视图带 prompt 与 valid_targets；非行动者一律没有
                st_a = self.state(actors[0])["night"]
                self.assertIn("prompt", st_a["scene"])
                self.assertIn("valid_targets", st_a)
                st_o = self.state(non_actor)["night"]
                self.assertNotIn("prompt", st_o["scene"])
                self.assertNotIn("valid_targets", st_o)
                self.assertFalse(st_o["is_my_turn"])
            if sid == "guard":
                status, res = self.night_action(p["yan-qiong"], sid,
                                                target=p["gu-xingheng"]["nick"])
                self.assertEqual(status, 200, res)
                self.assertIn("守护", res["message"])
            elif sid == "seer":
                status, res = self.night_action(p["cen-xinglan"], sid,
                                                target=p["mo-yu"]["nick"])
                self.assertEqual(status, 200, res)
                self.assertIn("蚀曜密社", res["message"])  # 私密反馈只给本人
                inspected_msg = res["message"]
            elif sid == "witch":
                status, res = self.night_action(p["wen-yanqing"], sid, choice="none")
                self.assertEqual(status, 200, res)
            elif sid == "wolves":
                # 狼人协商：任一存活狼都是行动者，任意一人提交即可
                wolf_nicks = [pl["nick"] for pl in actors]
                self.assertIn(p["mo-yu"]["nick"], wolf_nicks)
                self.assertIn(p["jin-ya"]["nick"], wolf_nicks)
                status, res = self.night_action(p["mo-yu"], sid,
                                                target=p["liang-xingye"]["nick"])
                self.assertEqual(status, 200, res)
            else:
                self.fail(f"未知场景 {sid}")
        self.assertIn("wolves", seen)  # 狼人场景不会被事件封锁，一定出现

        # ---- 天亮：死讯公布、出局标记、隐私复查 ----
        st = self.state(self.host)
        n = st["night"]
        self.assertTrue(n["settled"])
        self.assertTrue(any(p["liang-xingye"]["nick"] in line for line in n["report"]),
                        n["report"])
        self.assertFalse(self.seat_of(st, p["liang-xingye"]["nick"])["alive"])
        if inspected_msg:
            for pl in self.players:  # 查验结果不进任何人的 state
                self.assertNotIn(
                    "仅你可见", json.dumps(self.state(pl), ensure_ascii=False))
        # 房主推进到天亮（第 2 轮搜证）
        self.advance()
        self.assertEqual(self.state(self.host)["phase"], "search")
        # 出局玩家搜证被拒
        status, _ = self.request("POST", f"/api/rooms/{self.code}/search",
                                 {"location_id": "anywhere"},
                                 token=p["liang-xingye"]["token"])
        self.assertIn(status, (400, 409))
        # 第 2 夜：出局玩家夜晚行动 → 403
        self.advance_until("night")
        scene = self.current_scene()
        if scene is not None:
            status, res = self.night_action(p["liang-xingye"], scene["id"],
                                            target=p["gu-xingheng"]["nick"])
            self.assertEqual(status, 403, res)
            self.assertIn("出局", res["error"])

        # ---- 放逐投票：无需手法动机、票权生效、狼王带走 ----
        self.advance_until("vote")
        self.assertTrue(self.state(self.host)["faction_mode"])
        for pl in self.players:
            if pl["nick"] == p["liang-xingye"]["nick"]:
                continue  # 已出局
            status, res = self.vote(pl, "mo-yu")
            self.assertEqual(status, 200, res)  # 空手投票（无手法动机）也受理
        status, _ = self.vote(p["liang-xingye"], "mo-yu")  # 出局者投票被拒
        self.assertIn(status, (400, 403, 409))
        # 非房主结算放逐 → 403
        status, _ = self.request("POST", f"/api/rooms/{self.code}/exile",
                                 token=p["gu-xingheng"]["token"])
        self.assertEqual(status, 403)
        # 房主结算：mo-yu 出局，等待发动「带走」
        status, res = self.request("POST", f"/api/rooms/{self.code}/exile",
                                   token=self.host["token"])
        self.assertEqual(status, 200, res)
        self.assertIn("放逐", res["message"])
        self.assertIn(p["mo-yu"]["nick"], res["message"])
        st = self.state(self.host)
        self.assertFalse(self.seat_of(st, p["mo-yu"]["nick"])["alive"])
        self.assertEqual(st["night"]["pending_shooter"], p["mo-yu"]["nick"])
        self.assertTrue(self.state(p["mo-yu"])["night"]["can_shoot"])
        self.assertFalse(st["night"]["can_shoot"])
        # 「带走」未发动前房主无法推进
        status, _ = self.advance_raw()
        self.assertIn(status, (400, 409))
        # 非本人抢跑 → 403；本人带走 ye-milu
        status, _ = self.request("POST", f"/api/rooms/{self.code}/night/shoot",
                                 {"target": p["ye-milu"]["nick"]},
                                 token=p["qi-yehang"]["token"])
        self.assertEqual(status, 403)
        status, res = self.request("POST", f"/api/rooms/{self.code}/night/shoot",
                                   {"target": p["ye-milu"]["nick"]},
                                   token=p["mo-yu"]["token"])
        self.assertEqual(status, 200, res)
        self.assertIn("带走", res["message"])

        # ---- 复盘：阵营胜负与全员阵营分布 ----
        self.advance()
        status, reveal = self.request("GET", f"/api/rooms/{self.code}/reveal",
                                      token=p["gu-xingheng"]["token"])
        self.assertEqual(status, 200, reveal)
        self.assertIn("night", reveal)
        self.assertEqual(reveal["night"]["factions"]["mo-yu"], "蚀曜密社")
        self.assertIn("护星同盟", reveal["night"]["winners"])
        self.assertTrue(reveal["night"]["win_reason"])
        rows = {r["nickname"]: r for r in reveal["results"]}
        self.assertEqual(rows[p["mo-yu"]["nick"]]["faction_name"], "蚀曜密社")
        self.assertFalse(rows[p["mo-yu"]["nick"]]["alive"])

    def test_exile_tie_no_death(self):
        """放逐平票：无人出局。"""
        self.advance_until("vote")
        for pl, target in [(self.players[0], "liang-xingye"), (self.players[1], "liang-xingye"),
                           (self.players[2], "ye-milu"), (self.players[3], "ye-milu")]:
            status, res = self.vote(pl, target)
            self.assertEqual(status, 200, res)
        status, res = self.request("POST", f"/api/rooms/{self.code}/exile",
                                   token=self.host["token"])
        self.assertEqual(status, 200, res)
        self.assertIn("平票", res["message"])
        st = self.state(self.host)
        self.assertTrue(self.seat_of(st, self.by_char["liang-xingye"]["nick"])["alive"])
        self.assertTrue(self.seat_of(st, self.by_char["ye-milu"]["nick"])["alive"])

    def test_exile_vote_weight(self):
        """理事长票权 1.5：2.5 票 vs 2.0 票，权重决定放逐结果。"""
        self.advance_until("vote")
        for pl, target in [(self.by_char["pei-yaoting"], "liang-xingye"),  # 理事长 1.5
                           (self.by_char["cen-xinglan"], "liang-xingye"),  # 1.0 → 计 2.5
                           (self.by_char["wen-yanqing"], "ye-milu"),
                           (self.by_char["yan-qiong"], "ye-milu")]:  # → 计 2.0
            status, res = self.vote(pl, target)
            self.assertEqual(status, 200, res)
        status, res = self.request("POST", f"/api/rooms/{self.code}/exile",
                                   token=self.host["token"])
        self.assertEqual(status, 200, res)
        self.assertIn("放逐", res["message"])
        self.assertNotIn("平票", res["message"])
        self.assertIn(self.by_char["liang-xingye"]["nick"], res["message"])
        st = self.state(self.host)
        self.assertFalse(self.seat_of(st, self.by_char["liang-xingye"]["nick"])["alive"])
        self.assertTrue(self.seat_of(st, self.by_char["ye-milu"]["nick"])["alive"])


class TestEventNightOldScript(WebServerTestBase):
    """旧剧本（无场景行动的事件型夜晚）：展示事件后房主直接推进。"""

    def setUp(self):
        self.players = []
        for i in range(5):
            nick = self.unique_nick(f"旧夜玩家{i}")
            token, pid = self.auth(nick)
            self.players.append({"nick": nick, "token": token, "pid": pid})
        self.host = self.players[0]
        status, room = self.request("POST", "/api/rooms", {
            "script_id": "wusuo-shanzhuang", "assignment_mode": "random",
        }, token=self.host["token"])
        self.assertEqual(status, 201, room)
        self.code = room["code"]
        for p in self.players[1:]:
            self.request("POST", f"/api/rooms/{self.code}/join", token=p["token"])
        for p in self.players:
            self.request("POST", f"/api/rooms/{self.code}/ready",
                         {"ready": True}, token=p["token"])
        status, res = self.request("POST", f"/api/rooms/{self.code}/start",
                                   token=self.host["token"])
        self.assertEqual(status, 200, res)

    def state(self, player):
        status, data = self.request("GET", f"/api/rooms/{self.code}/state",
                                    token=player["token"])
        self.assertEqual(status, 200, data)
        return data

    def advance_until(self, phase, limit=30):
        for _ in range(limit):
            st = self.state(self.host)
            if st["phase"] == phase:
                return st
            status, data = self.request("POST", f"/api/rooms/{self.code}/advance",
                                        token=self.host["token"])
            self.assertEqual(status, 200, data)
        self.fail(f"未能推进到 {phase}")

    def test_event_only_night_passthrough(self):
        st = self.advance_until("night")
        # 事件型夜晚：无场景行动，直接结算，展示事件文本
        self.assertTrue(st["night_enabled"])
        self.assertFalse(st["faction_mode"])
        n = st["night"]
        self.assertTrue(n["settled"])
        self.assertIsNone(n.get("scene"))
        self.assertGreaterEqual(len(n["events"]), 1)
        # 夜晚行动端点：没有可行动场景 → 409
        status, res = self.request("POST", f"/api/rooms/{self.code}/night/action",
                                   {"scene_id": "guard"}, token=self.host["token"])
        self.assertEqual(status, 409, res)
        # 房主直接推进到下一轮搜证
        status, data = self.request("POST", f"/api/rooms/{self.code}/advance",
                                    token=self.host["token"])
        self.assertEqual(status, 200, data)
        st = self.state(self.host)
        self.assertEqual(st["phase"], "search")
        self.assertEqual(st["round"], 2)
        # 非阵营模式：投票仍强制要求手法与动机
        self.advance_until("vote")
        status, res = self.request("POST", f"/api/rooms/{self.code}/vote",
                                   {"suspect": "gu-mingqian"},
                                   token=self.host["token"])
        self.assertEqual(status, 400, res)


if __name__ == "__main__":
    unittest.main()

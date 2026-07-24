# -*- coding: utf-8 -*-
"""jubensha Web 房间服务器（纯标准库 http.server）。

    python -m webserver --host 0.0.0.0 --port 8000

玩家用各自手机浏览器访问同一局域网地址即可联机游戏。
安全提示：无 HTTPS、无 CSRF 防护，仅限可信局域网使用。

隐私红线（务必保持）：任何响应都不得包含 truth 字段、其他角色的
private_script / secrets / goals / is_murderer。所有角色序列化必须
经过 _public_character / _private_character 两个白名单函数。

夜晚机制的额外红线：场景可行动名单不外发；prompt 只给当前行动者；
阵营只告诉本人；同阵营队友名单仅「集体行动阵营」（如暗黑势力）成员可见；
药水余量只给用药者本人；查验结果只在行动响应里返回，绝不进入 state。
"""
from __future__ import annotations

import json
import mimetypes
import random
import re
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from engine.engine import GameError
from engine.loader import ScriptValidationError, load_script
from engine.models import Phase
from engine.players import (
    NicknameTakenError,
    PlayerAccount,
    PlayerError,
    PlayerNotFoundError,
    PlayerStore,
)
from engine.room import MODE_NAMES, STATUS_NAMES, Room, RoomError, RoomManager

from .sessions import SessionStore

PROJECT_ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = Path(__file__).resolve().parent / "static"
ROOM_CODE_RE = re.compile(r"^/api/rooms/([A-Za-z0-9]{6})(?:/([a-z_]+(?:/[a-z_]+)?))?/?$")


def lan_ip() -> str:
    """探测本机局域网 IP（用于打印给手机玩家）。"""
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.connect(("8.8.8.8", 80))
        return sock.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        sock.close()


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        self.status = status
        super().__init__(message)
        self.message = message


def map_domain_error(exc: Exception) -> tuple[int, str]:
    """把领域异常映射为 (HTTP 状态码, 中文消息)。"""
    msg = str(exc)
    if "不存在" in msg:
        return 404, msg
    if "只有房主" in msg or "你不在这个房间" in msg:
        return 403, msg
    if ("已满" in msg or "已经" in msg or "重开" in msg or "结算" in msg
            or "已被" in msg):
        return 409, msg
    return 400, msg


# ---------------------------------------------------------------------------
# 序列化（隐私白名单）
# ---------------------------------------------------------------------------

def stats_json(account: PlayerAccount) -> dict:
    s = account.stats
    return {
        "games_played": s.games_played,
        "games_as_murderer": s.games_as_murderer,
        "votes_correct_murderer": s.votes_correct_murderer,
        "votes_correct_method": s.votes_correct_method,
        "votes_correct_motive": s.votes_correct_motive,
        "total_score": s.total_score,
        "best_score": s.best_score,
        "win_rate": round(s.win_rate, 4),
        "accuracy": round(s.accuracy, 4),
        "average_score": round(s.average_score, 2),
    }


def script_summary_json(script, bgm: bool = False) -> dict:
    """剧本公开信息（绝不含 truth / characters 私密内容）。"""
    m = script.meta
    return {
        "id": m.id,
        "title": m.title,
        "players": {"min": m.players_min, "max": m.players_max},
        "duration_minutes": m.duration_minutes,
        "difficulty": m.difficulty,
        "tags": m.tags,
        "description": m.description,
        "bgm": bgm,
    }


def story_has_bgm(script_path) -> bool:
    """该剧本目录下是否有 bgm.mp3。"""
    return (Path(script_path).parent / "bgm.mp3").is_file()


def _public_character(char) -> dict:
    """所有玩家可见的角色信息（白名单字段，绝无私密内容）。"""
    return {
        "character_id": char.id,
        "name": char.name,
        "age": char.age,
        "gender": char.gender,
        "public_intro": char.public_intro,
    }


def _private_character(char) -> dict:
    """仅扮演者本人可见的完整角色信息。"""
    data = _public_character(char)
    data.update({
        "private_script": char.private_script,
        "secrets": char.secrets,
        "goals": char.goals,
    })
    return data


def _clue_public(clue, script, found_by: str, is_mine: bool) -> dict:
    loc = script.find_location(clue.location)
    return {
        "id": clue.id,
        "name": clue.name,
        "location_id": clue.location,
        "location_name": loc.name if loc else clue.location,
        "found_by": found_by,
        "is_mine": is_mine,
    }


def _clue_full(clue, script) -> dict:
    loc = script.find_location(clue.location)
    return {
        "id": clue.id,
        "name": clue.name,
        "content": clue.content,
        "location_id": clue.location,
        "location_name": loc.name if loc else clue.location,
        "is_key_evidence": clue.is_key_evidence,
    }


def room_summary_json(room: Room) -> dict:
    script = room.script
    return {
        "code": room.code,
        "script_id": script.meta.id,
        "script_title": script.meta.title,
        "assignment_mode": room.assignment_mode,
        "mode_name": MODE_NAMES[room.assignment_mode],
        "status": room.status,
        "status_name": STATUS_NAMES[room.status],
        "seats": len(room.seats),
        "players_min": script.meta.players_min,
        "players_max": script.meta.players_max,
    }


def _night_view(room: Room, viewer: PlayerAccount, engine, me_player) -> dict:
    """按 viewer 裁剪的夜晚信息（隐私规则见模块 docstring）。"""
    script = room.script
    night_cfg = script.night
    ns = engine.state.night
    view: dict = {
        "night_no": ns.night_no,
        # 事件公告只在夜晚阶段展示；死讯/放逐公告（report）公开可查
        "events": (engine.night_event_report()
                   if engine.state.phase == Phase.NIGHT else []),
        "report": engine.night_report(),
        "settled": ns.settled,
        "pending_shooter": engine.pending_shooter(),
    }
    view["can_shoot"] = view["pending_shooter"] == viewer.nickname
    if view["can_shoot"]:
        view["shoot_targets"] = [p.name for p in engine.alive_players()]

    my_char = script.find_character(me_player.character_id)
    if engine.faction_mode:
        if my_char.faction:
            view["my_faction"] = night_cfg.factions[my_char.faction].name
        view["my_vote_weight"] = my_char.vote_weight
        # 只有「集体行动阵营」（actor_faction 场景，如暗黑势力）的成员互见彼此
        if my_char.faction and any(
                s.actor_faction == my_char.faction for s in night_cfg.scenes):
            view["faction_mates"] = [
                p.name for p in engine.state.players
                if script.find_character(p.character_id).faction == my_char.faction
            ]
    # 用药者随时可见自己的药水余量（其他人一律看不到）
    if my_char.night_role and any(
            s.action == "potion" and s.actor_role == my_char.night_role
            for s in night_cfg.scenes):
        view["potions"] = dict(ns.potions_left)

    if engine.state.phase == Phase.NIGHT and not ns.settled:
        info = engine.current_night_scene()
        if info is not None:
            scene = info.scene
            entry = {"id": scene.id, "name": scene.name, "action": scene.action}
            view["scene"] = entry
            is_my_turn = me_player.alive and viewer.nickname in info.actors
            view["is_my_turn"] = is_my_turn
            if is_my_turn:
                entry["prompt"] = info.prompt  # prompt 只给行动者本人
                view["valid_targets"] = engine.valid_targets(
                    viewer.nickname, scene.id)
    if engine.state.phase == Phase.VOTE and engine.faction_mode:
        view["exile_resolved"] = ns.exile_resolved
    return view


def build_state(room: Room, viewer: PlayerAccount) -> dict:
    """按 viewer 裁剪的房间状态。隐私规则见模块 docstring。"""
    script = room.script
    engine = room.engine
    seat = room.seat_of(viewer.player_id)
    if seat is None:
        raise RoomError("你不在这个房间里")

    started = engine is not None
    has_bgm = story_has_bgm(room.script_path)
    state: dict = {
        "code": room.code,
        "status": room.status,
        "status_name": STATUS_NAMES[room.status],
        "assignment_mode": room.assignment_mode,
        "mode_name": MODE_NAMES[room.assignment_mode],
        "host_id": room.host_id,
        "script": script_summary_json(script, bgm=has_bgm),
        "script_id": script.meta.id,
        "bgm": has_bgm,
        "search_rounds": script.rules.search_rounds,
        "searches_per_round": script.rules.searches_per_round,
        "phase": engine.state.phase.value if started else "waiting",
        "phase_text": (STATUS_NAMES[room.status] if room.status == "finished"
                       else (engine.phase_description() if started else "等待开局")),
        "round": engine.state.round if started else 0,
        "chat": room.chat[-50:],
        "seats": [],
        # 角色公开卡（选角/投票都要用；只含公开信息，任何阶段可见）
        "characters": [_public_character(c) for c in script.characters],
        "me": {
            "player_id": viewer.player_id,
            "nickname": viewer.nickname,
            "is_host": room.host_id == viewer.player_id,
            "ready": seat.ready,
        },
    }

    for s in room.seats:
        entry = {
            "player_id": s.player_id,
            "nickname": s.nickname,
            "ready": s.ready,
            "is_host": s.player_id == room.host_id,
            "is_me": s.player_id == viewer.player_id,
            "character": None,
        }
        if started:
            # 存活/出局状态全员可见
            ep = next((p for p in engine.state.players
                       if p.name == s.nickname), None)
            entry["alive"] = ep.alive if ep is not None else True
        if s.character_id:
            char = script.find_character(s.character_id)
            if char is not None:
                if started:
                    # 游戏开始后，他人角色只给公开信息
                    entry["character"] = _public_character(char)
                else:
                    entry["character"] = {
                        "character_id": char.id,
                        "name": char.name,
                    }
        state["seats"].append(entry)

    if not started:
        return state

    # ---- 游戏开始后 ----
    me_player = engine.get_player(viewer.nickname)
    my_char = script.find_character(me_player.character_id)
    state["me"]["character"] = _private_character(my_char)
    state["me"]["searches_left"] = me_player.searches_left
    state["me"]["my_clues"] = [
        _clue_full(c, script) for c in engine.clues_of(viewer.nickname)
    ]
    state["me"]["my_vote"] = (
        {"suspect": me_player.vote.suspect,
         "method": me_player.vote.method,
         "motive": me_player.vote.motive}
        if me_player.vote is not None else None
    )

    # 公开信息：背景、公开时间线、可搜地点
    state["background"] = script.meta.background
    state["public_timeline"] = [
        {"time": e.time, "event": e.event} for e in engine.public_timeline()
    ]
    state["locations"] = [
        {
            "id": loc.id,
            "name": loc.name,
            "description": loc.description,
            "found_count": sum(
                1 for c in script.clues
                if c.location == loc.id and c.id in engine.state.found_clue_ids
            ),
        }
        for loc in script.locations
    ]

    # 全场已发现线索（谁在哪发现了什么；内容只有发现者本人可见）
    found = []
    for p in engine.state.players:
        for cid in p.discovered_clues:
            clue = script.find_clue(cid)
            if clue is None:
                continue
            found.append(_clue_public(clue, script, p.name,
                                      p.name == viewer.nickname))
    state["found_clues"] = found

    # 投票进度（只给数量，不给内容）
    total = len(engine.state.players)
    submitted = sum(1 for p in engine.state.players if p.vote is not None)
    state["votes"] = {"submitted": submitted, "total": total}

    # ---- 夜晚机制（未配置 night 的剧本行为与旧版完全一致）----
    state["me"]["alive"] = me_player.alive
    state["night_enabled"] = engine.night_enabled
    state["faction_mode"] = engine.faction_mode
    if engine.night_enabled:
        state["night"] = _night_view(room, viewer, engine, me_player)
    return state


def build_reveal(room: Room, viewer: PlayerAccount) -> dict:
    """复盘数据（仅 REVEAL/END 后可取；此处公开 truth 是合法行为）。"""
    engine = room.engine
    script = room.script
    reveal = engine.get_reveal()
    truth = script.truth
    murderer = script.find_character(truth.murderer)

    results = []
    for p in engine.state.players:
        char = script.find_character(p.character_id)
        hits = reveal.vote_hits.get(p.name, (False, False, False))
        vote = None
        if p.vote is not None:
            suspect = script.find_character(p.vote.suspect)
            vote = {
                "suspect_id": p.vote.suspect,
                "suspect_name": suspect.name if suspect else p.vote.suspect,
                "method": p.vote.method,
                "motive": p.vote.motive,
            }
        results.append({
            "nickname": p.name,
            "character_id": char.id,
            "character_name": char.name,
            "was_murderer": char.is_murderer,
            "alive": p.alive,
            "score": reveal.scores.get(p.name, 0),
            "hits": list(hits),
            "vote": vote,
        })
    results.sort(key=lambda r: -r["score"])
    data = {
        "truth": {
            "murderer_id": truth.murderer,
            "murderer_name": murderer.name,
            "method": truth.method,
            "motive": truth.motive,
            "full_story": truth.full_story,
        },
        "key_evidence": [
            {"id": c.id, "name": c.name, "content": c.content}
            for c in reveal.key_evidence
        ],
        "results": results,
        "me_stats": stats_json(viewer),
    }
    # 阵营夜晚模式：复盘时公布胜负与全员阵营分布
    if engine.faction_mode and engine.state.night is not None:
        data["night"] = {
            "winners": reveal.night_winners,
            "win_reason": reveal.night_win_reason,
            "factions": reveal.night_factions,
        }
        for row in results:
            row["faction_name"] = reveal.night_factions.get(row["character_id"])
    return data


# ---------------------------------------------------------------------------
# 应用状态
# ---------------------------------------------------------------------------

class WebApp:
    def __init__(self, data_dir: str | Path, stories_dir: str | Path,
                 seed: int | None = None):
        self.data_dir = Path(data_dir)
        self.store = PlayerStore(self.data_dir / "players.json")
        self.sessions = SessionStore(self.data_dir / "sessions.json")
        self.rooms = RoomManager(random.Random(seed))
        self.stories_dir = Path(stories_dir)
        self.lock = threading.RLock()

    def scan_scripts(self) -> list[tuple[str, Path, object]]:
        found = []
        if self.stories_dir.is_dir():
            for path in sorted(self.stories_dir.glob("*/script.json")):
                try:
                    script = load_script(path)
                except ScriptValidationError:
                    continue
                found.append((script.meta.id, path, script))
        return found

    def find_script_path(self, script_id: str) -> Path:
        for sid, path, _ in self.scan_scripts():
            if sid == script_id:
                return path
        raise RoomError(f"剧本不存在: {script_id}")


# ---------------------------------------------------------------------------
# HTTP 层
# ---------------------------------------------------------------------------

class WebServer:
    def __init__(self, host: str = "0.0.0.0", port: int = 8000,
                 data_dir: str | Path | None = None,
                 stories_dir: str | Path | None = None,
                 seed: int | None = None):
        self.app = WebApp(
            data_dir or (PROJECT_ROOT / "data"),
            stories_dir or (PROJECT_ROOT / "stories"),
            seed=seed,
        )
        self.httpd = ThreadingHTTPServer((host, port), _make_handler(self.app))
        self.host, self.port = self.httpd.server_address[:2]

    def serve_forever(self) -> None:
        self.httpd.serve_forever()

    def shutdown(self) -> None:
        self.httpd.shutdown()

    def server_close(self) -> None:
        self.httpd.server_close()


def create_server(host: str = "127.0.0.1", port: int = 0, **kwargs) -> WebServer:
    """创建服务器（测试可用 port=0 让系统分配端口）。"""
    return WebServer(host, port, **kwargs)


def _make_handler(app: WebApp):

    class Handler(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, fmt, *args):  # 保持控制台干净
            pass

        # ---------------- 基础工具 ----------------

        def _send_json(self, obj, status: int = 200) -> None:
            body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(body)

        def _error(self, status: int, message: str) -> None:
            self._send_json({"error": message}, status)

        def _read_body(self) -> dict:
            length = int(self.headers.get("Content-Length") or 0)
            if length <= 0:
                return {}
            raw = self.rfile.read(length)
            try:
                data = json.loads(raw.decode("utf-8"))
            except (json.JSONDecodeError, UnicodeDecodeError):
                raise ApiError(400, "请求体不是合法的 JSON")
            if not isinstance(data, dict):
                raise ApiError(400, "请求体必须是 JSON 对象")
            return data

        def _auth(self) -> PlayerAccount:
            header = self.headers.get("Authorization", "")
            token = header[7:].strip() if header.startswith("Bearer ") else ""
            player_id = app.sessions.resolve(token) if token else None
            if not player_id:
                raise ApiError(401, "未登录或登录已过期，请重新进入")
            try:
                return app.store.get_by_id(player_id)
            except PlayerNotFoundError:
                raise ApiError(401, "账户不存在，请重新登录")

        # ---------------- 分发 ----------------

        def do_GET(self):
            self._dispatch("GET")

        def do_POST(self):
            self._dispatch("POST")

        def _dispatch(self, method: str) -> None:
            try:
                path = self.path.split("?", 1)[0]
                if path.startswith("/api/"):
                    with app.lock:
                        self._handle_api(method, path)
                elif method == "GET":
                    self._handle_static(path)
                else:
                    self._error(404, "页面不存在")
            except ApiError as e:
                self._error(e.status, e.message)
            except (RoomError, GameError, PlayerError) as e:
                status, msg = map_domain_error(e)
                self._error(status, msg)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:  # 兜底：不把堆栈暴露给客户端
                self._error(500, f"服务器内部错误（{type(e).__name__}）")

        # ---------------- 静态文件 ----------------

        def _handle_static(self, path: str) -> None:
            rel = "index.html" if path in ("/", "") else path.lstrip("/")
            target = (STATIC_DIR / rel).resolve()
            if not str(target).startswith(str(STATIC_DIR)) or not target.is_file():
                self._error(404, "页面不存在")
                return
            ctype = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
            if target.suffix == ".js":
                ctype = "text/javascript"
            body = target.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", f"{ctype}; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        # ---------------- API ----------------

        def _handle_api(self, method: str, path: str) -> None:
            if path == "/api/auth" and method == "POST":
                self._api_auth()
                return
            if path.startswith("/api/stories/"):
                # BGM 路由免认证（登录页也可试听）；id 只允许字母数字连字符
                m = re.fullmatch(r"/api/stories/([a-z0-9]+(?:-[a-z0-9]+)*)/bgm", path)
                if m and method == "GET":
                    self._api_bgm(m.group(1))
                else:
                    self._error(404, "接口不存在")
                return
            account = self._auth()

            if path == "/api/me" and method == "GET":
                self._send_json({
                    "player_id": account.player_id,
                    "nickname": account.nickname,
                    "created_at": account.created_at,
                    "stats": stats_json(account),
                })
                return
            if path == "/api/scripts" and method == "GET":
                self._send_json({
                    "scripts": [script_summary_json(s, bgm=story_has_bgm(p))
                                for _, p, s in app.scan_scripts()]
                })
                return
            if path == "/api/rooms" and method == "POST":
                self._api_create_room(account)
                return
            if path == "/api/rooms" and method == "GET":
                waiting = [r for r in app.rooms.list_rooms() if r.status == "waiting"]
                self._send_json({"rooms": [room_summary_json(r) for r in waiting]})
                return

            m = ROOM_CODE_RE.match(path)
            if m:
                code, action = m.group(1).upper(), m.group(2)
                self._handle_room_action(method, code, action, account)
                return
            self._error(404, "接口不存在")

        def _api_auth(self) -> None:
            body = self._read_body()
            nickname = str(body.get("nickname", "")).strip()
            if not nickname:
                raise ApiError(400, "昵称不能为空")
            if len(nickname) > 20:
                raise ApiError(400, "昵称太长（最多 20 字）")
            try:
                account = app.store.get_by_nickname(nickname)
                registered = True
            except PlayerNotFoundError:
                try:
                    account = app.store.register(nickname)
                except NicknameTakenError:  # 并发下极小概率撞名
                    account = app.store.get_by_nickname(nickname)
                registered = False
            token = app.sessions.create_token(account.player_id)
            self._send_json({
                "player_id": account.player_id,
                "nickname": account.nickname,
                "token": token,
                "registered": registered,
                "stats": stats_json(account),
            })

        def _api_bgm(self, script_id: str) -> None:
            """GET /api/stories/{script_id}/bgm —— 流式返回 bgm.mp3。"""
            for sid, path, _ in app.scan_scripts():
                if sid == script_id:
                    bgm_path = path.parent / "bgm.mp3"
                    if bgm_path.is_file():
                        self._stream_file(bgm_path, "audio/mpeg")
                        return
                    break
            raise ApiError(404, "该剧本没有 BGM 音频")

        def _stream_file(self, target: Path, ctype: str) -> None:
            size = target.stat().st_size
            self.send_response(200)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(size))
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Cache-Control", "public, max-age=3600")
            self.end_headers()
            with open(target, "rb") as f:
                while True:
                    chunk = f.read(65536)
                    if not chunk:
                        break
                    self.wfile.write(chunk)

        def _api_create_room(self, account: PlayerAccount) -> None:
            body = self._read_body()
            script_id = str(body.get("script_id", "")).strip()
            mode = str(body.get("assignment_mode", "random")).strip()
            script_path = app.find_script_path(script_id)
            room = app.rooms.create_room(account, script_path, mode)
            self._send_json(room_summary_json(room), status=201)

        def _handle_room_action(self, method, code, action, account) -> None:
            if method != "POST" and action not in ("state", "reveal"):
                raise ApiError(405, "该接口只支持 POST")
            if action == "join":
                room = app.rooms.join_room(code, account)
                self._send_json(room_summary_json(room))
            elif action == "leave":
                app.rooms.leave_room(code, account.player_id)
                self._send_json({"ok": True, "message": "已离开房间"})
            elif action == "ready":
                body = self._read_body()
                ready = bool(body.get("ready", True))
                room = app.rooms.set_ready(code, account.player_id, ready)
                self._send_json({"ok": True, "ready": ready})
            elif action == "character":
                self._api_choose_character(code, account)
            elif action == "start":
                engine = app.rooms.start_game(code, account.player_id)
                self._send_json({
                    "ok": True,
                    "phase": engine.state.phase.value,
                    "message": "游戏已开始！房主可推进阶段。",
                })
            elif action == "kick":
                body = self._read_body()
                app.rooms.kick(code, account.player_id,
                               str(body.get("target_player_id", "")))
                self._send_json({"ok": True, "message": "已移出房间"})
            elif action == "state" and method == "GET":
                room = app.rooms.get_room(code)
                self._send_json(build_state(room, account))
            elif action == "advance":
                room = app.rooms.get_room(code)
                if room.host_id != account.player_id:
                    raise RoomError("只有房主可以推进阶段")
                if room.engine is None:
                    raise RoomError("尚未开局，无法推进阶段")
                text = room.engine.advance()
                self._send_json({
                    "ok": True,
                    "phase": room.engine.state.phase.value,
                    "phase_text": text,
                })
            elif action == "search":
                self._api_search(code, account)
            elif action == "chat":
                body = self._read_body()
                entry = app.rooms.post_chat(code, account.player_id,
                                            body.get("message", ""))
                self._send_json({"ok": True, "entry": entry})
            elif action == "vote":
                self._api_vote(code, account)
            elif action == "night/action":
                self._api_night_action(code, account)
            elif action == "night/skip":
                self._api_night_skip(code, account)
            elif action == "night/shoot":
                self._api_night_shoot(code, account)
            elif action == "exile":
                self._api_exile(code, account)
            elif action == "reveal" and method == "GET":
                self._api_reveal(code, account)
            elif action == "restart":
                room = app.rooms.reset_room(code, account.player_id)
                self._send_json(room_summary_json(room))
            elif action in ("state", "reveal"):
                raise ApiError(405, "该接口只支持 GET")
            else:
                self._error(404, "接口不存在")

        def _api_choose_character(self, code, account) -> None:
            body = self._read_body()
            character_id = str(body.get("character_id", "")).strip()
            target_id = body.get("target_player_id")
            room = app.rooms.get_room(code)
            if target_id:
                # host 模式：房主为指定玩家指派
                app.rooms.assign_character(
                    code, account.player_id, str(target_id), character_id)
                self._send_json({"ok": True, "message": "已指派角色"})
            else:
                app.rooms.choose_character(code, account.player_id, character_id)
                char = room.script.find_character(character_id)
                self._send_json({"ok": True,
                                 "message": f"已选择角色【{char.name}】"})

        def _api_search(self, code, account) -> None:
            room = app.rooms.get_room(code)
            if room.engine is None:
                raise RoomError("尚未开局，不能搜证")
            body = self._read_body()
            location_id = str(body.get("location_id", "")).strip()
            result = room.engine.search(account.nickname, location_id)
            self._send_json({
                "message": result.message,
                "searches_left": result.searches_left,
                "clue": (_clue_full(result.clue, room.script)
                         if result.clue else None),
            })

        def _api_vote(self, code, account) -> None:
            room = app.rooms.get_room(code)
            if room.engine is None:
                raise RoomError("尚未开局，不能投票")
            body = self._read_body()
            msg = room.engine.submit_vote(
                account.nickname,
                str(body.get("suspect", "")).strip(),
                str(body.get("method", "")).strip(),
                str(body.get("motive", "")).strip(),
            )
            self._send_json({"ok": True, "message": msg})

        def _api_reveal(self, code, account) -> None:
            room = app.rooms.get_room(code)
            if room.seat_of(account.player_id) is None:
                raise RoomError("你不在这个房间里")
            if room.engine is None or room.engine.state.phase not in (
                    Phase.REVEAL, Phase.END):
                raise ApiError(409, "还未到复盘阶段，先继续游戏吧")
            if room.status == "playing":
                # 首次调用自动结算战绩
                app.rooms.finish_game(code, app.store)
            self._send_json(build_reveal(room, account))

        # ---------------- 夜晚机制 ----------------

        def _night_room(self, code, account) -> Room:
            """夜晚端点公共校验：房间存在、本人在房内、已开局。"""
            room = app.rooms.get_room(code)
            if room.seat_of(account.player_id) is None:
                raise RoomError("你不在这个房间里")
            if room.engine is None:
                raise RoomError("尚未开局，不能进行夜晚行动")
            return room

        def _check_night_actor(self, room, account, scene_id: str):
            """校验当前正轮到该玩家在 scene_id 场景行动（出局/非行动者 403）。"""
            engine = room.engine
            info = engine.current_night_scene()
            if info is None:
                raise ApiError(409, "当前没有可行动的夜晚场景")
            if scene_id != info.scene.id:
                raise ApiError(
                    400, f"当前进行的是「{info.scene.name}」（{info.scene.id}）")
            me = engine.get_player(account.nickname)
            if not me.alive:
                raise ApiError(403, "你已经出局，不能行动")
            if account.nickname not in info.actors:
                raise ApiError(403, "现在不是你的行动时间，请闭眼等待")
            return engine, info

        def _api_night_action(self, code, account) -> None:
            room = self._night_room(code, account)
            body = self._read_body()
            scene_id = str(body.get("scene_id", "")).strip()
            engine, _ = self._check_night_actor(room, account, scene_id)
            target = body.get("target")
            choice = body.get("choice")
            msg = engine.submit_night_action(
                account.nickname, scene_id,
                target=str(target).strip() if target is not None else None,
                choice=str(choice).strip() if choice is not None else None,
            )
            # message 可能含查验结果等私密反馈，只返回给行动者本人
            self._send_json({"ok": True, "message": msg})

        def _api_night_skip(self, code, account) -> None:
            room = self._night_room(code, account)
            body = self._read_body()
            scene_id = str(body.get("scene_id", "")).strip()
            engine, _ = self._check_night_actor(room, account, scene_id)
            msg = engine.skip_night_scene(scene_id)
            self._send_json({"ok": True, "message": msg})

        def _api_night_shoot(self, code, account) -> None:
            room = self._night_room(code, account)
            engine = room.engine
            shooter = engine.pending_shooter()
            if shooter is None:
                raise ApiError(409, "当前没有待发动的「带走」技能")
            if shooter != account.nickname:
                raise ApiError(403, f"现在轮到 {shooter} 发动技能")
            body = self._read_body()
            msg = engine.submit_death_shot(
                account.nickname, str(body.get("target", "")).strip())
            self._send_json({"ok": True, "message": msg})

        def _api_exile(self, code, account) -> None:
            """房主结算放逐投票（阵营模式 VOTE 阶段；沿用房主即 DM 模式）。"""
            room = app.rooms.get_room(code)
            if room.seat_of(account.player_id) is None:
                raise RoomError("你不在这个房间里")
            if room.host_id != account.player_id:
                raise RoomError("只有房主可以结算放逐投票")
            if room.engine is None:
                raise RoomError("尚未开局，不能结算放逐投票")
            msg = room.engine.resolve_exile()
            self._send_json({"ok": True, "message": msg})

    return Handler

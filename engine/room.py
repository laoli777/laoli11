# -*- coding: utf-8 -*-
"""房间大厅：开局前的组织管理。

房间是运行时状态，不持久化。RoomManager 构造时可注入 random.Random，
保证房间码生成与随机分配在测试中可复现。
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field, replace
from datetime import datetime, timezone
from pathlib import Path

from .engine import GameError, MurderMysteryEngine
from .loader import ScriptValidationError, load_script
from .models import Phase, Script
from .players import PlayerAccount, PlayerNotFoundError, PlayerStore

# 房间码字符集：排除易混淆的 0/O/1/I/L
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
CODE_LENGTH = 6

ASSIGNMENT_MODES = ("random", "choice", "host")
MODE_NAMES = {"random": "随机分配", "choice": "玩家自选", "host": "房主指派"}
STATUS_NAMES = {"waiting": "等待中", "playing": "游戏中", "finished": "已结束"}


class RoomError(Exception):
    """房间操作错误（错误信息面向玩家，使用中文）。"""


@dataclass
class RoomSeat:
    """房间座位。"""

    player_id: str
    nickname: str
    ready: bool = False
    character_id: str | None = None


@dataclass
class Room:
    """一个房间。"""

    code: str
    host_id: str
    script_path: str
    seats: list[RoomSeat]
    assignment_mode: str  # random / choice / host
    status: str = "waiting"  # waiting / playing / finished
    created_at: str = ""
    script: Script | None = field(default=None, repr=False)
    engine: MurderMysteryEngine | None = field(default=None, repr=False)
    chat: list[dict] = field(default_factory=list, repr=False)  # 房间聊天记录

    def seat_of(self, player_id: str) -> RoomSeat | None:
        for s in self.seats:
            if s.player_id == player_id:
                return s
        return None


class RoomManager:
    """房间的创建、加入、分配、开局与结算。"""

    def __init__(self, rng: random.Random | None = None):
        self.rng = rng if rng is not None else random.Random()
        self._rooms: dict[str, Room] = {}

    # ------------------------------------------------------------------
    # 基础查询
    # ------------------------------------------------------------------

    def get_room(self, code: str) -> Room:
        room = self._rooms.get(str(code).strip().upper())
        if room is None:
            raise RoomError(f"房间不存在: {code}（请检查房间码是否输入正确）")
        return room

    def list_rooms(self) -> list[Room]:
        """供大厅展示：等待中的房间排前面。"""
        order = {"waiting": 0, "playing": 1, "finished": 2}
        return sorted(
            self._rooms.values(),
            key=lambda r: (order.get(r.status, 9), r.created_at),
        )

    def _require_seat(self, room: Room, player_id: str) -> RoomSeat:
        seat = room.seat_of(player_id)
        if seat is None:
            raise RoomError("你不在这个房间里")
        return seat

    def _require_waiting(self, room: Room) -> None:
        if room.status == "playing":
            raise RoomError("游戏已经开始，无法执行此操作")
        if room.status == "finished":
            raise RoomError("本房间的游戏已结束")

    # ------------------------------------------------------------------
    # 建房 / 加入 / 离开
    # ------------------------------------------------------------------

    def create_room(
        self,
        player: PlayerAccount,
        script_path: str | Path,
        assignment_mode: str = "random",
    ) -> Room:
        """创建房间；创建者自动入座并成为房主。"""
        if assignment_mode not in ASSIGNMENT_MODES:
            raise RoomError(
                f"未知的分配模式: {assignment_mode}"
                f"（可选：{'/'.join(ASSIGNMENT_MODES)}）"
            )
        try:
            script = load_script(script_path)
        except ScriptValidationError as e:
            raise RoomError(f"剧本不可用：\n{e}") from e
        while True:
            code = "".join(self.rng.choices(CODE_ALPHABET, k=CODE_LENGTH))
            if code not in self._rooms:
                break
        room = Room(
            code=code,
            host_id=player.player_id,
            script_path=str(script_path),
            seats=[RoomSeat(player_id=player.player_id, nickname=player.nickname)],
            assignment_mode=assignment_mode,
            status="waiting",
            created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
            script=script,
        )
        self._rooms[code] = room
        return room

    def join_room(self, code: str, player: PlayerAccount) -> Room:
        """加入房间。已在房内时幂等返回。"""
        room = self.get_room(code)
        if room.seat_of(player.player_id) is not None:
            return room  # 幂等：重复加入直接返回
        self._require_waiting(room)
        script = room.script
        assert script is not None
        if len(room.seats) >= script.meta.players_max:
            raise RoomError(
                f"房间已满（{len(room.seats)}/{script.meta.players_max}），无法加入"
            )
        room.seats.append(
            RoomSeat(player_id=player.player_id, nickname=player.nickname)
        )
        return room

    def leave_room(self, code: str, player_id: str) -> Room | None:
        """离开房间。房主离开时由最早入座者接任；人走空则销毁房间。"""
        room = self.get_room(code)
        if room.status == "playing":
            raise RoomError("游戏进行中，不能离开房间")
        seat = self._require_seat(room, player_id)
        room.seats.remove(seat)
        if not room.seats:
            del self._rooms[room.code]
            return None
        if room.host_id == player_id:
            room.host_id = room.seats[0].player_id  # 最早入座者接任房主
        return room

    # ------------------------------------------------------------------
    # 准备 / 踢人 / 角色分配
    # ------------------------------------------------------------------

    def set_ready(self, code: str, player_id: str, ready: bool = True) -> Room:
        room = self.get_room(code)
        self._require_waiting(room)
        seat = self._require_seat(room, player_id)
        seat.ready = ready
        return room

    def kick(self, code: str, host_id: str, target_id: str) -> Room:
        """房主踢出一名玩家。"""
        room = self.get_room(code)
        self._require_waiting(room)
        if room.host_id != host_id:
            raise RoomError("只有房主可以踢人")
        if host_id == target_id:
            raise RoomError("不能踢出自己，要退出请使用离开房间")
        seat = self._require_seat(room, target_id)
        room.seats.remove(seat)
        return room

    def choose_character(self, code: str, player_id: str, character_id: str) -> Room:
        """choice 模式下玩家自选角色。"""
        room = self.get_room(code)
        self._require_waiting(room)
        if room.assignment_mode != "choice":
            raise RoomError(
                f"当前房间是「{MODE_NAMES[room.assignment_mode]}」模式，不能自选角色"
            )
        seat = self._require_seat(room, player_id)
        script = room.script
        assert script is not None
        char = script.find_character(character_id)
        if char is None:
            valid = "、".join(c.name for c in script.characters)
            raise RoomError(f"角色不存在: {character_id}（可选角色：{valid}）")
        for other in room.seats:
            if other.player_id != player_id and other.character_id == char.id:
                raise RoomError(f"角色【{char.name}】已被 {other.nickname} 选走")
        seat.character_id = char.id
        return room

    def assign_character(
        self, code: str, host_id: str, target_player_id: str, character_id: str
    ) -> Room:
        """host 模式下房主为指定玩家指派角色。"""
        room = self.get_room(code)
        self._require_waiting(room)
        if room.assignment_mode != "host":
            raise RoomError(
                f"当前房间是「{MODE_NAMES[room.assignment_mode]}」模式，房主无需指派"
            )
        if room.host_id != host_id:
            raise RoomError("只有房主可以指派角色")
        seat = self._require_seat(room, target_player_id)
        script = room.script
        assert script is not None
        char = script.find_character(character_id)
        if char is None:
            valid = "、".join(c.name for c in script.characters)
            raise RoomError(f"角色不存在: {character_id}（可选角色：{valid}）")
        for other in room.seats:
            if other.player_id != target_player_id and other.character_id == char.id:
                raise RoomError(f"角色【{char.name}】已指派给 {other.nickname}")
        seat.character_id = char.id
        return room

    # ------------------------------------------------------------------
    # 开局 / 结算
    # ------------------------------------------------------------------

    def start_game(self, code: str, player_id: str) -> MurderMysteryEngine:
        """房主开局，返回创建好的游戏引擎。"""
        room = self.get_room(code)
        if room.host_id != player_id:
            raise RoomError("只有房主可以开始游戏")
        if room.status != "waiting":
            raise RoomError("本房间已经开过局了")
        script = room.script
        assert script is not None
        n = len(room.seats)
        if n < script.meta.players_min:
            raise RoomError(
                f"至少需要 {script.meta.players_min} 名玩家才能开局，当前只有 {n} 名"
            )
        not_ready = [s.nickname for s in room.seats if not s.ready]
        if not_ready:
            raise RoomError(f"还有玩家未准备：{'、'.join(not_ready)}")

        if room.assignment_mode in ("choice", "host"):
            missing = [s.nickname for s in room.seats if not s.character_id]
            if missing:
                raise RoomError(
                    f"「{MODE_NAMES[room.assignment_mode]}」模式下所有人都要有角色，"
                    f"未分配：{'、'.join(missing)}"
                )
            ordered = []
            for s in room.seats:
                char = script.find_character(s.character_id or "")
                assert char is not None
                ordered.append(char)
            chosen = {s.character_id for s in room.seats}
            ordered += [c for c in script.characters if c.id not in chosen]
        else:  # random：洗牌后按座位顺序分配
            ordered = list(script.characters)
            self.rng.shuffle(ordered)

        game_script = replace(script, characters=ordered)
        names = [s.nickname for s in room.seats]
        try:
            engine = MurderMysteryEngine.create_game(
                game_script, names, seed=self.rng.randrange(2**32)
            )
        except GameError as e:
            raise RoomError(f"开局失败：{e}") from e
        # 把分配结果写回座位（random 模式下供展示；choice/host 模式下值不变）
        for seat, char in zip(room.seats, ordered):
            seat.character_id = char.id
        room.engine = engine
        room.status = "playing"
        return engine

    def finish_game(self, code: str, player_store: PlayerStore) -> str:
        """REVEAL 后结算：把每名入座玩家的战绩写入 PlayerStore。

        返回适合直接打印的中文结算摘要（按得分排序的排行榜）。
        """
        room = self.get_room(code)
        if room.status != "playing" or room.engine is None:
            raise RoomError("本房间尚未开局，或已经结算过了")
        engine = room.engine
        if engine.state.phase not in (Phase.REVEAL, Phase.END):
            raise RoomError("游戏还未到复盘阶段，不能结算战绩")
        reveal = engine.get_reveal()
        script = room.script
        assert script is not None

        rows = []
        for seat in room.seats:
            player = engine.get_player(seat.nickname)
            char = script.find_character(player.character_id)
            assert char is not None
            score = reveal.scores.get(seat.nickname, 0)
            hits = reveal.vote_hits.get(seat.nickname, (False, False, False))
            note = ""
            try:
                player_store.record_result(
                    seat.player_id,
                    score=score,
                    was_murderer=char.is_murderer,
                    hit_murderer=hits[0],
                    hit_method=hits[1],
                    hit_motive=hits[2],
                )
            except PlayerNotFoundError:
                note = "（账户已注销，战绩未记录）"
            rows.append((score, seat, char, hits, note))

        rows.sort(key=lambda r: -r[0])
        lines = ["========== 本局结算 =========="]
        for rank, (score, seat, char, hits, note) in enumerate(rows, 1):
            marks = "".join("✓" if h else "✗" for h in hits)
            tag = "〔本局凶手〕" if char.is_murderer else ""
            lines.append(
                f"  第{rank}名 {seat.nickname}（{char.name}）：{score} 分  "
                f"凶手{marks[0]} 手法{marks[1]} 动机{marks[2]} {tag}{note}"
            )
        lines.append("战绩已写入玩家档案。")
        room.status = "finished"
        return "\n".join(lines)

    # ------------------------------------------------------------------
    # 聊天 / 重开（Web 联机用）
    # ------------------------------------------------------------------

    def post_chat(self, code: str, player_id: str, message: str) -> dict:
        """在房间内发言，返回聊天条目 {nickname, message, time}。"""
        room = self.get_room(code)
        seat = self._require_seat(room, player_id)
        message = str(message).strip()
        if not message:
            raise RoomError("消息不能为空")
        if len(message) > 500:
            raise RoomError("消息太长（最多 500 字）")
        entry = {
            "nickname": seat.nickname,
            "message": message,
            "time": datetime.now().strftime("%H:%M"),
        }
        room.chat.append(entry)
        return entry

    def reset_room(self, code: str, player_id: str) -> Room:
        """房主在 finished 后重开房间：回到 waiting 重新组织。"""
        room = self.get_room(code)
        if room.host_id != player_id:
            raise RoomError("只有房主可以重开房间")
        if room.status != "finished":
            raise RoomError("本房间还没有结束，不能重开")
        room.status = "waiting"
        room.engine = None
        room.chat.clear()
        for seat in room.seats:
            seat.ready = False
            seat.character_id = None
        return room

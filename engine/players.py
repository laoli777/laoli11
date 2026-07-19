# -*- coding: utf-8 -*-
"""玩家账户与战绩持久化。

账户数据以 JSON 文件持久化（默认 data/players.json），写入采用
「临时文件 + rename」的原子方式，避免中途断电留下半个文件。
"""
from __future__ import annotations

import json
import os
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STORE_PATH = PROJECT_ROOT / "data" / "players.json"


class PlayerError(Exception):
    """玩家系统错误基类（错误信息面向玩家，使用中文）。"""


class NicknameTakenError(PlayerError):
    """昵称已被占用。"""


class PlayerNotFoundError(PlayerError):
    """玩家不存在。"""


@dataclass
class PlayerStats:
    """玩家累计战绩。计数字段由 PlayerStore.record_result 维护。"""

    games_played: int = 0
    games_as_murderer: int = 0
    votes_correct_murderer: int = 0
    votes_correct_method: int = 0
    votes_correct_motive: int = 0
    total_score: int = 0
    best_score: int = 0

    @property
    def win_rate(self) -> float:
        """投凶正确率 = 投对凶手次数 / 总场次（0 场时为 0.0）。"""
        if self.games_played == 0:
            return 0.0
        return self.votes_correct_murderer / self.games_played

    @property
    def accuracy(self) -> float:
        """综合正确率 = 三项投票命中总数 /（总场次 × 3）。"""
        total = self.games_played * 3
        if total == 0:
            return 0.0
        hits = (
            self.votes_correct_murderer
            + self.votes_correct_method
            + self.votes_correct_motive
        )
        return hits / total

    @property
    def average_score(self) -> float:
        """场均得分（0 场时为 0.0）。"""
        if self.games_played == 0:
            return 0.0
        return self.total_score / self.games_played

    def to_dict(self) -> dict[str, Any]:
        return {
            "games_played": self.games_played,
            "games_as_murderer": self.games_as_murderer,
            "votes_correct_murderer": self.votes_correct_murderer,
            "votes_correct_method": self.votes_correct_method,
            "votes_correct_motive": self.votes_correct_motive,
            "total_score": self.total_score,
            "best_score": self.best_score,
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "PlayerStats":
        return cls(
            games_played=int(data.get("games_played", 0)),
            games_as_murderer=int(data.get("games_as_murderer", 0)),
            votes_correct_murderer=int(data.get("votes_correct_murderer", 0)),
            votes_correct_method=int(data.get("votes_correct_method", 0)),
            votes_correct_motive=int(data.get("votes_correct_motive", 0)),
            total_score=int(data.get("total_score", 0)),
            best_score=int(data.get("best_score", 0)),
        )


@dataclass
class PlayerAccount:
    """玩家账户。"""

    player_id: str  # uuid4 前 8 位
    nickname: str  # 全局唯一
    created_at: str  # ISO8601
    stats: PlayerStats = field(default_factory=PlayerStats)

    @classmethod
    def create(cls, nickname: str) -> "PlayerAccount":
        return cls(
            player_id=uuid.uuid4().hex[:8],
            nickname=nickname,
            created_at=datetime.now(timezone.utc).isoformat(timespec="seconds"),
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "player_id": self.player_id,
            "nickname": self.nickname,
            "created_at": self.created_at,
            "stats": self.stats.to_dict(),
        }

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "PlayerAccount":
        return cls(
            player_id=str(data["player_id"]),
            nickname=str(data["nickname"]),
            created_at=str(data.get("created_at", "")),
            stats=PlayerStats.from_dict(data.get("stats", {})),
        )


class PlayerStore:
    """玩家账户的 JSON 文件持久化仓库。"""

    def __init__(self, path: str | Path = DEFAULT_STORE_PATH):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._players: dict[str, PlayerAccount] = {}
        self._load()

    # ------------------------------------------------------------------
    # 持久化
    # ------------------------------------------------------------------

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError) as e:
            raise PlayerError(f"玩家数据文件损坏，无法读取: {self.path}（{e}）") from e
        for item in data.get("players", []):
            try:
                acc = PlayerAccount.from_dict(item)
            except (KeyError, TypeError, ValueError) as e:
                raise PlayerError(f"玩家数据文件条目不完整: {e}") from e
            self._players[acc.player_id] = acc

    def _save(self) -> None:
        # 原子写入：先写临时文件，再 rename 覆盖，避免写一半损坏数据
        tmp = self.path.with_name(self.path.name + ".tmp")
        payload = {"players": [a.to_dict() for a in self._players.values()]}
        tmp.write_text(
            json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        os.replace(tmp, self.path)

    # ------------------------------------------------------------------
    # 查询
    # ------------------------------------------------------------------

    def get_by_id(self, player_id: str) -> PlayerAccount:
        acc = self._players.get(player_id)
        if acc is None:
            raise PlayerNotFoundError(f"找不到玩家编号: {player_id}")
        return acc

    def get_by_nickname(self, nickname: str) -> PlayerAccount:
        for acc in self._players.values():
            if acc.nickname == nickname:
                return acc
        raise PlayerNotFoundError(f"找不到昵称: {nickname}")

    def list_all(self) -> list[PlayerAccount]:
        """按注册先后返回全部账户。"""
        return list(self._players.values())

    # ------------------------------------------------------------------
    # 变更
    # ------------------------------------------------------------------

    def register(self, nickname: str) -> PlayerAccount:
        """注册新玩家。昵称重复时抛 NicknameTakenError。"""
        nickname = nickname.strip()
        if not nickname:
            raise PlayerError("昵称不能为空")
        try:
            self.get_by_nickname(nickname)
        except PlayerNotFoundError:
            pass
        else:
            raise NicknameTakenError(f"昵称「{nickname}」已被占用，请换一个")
        acc = PlayerAccount.create(nickname)
        self._players[acc.player_id] = acc
        self._save()
        return acc

    def record_result(
        self,
        player_id: str,
        *,
        score: int,
        was_murderer: bool,
        hit_murderer: bool,
        hit_method: bool,
        hit_motive: bool,
    ) -> PlayerAccount:
        """累计一局战绩并更新 best_score。"""
        acc = self.get_by_id(player_id)
        s = acc.stats
        s.games_played += 1
        if was_murderer:
            s.games_as_murderer += 1
        if hit_murderer:
            s.votes_correct_murderer += 1
        if hit_method:
            s.votes_correct_method += 1
        if hit_motive:
            s.votes_correct_motive += 1
        s.total_score += int(score)
        s.best_score = max(s.best_score, int(score))
        self._save()
        return acc

    def delete(self, player_id: str) -> None:
        """删除账户（战绩一并删除）。"""
        if player_id not in self._players:
            raise PlayerNotFoundError(f"找不到玩家编号: {player_id}")
        del self._players[player_id]
        self._save()

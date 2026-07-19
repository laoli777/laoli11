# -*- coding: utf-8 -*-
"""jubensha 数据模型定义。

所有模型均为标准库 dataclass，字段与 script.json 的 JSON 结构一一对应。
剧本作者请参考 docs/script-format.md。
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Optional


class Phase(Enum):
    """游戏阶段状态机。

    LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS) × search_rounds
    → VOTE → REVEAL → END
    """

    LOBBY = "lobby"
    INTRO = "intro"
    SELF_INTRO = "self_intro"
    SEARCH = "search"
    DISCUSS = "discuss"
    VOTE = "vote"
    REVEAL = "reveal"
    END = "end"


# 阶段的中文显示名（所有面向玩家的文本均为中文）
PHASE_NAMES = {
    Phase.LOBBY: "开局准备",
    Phase.INTRO: "背景介绍",
    Phase.SELF_INTRO: "自我介绍",
    Phase.SEARCH: "搜证",
    Phase.DISCUSS: "讨论",
    Phase.VOTE: "投票",
    Phase.REVEAL: "复盘",
    Phase.END: "结束",
}


@dataclass
class Meta:
    """剧本元信息。"""

    id: str
    title: str
    author: str
    version: str
    players_min: int
    players_max: int
    duration_minutes: int
    difficulty: str  # 简单 / 中等 / 困难
    tags: list[str]
    description: str
    background: str  # 背景故事（markdown）


@dataclass
class Victim:
    """死者信息。"""

    name: str
    description: str


@dataclass
class Character:
    """可扮演角色。"""

    id: str
    name: str
    age: int
    gender: str
    public_intro: str  # 公开介绍（所有人可见）
    private_script: str  # 私密剧本（仅扮演者可见，markdown）
    secrets: list[str]
    goals: list[str]
    is_murderer: bool


@dataclass
class Location:
    """可搜证地点。"""

    id: str
    name: str
    description: str


@dataclass
class Clue:
    """线索。"""

    id: str
    location: str  # 地点 id
    name: str
    content: str
    round_available: int  # 第几轮搜证起可被发现（从 1 开始）
    is_key_evidence: bool
    related_characters: list[str] = field(default_factory=list)


@dataclass
class TimelineEvent:
    """时间线条目。"""

    time: str
    event: str
    public: bool  # 是否为公开信息（开局即对所有人可见）
    characters_involved: list[str] = field(default_factory=list)


@dataclass
class Rules:
    """游戏规则。"""

    search_rounds: int = 3
    searches_per_round: int = 2
    discussion_after_search: bool = True
    vote_requires_method_and_motive: bool = True


@dataclass
class Truth:
    """真相（仅主持人/引擎可见，绝不向玩家泄露）。"""

    murderer: str  # 凶手角色 id
    method: str  # 作案手法
    motive: str  # 作案动机
    full_story: str  # 完整复盘（markdown）
    key_evidence_chain: list[str]  # 关键证据链（clue id 列表，按推理顺序）


@dataclass
class Script:
    """完整剧本。"""

    meta: Meta
    victim: Victim
    characters: list[Character]
    locations: list[Location]
    clues: list[Clue]
    timeline: list[TimelineEvent]
    rules: Rules
    truth: Truth

    def find_character(self, ref: str) -> Optional[Character]:
        """按 id 或姓名查找角色。"""
        for c in self.characters:
            if c.id == ref or c.name == ref:
                return c
        return None

    def find_location(self, ref: str) -> Optional[Location]:
        """按 id 或名称查找地点。"""
        for loc in self.locations:
            if loc.id == ref or loc.name == ref:
                return loc
        return None

    def find_clue(self, clue_id: str) -> Optional[Clue]:
        """按 id 查找线索。"""
        for c in self.clues:
            if c.id == clue_id:
                return c
        return None


@dataclass
class Vote:
    """一名玩家的投票。"""

    suspect: str  # 嫌疑人角色 id
    method: str  # 认为的作案手法
    motive: str  # 认为的作案动机


@dataclass
class PlayerState:
    """一名玩家在游戏中的状态。"""

    name: str
    character_id: str
    discovered_clues: list[str] = field(default_factory=list)  # 已发现的 clue id
    searches_left: int = 0  # 本轮剩余搜证行动点
    vote: Optional[Vote] = None


@dataclass
class GameState:
    """整局游戏的状态（引擎为唯一权威来源）。"""

    phase: Phase = Phase.LOBBY
    round: int = 0  # 当前搜证轮次（1 起；非搜证阶段为 0 或最后一轮数）
    players: list[PlayerState] = field(default_factory=list)
    found_clue_ids: set[str] = field(default_factory=set)  # 全场已被发现的线索
    scores: dict[str, int] = field(default_factory=dict)  # 复盘阶段计分
    vote_hits: dict[str, tuple[bool, bool, bool]] = field(default_factory=dict)


@dataclass
class SearchResult:
    """一次搜证行动的结果。"""

    player: str
    location: Location
    clue: Optional[Clue]  # None 表示一无所获
    searches_left: int
    message: str


@dataclass
class RevealResult:
    """复盘结果：真相 + 各玩家得分。"""

    truth: Truth
    scores: dict[str, int]  # 玩家名 → 得分（满分 3）
    vote_hits: dict[str, tuple[bool, bool, bool]]  # 玩家名 → (凶手✓, 手法✓, 动机✓)
    key_evidence: list[Clue]  # 关键证据链对应的线索对象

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

    普通剧本：
    LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS) × search_rounds
    → VOTE → REVEAL → END

    配置了 night 的剧本在每轮 DISCUSS 之后（最后一轮除外）插入 NIGHT：
    LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS → NIGHT) × N
    → VOTE → REVEAL → END
    """

    LOBBY = "lobby"
    INTRO = "intro"
    SELF_INTRO = "self_intro"
    SEARCH = "search"
    DISCUSS = "discuss"
    NIGHT = "night"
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
    Phase.NIGHT: "夜晚",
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
    # ---- 夜晚机制（可选，需剧本配置 night）----
    faction: Optional[str] = None  # 阵营 id（引用 night.factions）
    night_role: Optional[str] = None  # 夜晚身份（引用 night.scenes 的 actor_role）
    vote_weight: float = 1.0  # 放逐投票权重（如警长 1.5）
    on_death: Optional[str] = None  # 被淘汰时触发的技能，目前支持 "shoot"（带走一人）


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


# ---------------------------------------------------------------------------
# 夜晚机制（剧本顶层可选 night 字段）
# ---------------------------------------------------------------------------

@dataclass
class NightFaction:
    """夜晚阵营。"""

    id: str
    name: str
    win: str  # "eliminate:<faction_id>" / "massacre" / "survive"


@dataclass
class NightScene:
    """夜晚子阶段（一个行动场景，夜晚按 scenes 顺序逐个进行）。"""

    id: str
    name: str
    action: str  # protect / inspect / potion / kill
    actor_role: Optional[str] = None  # 由拥有该 night_role 的角色扮演者行动
    actor_faction: Optional[str] = None  # 由该阵营的存活成员协商行动
    prompt: str = ""  # 行动提示语
    params: dict = field(default_factory=dict)  # 行动参数（见 docs/script-format.md）


@dataclass
class NightEvent:
    """夜晚随机事件（每夜开始时按 weight 随机触发一个）。"""

    id: str
    name: str
    description: str = ""
    weight: int = 1
    trigger: str = "night"  # night / none
    effect: dict = field(default_factory=dict)  # {"type": ...}


@dataclass
class NightConfig:
    """剧本的夜晚配置（顶层 night 字段，整体可选）。"""

    factions: dict[str, NightFaction] = field(default_factory=dict)
    scenes: list[NightScene] = field(default_factory=list)
    events: list[NightEvent] = field(default_factory=list)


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
    night: Optional[NightConfig] = None  # 夜晚机制配置（缺省时行为与旧版完全一致）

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
    alive: bool = True  # 夜晚/放逐出局后为 False（未开启夜晚机制的剧本恒为 True）


@dataclass
class NightAction:
    """一次已提交的夜晚行动。"""

    scene_id: str
    actor: str  # 行动玩家名
    target: Optional[str] = None  # 目标角色 id
    choice: Optional[str] = None  # potion 场景：antidote / poison / both / none


@dataclass
class NightState:
    """夜晚机制的运行状态（引擎内部；公开信息一律经 report 公布）。"""

    night_no: int = 0  # 当前是第几夜（从 1 起）
    scene_index: int = 0  # 当夜进行到的场景下标
    settled: bool = True  # 当夜是否已结算
    actions: list[NightAction] = field(default_factory=list)  # 当夜已提交的行动
    protected: set[str] = field(default_factory=set)  # 当夜被守护的角色 id
    protected_by: dict[str, str] = field(default_factory=dict)  # protect 场景 id → 当夜守护目标
    killed: Optional[str] = None  # 当夜被刀的角色 id
    poisoned: Optional[str] = None  # 当夜被毒的角色 id
    antidote_tonight: bool = False  # 女巫当夜是否声明使用解药
    potions_left: dict[str, int] = field(default_factory=dict)  # {"antidote": n, "poison": n}
    last_protect: dict[str, str] = field(default_factory=dict)  # protect 场景 id → 上一夜守护目标
    blocked_scenes: list[str] = field(default_factory=list)  # 当夜被事件封锁的场景 id
    extra_searches: dict[str, int] = field(default_factory=dict)  # 玩家名 → 次日额外行动点
    pending_shooters: list[str] = field(default_factory=list)  # 待发动「带走」技能的玩家名
    initial_counts: dict[str, int] = field(default_factory=dict)  # 开局各阵营的玩家数
    winners: list[str] = field(default_factory=list)  # 已获胜的阵营 id
    win_reason: str = ""  # 胜负判定说明（向全员公布）
    finalized: bool = False  # 复盘时是否已做终局结算
    exile_resolved: bool = False  # 放逐投票是否已结算
    event_report: list[str] = field(default_factory=list)  # 当夜事件公告（公开）
    report: list[str] = field(default_factory=list)  # 夜晚/放逐结算公告（公开）


@dataclass
class NightSceneInfo:
    """当前夜晚场景的可行动信息（返回给主持人/界面）。"""

    scene: NightScene
    actors: list[str]  # 可行动的玩家名（已按存活与身份过滤）
    prompt: str  # 行动提示语


@dataclass
class GameState:
    """整局游戏的状态（引擎为唯一权威来源）。"""

    phase: Phase = Phase.LOBBY
    round: int = 0  # 当前搜证轮次（1 起；非搜证阶段为 0 或最后一轮数）
    players: list[PlayerState] = field(default_factory=list)
    found_clue_ids: set[str] = field(default_factory=set)  # 全场已被发现的线索
    scores: dict[str, int] = field(default_factory=dict)  # 复盘阶段计分
    vote_hits: dict[str, tuple[bool, bool, bool]] = field(default_factory=dict)
    night: Optional[NightState] = None  # 夜晚机制运行状态（剧本未配置 night 时为 None）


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
    """复盘结果：真相 + 各玩家得分（+ 阵营夜晚模式的胜负）。"""

    truth: Truth
    scores: dict[str, int]  # 玩家名 → 得分（满分 3）
    vote_hits: dict[str, tuple[bool, bool, bool]]  # 玩家名 → (凶手✓, 手法✓, 动机✓)
    key_evidence: list[Clue]  # 关键证据链对应的线索对象
    # ---- 阵营夜晚模式（未开启时为空）----
    night_winners: list[str] = field(default_factory=list)  # 获胜阵营名
    night_win_reason: str = ""  # 胜负判定说明
    night_factions: dict[str, str] = field(default_factory=dict)  # 角色 id → 阵营名

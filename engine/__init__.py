# -*- coding: utf-8 -*-
"""jubensha —— 基于 Hermes Agent 的开源 AI 剧本杀引擎。

公开 API：
    load_script(path)                      加载并校验剧本
    MurderMysteryEngine.create_game(...)   创建一局游戏
    create_game(script, names, seed=...)   上面方法的便捷别名
"""
from __future__ import annotations

from typing import Optional, Sequence

from .engine import GameError, MurderMysteryEngine
from .loader import ScriptValidationError, load_script, validate_script
from .players import (
    NicknameTakenError,
    PlayerAccount,
    PlayerError,
    PlayerNotFoundError,
    PlayerStats,
    PlayerStore,
)
from .room import ASSIGNMENT_MODES, Room, RoomError, RoomManager, RoomSeat
from .models import (
    PHASE_NAMES,
    Character,
    Clue,
    GameState,
    Location,
    Meta,
    NightAction,
    NightConfig,
    NightEvent,
    NightFaction,
    NightScene,
    NightSceneInfo,
    NightState,
    Phase,
    PlayerState,
    RevealResult,
    Rules,
    Script,
    SearchResult,
    TimelineEvent,
    Truth,
    Victim,
    Vote,
)

__version__ = "1.0.0"


def create_game(script: Script, player_names: Sequence[str],
                seed: Optional[int] = None) -> MurderMysteryEngine:
    """创建一局新游戏（MurderMysteryEngine.create_game 的便捷别名）。"""
    return MurderMysteryEngine.create_game(script, player_names, seed=seed)


__all__ = [
    "MurderMysteryEngine",
    "load_script",
    "validate_script",
    "create_game",
    "GameError",
    "ScriptValidationError",
    "PlayerStore",
    "PlayerAccount",
    "PlayerStats",
    "PlayerError",
    "NicknameTakenError",
    "PlayerNotFoundError",
    "RoomManager",
    "Room",
    "RoomSeat",
    "RoomError",
    "ASSIGNMENT_MODES",
    "Phase",
    "PHASE_NAMES",
    "Script",
    "Meta",
    "Victim",
    "Character",
    "Location",
    "Clue",
    "TimelineEvent",
    "Rules",
    "Truth",
    "NightConfig",
    "NightFaction",
    "NightScene",
    "NightEvent",
    "NightState",
    "NightAction",
    "NightSceneInfo",
    "GameState",
    "PlayerState",
    "Vote",
    "SearchResult",
    "RevealResult",
    "__version__",
]

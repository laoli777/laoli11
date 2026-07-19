# -*- coding: utf-8 -*-
"""剧本杀游戏引擎核心。

引擎是游戏状态的唯一权威来源：阶段流转、搜证行动点、线索发放、
投票计分全部在这里裁决。AI 主持人（Hermes Agent / CLI demo）只负责
呈现与扮演，不得绕过引擎自行裁定。
"""
from __future__ import annotations

import random
from typing import Optional, Sequence

from .models import (
    PHASE_NAMES,
    Character,
    Clue,
    GameState,
    Phase,
    PlayerState,
    RevealResult,
    Script,
    SearchResult,
    Vote,
)


class GameError(Exception):
    """非法游戏操作（错误信息面向玩家，使用中文）。"""


def _norm(text: str) -> str:
    """比较手法/动机文本时忽略所有空白字符。"""
    return "".join(str(text).split())


class MurderMysteryEngine:
    """剧本杀游戏引擎。

    用法::

        script = load_script("stories/wusuo-shanzhuang/script.json")
        engine = MurderMysteryEngine.create_game(script, ["玩家1", "玩家2", ...], seed=42)
        engine.advance()            # 推进阶段
        engine.search("玩家1", "书房")
        engine.submit_vote("玩家1", "顾明谦", "...", "...")
        result = engine.get_reveal()
    """

    def __init__(self, script: Script, player_names: Sequence[str],
                 seed: Optional[int] = None):
        names = [str(n).strip() for n in player_names]
        if any(not n for n in names):
            raise GameError("玩家名不能为空")
        if len(set(names)) != len(names):
            raise GameError("玩家名不能重复")
        n = len(names)
        lo, hi = script.meta.players_min, script.meta.players_max
        if not (lo <= n <= hi):
            raise GameError(f"本剧本需要 {lo}–{hi} 名玩家，当前为 {n} 名")
        if n > len(script.characters):
            raise GameError(f"剧本只有 {len(script.characters)} 名角色，不够 {n} 名玩家分配")

        self.script = script
        self.rng = random.Random(seed)
        # 按报名顺序依次分配角色（靠前的名字对应 characters 列表中靠前的角色）
        players = [
            PlayerState(name=name, character_id=script.characters[i].id)
            for i, name in enumerate(names)
        ]
        # 未被玩家扮演的角色即 NPC（由主持人扮演）
        self.npcs: list[Character] = script.characters[n:]
        self.state = GameState(phase=Phase.LOBBY, players=players)

    # ------------------------------------------------------------------
    # 构造
    # ------------------------------------------------------------------

    @classmethod
    def create_game(cls, script: Script, player_names: Sequence[str],
                    seed: Optional[int] = None) -> "MurderMysteryEngine":
        """创建一局新游戏。seed 用于让线索随机发放可复现（demo/测试用）。"""
        return cls(script, player_names, seed=seed)

    # ------------------------------------------------------------------
    # 查询
    # ------------------------------------------------------------------

    def get_player(self, name: str) -> PlayerState:
        for p in self.state.players:
            if p.name == name:
                return p
        raise GameError(f"玩家不存在: {name}")

    def character_of(self, player_name: str) -> Character:
        p = self.get_player(player_name)
        c = self.script.find_character(p.character_id)
        assert c is not None
        return c

    def clues_of(self, player_name: str) -> list[Clue]:
        p = self.get_player(player_name)
        found: list[Clue] = []
        for cid in p.discovered_clues:
            clue = self.script.find_clue(cid)
            if clue is not None:
                found.append(clue)
        return found

    def public_timeline(self) -> list:
        """开局即对全员公开的时间线条目。"""
        return [e for e in self.script.timeline if e.public]

    def phase_description(self) -> str:
        s = self.state
        name = PHASE_NAMES[s.phase]
        if s.phase in (Phase.SEARCH, Phase.DISCUSS):
            return f"第 {s.round}/{self.script.rules.search_rounds} 轮 · {name}阶段"
        return f"{name}阶段"

    # ------------------------------------------------------------------
    # 阶段推进
    # ------------------------------------------------------------------

    def advance(self) -> str:
        """推进到下一阶段，返回该阶段的中文说明文本。"""
        s = self.state
        if s.phase == Phase.LOBBY:
            s.phase = Phase.INTRO
        elif s.phase == Phase.INTRO:
            s.phase = Phase.SELF_INTRO
        elif s.phase == Phase.SELF_INTRO:
            self._start_search_round(1)
        elif s.phase == Phase.SEARCH:
            if self.script.rules.discussion_after_search:
                s.phase = Phase.DISCUSS
            else:
                self._after_discuss()
        elif s.phase == Phase.DISCUSS:
            self._after_discuss()
        elif s.phase == Phase.VOTE:
            self._do_reveal()
        elif s.phase == Phase.REVEAL:
            s.phase = Phase.END
        else:
            raise GameError("游戏已经结束，无法继续推进")
        return self.phase_description()

    def _after_discuss(self) -> None:
        s = self.state
        if s.round < self.script.rules.search_rounds:
            self._start_search_round(s.round + 1)
        else:
            s.phase = Phase.VOTE

    def _start_search_round(self, round_no: int) -> None:
        s = self.state
        s.round = round_no
        s.phase = Phase.SEARCH
        for p in s.players:
            p.searches_left = self.script.rules.searches_per_round

    def _do_reveal(self) -> None:
        """进入复盘阶段并对照真相计分：凶手、手法、动机各 1 分。"""
        s = self.state
        s.phase = Phase.REVEAL
        truth = self.script.truth
        for p in s.players:
            if p.vote is None:
                s.scores[p.name] = 0
                s.vote_hits[p.name] = (False, False, False)
                continue
            hits = (
                p.vote.suspect == truth.murderer,
                _norm(p.vote.method) == _norm(truth.method),
                _norm(p.vote.motive) == _norm(truth.motive),
            )
            s.vote_hits[p.name] = hits
            s.scores[p.name] = sum(hits)

    # ------------------------------------------------------------------
    # 搜证
    # ------------------------------------------------------------------

    def search(self, player: str, location_id: str) -> SearchResult:
        """玩家消耗 1 行动点搜查某地点。

        从该地点「round_available <= 当前轮次 且尚未被任何人发现」的线索中
        随机发放 1 条；没有可发现的线索时行动点照样消耗。
        """
        s = self.state
        if s.phase != Phase.SEARCH:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能搜证")
        p = self.get_player(player)
        loc = self.script.find_location(location_id)
        if loc is None:
            valid = "、".join(x.name for x in self.script.locations)
            raise GameError(f"地点不存在: {location_id}（可搜证的地点：{valid}）")
        if p.searches_left <= 0:
            raise GameError(
                f"{player}，你本轮的 {self.script.rules.searches_per_round} 点行动点已用完，"
                "请等待下一轮搜证"
            )
        p.searches_left -= 1
        candidates = [
            c for c in self.script.clues
            if c.location == loc.id
            and c.round_available <= s.round
            and c.id not in s.found_clue_ids
        ]
        if not candidates:
            return SearchResult(
                player=player, location=loc, clue=None, searches_left=p.searches_left,
                message=f"{player} 仔细搜查了【{loc.name}】，没有发现任何新线索。",
            )
        clue = self.rng.choice(candidates)
        p.discovered_clues.append(clue.id)
        s.found_clue_ids.add(clue.id)
        key_mark = "（这条线索似乎非同寻常……）" if clue.is_key_evidence else ""
        return SearchResult(
            player=player, location=loc, clue=clue, searches_left=p.searches_left,
            message=(
                f"{player} 在【{loc.name}】发现了线索《{clue.name}》{key_mark}\n"
                f"  内容：{clue.content}"
            ),
        )

    # ------------------------------------------------------------------
    # 投票
    # ------------------------------------------------------------------

    def submit_vote(self, player: str, suspect: str, method: str,
                    motive: str) -> str:
        """提交投票：嫌疑人（角色 id 或姓名）+ 作案手法 + 作案动机。"""
        s = self.state
        if s.phase != Phase.VOTE:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能投票")
        p = self.get_player(player)
        char = self.script.find_character(suspect)
        if char is None:
            valid = "、".join(c.name for c in self.script.characters)
            raise GameError(f"嫌疑人不存在: {suspect}（可选角色：{valid}）")
        method = str(method).strip()
        motive = str(motive).strip()
        if self.script.rules.vote_requires_method_and_motive and (not method or not motive):
            raise GameError("投票必须同时给出作案手法和作案动机，不能只投嫌疑人")
        p.vote = Vote(suspect=char.id, method=method, motive=motive)
        return f"{player} 已完成投票（投票内容保密，复盘阶段统一公布）。"

    # ------------------------------------------------------------------
    # 复盘
    # ------------------------------------------------------------------

    def get_reveal(self) -> RevealResult:
        """获取复盘结果（真相、计分、关键证据链）。仅复盘/结束阶段可用。"""
        s = self.state
        if s.phase not in (Phase.REVEAL, Phase.END):
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，还未到复盘的时候")
        truth = self.script.truth
        key_evidence = [
            self.script.find_clue(cid) for cid in truth.key_evidence_chain
        ]
        return RevealResult(
            truth=truth,
            scores=dict(s.scores),
            vote_hits=dict(s.vote_hits),
            key_evidence=[c for c in key_evidence if c is not None],
        )

# -*- coding: utf-8 -*-
"""剧本杀游戏引擎核心。

引擎是游戏状态的唯一权威来源：阶段流转、搜证行动点、线索发放、
投票计分全部在这里裁决。AI 主持人（Hermes Agent / CLI demo）只负责
呈现与扮演，不得绕过引擎自行裁定。

剧本配置可选的 night 字段后，每轮讨论之后（最后一轮除外）会插入
「夜晚」阶段：按 night.scenes 顺序逐场景行动（守护/查验/用药/袭击），
统一结算死讯，并按 night.factions 判定阵营胜负；投票阶段随之变为
放逐投票。未配置 night 的剧本行为与旧版完全一致。
"""
from __future__ import annotations

import random
from typing import Optional, Sequence

from .models import (
    PHASE_NAMES,
    Character,
    Clue,
    GameState,
    NightAction,
    NightConfig,
    NightScene,
    NightSceneInfo,
    NightState,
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

    夜晚机制（剧本配置了 night 时）::

        info = engine.current_night_scene()          # 当前夜晚场景与可行动玩家
        engine.submit_night_action("玩家1", info.scene.id, target="某角色")
        engine.skip_night_scene(info.scene.id)       # 放弃当前场景
        engine.pending_shooter()                     # 待发动「带走」技能的玩家
        engine.submit_death_shot("玩家2", "某角色")  # 被淘汰者带走一人
        engine.resolve_exile()                       # 放逐投票结算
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
        # 未被玩家扮演的角色即 NPC（由主持人扮演；NPC 不参与夜晚行动与胜负判定）
        self.npcs: list[Character] = script.characters[n:]
        self.state = GameState(phase=Phase.LOBBY, players=players)
        if script.night is not None:
            potions = {"antidote": 0, "poison": 0}
            for sc in script.night.scenes:
                if sc.action == "potion":
                    potions["antidote"] += int(sc.params.get("antidote", 0))
                    potions["poison"] += int(sc.params.get("poison", 0))
            initial: dict[str, int] = {}
            for p in players:
                f = script.find_character(p.character_id).faction
                if f:
                    initial[f] = initial.get(f, 0) + 1
            self.state.night = NightState(potions_left=potions, initial_counts=initial)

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

    @property
    def night_enabled(self) -> bool:
        """剧本是否配置了夜晚机制。"""
        return self.script.night is not None

    @property
    def faction_mode(self) -> bool:
        """是否开启阵营对抗（配置了 night.factions）。

        阵营模式下：玩家可死亡、投票变为放逐投票、按阵营判定胜负。
        仅配置 scenes/events 而未配置 factions 的剧本为非阵营夜晚。
        """
        return self.script.night is not None and bool(self.script.night.factions)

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

    def alive_players(self) -> list[PlayerState]:
        """仍在场（未出局）的玩家。"""
        return [p for p in self.state.players if p.alive]

    def player_of_character(self, character_id: str) -> Optional[PlayerState]:
        """扮演某角色的玩家（无人扮演时为 None，即 NPC）。"""
        for p in self.state.players:
            if p.character_id == character_id:
                return p
        return None

    def _resolve_target(self, ref: str) -> Character:
        """把目标引用（玩家名 / 角色 id / 角色姓名）解析为角色。"""
        char = self.script.find_character(ref)
        if char is not None:
            return char
        for p in self.state.players:
            if p.name == ref:
                c = self.script.find_character(p.character_id)
                assert c is not None
                return c
        raise GameError(f"目标不存在: {ref}")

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
        if s.phase == Phase.NIGHT and s.night is not None:
            return f"第 {s.night.night_no} 夜 · {name}阶段"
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
        elif s.phase == Phase.NIGHT:
            self._after_night()
        elif s.phase == Phase.VOTE:
            self._after_vote()
        elif s.phase == Phase.REVEAL:
            s.phase = Phase.END
        else:
            raise GameError("游戏已经结束，无法继续推进")
        return self.phase_description()

    def _after_discuss(self) -> None:
        s = self.state
        if self.night_enabled and s.round < self.script.rules.search_rounds:
            # 最后一轮讨论后不进夜晚，直接投票
            self._start_night()
        elif s.round < self.script.rules.search_rounds:
            self._start_search_round(s.round + 1)
        else:
            s.phase = Phase.VOTE

    def _after_night(self) -> None:
        s = self.state
        ns = s.night
        assert ns is not None
        if not ns.settled:
            # 主持人提前推进：未行动的场景视为全部放弃，直接结算
            ns.scene_index = len(self.script.night.scenes)
            self._settle_night()
        if ns.pending_shooters:
            raise GameError(
                f"{ns.pending_shooters[0]} 的「带走」技能尚未发动，无法进入下一阶段")
        if ns.winners:
            self._do_reveal()
        else:
            self._start_search_round(s.round + 1)

    def _after_vote(self) -> None:
        s = self.state
        if self.faction_mode:
            ns = s.night
            assert ns is not None
            if not ns.exile_resolved:
                raise GameError("请先完成放逐投票结算（resolve_exile）再推进")
            if ns.pending_shooters:
                raise GameError(
                    f"{ns.pending_shooters[0]} 的「带走」技能尚未发动，无法进入下一阶段")
        self._do_reveal()

    def _start_search_round(self, round_no: int) -> None:
        s = self.state
        s.round = round_no
        s.phase = Phase.SEARCH
        for p in s.players:
            bonus = 0
            if s.night is not None:
                bonus = s.night.extra_searches.pop(p.name, 0)
            p.searches_left = (
                self.script.rules.searches_per_round + bonus) if p.alive else 0

    def _do_reveal(self) -> None:
        """进入复盘阶段并对照真相计分：凶手、手法、动机各 1 分。"""
        s = self.state
        if self.faction_mode:
            self._finalize_winners()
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
        if not p.alive:
            raise GameError(f"{player} 已经出局，不能搜证")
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
    # 夜晚
    # ------------------------------------------------------------------

    def _night(self) -> NightState:
        ns = self.state.night
        if ns is None:
            raise GameError("本剧本没有配置夜晚机制")
        return ns

    def _start_night(self) -> None:
        s = self.state
        ns = self._night()
        ns.night_no += 1
        ns.scene_index = 0
        ns.settled = False
        ns.actions.clear()
        ns.protected.clear()
        ns.protected_by.clear()
        ns.killed = None
        ns.poisoned = None
        ns.antidote_tonight = False
        ns.blocked_scenes.clear()
        ns.event_report.clear()
        ns.report.clear()
        s.phase = Phase.NIGHT
        self._roll_night_event()
        self._skip_unactionable_scenes()
        if ns.scene_index >= len(self.script.night.scenes):
            self._settle_night()

    def _roll_night_event(self) -> None:
        """夜晚开始时按 weight 随机触发一个事件并立即生效。"""
        ns = self._night()
        night = self.script.night
        events = [e for e in night.events if e.trigger == "night" and e.weight > 0]
        if not events:
            return
        total = sum(e.weight for e in events)
        roll = self.rng.uniform(0, total)
        acc = 0.0
        ev = events[-1]
        for e in events:
            acc += e.weight
            if roll <= acc:
                ev = e
                break
        head = f"【夜晚事件 · {ev.name}】"
        if ev.description:
            ns.event_report.append(f"{head}{ev.description}")
        else:
            ns.event_report.append(head)
        effect = ev.effect
        etype = effect.get("type", "nothing")
        if etype == "extra_search":
            count = int(effect.get("count", 1))
            if effect.get("target", "all") == "random":
                alive = self.alive_players()
                if alive:
                    lucky = self.rng.choice(alive)
                    ns.extra_searches[lucky.name] = (
                        ns.extra_searches.get(lucky.name, 0) + count)
                    ns.event_report.append(
                        f"{lucky.name} 若有所悟，明天将额外获得 {count} 点行动点。")
            else:
                for p in self.alive_players():
                    ns.extra_searches[p.name] = (
                        ns.extra_searches.get(p.name, 0) + count)
                ns.event_report.append(f"全员明天将额外获得 {count} 点行动点。")
        elif etype == "block_scene":
            sid = str(effect.get("scene", ""))
            ns.blocked_scenes.append(sid)
            scene = next((x for x in night.scenes if x.id == sid), None)
            label = scene.name if scene else sid
            ns.event_report.append(f"今晚「{label}」无法生效。")
        elif etype == "reveal_clue":
            candidates = [
                c for c in self.script.clues if c.id not in self.state.found_clue_ids
            ]
            if candidates:
                clue = self.rng.choice(candidates)
                self.state.found_clue_ids.add(clue.id)
                ns.event_report.append(
                    f"一条线索被公开：《{clue.name}》—— {clue.content}")
        # nothing：纯氛围，无额外效果

    def _scene_actors(self, scene: NightScene) -> list[PlayerState]:
        """某场景当前可行动的玩家（存活 + 身份匹配）。"""
        out = []
        for p in self.state.players:
            if not p.alive:
                continue
            c = self.script.find_character(p.character_id)
            if scene.actor_role and c.night_role == scene.actor_role:
                out.append(p)
            elif scene.actor_faction and c.faction == scene.actor_faction:
                out.append(p)
        return out

    def _skip_unactionable_scenes(self) -> None:
        ns = self._night()
        scenes = self.script.night.scenes
        while ns.scene_index < len(scenes):
            scene = scenes[ns.scene_index]
            if scene.id in ns.blocked_scenes or not self._scene_actors(scene):
                ns.scene_index += 1
            else:
                break

    def current_night_scene(self) -> Optional[NightSceneInfo]:
        """当前夜晚场景（含可行动玩家与提示语）；不在夜晚或已行动完为 None。"""
        s = self.state
        if s.phase != Phase.NIGHT or s.night is None or s.night.settled:
            return None
        scenes = self.script.night.scenes
        if s.night.scene_index >= len(scenes):
            return None
        scene = scenes[s.night.scene_index]
        actors = [p.name for p in self._scene_actors(scene)]
        prompts = {
            "protect": "请选择今晚要守护的人",
            "inspect": "请选择今晚要查验的人",
            "potion": "请选择是否使用药剂",
            "kill": "请选择今晚的目标",
        }
        return NightSceneInfo(
            scene=scene, actors=actors,
            prompt=scene.prompt or prompts.get(scene.action, "请行动"),
        )

    def valid_targets(self, player: str, scene_id: str) -> list[str]:
        """某玩家在当前场景下的合法目标（玩家名列表）。"""
        s = self.state
        if s.phase != Phase.NIGHT or s.night is None:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能进行夜晚行动")
        ns = s.night
        scenes = self.script.night.scenes
        if ns.scene_index >= len(scenes) or scenes[ns.scene_index].id != scene_id:
            raise GameError(f"当前不是场景 '{scene_id}' 的行动时间")
        scene = scenes[ns.scene_index]
        p = self.get_player(player)
        if p not in self._scene_actors(scene):
            raise GameError(f"{player} 不是「{scene.name}」的行动者")
        out: list[str] = []
        for q in self.alive_players():
            qc = self.script.find_character(q.character_id)
            if scene.action in ("protect", "inspect", "potion"):
                if q.name == p.name:
                    continue
                if scene.action == "protect":
                    if scene.params.get("no_consecutive_same_target") and \
                            ns.last_protect.get(scene.id) == q.character_id:
                        continue
                    out.append(q.name)
                elif scene.action == "inspect":
                    out.append(q.name)
                else:  # potion（毒药目标）
                    out.append(q.name)
            elif scene.action == "kill":
                if qc.faction and qc.faction == scene.actor_faction:
                    continue
                out.append(q.name)
        return out

    def submit_night_action(self, player: str, scene_id: str,
                            target: Optional[str] = None,
                            choice: Optional[str] = None) -> str:
        """提交当前夜晚场景的行动。

        :param target: 目标（角色 id 或姓名，protect/inspect/kill/毒药必填）
        :param choice: potion 场景必填：antidote / poison / both / none
        :return: 私密反馈文本（查验结果等只应展示给行动者本人）
        """
        s = self.state
        if s.phase != Phase.NIGHT:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能进行夜晚行动")
        ns = self._night()
        if ns.settled:
            raise GameError("今晚的行动已经结算完毕")
        scenes = self.script.night.scenes
        if ns.scene_index >= len(scenes):
            raise GameError("今晚所有场景都已行动完毕")
        scene = scenes[ns.scene_index]
        if scene.id != scene_id:
            raise GameError(
                f"当前进行的是「{scene.name}」（{scene.id}），不能对场景 '{scene_id}' 行动")
        p = self.get_player(player)
        if not p.alive:
            raise GameError(f"{player} 已经出局，不能行动")
        if p not in self._scene_actors(scene):
            raise GameError(f"{player} 不是「{scene.name}」的行动者")

        target_char: Optional[Character] = None
        if target is not None:
            target_char = self._resolve_target(target)
            tp = self.player_of_character(target_char.id)
            if tp is None or not tp.alive:
                raise GameError("目标必须是仍在场的玩家")

        if scene.action == "protect":
            if target_char is None:
                raise GameError("守护必须指定目标")
            if target_char.id == p.character_id and scene.params.get("no_self", True):
                raise GameError("不能守护自己")
            if scene.params.get("no_consecutive_same_target") and \
                    ns.last_protect.get(scene.id) == target_char.id:
                raise GameError("不能连续两晚守护同一个人")
            ns.protected.add(target_char.id)
            ns.protected_by[scene.id] = target_char.id
            msg = f"你今晚守护了 {target_char.name}。"
        elif scene.action == "inspect":
            if target_char is None:
                raise GameError("查验必须指定目标")
            if target_char.id == p.character_id:
                raise GameError("不能查验自己")
            if target_char.faction and self.script.night.factions:
                fname = self.script.night.factions[target_char.faction].name
                msg = f"查验结果（仅你可见）：{target_char.name} 的阵营是【{fname}】。"
            else:
                msg = f"查验结果（仅你可见）：{target_char.name} 不属于任何阵营。"
        elif scene.action == "potion":
            if choice not in ("antidote", "poison", "both", "none"):
                raise GameError("用药选择必须是 antidote / poison / both / none 之一")
            parts: list[str] = []
            if choice in ("antidote", "both"):
                if ns.potions_left.get("antidote", 0) <= 0:
                    raise GameError("解药已经用完了")
                ns.potions_left["antidote"] -= 1
                ns.antidote_tonight = True
                parts.append("你使用了「解药」：今晚若有人被袭击，将被你救回")
            if choice in ("poison", "both"):
                if ns.potions_left.get("poison", 0) <= 0:
                    raise GameError("毒药已经用完了")
                if target_char is None:
                    raise GameError("使用毒药必须指定目标")
                if target_char.id == p.character_id:
                    raise GameError("不能对自己使用毒药")
                ns.potions_left["poison"] -= 1
                ns.poisoned = target_char.id
                parts.append(f"你对 {target_char.name} 使用了「毒药」")
            msg = "；".join(parts) + "。" if parts else "你今晚没有用药。"
        elif scene.action == "kill":
            if target_char is None:
                raise GameError("袭击必须指定目标")
            if target_char.faction and target_char.faction == scene.actor_faction:
                raise GameError("不能对同阵营的人动手")
            ns.killed = target_char.id
            msg = f"你们今晚对 {target_char.name} 动手了。"
        else:  # 防御：loader 已拦截未知 action
            raise GameError(f"未知的行动类型: {scene.action}")

        ns.actions.append(NightAction(
            scene_id=scene.id, actor=player,
            target=target_char.id if target_char else None, choice=choice,
        ))
        ns.scene_index += 1
        self._skip_unactionable_scenes()
        if ns.scene_index >= len(scenes):
            self._settle_night()
        return msg

    def skip_night_scene(self, scene_id: str) -> str:
        """放弃当前夜晚场景（不行动）。"""
        s = self.state
        if s.phase != Phase.NIGHT:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段")
        ns = self._night()
        if ns.settled:
            raise GameError("今晚的行动已经结算完毕")
        scenes = self.script.night.scenes
        if ns.scene_index >= len(scenes):
            raise GameError("今晚所有场景都已行动完毕")
        scene = scenes[ns.scene_index]
        if scene.id != scene_id:
            raise GameError(f"当前进行的是「{scene.name}」（{scene.id}）")
        ns.actions.append(NightAction(scene_id=scene.id, actor="", choice="none"))
        ns.scene_index += 1
        self._skip_unactionable_scenes()
        if ns.scene_index >= len(scenes):
            self._settle_night()
        return f"「{scene.name}」放弃了行动。"

    def _settle_night(self) -> None:
        """统一结算当夜：守护抵挡袭击 → 解药救 / 毒药杀 → 公布死讯 → 排队技能 → 判胜。"""
        ns = self._night()
        if ns.settled:
            return
        ns.settled = True
        # 记录守护目标（供「不连续守同人」校验）；当夜未守护则清除记录
        for scene in self.script.night.scenes:
            if scene.action != "protect":
                continue
            if scene.id in ns.protected_by:
                ns.last_protect[scene.id] = ns.protected_by[scene.id]
            else:
                ns.last_protect.pop(scene.id, None)

        deaths: list[PlayerState] = []
        if ns.killed is not None and ns.killed not in ns.protected \
                and not ns.antidote_tonight:
            p = self.player_of_character(ns.killed)
            if p is not None:
                deaths.append(p)
        if ns.poisoned is not None:
            p = self.player_of_character(ns.poisoned)
            if p is not None and p not in deaths:
                deaths.append(p)
        for p in deaths:
            p.alive = False
        if deaths:
            names = "、".join(
                f"{p.name}（{self.script.find_character(p.character_id).name}）"
                for p in deaths)
            ns.report.append(f"天亮了。昨晚，{names} 死了。")
            for p in deaths:
                char = self.script.find_character(p.character_id)
                if char.on_death == "shoot":
                    ns.pending_shooters.append(p.name)
                    ns.report.append(f"{p.name} 在倒下前还有机会带走一个人！")
        else:
            ns.report.append("天亮了。昨晚是平安夜，无人死亡。")
        self._check_night_win()

    def night_event_report(self) -> list[str]:
        """当夜触发的事件公告（公开信息）。"""
        return list(self._night().event_report)

    def night_report(self) -> list[str]:
        """当夜结算公告（死讯/平安夜等，公开信息）。"""
        return list(self._night().report)

    # ------------------------------------------------------------------
    # 「带走」技能（on_death: shoot）
    # ------------------------------------------------------------------

    def pending_shooter(self) -> Optional[str]:
        """当前待发动「带走」技能的玩家名（无则 None）。"""
        ns = self.state.night
        if ns is None or not ns.pending_shooters:
            return None
        return ns.pending_shooters[0]

    def submit_death_shot(self, player: str, target: str) -> str:
        """被淘汰的玩家发动「带走」技能，指定带走一名存活玩家。"""
        ns = self._night()
        if not ns.pending_shooters:
            raise GameError("当前没有待发动的「带走」技能")
        if player != ns.pending_shooters[0]:
            raise GameError(f"现在轮到 {ns.pending_shooters[0]} 发动技能")
        char = self._resolve_target(target)
        tp = self.player_of_character(char.id)
        if tp is None or not tp.alive:
            raise GameError("只能带走仍在场的玩家")
        tp.alive = False
        ns.pending_shooters.pop(0)
        msg = f"{player} 在倒下前发动技能，带走了 {tp.name}（{char.name}）！"
        ns.report.append(msg)
        if char.on_death == "shoot":
            ns.pending_shooters.append(tp.name)
        self._check_night_win()
        return msg

    # ------------------------------------------------------------------
    # 阵营胜负
    # ------------------------------------------------------------------

    def _alive_by_faction(self) -> dict[str, int]:
        """各阵营的存活玩家数（NPC 不参与计数）。"""
        counts: dict[str, int] = {}
        for p in self.state.players:
            if not p.alive:
                continue
            f = self.script.find_character(p.character_id).faction
            if f:
                counts[f] = counts.get(f, 0) + 1
        return counts

    def _check_night_win(self) -> None:
        """检查是否有阵营达成胜利条件；达成则记录获胜阵营。"""
        if not self.faction_mode:
            return
        ns = self._night()
        if ns.winners:
            return
        factions = self.script.night.factions
        alive = self._alive_by_faction()
        # eliminate:X —— X 阵营全员出局（X 开局必须至少有一名玩家）
        for f in factions.values():
            if f.win.startswith("eliminate:"):
                target = f.win.split(":", 1)[1]
                if ns.initial_counts.get(target, 0) > 0 and alive.get(target, 0) == 0:
                    ns.winners = [f.id]
                    ns.win_reason = (
                        f"【{factions[target].name}】已被全员消灭，【{f.name}】获胜！")
                    return
        # massacre —— 屠边：对方（非本阵营、非中立）存活人数不超过己方
        for f in factions.values():
            if f.win == "massacre":
                own = alive.get(f.id, 0)
                if own <= 0:
                    continue
                others = sum(
                    c for fid, c in alive.items()
                    if fid != f.id and factions[fid].win != "survive")
                if others <= own:
                    ns.winners = [f.id]
                    ns.win_reason = (
                        f"【{f.name}】达成屠边：对方存活人数已不超过己方，【{f.name}】获胜！")
                    return

    def _finalize_winners(self) -> None:
        """复盘前的终局结算：补充终局判定与 survive 阵营。"""
        ns = self._night()
        if ns.finalized:
            return
        ns.finalized = True
        factions = self.script.night.factions
        if not ns.winners:
            self._check_night_win()
        if not ns.winners:
            # 期限已到仍无阵营达成条件：eliminate 方（防守方）成功守到了最后
            holdouts = [f for f in factions.values() if f.win.startswith("eliminate:")]
            ns.winners = [f.id for f in holdouts]
            if holdouts:
                names = "、".join(f.name for f in holdouts)
                ns.win_reason = f"对方未能在期限内完成目标，【{names}】成功守到了最后，获胜！"
        # survive 阵营：游戏结束时仍存活即胜（可与其他阵营并列）
        alive = self._alive_by_faction()
        for f in factions.values():
            if f.win == "survive" and alive.get(f.id, 0) > 0 and f.id not in ns.winners:
                ns.winners.append(f.id)

    # ------------------------------------------------------------------
    # 投票
    # ------------------------------------------------------------------

    def submit_vote(self, player: str, suspect: str, method: str,
                    motive: str) -> str:
        """提交投票：嫌疑人（角色 id 或姓名）+ 作案手法 + 作案动机。

        阵营夜晚模式下投票即放逐投票：嫌疑人必须是仍在场的玩家，
        且不再强制要求作案手法与动机（可留空）。
        """
        s = self.state
        if s.phase != Phase.VOTE:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能投票")
        p = self.get_player(player)
        if not p.alive:
            raise GameError(f"{player} 已经出局，不能投票")
        char = self.script.find_character(suspect)
        if char is None:
            valid = "、".join(c.name for c in self.script.characters)
            raise GameError(f"嫌疑人不存在: {suspect}（可选角色：{valid}）")
        if self.faction_mode:
            tp = self.player_of_character(char.id)
            if tp is None or not tp.alive:
                raise GameError("放逐投票的目标必须是仍在场的玩家")
        method = str(method).strip()
        motive = str(motive).strip()
        if not self.faction_mode and \
                self.script.rules.vote_requires_method_and_motive and (not method or not motive):
            raise GameError("投票必须同时给出作案手法和作案动机，不能只投嫌疑人")
        p.vote = Vote(suspect=char.id, method=method, motive=motive)
        return f"{player} 已完成投票（投票内容保密，复盘阶段统一公布）。"

    def resolve_exile(self) -> str:
        """放逐投票结算（仅阵营夜晚模式）：得票最高者出局，平票无人出局。"""
        s = self.state
        if not self.faction_mode:
            raise GameError("本剧本没有开启阵营对抗，无需放逐结算")
        if s.phase != Phase.VOTE:
            raise GameError(f"当前是{PHASE_NAMES[s.phase]}阶段，不能结算放逐投票")
        ns = self._night()
        if ns.exile_resolved:
            raise GameError("本轮放逐投票已经结算过了")
        tally: dict[str, float] = {}
        for p in s.players:
            if not p.alive or p.vote is None:
                continue  # 未投票视为弃权
            weight = self.script.find_character(p.character_id).vote_weight
            tally[p.vote.suspect] = tally.get(p.vote.suspect, 0.0) + weight
        ns.exile_resolved = True
        if not tally:
            msg = "无人投票，本轮无人出局。"
            ns.report.append(msg)
            return msg
        top = max(tally.values())
        leaders = [cid for cid, v in tally.items() if v == top]

        def _fmt(v: float) -> str:
            return str(int(v)) if v == int(v) else str(v)

        if len(leaders) > 1:
            names = "、".join(self.script.find_character(cid).name for cid in leaders)
            msg = f"放逐投票平票（{names} 各 {_fmt(top)} 票），本轮无人出局。"
            ns.report.append(msg)
            return msg
        cid = leaders[0]
        char = self.script.find_character(cid)
        tp = self.player_of_character(cid)
        assert tp is not None
        tp.alive = False
        msg = f"放逐投票结果：{tp.name}（{char.name}）以 {_fmt(top)} 票被放逐出局。"
        ns.report.append(msg)
        if char.on_death == "shoot":
            ns.pending_shooters.append(tp.name)
            msg += f" {tp.name} 在离开前还有机会带走一个人！"
        self._check_night_win()
        return msg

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
        night_winners: list[str] = []
        night_win_reason = ""
        night_factions: dict[str, str] = {}
        if self.faction_mode and s.night is not None:
            factions = self.script.night.factions
            night_winners = [factions[fid].name for fid in s.night.winners]
            night_win_reason = s.night.win_reason
            night_factions = {
                c.id: factions[c.faction].name
                for c in self.script.characters
                if c.faction and c.faction in factions
            }
        return RevealResult(
            truth=truth,
            scores=dict(s.scores),
            vote_hits=dict(s.vote_hits),
            key_evidence=[c for c in key_evidence if c is not None],
            night_winners=night_winners,
            night_win_reason=night_win_reason,
            night_factions=night_factions,
        )

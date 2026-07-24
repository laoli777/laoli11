# -*- coding: utf-8 -*-
"""剧本加载与校验。

不依赖第三方 jsonschema 库，手写校验函数；所有报错信息使用中文并
尽量指明出错位置，方便剧本作者定位问题。
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from .models import (
    Character,
    Clue,
    Location,
    Meta,
    NightConfig,
    NightEvent,
    NightFaction,
    NightScene,
    Rules,
    Script,
    TimelineEvent,
    Truth,
    Victim,
)

DIFFICULTIES = ("简单", "中等", "困难")

# 夜晚场景的内置行动类型
NIGHT_ACTIONS = ("protect", "inspect", "potion", "kill")
# 角色的被淘汰技能
ON_DEATH_SKILLS = ("shoot",)
# 夜晚事件的触发时机
NIGHT_EVENT_TRIGGERS = ("night", "none")
# 夜晚事件的效果类型
NIGHT_EFFECT_TYPES = ("extra_search", "block_scene", "reveal_clue", "nothing")


class ScriptValidationError(ValueError):
    """剧本校验失败。errors 中按条列出全部问题。"""

    def __init__(self, errors: list[str]):
        self.errors = list(errors)
        lines = "\n".join(f"  {i + 1}. {e}" for i, e in enumerate(self.errors))
        super().__init__(f"剧本校验未通过，共 {len(self.errors)} 处问题：\n{lines}")


# ---------------------------------------------------------------------------
# 基础校验工具
# ---------------------------------------------------------------------------

def _is_int(v: Any) -> bool:
    # 注意 bool 是 int 的子类，需排除
    return isinstance(v, int) and not isinstance(v, bool)


def _req_str(data: dict, key: str, ctx: str, errors: list[str]) -> str:
    """取必填非空字符串字段。"""
    if key not in data:
        errors.append(f"{ctx} 缺少必填字段 '{key}'")
        return ""
    v = data[key]
    if not isinstance(v, str) or not v.strip():
        errors.append(f"{ctx} 字段 '{key}' 必须是非空字符串，当前值: {v!r}")
        return ""
    return v


def _req_bool(data: dict, key: str, ctx: str, errors: list[str]) -> bool:
    if key not in data:
        errors.append(f"{ctx} 缺少必填字段 '{key}'")
        return False
    v = data[key]
    if not isinstance(v, bool):
        errors.append(f"{ctx} 字段 '{key}' 必须是布尔值 true/false，当前值: {v!r}")
        return False
    return v


def _req_int(
    data: dict, key: str, ctx: str, errors: list[str],
    minimum: int | None = None, maximum: int | None = None,
) -> int:
    if key not in data:
        errors.append(f"{ctx} 缺少必填字段 '{key}'")
        return 0
    v = data[key]
    if not _is_int(v):
        errors.append(f"{ctx} 字段 '{key}' 必须是整数，当前值: {v!r}")
        return 0
    if minimum is not None and v < minimum:
        errors.append(f"{ctx} 字段 '{key}' 不能小于 {minimum}，当前值: {v}")
    if maximum is not None and v > maximum:
        errors.append(f"{ctx} 字段 '{key}' 不能大于 {maximum}，当前值: {v}")
    return v


def _req_str_list(data: dict, key: str, ctx: str, errors: list[str],
                  allow_empty: bool = True) -> list[str]:
    if key not in data:
        errors.append(f"{ctx} 缺少必填字段 '{key}'")
        return []
    v = data[key]
    if not isinstance(v, list) or any(not isinstance(x, str) for x in v):
        errors.append(f"{ctx} 字段 '{key}' 必须是字符串数组")
        return []
    if not allow_empty and not v:
        errors.append(f"{ctx} 字段 '{key}' 不能为空数组")
    return list(v)


def _opt_str(data: dict, key: str, ctx: str, errors: list[str]) -> str | None:
    """取可选字符串字段；存在则必须是非空字符串。"""
    if key not in data:
        return None
    v = data[key]
    if not isinstance(v, str) or not v.strip():
        errors.append(f"{ctx} 字段 '{key}' 必须是非空字符串，当前值: {v!r}")
        return None
    return v


def _opt_number(
    data: dict, key: str, ctx: str, errors: list[str],
    minimum: float | None = None,
) -> float | None:
    """取可选数值字段（int/float，排除 bool）。"""
    if key not in data:
        return None
    v = data[key]
    if not isinstance(v, (int, float)) or isinstance(v, bool):
        errors.append(f"{ctx} 字段 '{key}' 必须是数字，当前值: {v!r}")
        return None
    if minimum is not None and v < minimum:
        errors.append(f"{ctx} 字段 '{key}' 不能小于 {minimum}，当前值: {v}")
        return None
    return float(v)


def _req_dict(data: dict, key: str, ctx: str, errors: list[str]) -> dict:
    if key not in data:
        errors.append(f"{ctx} 缺少必填字段 '{key}'")
        return {}
    v = data[key]
    if not isinstance(v, dict):
        errors.append(f"{ctx} 字段 '{key}' 必须是对象")
        return {}
    return v


# ---------------------------------------------------------------------------
# 各段校验
# ---------------------------------------------------------------------------

def _parse_meta(data: dict, errors: list[str]) -> Meta:
    ctx = "meta"
    m = _req_dict(data, "meta", "", errors)
    if not m:
        errors.append("剧本必须包含 meta 元信息")
        m = {}
    players = _req_dict(m, "players", ctx, errors)
    p_min = _req_int(players, "min", f"{ctx}.players", errors, minimum=1, maximum=20)
    p_max = _req_int(players, "max", f"{ctx}.players", errors, minimum=1, maximum=20)
    if p_min and p_max and p_min > p_max:
        errors.append(f"{ctx}.players 的 min({p_min}) 不能大于 max({p_max})")
    difficulty = _req_str(m, "difficulty", ctx, errors)
    if difficulty and difficulty not in DIFFICULTIES:
        errors.append(f"{ctx}.difficulty 必须是 {'/'.join(DIFFICULTIES)} 之一，当前: '{difficulty}'")
    return Meta(
        id=_req_str(m, "id", ctx, errors),
        title=_req_str(m, "title", ctx, errors),
        author=_req_str(m, "author", ctx, errors),
        version=_req_str(m, "version", ctx, errors),
        players_min=p_min,
        players_max=p_max,
        duration_minutes=_req_int(m, "duration_minutes", ctx, errors, minimum=1),
        difficulty=difficulty,
        tags=_req_str_list(m, "tags", ctx, errors),
        description=_req_str(m, "description", ctx, errors),
        background=_req_str(m, "background", ctx, errors),
    )


def _parse_victim(data: dict, errors: list[str]) -> Victim:
    v = _req_dict(data, "victim", "", errors)
    return Victim(
        name=_req_str(v, "name", "victim", errors),
        description=_req_str(v, "description", "victim", errors),
    )


def _parse_characters(data: dict, errors: list[str],
                      night: NightConfig | None) -> list[Character]:
    raw = data.get("characters")
    if not isinstance(raw, list) or not raw:
        errors.append("characters 必须是非空数组（每个元素是一名角色）")
        return []
    out: list[Character] = []
    seen: set[str] = set()
    for i, c in enumerate(raw):
        ctx = f"characters[{i}]"
        if not isinstance(c, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        cid = _req_str(c, "id", ctx, errors)
        if cid:
            if cid in seen:
                errors.append(f"{ctx} 的 id '{cid}' 与其他角色重复")
            seen.add(cid)
            ctx = f"角色 '{cid}'"
        # ---- 夜晚机制可选字段 ----
        faction = _opt_str(c, "faction", ctx, errors)
        if faction:
            if night is None or not night.factions:
                errors.append(f"{ctx} 声明了 faction，但剧本未配置 night.factions")
            elif faction not in night.factions:
                valid = "、".join(night.factions)
                errors.append(
                    f"{ctx} 的 faction '{faction}' 在 night.factions 中不存在（已定义：{valid}）")
        night_role = _opt_str(c, "night_role", ctx, errors)
        if night_role:
            roles = {s.actor_role for s in night.scenes if s.actor_role} if night else set()
            if night is None:
                errors.append(f"{ctx} 声明了 night_role，但剧本未配置 night")
            elif night_role not in roles:
                valid = "、".join(sorted(roles)) or "（无）"
                errors.append(
                    f"{ctx} 的 night_role '{night_role}' 没有对应的夜晚场景"
                    f"（night.scenes 中的 actor_role：{valid}）")
        vote_weight = _opt_number(c, "vote_weight", ctx, errors, minimum=0.0001)
        on_death = _opt_str(c, "on_death", ctx, errors)
        if on_death:
            if night is None:
                errors.append(f"{ctx} 声明了 on_death，但剧本未配置 night")
            elif on_death not in ON_DEATH_SKILLS:
                errors.append(
                    f"{ctx} 的 on_death '{on_death}' 不支持"
                    f"（可选值：{'、'.join(ON_DEATH_SKILLS)}）")
        out.append(Character(
            id=cid,
            name=_req_str(c, "name", ctx, errors),
            age=_req_int(c, "age", ctx, errors, minimum=1, maximum=120),
            gender=_req_str(c, "gender", ctx, errors),
            public_intro=_req_str(c, "public_intro", ctx, errors),
            private_script=_req_str(c, "private_script", ctx, errors),
            secrets=_req_str_list(c, "secrets", ctx, errors),
            goals=_req_str_list(c, "goals", ctx, errors),
            is_murderer=_req_bool(c, "is_murderer", ctx, errors),
            faction=faction,
            night_role=night_role,
            vote_weight=vote_weight if vote_weight is not None else 1.0,
            on_death=on_death,
        ))
    murderers = [c.id for c in out if c.is_murderer]
    if len(murderers) != 1:
        errors.append(
            f"必须有且仅有一名 is_murderer=true 的角色，当前有 {len(murderers)} 名"
            + (f": {murderers}" if murderers else "")
        )
    return out


def _parse_locations(data: dict, errors: list[str]) -> list[Location]:
    raw = data.get("locations")
    if not isinstance(raw, list) or not raw:
        errors.append("locations 必须是非空数组（每个元素是一个可搜证地点）")
        return []
    out: list[Location] = []
    seen: set[str] = set()
    for i, loc in enumerate(raw):
        ctx = f"locations[{i}]"
        if not isinstance(loc, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        lid = _req_str(loc, "id", ctx, errors)
        if lid:
            if lid in seen:
                errors.append(f"{ctx} 的 id '{lid}' 与其他地点重复")
            seen.add(lid)
            ctx = f"地点 '{lid}'"
        out.append(Location(
            id=lid,
            name=_req_str(loc, "name", ctx, errors),
            description=_req_str(loc, "description", ctx, errors),
        ))
    return out


def _parse_clues(data: dict, errors: list[str],
                 location_ids: set[str], character_ids: set[str],
                 search_rounds: int) -> list[Clue]:
    raw = data.get("clues")
    if not isinstance(raw, list) or not raw:
        errors.append("clues 必须是非空数组")
        return []
    out: list[Clue] = []
    seen: set[str] = set()
    for i, c in enumerate(raw):
        ctx = f"clues[{i}]"
        if not isinstance(c, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        cid = _req_str(c, "id", ctx, errors)
        if cid:
            if cid in seen:
                errors.append(f"{ctx} 的 id '{cid}' 与其他线索重复")
            seen.add(cid)
            ctx = f"线索 '{cid}'"
        loc = _req_str(c, "location", ctx, errors)
        if loc and loc not in location_ids:
            errors.append(f"{ctx} 的 location '{loc}' 在 locations 中不存在")
        ra = _req_int(c, "round_available", ctx, errors, minimum=1)
        if ra and search_rounds and ra > search_rounds:
            errors.append(
                f"{ctx} 的 round_available={ra} 超过了 rules.search_rounds={search_rounds}，"
                "这条线索将永远无法被搜到"
            )
        related = _req_str_list(c, "related_characters", ctx, errors)
        for rc in related:
            if rc not in character_ids:
                errors.append(f"{ctx} 的 related_characters 包含不存在的角色 id '{rc}'")
        out.append(Clue(
            id=cid,
            location=loc,
            name=_req_str(c, "name", ctx, errors),
            content=_req_str(c, "content", ctx, errors),
            round_available=ra,
            is_key_evidence=_req_bool(c, "is_key_evidence", ctx, errors),
            related_characters=related,
        ))
    return out


def _parse_timeline(data: dict, errors: list[str],
                    character_ids: set[str]) -> list[TimelineEvent]:
    raw = data.get("timeline")
    if not isinstance(raw, list) or not raw:
        errors.append("timeline 必须是非空数组")
        return []
    out: list[TimelineEvent] = []
    for i, t in enumerate(raw):
        ctx = f"timeline[{i}]"
        if not isinstance(t, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        involved = _req_str_list(t, "characters_involved", ctx, errors)
        for cid in involved:
            if cid not in character_ids:
                errors.append(f"{ctx} 的 characters_involved 包含不存在的角色 id '{cid}'")
        out.append(TimelineEvent(
            time=_req_str(t, "time", ctx, errors),
            event=_req_str(t, "event", ctx, errors),
            public=_req_bool(t, "public", ctx, errors),
            characters_involved=involved,
        ))
    return out


def _parse_rules(data: dict, errors: list[str]) -> Rules:
    r = data.get("rules")
    if r is None:
        # rules 可省略，取默认值
        return Rules()
    if not isinstance(r, dict):
        errors.append("rules 必须是对象")
        return Rules()
    return Rules(
        search_rounds=_req_int(r, "search_rounds", "rules", errors, minimum=1, maximum=10),
        searches_per_round=_req_int(r, "searches_per_round", "rules", errors, minimum=1, maximum=10),
        discussion_after_search=_req_bool(r, "discussion_after_search", "rules", errors),
        vote_requires_method_and_motive=_req_bool(
            r, "vote_requires_method_and_motive", "rules", errors),
    )


# ---------------------------------------------------------------------------
# night —— 夜晚机制（整体可选）
# ---------------------------------------------------------------------------

def _parse_night_factions(n: dict, errors: list[str]) -> dict[str, NightFaction]:
    raw = n.get("factions")
    if raw is None:
        return {}
    if not isinstance(raw, dict):
        errors.append("night.factions 必须是对象（键为阵营 id）")
        return {}
    out: dict[str, NightFaction] = {}
    for fid, f in raw.items():
        ctx = f"night.factions['{fid}']"
        if not isinstance(f, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        name = _req_str(f, "name", ctx, errors)
        win = _req_str(f, "win", ctx, errors)
        out[fid] = NightFaction(id=fid, name=name, win=win)
    for fid, f in out.items():
        if not f.win:
            continue
        if f.win in ("massacre", "survive"):
            continue
        if f.win.startswith("eliminate:"):
            target = f.win.split(":", 1)[1]
            if target == fid:
                errors.append(f"阵营 '{fid}' 的 win 不能是 eliminate 自身")
            elif target not in out:
                errors.append(
                    f"阵营 '{fid}' 的 win 引用了不存在的阵营 '{target}'"
                    f"（eliminate: 后必须是 night.factions 中的阵营 id）")
            continue
        errors.append(
            f"阵营 '{fid}' 的 win '{f.win}' 不合法"
            "（可选：eliminate:<阵营id> / massacre / survive）")
    return out


def _parse_night_scenes(n: dict, errors: list[str],
                        factions: dict[str, NightFaction]) -> list[NightScene]:
    raw = n.get("scenes")
    if raw is None:
        return []
    if not isinstance(raw, list):
        errors.append("night.scenes 必须是数组")
        return []
    out: list[NightScene] = []
    seen: set[str] = set()
    potion_count = 0
    for i, s in enumerate(raw):
        ctx = f"night.scenes[{i}]"
        if not isinstance(s, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        sid = _req_str(s, "id", ctx, errors)
        if sid:
            if sid in seen:
                errors.append(f"{ctx} 的 id '{sid}' 与其他场景重复")
            seen.add(sid)
            ctx = f"夜晚场景 '{sid}'"
        name = _req_str(s, "name", ctx, errors)
        action = _req_str(s, "action", ctx, errors)
        if action and action not in NIGHT_ACTIONS:
            errors.append(
                f"{ctx} 的 action '{action}' 不支持"
                f"（可选：{'、'.join(NIGHT_ACTIONS)}）")
        actor_role = _opt_str(s, "actor_role", ctx, errors)
        actor_faction = _opt_str(s, "actor_faction", ctx, errors)
        if bool(actor_role) == bool(actor_faction):
            errors.append(f"{ctx} 必须在 actor_role 与 actor_faction 中二选一（且只选一个）")
        if actor_faction and actor_faction not in factions:
            errors.append(
                f"{ctx} 的 actor_faction '{actor_faction}' 在 night.factions 中不存在")
        if action == "kill" and not actor_faction:
            errors.append(f"{ctx} 是 kill 场景，必须使用 actor_faction 指定行动阵营")
        if action in ("protect", "inspect", "potion") and not actor_role:
            errors.append(f"{ctx} 是 {action} 场景，必须使用 actor_role 指定行动角色")
        if action == "potion":
            potion_count += 1
        params = s.get("params", {})
        if not isinstance(params, dict):
            errors.append(f"{ctx} 的 params 必须是对象")
            params = {}
        else:
            params = dict(params)
            if action == "protect":
                for key in params:
                    if key not in ("no_consecutive_same_target", "no_self"):
                        errors.append(f"{ctx} 的 params 含有 protect 不支持的键 '{key}'")
                    elif not isinstance(params[key], bool):
                        errors.append(f"{ctx} 的 params.{key} 必须是布尔值")
            elif action == "potion":
                for key in params:
                    if key not in ("antidote", "poison"):
                        errors.append(f"{ctx} 的 params 含有 potion 不支持的键 '{key}'")
                    elif not _is_int(params[key]) or params[key] < 0:
                        errors.append(f"{ctx} 的 params.{key} 必须是不小于 0 的整数")
            elif params:
                errors.append(f"{ctx} 是 {action} 场景，不支持 params")
        prompt = s.get("prompt", "")
        if not isinstance(prompt, str):
            errors.append(f"{ctx} 的 prompt 必须是字符串")
            prompt = ""
        out.append(NightScene(
            id=sid, name=name, action=action,
            actor_role=actor_role, actor_faction=actor_faction,
            prompt=prompt, params=params,
        ))
    if potion_count > 1:
        errors.append("night.scenes 中最多只能有一个 potion（用药）场景")
    return out


def _parse_night_events(n: dict, errors: list[str],
                        scene_ids: set[str]) -> list[NightEvent]:
    raw = n.get("events")
    if raw is None:
        return []
    if not isinstance(raw, list):
        errors.append("night.events 必须是数组")
        return []
    out: list[NightEvent] = []
    seen: set[str] = set()
    for i, e in enumerate(raw):
        ctx = f"night.events[{i}]"
        if not isinstance(e, dict):
            errors.append(f"{ctx} 必须是对象")
            continue
        eid = _req_str(e, "id", ctx, errors)
        if eid:
            if eid in seen:
                errors.append(f"{ctx} 的 id '{eid}' 与其他事件重复")
            seen.add(eid)
            ctx = f"夜晚事件 '{eid}'"
        name = _req_str(e, "name", ctx, errors)
        weight = 1
        if "weight" in e:
            weight = _req_int(e, "weight", ctx, errors, minimum=0)
        trigger = e.get("trigger", "night")
        if trigger not in NIGHT_EVENT_TRIGGERS:
            errors.append(
                f"{ctx} 的 trigger '{trigger}' 不合法"
                f"（可选：{'、'.join(NIGHT_EVENT_TRIGGERS)}）")
        description = e.get("description", "")
        if not isinstance(description, str):
            errors.append(f"{ctx} 的 description 必须是字符串")
            description = ""
        effect = e.get("effect", {"type": "nothing"})
        if not isinstance(effect, dict):
            errors.append(f"{ctx} 的 effect 必须是对象")
            effect = {"type": "nothing"}
        else:
            effect = dict(effect)
        etype = effect.get("type", "nothing")
        if etype not in NIGHT_EFFECT_TYPES:
            errors.append(
                f"{ctx} 的 effect.type '{etype}' 不支持"
                f"（可选：{'、'.join(NIGHT_EFFECT_TYPES)}）")
        elif etype == "block_scene":
            target = effect.get("scene", "")
            if not isinstance(target, str) or target not in scene_ids:
                errors.append(
                    f"{ctx} 的 effect.scene '{target}' 在 night.scenes 中不存在")
        elif etype == "extra_search":
            count = effect.get("count", 1)
            if not _is_int(count) or count < 1:
                errors.append(f"{ctx} 的 effect.count 必须是不小于 1 的整数")
            target = effect.get("target", "all")
            if target not in ("all", "random"):
                errors.append(f"{ctx} 的 effect.target 只能是 all 或 random")
        out.append(NightEvent(
            id=eid, name=name, description=description,
            weight=weight, trigger=trigger, effect=effect,
        ))
    return out


def _parse_night(data: dict, errors: list[str]) -> NightConfig | None:
    raw = data.get("night")
    if raw is None:
        return None
    if not isinstance(raw, dict):
        errors.append("night 必须是对象")
        return None
    factions = _parse_night_factions(raw, errors)
    scenes = _parse_night_scenes(raw, errors, factions)
    events = _parse_night_events(raw, errors, {s.id for s in scenes if s.id})
    return NightConfig(factions=factions, scenes=scenes, events=events)


def _cross_validate_night(night: NightConfig, characters: list[Character],
                          errors: list[str]) -> None:
    """夜晚配置与角色之间的交叉校验。"""
    # 每个 actor_role 至少要有一名角色声明对应的 night_role
    roles = {c.night_role for c in characters if c.night_role}
    for s in night.scenes:
        if s.actor_role and s.actor_role not in roles:
            errors.append(
                f"夜晚场景 '{s.id}' 的 actor_role '{s.actor_role}'"
                " 没有任何角色声明对应的 night_role")
    # 每个阵营至少要有一名角色
    if night.factions:
        in_faction = {c.faction for c in characters if c.faction}
        for fid, f in night.factions.items():
            if fid not in in_faction:
                errors.append(f"阵营 '{fid}'（{f.name}）没有任何角色")


def _parse_truth(data: dict, errors: list[str],
                 character_ids: set[str], clues: list[Clue],
                 murderer_ids: list[str]) -> Truth:
    t = _req_dict(data, "truth", "", errors)
    murderer = _req_str(t, "murderer", "truth", errors)
    if murderer and murderer not in character_ids:
        errors.append(f"truth.murderer '{murderer}' 在 characters 中不存在")
    if murderer and murderer_ids and murderer not in murderer_ids:
        errors.append(
            f"truth.murderer 是 '{murderer}'，但标记 is_murderer=true 的角色是 "
            f"{murderer_ids}，两者必须一致"
        )
    clue_map = {c.id: c for c in clues}
    chain = _req_str_list(t, "key_evidence_chain", "truth", errors)
    for cid in chain:
        if cid not in clue_map:
            errors.append(f"truth.key_evidence_chain 包含不存在的线索 id '{cid}'")
        elif not clue_map[cid].is_key_evidence:
            errors.append(
                f"truth.key_evidence_chain 中的线索 '{cid}' 未标记 is_key_evidence=true，"
                "关键证据链里的线索应当都是关键证据"
            )
    return Truth(
        murderer=murderer,
        method=_req_str(t, "method", "truth", errors),
        motive=_req_str(t, "motive", "truth", errors),
        full_story=_req_str(t, "full_story", "truth", errors),
        key_evidence_chain=chain,
    )


# ---------------------------------------------------------------------------
# 入口
# ---------------------------------------------------------------------------

def validate_script(data: Any) -> Script:
    """校验并构建 Script 对象；失败时抛出 ScriptValidationError。"""
    errors: list[str] = []
    if not isinstance(data, dict):
        raise ScriptValidationError(["剧本顶层必须是 JSON 对象"])

    rules = _parse_rules(data, errors)
    meta = _parse_meta(data, errors)
    victim = _parse_victim(data, errors)
    night = _parse_night(data, errors)
    characters = _parse_characters(data, errors, night)
    locations = _parse_locations(data, errors)

    character_ids = {c.id for c in characters if c.id}
    location_ids = {loc.id for loc in locations if loc.id}
    murderer_ids = [c.id for c in characters if c.is_murderer]

    clues = _parse_clues(data, errors, location_ids, character_ids, rules.search_rounds)
    timeline = _parse_timeline(data, errors, character_ids)
    truth = _parse_truth(data, errors, character_ids, clues, murderer_ids)

    if night is not None and characters:
        _cross_validate_night(night, characters, errors)

    if characters and meta.players_min:
        n = len(characters)
        if not (meta.players_min <= n <= meta.players_max):
            errors.append(
                f"角色数量为 {n}，不在 meta.players 允许的 "
                f"[{meta.players_min}, {meta.players_max}] 范围内"
            )

    if errors:
        raise ScriptValidationError(errors)
    return Script(
        meta=meta, victim=victim, characters=characters, locations=locations,
        clues=clues, timeline=timeline, rules=rules, truth=truth, night=night,
    )


def load_script(path: str | Path) -> Script:
    """从 script.json 加载剧本，完成全部校验。

    :raises ScriptValidationError: 文件无法解析或内容不符合格式规范。
    """
    p = Path(path)
    if not p.is_file():
        raise ScriptValidationError([f"剧本文件不存在: {p}"])
    try:
        text = p.read_text(encoding="utf-8")
    except UnicodeDecodeError as e:
        raise ScriptValidationError([f"剧本文件必须使用 UTF-8 编码: {e}"]) from e
    try:
        data = json.loads(text)
    except json.JSONDecodeError as e:
        raise ScriptValidationError(
            [f"剧本文件不是合法的 JSON（第 {e.lineno} 行第 {e.colno} 列）: {e.msg}"]
        ) from e
    return validate_script(data)

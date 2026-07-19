# -*- coding: utf-8 -*-
"""token 会话管理：token ↔ player_id 映射，持久化到 data/sessions.json。

会话文件损坏时按全新会话处理（玩家重新登录即可，不致命）；
写入与 players.py 一样采用「临时文件 + rename」的原子方式。
"""
from __future__ import annotations

import json
import os
import secrets
from pathlib import Path


class SessionStore:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._tokens: dict[str, str] = {}  # token -> player_id
        self._load()

    def _load(self) -> None:
        if not self.path.exists():
            return
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (json.JSONDecodeError, UnicodeDecodeError, OSError):
            return
        sessions = data.get("sessions", {}) if isinstance(data, dict) else {}
        if isinstance(sessions, dict):
            self._tokens = {str(k): str(v) for k, v in sessions.items()}

    def _save(self) -> None:
        tmp = self.path.with_name(self.path.name + ".tmp")
        payload = json.dumps({"sessions": self._tokens}, ensure_ascii=False, indent=2)
        tmp.write_text(payload + "\n", encoding="utf-8")
        os.replace(tmp, self.path)

    def create_token(self, player_id: str) -> str:
        """为玩家签发新 token（旧 token 依然有效，支持多端登录）。"""
        token = secrets.token_hex(16)
        self._tokens[token] = player_id
        self._save()
        return token

    def resolve(self, token: str) -> str | None:
        """token → player_id；无效 token 返回 None。"""
        if not token:
            return None
        return self._tokens.get(token)

    def revoke(self, token: str) -> None:
        """注销 token（静默处理不存在的 token）。"""
        if token in self._tokens:
            del self._tokens[token]
            self._save()

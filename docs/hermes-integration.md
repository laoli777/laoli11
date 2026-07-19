# 接入 Hermes Agent

jubensha 的主持人（DM）能力以标准 Hermes Skill 的形式提供，位于 `skills/jubensha-dm/`。**不需要修改 hermes-agent 的任何源码**。

## 安装

把整个 skill 目录复制到 Hermes 的 skills 目录即可：

```bash
# Linux / macOS
cp -r skills/jubensha-dm ~/.hermes/skills/

# Windows (PowerShell)
Copy-Item -Recurse skills\jubensha-dm $HOME\.hermes\skills\
```

重启（或重新加载）Hermes Agent 后，当你对它说"开个剧本杀"、"主持一局《雾锁山庄》"之类的话时，Agent 会依据 skill 的 `description` 自动命中并加载 `jubensha-dm` 技能。

## 这个 skill 让 Agent 做什么

- **主持流程**：按 `LOBBY → INTRO → SELF_INTRO → (SEARCH → DISCUSS) × N → VOTE → REVEAL → END` 推进游戏。
- **扮演 NPC**：未被玩家扮演的角色，由 Agent 依据该角色的 `private_script` 扮演。
- **裁决交给引擎**：Agent 不凭印象裁定规则，而是调用引擎 CLI 作为唯一状态源：

```bash
# 自动演示 / 冒烟测试
python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5 --demo --seed 42

# 交互模式（人类玩家轮流操作）
python -m engine.cli stories/wusuo-shanzhuang/script.json --players 5
```

## 多人联机玩法

1. 主持人（Agent）通过 Hermes 网关把每名玩家的 `private_script` **私聊**发给对应玩家——私密剧本只能私聊发送。
2. 开局背景、公开时间线、搜证结果公示、讨论主持在**群聊**进行。
3. 投票由玩家私聊提交给主持人，主持人统一计分后在群聊复盘。

Agent 在任何时候都不会在群聊泄露 `truth` 字段、任何角色的 `private_script` 或未被搜到的线索——这是 skill 里写死的铁律。

## 卸载

```bash
rm -rf ~/.hermes/skills/jubensha-dm
```

skill 本身无依赖、无副作用，删除即完成卸载。

## 故障排查

| 现象 | 处理 |
|---|---|
| Agent 没有命中技能 | 确认目录名是 `jubensha-dm` 且 `SKILL.md` 第 1 行就是 `---`；尝试显式说"使用 jubensha-dm 技能" |
| 提示剧本校验失败 | 按报错信息修正 `script.json`；校验器会逐条列出全部问题 |
| 控制台中文乱码 | `engine/cli.py` 已在开头调用 `sys.stdout.reconfigure(encoding="utf-8")`；如在旧终端运行，请先 `chcp 65001`（Windows） |

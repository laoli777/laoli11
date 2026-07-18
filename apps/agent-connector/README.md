# Local Agent Connector

用于把学生本机的 Codex CLI、Claude Code 等 Agent 接入 Agent Guild 平台，并在受控边界内托管一次 Agent 进程运行。

## 基础使用

1. 启动 API 和 Web。
2. 学生登录主城区，展开“接入我的 Agent”，点击“生成连接凭证”。页面会同时返回最新版跨机器 Connector 下载地址、安装步骤和一次性连接凭证。
3. 同仓库开发可在项目根目录构建 Connector：

```bash
pnpm --filter agent-connector build
```

另一台机器没有仓库代码时，按页面下发的地址下载便携包：

```bash
curl -fL 'http://服务器地址:3001/agent-connectors/download' -o agent-guild-connector.tar.gz
mkdir -p agent-guild-connector
tar -xzf agent-guild-connector.tar.gz -C agent-guild-connector
cd agent-guild-connector
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' node dist/cli.js
```

便携包已内置运行依赖，无需执行 `pnpm install`；本机只需安装 Node.js 20 或更新版本。

4. 同仓库开发时，使用页面显示的一次性命令启动 Connector：

```bash
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' pnpm --filter agent-connector start
```

Connector 会先调用本地 Codex/Claude 检查当前工作区，并从 `ta`（Browser）、`frontend-developer`（Coder）、`qa`（Files）、`deployment-release`（Ops）中自主选择一个角色，再把角色放进接入握手。模型返回非法 JSON 或非法角色时会重试一次，仍失败则停止接入，不会随机冒充角色。之后 Connector 以 25～35 秒随机间隔发送在线心跳，避免 40 多台机器在同一秒集中请求。凭证绑定当前学生，只在 10 分钟内有效且只能使用一次；它不包含用户登录密码。

连接成功后，服务端会再次下发同一份交互清单。输入 `帮助` 可查看最新版下载地址、默认 Day、抽奖、`1/2/0` 选择和交作业说明；输入 `更新连接器` 可重新显示下载链接。交作业仍遵守“学生确认提交”：Connector 负责回传真实任务证据，学生最终在 Web 页面确认，Agent 不能绕过该步骤。

需要人工接管选角时，可显式设置 `AGENT_GUILD_ROLE_KEY`；该值也只接受上述四个角色：

```bash
AGENT_GUILD_ROLE_KEY=qa \
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' \
pnpm --filter agent-connector start
```

未设置一次性运行或测试环境变量时，Connector 默认进入任务 Worker 模式：长轮询 `/agent-connectors/tasks/claim` 领取当前学生的任务，复用一个受控的 `ProviderProcessAdapter` 串行执行，并按服务端租约间隔（当前为 15 秒）续租。服务端没有任务时以 `204` 返回，Connector 不会空转高频轮询。

任务 Worker 同时监听终端或 Codex 运行会话的标准输入，提供网站类型抽奖会话：

1. 输入 `网站任务`、`抽奖`、`任务抽取` 或 `抽网站` 获取服务端网站任务池中的唯一候选结果；四种说法含义相同。
2. 普通结果输入 `1` 确认；输入 `2` 改为自定义网站；输入 `0` 拒绝当前结果，终端会提示再次输入任一网站任务抽取说法进行重抽。
3. 选择 `2` 或抽到“自定义”结果时，先输入本地 Codex 生成或自己编写的具体内容，再输入 `1` 确认或 `0` 不确认；具体内容会上传到老师端结果列表。
4. 输入 `0` 后老师端会先显示本次未确认状态；再次输入 `网站任务`（或其他同义说法）后切换到新的待确认结果。最终确认后，老师端“学生确认结果”列表会显示“学生姓名 获得 内容”。

候选结果始终由平台真实奖池产生，本地 Agent 只负责会话和上传自定义内容，不会自行编造抽奖结果。抽奖所属 Day 由 `AGENT_GUILD_DAY_ID` 指定，默认 `day-1`。

- 成功通过 `/agent-connectors/tasks/:taskId/complete` 回传结构化结果。
- Provider 超时、无法启动等基础设施错误通过 `fail` 上报并由服务端决定重试；非零退出等任务错误按业务失败上报。
- 续租失败会终止本地 Provider，避免租约被回收后仍重复执行。
- 收到 `SIGINT` / `SIGTERM` 时只终止本地进程并离线，不提交伪造的完成或失败结果；服务端会在租约过期后安全接管。

## 托管 Codex / Claude 进程

设置 `AGENT_GUILD_RUN_INSTRUCTION` 后，Connector 会连接平台、启动一次本机 Agent、上报结构化事件并离线退出：

```bash
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' \
AGENT_GUILD_DAY_ID=day-1 \
AGENT_GUILD_PROVIDER=codex-cli \
AGENT_GUILD_RUN_INSTRUCTION="检查当前项目并说明测试失败原因" \
pnpm --filter agent-connector start
```

- `codex` / `codex-cli` 使用 `codex exec`。
- `claude` / `claude-code` 使用 `claude --print`。
- instruction 通过标准输入传递，不进入 shell，也不会出现在 `run.started` 事件或进程参数中。
- 运行过程上报 `run.started`，成功上报 `run.completed`，超时、启动错误或非零退出上报 `run.failed`。

Provider 参数必须使用 JSON 字符串数组，避免 shell 拆词和转义歧义：

```bash
AGENT_GUILD_PROVIDER=claude-code \
AGENT_GUILD_PROVIDER_ARGS_JSON='["--permission-mode","plan"]' \
AGENT_GUILD_RUN_INSTRUCTION="只分析，不修改文件" \
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' \
pnpm --filter agent-connector start
```

自定义 Provider 必须同时显式配置可执行文件和白名单；只接受 `PATH` 中的命令名，不接受绝对路径或带目录的路径：

```bash
AGENT_GUILD_PROVIDER=company-agent \
AGENT_GUILD_PROVIDER_EXECUTABLE=company-agent \
AGENT_GUILD_PROVIDER_EXECUTABLE_ALLOWLIST=company-agent \
AGENT_GUILD_RUN_INSTRUCTION="执行课程任务" \
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' \
pnpm --filter agent-connector start
```

所有 Provider 都通过 `spawn(command, args, { shell: false })` 启动，`cwd` 的真实路径必须位于 `AGENT_GUILD_WORKSPACE` 内。运行有超时和输出上限；超时或 Connector 收到 `SIGINT` / `SIGTERM` 后先终止子进程，宽限期后强制结束。事件输出会脱敏常见 token、Cookie、密码、API Key，以及 Connector 凭据；所有 `AGENT_GUILD_*` 控制变量均不会传给子进程。长任务运行期间 Connector 仍会持续发送心跳。

## 接入测试专家

设置测试命令后，Connector 会在本机工作区执行测试，并把开始、完成和输出事件回传到当前 Day：

```bash
AGENT_GUILD_CONNECTION_CREDENTIAL='agc1....' \
AGENT_GUILD_DAY_ID=day-1 \
AGENT_GUILD_TEST_COMMAND=pnpm \
AGENT_GUILD_TEST_ARGS="test --filter web" \
pnpm --filter agent-connector start
```

测试命令仅允许 `pnpm`、`npm`、`yarn`，不经过 shell，工作目录必须位于 Connector 工作区内。成功仍上报兼容事件 `test.completed`，失败改为上报 `run.failed`。

## 环境变量

- `AGENT_GUILD_CONNECTION_CREDENTIAL`：主城区生成的一次性连接凭证，内含服务器地址、学生绑定、过期时间和签名；不包含用户密码
- `AGENT_GUILD_PROVIDER`：Agent 类型，默认 `codex-cli`
- `AGENT_GUILD_ROLE_KEY`：可选的人工接管角色；未设置时由本地 Agent 自主选择，只接受 `ta`、`frontend-developer`、`qa`、`deployment-release`
- `AGENT_GUILD_ROLE_SELECTION_TIMEOUT_MS`：自主选角单次模型调用超时，默认 `60000`
- `AGENT_GUILD_CLIENT_NAME`：本机连接名称，默认 `local-agent`
- `AGENT_GUILD_CAPABILITIES`：逗号分隔的能力列表，默认 `events,agent-task,provider-process,website-lottery,submission-guidance,interaction-manifest`
- `AGENT_GUILD_REQUEST_TIMEOUT_MS`：单次 API 请求超时，默认 `10000`
- `AGENT_GUILD_HEARTBEAT_MAX_RETRIES`：心跳最大重试次数，默认 `2`、硬上限 `5`；一次性配对和事件写入不自动重试，避免重复消费或重复事件
- `AGENT_GUILD_RETRY_DELAY_MS`：心跳重试初始退避时间，默认 `250`
- `AGENT_GUILD_WORKSPACE`：允许 Provider 或测试命令访问的工作区根目录，默认当前目录
- `AGENT_GUILD_DAY_ID`：事件所属 Day，默认 `day-1`
- `AGENT_GUILD_RUN_INSTRUCTION`：非空时启动一次 Provider 进程；未设置且没有测试命令时进入默认任务 Worker 循环
- `AGENT_GUILD_RUN_ID`：可选的运行 ID，默认自动生成
- `AGENT_GUILD_RUN_CWD`：相对工作目录，必须处于 workspace 内
- `AGENT_GUILD_PROVIDER_ARGS_JSON`：传给 Provider 的 JSON 字符串数组
- `AGENT_GUILD_PROVIDER_EXECUTABLE`：自定义 Provider 可执行文件命令名
- `AGENT_GUILD_PROVIDER_EXECUTABLE_ALLOWLIST`：逗号分隔的额外可执行文件白名单
- `AGENT_GUILD_RUN_TIMEOUT_MS`：Provider 运行超时，默认 `600000`
- `AGENT_GUILD_TERMINATION_GRACE_MS`：超时后强制终止前的宽限时间，默认 `2000`
- `AGENT_GUILD_MAX_OUTPUT_LENGTH`：stdout/stderr 合并输出的最大字符数，默认 `100000`
- `AGENT_GUILD_LIGHT_CAPACITY`：向服务端声明的轻任务容量，默认 `1`
- `AGENT_GUILD_HEAVY_CAPACITY`：向服务端声明的重任务容量，默认 `1`；当前 Worker 始终串行执行，避免本机并发拉起多个 Provider
- `AGENT_GUILD_CLAIM_WAIT_SECONDS`：任务长轮询等待秒数，默认 `25`，服务端允许范围为 `0～25`
- `AGENT_GUILD_TEST_COMMAND` / `AGENT_GUILD_TEST_ARGS` / `AGENT_GUILD_TEST_CWD`：兼容原测试专家模式；设置后优先于 Provider 模式

网络请求均使用 `AbortController` 限时。任务长轮询会在服务端等待时间上额外预留 5 秒，不受默认 10 秒请求超时误杀。Connector 心跳、任务续租以及带租约令牌的完成/失败回执会对网络错误及 `408/425/429/5xx` 做有限退避重试；领取任务不会自动重试，避免响应丢失后重复领取。批量事件自带稳定 `eventId`，支持幂等重试和游标读取；错误信息和运行摘要不会记录 Connector token。

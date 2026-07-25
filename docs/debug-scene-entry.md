# 3D 场景调试直达入口

## 已选入口

采用两个无持久化入口，且仅在剧本选择页响应：

1. 在 2 秒内连续点击剧本展示卡 5 次。
2. 按 `Ctrl+Shift+D` 或反引号键（`）。

不采用 `debug.ini`：当前客户端运行在浏览器中，不能可靠读取服务器/安装目录中的任意文件；配置文件残留还可能让正式环境意外开放调试功能。

## 当前实现

- 面板与场景调试控制器：[debug.js](../webserver/static/debug.js)
- 面板、HUD 和场景容器：[index.html](../webserver/static/index.html)
- 调试视觉样式：[style.css](../webserver/static/style.css)
- 静态资源接线回归测试：[test_webserver.py](../tests/test_webserver.py)

调试入口不请求 `/api/rooms`，不创建房间，不分配正式角色，也不写玩家战绩。内置 `BrowserSceneBridge` 用现有场景图提供可操作的接线检查：默认测试角色支持 WASD/方向键移动、Q/E 旋转视图；交互物不渲染标记，角色进入不可见 Trigger 范围时自动调查；FPS 由 `requestAnimationFrame` 采样。

调查结果分为两类：重要线索显示物件名、具体文本和【收录至线索簿】按钮；无关杂物固定显示标题【空】和“这里没有有用的线索……”。弹窗开启时角色输入暂停，收录或确认后恢复。测试角色使用 `idle / walk / investigate / pickup` 四态 2D 动作帧，状态由移动与调查流程自动切换。

左键点击地面寻路、缓动转弯及 Unity/Unreal 参数见 [点击寻路与 Q 版移动动画规格](click-to-move.md)。

## 真实 3D 客户端桥接契约

当前仓库没有 Unity/Unreal 工程、3D 场景文件或玩家 Prefab/Blueprint。真正的 3D 宿主应在 `debug.js` 加载前注入 `window.Game3DSceneBridge`：

```javascript
window.Game3DSceneBridge = {
  async load(scene) {},
  resetInteractables() {},
  getStats() { return { total: 0, investigated: 0 }; },
  leave() {},
};
```

### `load(scene)`

输入包含 `id`、`title`、`objects`。实现必须：

1. 将会话模式设置为 `DebugSolo`，跳过房间、人数、角色分配和准备校验。
2. 异步加载 `id` 对应的 3D 场景。
3. 在场景默认 `DebugSpawnPoint` 生成项目正式玩家 Prefab/Blueprint；使用固定的测试角色外观和离线输入控制器。
4. 注册场景全部交互物；以稳定 ID 统计总数和已调查数，并监听 Trigger Enter/Exit。
5. 加载失败时返回选本页，不能创建半完成的正式局。

### `resetInteractables()`

清空当前调试会话的 discovered/investigated ID 集合，并向每个交互物发送 `ResetDebugState`。需要同时恢复显隐、拾取状态、动画、材质轮廓和一次性触发器。

### `getStats()`

返回当前场景交互物总数与已调查数。原生 HUD 的 FPS 应使用引擎帧时间计算；Web 面板可通过消息桥每 250–500 ms 更新一次，禁止逐帧跨语言调用。

### `leave()`

卸载当前场景和测试 Pawn，销毁 `DebugSolo` 的临时状态，然后回到剧本选择页。不得把调试线索、背包或坐标合并进正式玩家存档。

## 发布安全

建议正式构建通过编译标志关闭入口，而不是只隐藏按钮：

- Unity：`#if UNITY_EDITOR || DEVELOPMENT_BUILD`
- Unreal：`#if !UE_BUILD_SHIPPING`
- Web：构建时设置 `ENABLE_SCENE_DEBUG=false` 并排除 `debug.js`

服务端仍应拒绝任何未经过房间授权的正式游戏状态写入；客户端调试模式不能成为绕过权限的凭证。

## 验收清单

- 两种隐藏入口只在选择页生效，输入框打字不会误触。
- 五个剧本均可加载，场景名称与映射 ID 正确。
- 调试进入不创建房间、不增加总场次。
- 默认测试角色能够移动、旋转视角，并受正式碰撞规则约束。
- 交互物总数与场景注册表一致；调查后计数增加，重置后归零。
- 返回选本会停止输入/FPS循环并释放目标场景资源。
- Shipping/Release 构建不包含调试入口。

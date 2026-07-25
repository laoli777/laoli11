# 五剧本高品质 3D 动漫渲染升级规格

> 目标平台：PC / 主机优先；Unity 6 HDRP 或 Unreal Engine 5。本文是可直接交给技术美术、场景、角色与客户端程序的落地规格。当前仓库是 Python + Web DEMO，不含 Unity/Unreal 工程、模型和贴图，因此本文不代表五个 3D 场景已制作完成。

## 0. 版本边界与统一原则

- `graphics-rendering`、`world-labs-text-prompt` 不在当前环境的可用 Skill 列表中，本方案未调用这两个 Skill。
- 本文取代旧规格中的“纯色块、2–3 阶硬切、全场景粗描边”渲染要求；剧本、空间尺寸、交互物 ID、场景切换与线索逻辑继续沿用原规格。
- 风格目标是“高品质 3D 动漫”，不是复刻任何特定作品。参考仅用于说明空间感与完成度；模型、纹样、服装、特效和命名必须原创。
- 交互物不显示编号、金色圆圈或常驻发光轮廓。角色进入 Trigger 后自动减速并播放调查动作；重要线索与无关杂物继续使用两类弹窗。

## 1. 全局渲染基线

### 1.1 推荐技术栈

| 模块 | Unity 6 HDRP | Unreal Engine 5 |
|---|---|---|
| 动态全局光 | Adaptive Probe Volumes；必要时启用 Screen Space GI | Lumen GI + Lumen Reflections |
| 主阴影 | Directional Light + Contact Shadows，近景高分辨率级联 | Directional Light + Virtual Shadow Maps |
| 抗锯齿 | TAA；支持平台可用 DLSS/FSR | TSR；支持平台可用 DLSS/FSR |
| AO | HDRP SSAO，强度保持克制 | Lumen 间接遮蔽 + PP AO 微调 |
| 雾 | Fog + Local Volumetric Fog | Exponential Height Fog + Volumetric Fog |
| 后期 | Global Volume | Unbound Post Process Volume |
| 静态几何 | LOD Group、GPU Instancing、Occlusion Culling | Nanite（建筑/石材）+ HLOD/实例化 |

Unity 的 Bloom、景深与 AO 均通过 Volume Override 配置；AO 还需在 HDRP Asset 与 Camera Frame Settings 中启用。官方说明见 [HDRP Bloom](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition%4017.0/manual/Post-Processing-Bloom.html)、[HDRP Depth of Field](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition%4017.0/manual/Post-Processing-Depth-of-Field.html)、[HDRP SSAO](https://docs.unity3d.com/Packages/com.unity.render-pipelines.high-definition%4017.0/manual/Override-Ambient-Occlusion.html)。Unreal 的 Lumen、后期和 PBR 输入说明见 [Lumen GI and Reflections](https://dev.epicgames.com/documentation/en-us/unreal-engine/lumen-global-illumination-and-reflections-in-unreal-engine)、[Post Process Effects](https://dev.epicgames.com/documentation/en-us/unreal-engine/post-process-effects-in-unreal-engine)、[Physically Based Materials](https://dev.epicgames.com/documentation/en-us/unreal-engine/physically-based-materials-in-unreal-engine?lang=en-US)。

### 1.2 主材质 `M_AnimePBR_Master`

所有不透明资产统一从一个主材质实例化：

| 输入 | 规范 |
|---|---|
| Base Color | 保留中高饱和度；暗部不直接混黑，按场景混入蓝、紫或棕色 |
| Normal | 建筑/石材强度 `0.65–0.9`，木/布 `0.35–0.65`，角色面部 `0–0.15` |
| Roughness | 必须使用贴图并限定合理区间；禁止全材质同一数值 |
| Metallic | 纯金属主体接近 `1`，非金属接近 `0`；铜绿、灰尘和涂层用遮罩混合 |
| AO/Cavity | 仅加强缝隙和接触处，最终乘数 `0.65–1.0`，禁止脏黑一片 |
| Detail Normal | 近景证物 `512–1024 px/m`；建筑 `256–512 px/m`，按距离淡出 |
| Anime Wrap | 漫反射包裹 `0.12–0.20`，软化面部/布料阴影，不做硬色阶切割 |
| Specular Clamp | 非金属高光强度限制 `0.25–0.5`，防止塑料感 |
| Emissive Mask | 发光纹样、屏幕和晶体独立遮罩，以 nits/曝光结果校准 |
| Outline | 仅角色、重要剪影和特写证物；1080p `0.6–1.2 px`，随距离衰减 |

贴图打包建议：BaseColor、Normal、ORM（R=AO、G=Roughness、B=Metallic）、Emission/Mask。透明玻璃、烟雾、晶体另建材质，避免让一个万能 Shader 产生过多变体。

### 1.3 灯光、曝光与后期统一值

用户需求中的“强度 0.2/0.8/1.5/2”定义为美术相对倍率，不直接等同引擎物理单位。先在统一曝光下用下表换算，再依据灰卡与角色肤色微调：

| 项目 | 建议基线 |
|---|---|
| 室外月光 Directional | `0.8–2.0 lux`；色温 `7500–9000K` |
| 室内局部灯 | `300–700 lm`；灯笼/煤油灯可用 IES 或手工衰减曲线 |
| 发光晶体/霓虹 | 表面 `800–2500 nits`，另配低强度局部光照亮附近几何 |
| 阴影 | 角色/证物 Contact Shadow `0.3–0.8m`；阴影不能纯黑 |
| Bloom | Threshold `1.0–1.2`，Intensity `0.18–0.45`，Scatter `0.55–0.7` |
| AO | Radius `0.35–0.8m`，Intensity `0.25–0.55` |
| Tone Mapping | ACES；白点保留纹理，最高亮度不得大面积剪白 |
| Color Adjustments | Saturation `+5%～+10%`，Contrast `+5%～+12%` |
| Vignette | `0.12–0.18`，只聚焦画面，不可看见明显黑圈 |
| Gameplay DOF | 焦点跟随角色；近景弱、远景渐进，调查弹窗期间降低或关闭 |

### 1.4 45° 相机与跑图基线

- 透视相机俯角 `45°`，FOV `32–38°`；室内以 `34°` 为基准，列车可降至 `30–32°` 抑制狭长变形。
- 相机跟随偏移约 `(0, 8.5, -8.5)m`，位置 Lag `0.14–0.20s`，旋转 Lag `0.10–0.16s`。
- 小跑速度 `6m/s`，搜索慢走 `2.5m/s`，起步 `0.35s`，刹停 `0.32s`，转向 `720°/s`，到达半径 `0.35m`。
- 跑动镜头 Bob：垂直 `0.025–0.04m`、横向 `0.01–0.02m`、Roll `0.35–0.65°`；调查与待机归零。不得造成 UI 抖动。
- 角色前倾 `5–8°`；90°/180° 改点时按朝向差降低目标速度，走半径 `0.6–1.2m` 的弧线。头部先行 `±10°`，身体随后跟上。
- 小台阶由 Step Offset 处理；需要明显跳跃的断层使用 Unity `NavMeshLink` 或 Unreal `Nav Link Proxy/Smart Link`，落差建议 `0.3–0.8m`，动画状态为 `Takeoff → Air → Land`。
- 交互 Trigger 建议半径 `1.2m`；进入 `2.2m` 预减速区，降至 `1.8m/s`，到达后面向物件并播放 `Investigate`。不可穿过家具或用瞬移修正。

Unity 使用 `NavMeshAgent.SetDestination`，并在 `pathPending` 结束后判断到达；`acceleration`、`angularSpeed`、`stoppingDistance` 分别控制起步、旋转与软停。[Unity NavMeshAgent.SetDestination](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AI.NavMeshAgent.SetDestination.html) / [acceleration](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AI.NavMeshAgent-acceleration.html) / [angularSpeed](https://docs.unity3d.com/6000.0/Documentation/ScriptReference/AI.NavMeshAgent-angularSpeed.html)。Unreal 使用 CharacterMovement 的 `MaxWalkSpeed`、`MaxAcceleration`、`RotationRate` 和 `bOrientRotationToMovement`，点击地面调用 `Move To Location`。[CharacterMovement API](https://dev.epicgames.com/documentation/en-us/unreal-engine/API/Runtime/Engine/UCharacterMovementComponent) / [Move To Location](https://dev.epicgames.com/documentation/en-us/unreal-engine/BlueprintAPI/AI/Navigation/MovetoLocation)。

## 2. 引擎设置步骤

### 2.1 Unity 6 HDRP

1. 创建 HDRP Asset，Opaque 默认 Deferred；启用 Decals、Motion Vectors、SSAO、Volumetrics、Contact Shadows。Camera 启用 TAA、Post Processing、SSAO。
2. 场景放置一盏动态 Directional Light；室内窗光用 Spot/Area Light 辅助塑形。关键灯开阴影，装饰灯按距离关闭阴影。
3. 创建全局 Volume：Visual Environment、Fog、Exposure、Tonemapping、Bloom、Color Adjustments、Ambient Occlusion、Depth of Field、Vignette。
4. Exposure 使用 Fixed 或很窄的 Automatic 范围；五场景分别建 Volume Profile，禁止自动曝光在霓虹/晶体闪烁时来回抽动。
5. 体积光质量用中档起步；重点光启用 Volumetric，局部雾区使用 Local Volumetric Fog。透明 VFX 限制粒子尺寸和重叠层数。
6. 静态建筑烘焙 APV；角色、门、可转动物体保持动态。每场景烘焙 NavMesh，交互物 Collider 与导航障碍分层。
7. 相机使用 Cinemachine 跟随轨道；Composer 锁定角色胸口上方，Collider/Deoccluder 处理墙体遮挡，Noise 只由移动速度驱动。

推荐质量基线：1080p/60fps、TAA、阴影距离 `50m`（室内可 `25m`）、4 级级联、Volumetric Fog 中档、Bloom 半分辨率。4K 优先降低 Bloom/雾分辨率，而非关闭 AO 或主阴影。

### 2.2 Unreal Engine 5

1. Project Settings → Rendering：Dynamic GI=`Lumen`、Reflections=`Lumen`、Shadow Map Method=`Virtual Shadow Maps`、Anti-Aliasing=`TSR`，并启用 Generate Mesh Distance Fields。
2. 建筑、石块、齿轮等静态高模启用 Nanite；透明玻璃、布帘、植被卡片与骨骼角色不强行使用 Nanite。
3. 每场景放置 Directional Light、Sky Light、Exponential Height Fog；启用 Volumetric Fog。局部烟雾用 Niagara，避免全屏高密度半透明。
4. 创建 Infinite Extent (Unbound) Post Process Volume：Lumen、Exposure、Bloom、DOF、Vignette、Color Grading。优先用内置后期，只在动漫轮廓/特殊色彩分离确有必要时添加 Post Process Material。
5. Camera 使用 SpringArm：`Camera Lag Speed 6–9`、`Camera Rotation Lag Speed 8–12`；跑动 Bob 在 Camera Modifier 或 Camera Shake Base 中由速度曲线驱动。
6. CharacterMovement：`MaxWalkSpeed=600cm/s`、`MaxAcceleration≈1715cm/s²`、`BrakingDecelerationWalking≈1875cm/s²`、`RotationRate.Yaw=720`、Orient Rotation to Movement=true。
7. Nav Mesh Bounds Volume 覆盖全部可行走面；家具和墙体使用简单碰撞。调查区用 Sphere/Box Collision Overlap，重要线索状态由稳定 ID 管理。

可作为 PC 高档位起点的 `DefaultEngine.ini` 片段：

```ini
[/Script/Engine.RendererSettings]
r.DynamicGlobalIlluminationMethod=1
r.ReflectionMethod=1
r.Shadow.Virtual.Enable=1
r.GenerateMeshDistanceFields=True
r.DefaultFeature.Bloom=True
r.DefaultFeature.AmbientOcclusion=True
r.AntiAliasingMethod=4
```

不同 UE 小版本的枚举值和项目模板可能变化，提交前须在 Project Settings 生成配置并核对，不能只粘贴该片段。

## 3. 五场景渲染升级方案

### 3.1 《星辉学宫：曜晶失窃案》

**空间与材质**

- 12m 直径、15m 高圆塔拆成 12 个弧墙模块；6 扇高窗形成后景纵向节奏。石砖 BaseColor `#8A7F7A`，缝隙 `#3D3631`，Normal `0.8`，Roughness `0.65–0.85`。
- 地板 Roughness `0.3`、Metallic `0.1`；反射只读出窗光与曜晶轮廓，不做镜面。
- 彩窗使用透明/薄表面材质、手绘星座 BaseColor、轻微玻璃 Normal；另投射彩色 Light Function/Decal，保证彩斑稳定可控。
- 曜晶石用双层 Mesh：外壳折射/菲涅耳，内核 Emissive `#00FFCC→#0088FF`；正弦脉动周期 `2s`，亮度 `0.75→1.0→0.75`。星轨法阵用 Decal + 流动 UV。
- 星盘按 Metallic `0.8`、Roughness `0.2` 建立铜、铜绿和污渍遮罩；纸灯笼使用 Two-Sided + Transmission，避免塑料感。

**光照与后期**

| 项目 | Unity HDRP | Unreal 5 |
|---|---|---|
| 主光 | 7500K Directional `1.5 lux`，45°，Contact Shadow | 7500K Movable Directional `1.5 lux`，VSM |
| 曜晶补光 | Point/Tube Light 青金色，约 `900 lm`，范围 5m；材质约 `1800 nits` | Local Light 约 `900 lm`；Emissive 交给 Lumen并限制溢色 |
| 灯笼 | 4×2700K、`350 lm`，仅近处 1–2 盏投影 | 4×Point/Rect Light，影子按距离裁剪 |
| 体积 | Fog Mean Free Path `24–32m`，窗束提高乘数 | Fog Density `0.025–0.04`，Volumetric Scattering `0.7` |
| 后期 | Bloom `0.38`，AO `0.45`，Vignette `0.14` | Bloom `0.35`，AO `0.35`，Vignette `0.14` |

暗影侵蚀用 3D Noise 的 Local Fog/Niagara，紫黑但透明度不超过 `0.45`，扩散范围不得侵入出生点或遮住关键证物。前景用低矮书桌/台座，中景是曜晶与圆环跑道，后景是高窗、书墙与穹顶；镜头环绕时三层必须产生明显视差。

**跑图测试**

- 路线 A：出生点绕法阵完整一周（约 30m），目标 `5.0–5.8s`，不得蹭底座或灯笼投影卡顿。
- 路线 B：中央→东窗密信→书架卷轴→西北星盘，连续三次改点；90°转弯需有弧线，头部先转可见。
- 在 8 个 Trigger 逐一测试：`2.2m` 减速、`1.2m` 进入调查、面向误差 `≤12°`，重要/无关弹窗分类正确。
- 在暗影区和高亮晶体前测试曝光稳定；脉动时画面平均亮度波动 `≤5%`，FPS 不出现 10% 以上周期性下降。

### 3.2 《玄策院：断锋》

**空间与材质**

- 8m 半径平台使用真实厚度和边坡；青石 Roughness `0.8`、Metallic `0`，裂缝/青苔进入 Normal、AO 和 Roughness，不只画在 BaseColor。
- 断剑 Metallic `0.9`、Roughness `0.3`；裂纹独立 Emissive Mask。竹干 Roughness `0.4`，竹节环纹做中频 Normal；叶片 Two-Sided Foliage、轻微透光、边缘卷曲。
- 远山使用 3–4 层低模/卡片，每层不同雾化程度和轻微位移，保留水墨边缘但具有真实视差。
- 香炉 Metallic `0.7`、Roughness `0.4`；烟用低速 Ribbon/Flipbook，软粒子消除穿插边。

**光照与后期**

| 项目 | Unity HDRP | Unreal 5 |
|---|---|---|
| 月光 | 8000K Directional `1.2 lux`，高分辨率竹影 | 8000K Movable Directional，VSM 竹影 |
| 断剑 | 淡蓝约 `1200 nits` + `400 lm` 局部光 | Emissive + 小型 Point Light，避免 Lumen 噪点 |
| 环境 | 9000K Sky `0.2` 相对倍率 | Sky Light 强度 `0.2` 相对倍率 |
| 雾 | Mean Free Path `18–28m`，远山局部雾 | Fog Density `0.025–0.035`，Start Distance `8m` |
| 后期 | Bloom `0.2`，AO `0.4`，冷青阴影 | Bloom `0.2`，Vignette `0.12`，冷青 LUT |

前景以竹叶、低石与香炉框景；中景保留断剑平台和完整跑圈；后景石阶、山门、竹林与分层群山。竹叶风摆幅度 `2–5°`，不得像暴风。

**跑图测试**

- 从平台边缘冲向断剑后 180° 改点到香炉，确认角色以弧形轨迹掉速转身，不横滑。
- 从平台上石阶再进竹林，验证坡度、台阶、`0.3–0.6m` NavLink 跳步及落地动画；不得穿竹或挂在青苔边缘。
- 8 个调查点全覆盖；玉佩、竹叶小物件的 Trigger 不能与石缝碰撞争抢焦点。
- 录制 60 秒竹叶/烟/雾压力测试：透明粒子 Overdraw 可控，竹影稳定，无 TAA 拖影长尾。

### 3.3 《雾锁山庄》

**空间与材质**

- 8×10×4m 房间建立墙体厚度、窗框和踢脚线。木地板 Roughness `0.5`、Normal `0.45`；年轮方向跟随板材，划痕只在高流量区域。
- 地毯 Roughness `0.9`，使用编织 Normal/Height 和边缘绒毛卡片，不建全量毛发。
- 黄铜留声机 Metallic `0.8`、Roughness `0.3`；铜绿遮罩区域降 Metallic、升 Roughness。墙纸 Roughness `0.8`，受潮区增加 Normal 与暗色吸水边。
- 窗玻璃 Roughness `0.1`；雨滴使用滚动 Normal + 少量 Mesh Droplet，雾点单独遮罩。煤油灯玻璃与火焰分层，火焰不投硬阴影。

**光照与后期**

| 项目 | Unity HDRP | Unreal 5 |
|---|---|---|
| 主灯 | 2700K Point `450 lm`，范围 6m，轻微 IES | 2700K Point/Rect，Inverse Squared Falloff |
| 月光 | 7500K Rect/Spot `0.3` 相对倍率穿窗 | 7500K Rect Light `0.3` 相对倍率 |
| 壁炉染色 | 2000K、`80–120 lm`，不表现明火 | 低强度 Rect Light，固定不闪烁 |
| 环境 | 深灰，APV 填充书柜背面 | Lumen Scene Detail 提升到能读出小家具 |
| 后期 | Bloom `0.16`，AO `0.5`，Vignette `0.18` | Bloom `0.15`，AO `0.4`，Vignette `0.18` |

Gameplay DOF 只虚化窗外与最远墙面，桌面证物、角色和 Trigger 范围保持清晰。前景沙发与煤油灯，中景书桌/留声机和地毯通路，后景壁炉、雨窗与落地钟形成冷暖对角。

**跑图测试**

- 跑“门→书桌→壁炉→窗台→落地钟”折线路线，检查桌角、沙发和地毯边缘碰撞；通道有效宽度 `≥1.2m`。
- 相机靠近四面墙时自动缩臂/遮挡淡化，不穿墙、不被吊灯遮满屏，角色仍占画面中心安全区。
- 9 个 Trigger 按优先级互斥；壁炉纸片与壁炉本体不可同时弹出两个调查窗口。
- 雨窗、留声机旋转和灯光同时运行 120 秒，检查玻璃排序、反射噪声和音画同步。

### 3.4 《午夜直播间》

**空间与材质**

- 6×8×3.5m 空间以桌台为核心遮挡物。水泥 Roughness `0.9`，裂缝/污渍分别进入 Normal 与 Roughness；电线为橡胶 Roughness `0.4`，碰撞仅保留粗线束，细线不阻路。
- 桌面金属 Metallic `0.7`、Roughness `0.3`；屏幕玻璃 Roughness `0.1`，UI 用独立 Emissive 层。落地窗轻反射，城市夜景用多层几何/卡片而非单张完全静止背景。
- 霓虹管自发光色 `#FF3366/#00CCFF`，周期 `1.5s`；亮度曲线 `0.65→1.0→0.65`，各灯错相 `0.15–0.35s`，不做致敏频闪。

**光照与后期**

| 项目 | Unity HDRP | Unreal 5 |
|---|---|---|
| 霓虹 | 每管约 `900–1500 nits` + 低强度 Area Light | Emissive + Rect Light；Lumen Surface Cache 检查 |
| 屏幕 | 6500K，约 `250–400 nits` | UI/材质 Emissive，局部冷白 Rect Light |
| 环境 | 暗紫 Sky/Indirect `0.2` 相对倍率 | Sky Light `0.2`，Lumen GI |
| 玻璃 | SSR/Probe，限制最大反射亮度 | Lumen Reflections，降低玻璃噪点 |
| 后期 | Bloom `0.32`、AO `0.35`、Vignette `0.16` | Bloom `0.3`、Local Exposure 开启、Vignette `0.16` |

前景摄像机脚架与低箱体，中景直播桌形成绕行环，后景落地窗、城市、霓虹与管道。所有高频闪烁必须提供“减少闪烁”无障碍选项。

**跑图测试**

- 连续点击直播桌四角和窗边，验证角色会绕桌，不跨桌、不被电线小碰撞卡住；180°改点时相机 Lag 不超过角色一个身位。
- 在神秘开关触发隔间前后重烘/动态更新导航，确认新区域可达且旧路径请求安全取消。
- 9 个 Trigger 覆盖；无人机仅在窗边调查区可触发，不允许角色穿玻璃追向窗外。
- 霓虹最亮、三屏动画和城市反射同时运行时，曝光不抽动；检查 30/60/120fps 下呼吸周期一致，无强烈频闪。

### 3.5 《新月号列车》

**空间与材质**

- 4×14×3.2m 车厢严格保留 `1.5m` 中央过道。8 座椅共享骨架/材质实例；绒布 Roughness `0.9`，微纤维 Normal + 边缘 Fresnel，坐垫用法线/形变表现压痕。
- 黄铜 Metallic `0.85`、Roughness `0.25`；划痕提高 Roughness，氧化区降低 Metallic。地毯 Roughness `0.85`，木地板 Roughness `0.5`。
- 12 扇窗使用同一荒野循环 Render Target/UV 卷轴并加不同相位；近、中、远三层速度不同，形成视差。雾气水痕单独材质层。
- 齿轮圆角，旋转仅限装饰低速；蒸汽使用体积感 Flipbook/Niagara，喷发不能挡住整条过道。

**光照与后期**

| 项目 | Unity HDRP | Unreal 5 |
|---|---|---|
| 顶灯 | 8×3000K、`300–400 lm`；交替少量投影 | 8×Point/Rect；按距离和重要性关阴影 |
| 夕阳 | 4500K Directional/Rect `0.6` 相对倍率，从右侧 | 4500K Directional/Rect，缓慢强度曲线 |
| 环境 | 3500K APV `0.3` 相对倍率 | Lumen + Sky Light `0.3` |
| 蒸汽 | Local Fog/粒子，软深度交叉 | Niagara + Volumetric Fog 注入 |
| 后期 | Bloom `0.2`、AO `0.48`、Vignette `0.13` | Bloom `0.2`、AO `0.4`、Vignette `0.13` |

相机 FOV `30–32°`，近墙自动缩臂；前景近端座椅/掉落车票，中景过道、行李箱、怀表，后景电报机与端门。窗外三层荒野必须体现列车速度，但不让固定相机产生眩晕。

**跑图测试**

- 从一端跑到另一端约 `12m`，目标 `2.2–2.8s`（含起停）；角色不得与座椅扶手摩擦减速或切角穿模。
- 在过道连续做 180°改点、座椅间横向调查和端门急停；相机不能穿车壁，缩臂后角色仍完整可见。
- 9 个 Trigger 覆盖；车票/怀表小物体使用放大的逻辑触发体但不增加可见标记。
- 窗外循环至少运行 10 分钟无接缝；车厢摇摆只影响视觉骨架/相机微量，不改变 NavMesh 世界坐标导致寻路抖动。

## 4. 跑图自动化与人工测试矩阵

### 4.1 自动化采样

每场景保存 `RunRoute` 路点资产：出生点、全部调查点、最窄通道、最大转角、跳跃链接和终点。测试控制器依次调用寻路，采样：

- `PathStatus`、实际/规划路径长度、到达耗时、最大横向偏差；
- 平均/峰值速度、起步到 90% 全速时间、90% 全速到停止时间；
- Yaw 角速度、180°转向最小半径、脚底滑移距离；
- Camera Lag 距离、Bob 幅度、遮挡时间；
- 每个 Trigger 是否唯一触发、调查姿态面向误差、弹窗类型；
- CPU/GPU 帧时、Draw Calls、透明 Overdraw、显存峰值。

分别在 30、60、120fps 上跑；所有速度和动画状态使用 `deltaTime`/引擎时钟，结果差异应小于 `5%`。

### 4.2 人工观感检查

1. 连续短距离改点 10 次，角色不能原地抖动或频繁 Idle/Run 切换。
2. 90°与180°转弯各 5 次，头部先转、身体跟随、衣摆滞后均清晰但不过度。
3. 从暗处跑向最亮发光体，肤色、衣服纹理和地面细节均可读。
4. 沿前景遮挡物跑一圈，相机缩臂/溶解平稳，无穿墙和突然跳焦。
5. 对每个调查物从三种角度接近，均能减速、对齐、调查；离开后不重复弹窗。

## 5. 性能预算

| 指标 | PC 高档 1080p | 可接受下限 |
|---|---:|---:|
| 帧率 | 稳定 60fps | 1% Low ≥ 50fps |
| GPU 帧时 | ≤ `14ms` | ≤ `18ms` |
| Game Thread | ≤ `8ms` | ≤ `11ms` |
| Draw Calls | 室内 ≤ `1400`，室外 ≤ `1800` | 峰值不超预算 20% |
| 动态投影灯 | 同屏关键灯 ≤ `4` | 其余按距离禁影 |
| 透明 Overdraw | 平均 `<2.5x` | 局部 `<4x` |
| 纹理显存 | 单场景建议 ≤ `2.5GB` | 依目标显卡调整 |

必须在目标真机而非编辑器视图验收。雾、透明、反射和多盏投影灯是五场景的主要 GPU 风险；优先按质量档降低采样/阴影数量，不删除关键空间层次。

## 6. 最终效果验收标准（10 项）

| # | 验收指标 | 通过条件 |
|---:|---|---|
| 1 | 空间纵深 | 固定 45°镜头下可明确区分前/中/后景，环绕时有稳定视差 |
| 2 | 体积光 | 星辉塔窗光、竹林月光等重点光束在雾中可见，但不形成不透明光墙 |
| 3 | 材质体积 | 石、木、布、金属至少能从 Normal/Roughness 响应上清楚区分 |
| 4 | 阴影与 AO | 角色脚底、家具接触和石缝有自然暗部；无纯黑死角、悬浮感或明显 AO 光晕 |
| 5 | 发光控制 | 曜晶、断剑、霓虹有 Bloom，纹样本体仍可辨，不大面积过曝 |
| 6 | 景深可读性 | 远景有柔和虚化；角色、行走路径和当前调查物始终清晰 |
| 7 | 跑动手感 | 约 `0.35s` 起步、`0.32s` 缓停，6m/s 小跑；无瞬停、横滑和原地硬转 |
| 8 | 镜头反馈 | 跑动 Bob、Camera Lag 可辨但不眩晕；UI 不随世界镜头抖动 |
| 9 | 调查过渡 | 2.2m 自动减速、1.2m 触发调查，面向误差 ≤12°，重要/空线索弹窗正确 |
| 10 | 性能稳定 | 目标机 1080p 60fps，1% Low ≥50fps；持续跑图 10 分钟无内存持续增长或特效周期卡顿 |

## 7. 交付清单

- 每场景：Level/Scene、NavMesh、Global Volume/PP Volume、灯光 Rig、材质实例、VFX、音频区、8–9 个稳定交互 ID。
- 每类材质：BaseColor、Normal、ORM、必要的 Emissive/Opacity；附缩略球与参数范围。
- 角色：Idle/Walk/Run/Turn/Takeoff/Air/Land/Investigate 动画、衣摆次级动画、速度驱动相机曲线。
- 测试：五份 RunRoute、性能抓帧、10 分钟录屏、所有调查点结果表。
- 截图：每场景同一机位提供“纯光照、材质、最终后期”三张对照图，便于识别后期掩盖资产问题。

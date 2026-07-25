# 五场景材质呼吸动画：Unity Shader Graph / Unreal 材质蓝图

## 1. 不变量与交付边界

- 五张 `*-3d-v3.png` 底板不修改，Web 场景背景引用、相机、Trigger、交互坐标和空间布局不修改。
- 本轮只定义晶石、烟雾、树叶、雨、屏幕、无人机的材质动画；模型 Transform 和顶点位置完全静止，不得用整体缩放、WPO、替换模型或移动场景节点伪造呼吸。
- 视野扩大 22%（允许 20–30%），新增边缘只使用现有纹理的 UV 远景填充或既有远景面片，不新增模型。
- 雨、烟、光效和屏幕动画必须由世界坐标或 UV 区域 Mask 裁剪；雨只出现在窗框/室外 Mask，烟只出现在烟源包围区。
- 当前仓库没有 Unity/Unreal 工程，因此不能生成可验证的 `.shadergraph` 或 `.uasset`。本文给出可直接搭建的节点图和参数；Unity 另提供 `engine-shaders/unity/SineBreath.hlsl` Custom Function 源文件。
- 视觉方向是柔和、错相、低幅度的自然呼吸感，不复刻任何特定作品的专有 Shader、纹样或配色。

## 2. 统一 Sine 驱动

所有材质共用以下驱动，`Period` 单位为秒，`PhaseOffset` 为 0–1 周期：

```text
RawBreath = sin((Time / max(Period, 0.001) + PhaseOffset) × 2π) × 0.5 + 0.5
SoftBreath = RawBreath² × (3 - 2 × RawBreath)
Value = lerp(MinValue, MaxValue, SoftBreath)
UVPingPong = SoftBreath × 2 - 1
UV' = UV × Tiling + normalize(Direction) × Amplitude × UVPingPong
Color = lerp(ColorA, ColorB, SoftBreath)
Emission = Color × lerp(EmissionMin, EmissionMax, SoftBreath)
```

`SoftBreath` 仍由 Sine 驱动，但在峰谷处有自然缓入缓出。不同实例必须设置不同 `PhaseOffset`；烟、叶、雨还应叠加第二张反向慢速 Noise，避免机械匀速。

## 3. Unity Shader Graph

### 3.1 通用 Sub Graph `SG_SineBreath`

输入：`Time`、`Period`、`PhaseOffset`、`MinValue`、`MaxValue`。输出：`RawBreath01`、`SoftBreath01`、`Value`。

节点连接：

```text
Time.Time → Divide(Period) → Add(PhaseOffset) → Multiply(6.283185)
→ Sine → Multiply(0.5) → Add(0.5) = RawBreath01
→ Smoothstep(0, 1) = SoftBreath01
MinValue / MaxValue / SoftBreath01 → Lerp = Value
```

也可用 Custom Function 节点：

- Type：`File`
- Source：`engine-shaders/unity/SineBreath.hlsl`
- Name：`SineBreath`
- Precision：`Float`

### 3.2 通用 UV 链

```text
UV0 → Multiply(Tiling) ───────────────┐
SG_SineBreath.SoftBreath × 2 - 1
→ Multiply(Amplitude) × normalize(Direction) → Add → AnimatedUV
AnimatedUV → Sample Texture 2D
```

烟雾、雨和屏幕再采样一次 Noise：第二层使用不同 Tiling、反方向、不同 Period 和约 40% Amplitude，最后 `Multiply` 或 `Lerp` 合成。禁止 `Time×Speed` 线性滚动。

### 3.3 实例错相

- 普通 Renderer：用 `MaterialPropertyBlock` 在初始化时写入 `_PhaseOffset`，只写一次，不在 `Update` 中持续写。
- GPU Instancing：把 `_PhaseOffset` 暴露为实例属性；相同材质实例按 0–1 随机。
- 三块屏幕分别使用 `Period=1.2/1.8/2.5`；四处烟雾的相位至少相差 0.17。

### 3.4 六类 Master Stack

| 材质 | Graph 类型 | Base Color | Emission | Alpha/Vertex |
|---|---|---|---|---|
| 晶石/裂纹 | Lit；Transparent 或 Opaque | 渐变色 × 纹理 | `Color × 1.5↔3.0` | 晶石可接 Refraction；裂纹用 Mask |
| 烟雾 | Unlit Transparent + Depth Fade | 两层滚动 Noise 渐变 | `0↔0.08` | Alpha `0.22↔0.42`，Soft Particle |
| 竹叶 | Lit Two Sided；Alpha Clipping | 绿色综合渐变 | `0↔0.06` | 顶点静止，只呼吸式混合法线强度 |
| 雨幕 | Unlit Transparent | 冷蓝渐变 | `0.02↔0.12` | Alpha `0.12↔0.28`，UV 向下 1.6 |
| 屏幕 | Unlit/Opaque | 内容纹理 + 扫描线 | `0.8↔1.4` | 波形/Noise/光标各用独立 Mask |
| 无人机 | Lit Opaque | 机身 PBR 不变 | LED `0.2↔2.5` | Fresnel 仅 `0.02↔0.09` |

树叶只做法线扰动，不做 WPO：

```text
NormalTS = normalize(lerp(NormalA, NormalB, SoftBreath × TipMask))
NormalStrength = lerp(0.35, 0.52, SoftBreath)
```

它只改变受光响应，不改变叶片轮廓、竹林位置和场景布局。

## 4. Unreal Engine 材质蓝图

### 4.1 Material Function `MF_SineBreath`

创建 Function Inputs：`Period`、`PhaseOffset`、`MinValue`、`MaxValue`。

```text
Time → Divide(Period) → Add(PhaseOffset) → Multiply(6.283185)
→ Sine → Multiply(0.5) → Add(0.5) = RawBreath
RawBreath → SmoothStep(0, 1) = SoftBreath
Lerp(MinValue, MaxValue, SoftBreath) = Value
```

创建 `MF_ScrollUV`：使用 `MF_SineBreath` 的 `SoftBreath×2-1` 乘 `Amplitude×Direction` 后加到 `TextureCoordinate×Tiling`。禁止直接使用线性 `Panner`；烟雾/雨必须使用两个不同 Period、Amplitude 和方向的 PingPong UV 层。

### 4.2 实例参数

- `Period`、`PhaseOffset`、`ColorA/B`、`EmissionMin/Max`、`UVAmplitude` 全部使用 Scalar/Vector Parameter。
- 普通 Actor 创建 Dynamic Material Instance 后只在 BeginPlay 设置一次 `PhaseOffset`。
- ISM/HISM 使用 `PerInstanceRandom` 或 `PerInstanceCustomData` 作为 Phase。
- Niagara 烟、雨使用 Dynamic Parameter 传递 Phase、Opacity 和粒子 Age；不要为每个粒子创建 MID。

### 4.3 输出连接

| 材质 | Blend/Shading | 关键输出 |
|---|---|---|
| 晶石 | Translucent + Default Lit/Thin Translucent | BaseColor、Emissive、Opacity、Refraction |
| 裂纹/屏幕 | Opaque 或 Masked + Unlit | Emissive；必要时 BaseColor |
| 烟/雨 | Translucent + Unlit | Emissive、Opacity；烟加 DepthFade |
| 竹叶 | Masked + Two Sided Foliage | BaseColor、Roughness、OpacityMask、Normal；WPO=0 |
| 无人机 | Opaque + Default Lit | 原 PBR 输出不动，只在 LED Mask 上叠加 Emissive |

屏幕三实例：左屏 `WaveMask` 以 2 Hz 变化；中屏混合滚动 Noise；右屏用 `Time → Fmod(1)` 控制光标。内容动画与总体 Emission 呼吸分开相乘，避免整屏同步闪烁。

## 5. 参数预设

权威机器可读值见 `engine-shaders/material-breathing-presets.json`。摘要：

| 目标 | Period | Emission | UV Amplitude | 颜色/透明度 |
|---|---:|---:|---:|---|
| 晶石 | 2.0 s | 1.5–3.0 | 0.08 | `#00E5C0→#0066FF` |
| 烟雾 | 4.8 s | 0–0.08 | 0.06 / -0.035 | Alpha 0.22–0.42 |
| 竹叶 | 3.7 s | 0–0.06 | 0.018 | `#173E20→#4E7D42` |
| 雨幕 | 2.4 s | 0.02–0.12 | 1.6 | Alpha 0.12–0.28 |
| 三屏 | 1.2/1.8/2.5 s | 0.8–1.4 | 0.25 | 蓝紫→洋红 |
| 无人机 LED | 1.0 s | 0.2–2.5 | 0.02 | 暗红→警示红 |

## 6. 交互反馈预留

Master 材质统一暴露 `_InteractionPulse` / `InteractionPulse`，默认 0。玩家触碰或调查时由既有交互系统写入 1，再在 0.6–0.9 s 内缓出到 0：

```text
FinalEmission = BaseEmission × (1 + InteractionPulse × InteractionBoost)
```

该属性只增强现有 Emission，不修改 Transform、网格或布局。晶石建议 Boost 1.25，无人机 LED 0.6，屏幕 0.35；烟、雨、叶片不响应调查脉冲。

## 7. 60 FPS 约束

- 呼吸和 Sine/PingPong UV 动画全部在 GPU 材质中计算，不用每帧 CPU `Update` 修改材质参数。
- 烟/雨合并材质与纹理图集；透明层数受控，优先减少 Overdraw，而不是降低场景主光质量。
- 竹叶使用 Masked，不使用全透明；WPO 固定为 0，只混合法线和颜色。
- 屏幕共用一个 Master，内容差异通过实例参数和纹理索引实现。
- Bloom 前先限制 Emission；最亮状态仍需看清晶体纹理、雨丝和屏幕内容。
- 在 30/60/120 fps 验证周期一致，所有动画只读取引擎 Time，不累计帧数。

## 8. 验收

- 关闭材质动画后，截图必须与原场景布局完全重合。
- 所有模型 Transform、顶点位置、碰撞、Trigger 和角色坐标在动画前后完全一致。
- FOV/后移后的视野增量为 20–30%，边缘不得出现新模型、拉伸物件或重复线索。
- 任意两个同类实例不得长期同相；连续观察 30 s 无明显机械同步。
- 暗部不被呼吸动画压黑，Emission 峰值不剪白，Bloom 不吞噬纹理。
- 镜头移动、Trigger、NavMesh、碰撞和音频均不因材质替换改变。
- 目标机 1080p 稳定 60 fps，透明 Overdraw 与 Shader Complexity 在预算内。

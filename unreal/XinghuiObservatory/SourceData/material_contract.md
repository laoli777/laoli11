# 实时材质与 Niagara 参数契约

所有动画参数均使用 `Game Time % 840` 的标准化相位，禁止采样媒体纹理或预渲染序列。

| 资产 | 必需参数 | 周期/行为 |
|---|---|---|
| `M_RuneFloor` | `LoopPhase`, `Emission` | 5 秒沿 UV 路径依次点亮；首尾值与一阶导连续 |
| `M_StarChartShard` | `Emission` | 4 秒正弦呼吸，范围 1–3 |
| `M_ForgottenPowderSpill` | `RipplePhase` | 8 秒法线涟漪；几何不平移 |
| `M_StarDomeGlass` | `LoopPhase` | 840 秒星轨旋转，玻璃折射与反射由 Lumen/RT 产生 |
| `NS_StardustBrownian` | `LoopPhase` | GPU 粒子，Curl Noise + Drag；发射区域必须覆盖光束体积 |
| `NS_SlowMeteor` | `LoopPhase` | 确定性生成，不使用随机 Burst；840 秒首尾闭合 |
| `NS_PowderRipple` | `LoopPhase` | 只影响水渍附近高光与微粒，不移动地面网格 |

## Morph Target

每个角色骨骼网格必须包含：`breath_chest`、`eyeBlink_L/R`、`eyeWrinkle_L/R`、`eyeLookLeft/Right`。眨眼纠正形态应包含眼周皮肤褶皱，不能只压扁眼球；`breath_chest` 只允许胸廓毫米级位移，并由骨骼/蒙皮带动铠甲绑带或衣领。

## Chaos Cloth

- 每个 `cloth` 清单项必须有独立 Cloth Data、非零质量和自碰撞设置。
- Cloth Asset 的 `SimulationAerodynamicsConfig.WindVelocity` 固定为 `(0.18, 0.10, 0.02) m/s`，空气密度 `1.225 kg/m³`，使用 Accurate drag/lift；不得依赖只影响 SpeedTree 的 `WindDirectionalSource`。
- 场景中的 `MagicWind` 组件只统一 SpeedTree/环境风向；若需要运行时统一驱动 Chaos Cloth，使用 Persistent Physics Field，并让 Cloth Dataflow 与 Niagara 采样同一个世界向量。
- 碰撞体必须覆盖躯干、上臂、前臂、颈部和腿部；连续播放 840 秒不得穿模。
- 角色根节点、脚部 IK 锚点与相机 Transform 在运行时禁止变化。

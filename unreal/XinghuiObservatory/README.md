# 《星辉学宫：曜晶失窃案》UE5 实时待机场景

这是独立的 Unreal Engine 5 C++ 场景工程骨架。它不读取网页背景图，不包含图生视频、媒体纹理、2D 抠图或静图变形路径。

## 当前已完成

- DX12、Lumen 全局光照与反射、硬件光追、Nanite、Virtual Shadow Map、体积雾、Chaos 物理子步进。
- 固定 16:9 电影机位：FOV 42°、f/5.6、手动焦距；禁用玩家 Look/Move，禁用 Motion Blur。
- 固定 60 fps；840 秒主循环，使 3/4/5/6/7/8 秒的全部指定周期在同一帧闭合。
- 15 人独立骨骼网格槽位、固定世界 Transform、指定站姿/跪姿/蹲姿、眨眼和呼吸周期。
- 实时 Morph Target 驱动：胸腔呼吸、左右眼睑、眼周纠正皱褶、非注视镜头的眼球微动。
- Chaos Cloth Dataflow 气动力契约与环境风向接口；角色根节点不参与动画，所有宏观站位保持静止。
- 5 秒法阵能量、4 秒星盘碎片辉光、穹顶星轨、忘忧散涟漪、星尘布朗运动和慢速流星 Niagara 参数接口。
- Unreal Editor 资产门禁脚本与仓库级自动测试。

## 尚缺且不可伪造的内容

仓库目前没有 15 个写实骨骼模型、服装拓扑、Physics Asset、Chaos Cloth Data、角色 Animation Blueprint、场景 Mesh、8K PBR 纹理和 Niagara System；本机也没有检测到 UE5 安装。因此当前交付是可绑定真实资产的运行时工程，不是已完成的人物成片。

每个角色最少需要：

1. 一个带 LOD、Physics Asset 和统一骨架的 `USkeletalMesh`。
2. 7 个规定 Morph Target：`breath_chest`、`eyeBlink_L/R`、`eyeWrinkle_L/R`、`eyeLookLeft/Right`。
3. 对应姿态 Animation Blueprint；根骨位移必须为零，关闭 Root Motion。
4. 清单所列衣摆、披风、发丝、流苏或链条的 Chaos Cloth/刚体配置。
5. BaseColor、Normal、ORM 与细节贴图；源纹理目标 8192×8192，运行时按平台预算生成 VT/LOD。

完整清单见 [cast_manifest.json](SourceData/cast_manifest.json) 和 [material_contract.md](SourceData/material_contract.md)。

## UE5 接入顺序

1. 使用 UE 5.4 打开 `XinghuiObservatory.uproject` 并编译 C++ 模块。
2. 按清单路径导入场景和角色资产，创建 `L_XinghuiObservatory`。
3. 在关卡放置 `BP_XinghuiSceneDirector`（父类 `AXinghuiSceneDirector`），给 Shell、Dome、Rune、Shard、Spill、三个 Niagara 组件赋真实资产。
4. 为 `CharacterAssets` 填入 15 个 Skeletal Mesh、Anim Blueprint、Prop Mesh 和插槽名。
5. 在 Unreal 中运行 `Content/Python/validate_xinghui_assets.py`；任何缺项都会阻断“完成”状态。
6. Play In Editor 连续运行至少 840 秒，检查根节点漂移、布料穿模、眨眼纠正形态和循环边界。

## 验收命令

仓库静态校验：

```powershell
python -m unittest -v tests.test_xinghui_unreal_scaffold
```

UE Editor 内资产校验：

```text
Tools → Execute Python Script → Content/Python/validate_xinghui_assets.py
```

通过标准：15/15 骨骼人物可见；画面四边均由密室几何覆盖；相机 Transform 在 840 秒内完全不变；人物 Actor 根节点位移为零；3/4/5/6/7/8 秒周期在第 840 秒与第 0 秒数值一致；60 fps 下无布料穿模、画面撕裂或曝光抽动。

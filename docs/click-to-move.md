# 点击寻路与 Q 版移动动画规格

## 统一手感参数

| 参数 | 建议值 | 说明 |
|---|---:|---|
| 搜索行走 | `2.5 unit/s` | 键盘微调或近距离慢走 |
| 普通小跑 | `6 unit/s` | 鼠标点击地面后的默认速度 |
| 加速时间 | `0.35 s` | 最大加速度约 `17.1 unit/s²` |
| 减速时间 | `0.32 s` | 到达前明显收步，不急停 |
| 转向速度 | `720°/s` | 使用插值或移动组件旋转，不直接赋值朝向 |
| 到达半径 | `0.35 unit` | 到达后清零速度并进入 Idle |
| 减速半径 | `4.5 unit` | 距离进入此范围后按 SmoothStep 降速 |

速度包络使用 `SmoothStep`：起步由加速度限制形成慢→快；距离进入减速半径后形成快→慢。急转弯时把目标速度乘以朝向一致度 `0.38–1.0`，使角色自然走出弧线，而不是边高速移动边原地硬转。

## Web DEMO 对照

[debug.js](../webserver/static/debug.js) 已实现浏览器演示版：

- 左键点击场景地面，把点击坐标转为场景目标点。
- 速度采用 `2.5 / 6 unit/s`，加减速时间 `0.35 / 0.32 s`。
- 朝向以 `720°/s` 追踪目标方向；急转弯自动降速并形成弧形轨迹。
- 抵达 `0.35 unit` 后清空目标，切回 Idle。
- `data-action` 在 `idle / walk / investigate / pickup` 间切换。
- 移动帧附加前倾、上下重心、Squash & Stretch；飘带使用独立次级动画。
- 进入调查 Trigger 会取消当前路径并立即切换 Investigate。

## Unity 6：NavMeshAgent + Animator

场景地面烘焙 NavMesh，地面 Collider 单独放入 `Ground` Layer。角色使用 `NavMeshAgent`，动画位移保持 In Place，由 Agent 驱动实际位置。

```csharp
using UnityEngine;
using UnityEngine.AI;
using UnityEngine.EventSystems;

[RequireComponent(typeof(NavMeshAgent), typeof(Animator))]
public sealed class ClickMoveController : MonoBehaviour
{
    [SerializeField] Camera worldCamera;
    [SerializeField] LayerMask groundMask;
    NavMeshAgent agent;
    Animator animator;

    void Awake()
    {
        agent = GetComponent<NavMeshAgent>();
        animator = GetComponent<Animator>();
        agent.speed = 6f;
        agent.acceleration = 17.1f;     // 约 0.35 秒到全速
        agent.angularSpeed = 720f;
        agent.stoppingDistance = 0.35f;
        agent.autoBraking = true;
        agent.updateRotation = false;  // 自己做顺滑身体朝向
    }

    void Update()
    {
        if (Input.GetMouseButtonDown(0)
            && !(EventSystem.current && EventSystem.current.IsPointerOverGameObject()))
        {
            Ray ray = worldCamera.ScreenPointToRay(Input.mousePosition);
            if (Physics.Raycast(ray, out RaycastHit hit, 500f, groundMask)
                && NavMesh.SamplePosition(hit.point, out NavMeshHit navHit, 1.5f, NavMesh.AllAreas))
                agent.SetDestination(navHit.position);
        }

        Vector3 desired = agent.desiredVelocity;
        desired.y = 0f;
        if (desired.sqrMagnitude > 0.01f)
        {
            Quaternion target = Quaternion.LookRotation(desired.normalized);
            transform.rotation = Quaternion.RotateTowards(
                transform.rotation, target, agent.angularSpeed * Time.deltaTime);
        }

        float speed = agent.velocity.magnitude;
        bool arrived = !agent.pathPending && agent.hasPath
            && agent.remainingDistance <= agent.stoppingDistance
            && speed < 0.08f;
        if (arrived) agent.ResetPath();

        animator.SetFloat("Speed", speed, 0.10f, Time.deltaTime);
        animator.SetFloat("Speed01", Mathf.Clamp01(speed / agent.speed));
        animator.SetBool("Moving", speed > 0.08f && !arrived);
    }

    public void InterruptForInvestigation()
    {
        agent.isStopped = true;
        agent.ResetPath();
        animator.SetTrigger("Investigate");
    }
}
```

Animator 建议：

- `Idle ↔ Locomotion` 使用 `Speed > 0.08`，过渡 `0.08–0.12 s`。
- Locomotion 用 1D Blend Tree：`0=Idle`、`2.5=Walk`、`6=Run`。
- `Investigate/Pickup` 使用 Trigger 进入，退出回 Idle。
- 用 Animation Curve 驱动 `BodySquash`、`BodyLift`、`ClothFollow`；曲线峰值错开 2–3 帧，产生手绘动画的非机械节奏。
- 头部超前量取 `signedAngle(agent.desiredVelocity, transform.forward)` 的约 `15%`，限制在 `±10°`；通过 Animation Rigging 的 Multi-Aim Constraint 或头骨 Additive Layer 实现。
- 衣摆、披风和飘带优先使用 2–3 根低成本 Spring Bone；移动停止后保留约 `0.15–0.25 s` 衰减。

Unity 6 的 `SetDestination` 会发起新路径计算，路径生成期间 `pathPending` 为真；`acceleration` 以单位/秒²控制沿路径加速，`angularSpeed` 以度/秒限制转弯，`stoppingDistance` 用于避免目标点附近的生硬急停。

## Unreal Engine：CharacterMovement + Animation Blueprint

PlayerController：

1. `Left Mouse Button` → `Get Hit Result Under Cursor by Channel`。
2. 使用 Navigation System 的 `Project Point to Navigation` 校正地面点。
3. 调用 AIController `Move To Location`，`Acceptance Radius = 35 cm`、`Use Pathfinding = true`、`Project Destination to Navigation = true`。
4. 开启新移动前中止旧请求；进入调查 Overlap 时 `Stop Movement`。

CharacterMovement 推荐值（按 `1 unit = 100 cm`）：

| 属性 | 值 |
|---|---:|
| `MaxWalkSpeed` | `600 cm/s` |
| `MaxAcceleration` | `1715 cm/s²` |
| `BrakingDecelerationWalking` | `1875 cm/s²` |
| `RotationRate.Yaw` | `720°/s` |
| `Orient Rotation to Movement` | 开启 |
| `Use Controller Rotation Yaw` | 关闭 |

Animation Blueprint 每帧计算：

- `GroundSpeed = VectorLengthXY(Velocity)`。
- `Speed01 = Clamp(GroundSpeed / 600)`。
- `ShouldMove = GroundSpeed > 8 && AccelerationLength > 0`。
- `TurnLead = Clamp(NormalizedDeltaRotator(VelocityRotation, ActorRotation).Yaw * 0.15, -10, 10)`。
- 状态机：`Idle ↔ Locomotion → Investigate → Pickup → Idle`。

用 Blend Space 混合 Idle/Walk/Run；用 Additive Pose 做前倾和 Squash & Stretch；头部使用 Aim Offset 或 Control Rig 提前 `±10°`；衣摆使用 AnimDynamics、RigidBody 或 Control Rig Spring，停止后延迟衰减。移动应由 CharacterMovement/Nav 路径负责，普通联网移动不要依赖 Root Motion，以免路径、碰撞和服务器校正分叉。

Unreal 的 CharacterMovement 会依据速度与加速度更新角色；`bOrientRotationToMovement` 使用 `RotationRate` 朝加速度方向旋转。Navigation Mesh 提供可行走空间，`Move To Location` 支持路径搜索、目标投射及到达半径。

## 验收

- 左键点不可行走区域不会移动；点击 UI 不穿透到地面。
- 起步约 `0.35 s` 达到全速，最后 `4.5 unit` 内平滑减速。
- 90°/180°改点时走弧线，角色不瞬移、不原地硬切朝向。
- 朝左移动时角色正确镜像；停止后身体回正并进入 Idle。
- Trigger 调查能中断路径；关闭弹窗后不会自动续跑旧目标。
- 30/60/120 FPS 下到达误差和移动时间基本一致。
- 动画的手臂、步幅、身体起伏、挤压拉伸与衣摆次级动画在录屏逐帧检查中均可辨认。

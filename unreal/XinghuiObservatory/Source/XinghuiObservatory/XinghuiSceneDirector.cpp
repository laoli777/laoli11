#include "XinghuiSceneDirector.h"
#include "XinghuiCharacterActor.h"
#include "CineCameraComponent.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WindDirectionalSourceComponent.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "NiagaraComponent.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "Kismet/GameplayStatics.h"

namespace
{
    FXinghuiCharacterSpec MakeSpec(const TCHAR* Id, const TCHAR* Name, const TCHAR* Appearance,
        const FVector& Location, float Yaw, EXinghuiPose Pose, float Blink, float BlinkPhase,
        float BreathAmplitude, float EyeAmplitude, const TCHAR* MeshSlot, const TCHAR* AnimSlot,
        const TCHAR* PropSlot)
    {
        FXinghuiCharacterSpec S;
        S.Id = Id;
        S.DisplayName = FText::FromString(Name);
        S.Appearance = FText::FromString(Appearance);
        S.StageTransform = FTransform(FRotator(0.0f, Yaw, 0.0f), Location);
        S.Pose = Pose;
        S.BlinkPeriod = Blink;
        S.BlinkPhase = BlinkPhase;
        S.BreathPeriod = 3.0f;
        S.BreathAmplitude = BreathAmplitude;
        S.EyeLookAmplitude = EyeAmplitude;
        S.RequiredSkeletalMeshSlot = MeshSlot;
        S.RequiredAnimationSlot = AnimSlot;
        S.RequiredPropSlot = PropSlot;
        return S;
    }
}

AXinghuiSceneDirector::AXinghuiSceneDirector()
{
    PrimaryActorTick.bCanEverTick = true;
    PrimaryActorTick.TickGroup = TG_PostPhysics;

    Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
    SetRootComponent(Root);

    FixedCamera = CreateDefaultSubobject<UCineCameraComponent>(TEXT("FixedCamera"));
    FixedCamera->SetupAttachment(Root);
    FixedCamera->SetRelativeLocation(FVector(0.0, -2000.0, 520.0));
    FixedCamera->SetRelativeRotation(FRotator(-10.3, 0.0, 0.0));
    FixedCamera->SetFieldOfView(42.0f);
    FixedCamera->SetAspectRatio(16.0f / 9.0f);
    FixedCamera->SetConstraintAspectRatio(true);
    FixedCamera->FocusSettings.FocusMethod = ECameraFocusMethod::Manual;
    FixedCamera->FocusSettings.ManualFocusDistance = 2200.0f;
    FixedCamera->SetCurrentAperture(5.6f);

    ObservatoryShell = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ObservatoryShell"));
    ObservatoryShell->SetupAttachment(Root);
    ObservatoryShell->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    StarDome = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("StarDome"));
    StarDome->SetupAttachment(Root);
    StarDome->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    RuneFloor = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("RuneFloor"));
    RuneFloor->SetupAttachment(Root);
    RuneFloor->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    ShardGlowProxy = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ShardGlowProxy"));
    ShardGlowProxy->SetupAttachment(Root);
    ShardGlowProxy->SetRelativeLocation(FVector(15.0f, 8.0f, 82.0f));
    ShardGlowProxy->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    ForgottenPowderSpill = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("ForgottenPowderSpill"));
    ForgottenPowderSpill->SetupAttachment(Root);
    ForgottenPowderSpill->SetRelativeLocation(FVector(470.0f, 330.0f, 1.0f));
    ForgottenPowderSpill->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    StarKeyLight = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("StarKeyLight"));
    StarKeyLight->SetupAttachment(Root);
    StarKeyLight->SetRelativeRotation(FRotator(-52.0f, -38.0f, 0.0f));
    StarKeyLight->SetIntensity(3.2f);
    StarKeyLight->SetLightColor(FLinearColor(0.60f, 0.72f, 1.0f));
    StarKeyLight->SetCastShadows(true);
    StarKeyLight->SetVolumetricScatteringIntensity(1.4f);

    VolumetricFog = CreateDefaultSubobject<UExponentialHeightFogComponent>(TEXT("VolumetricFog"));
    VolumetricFog->SetupAttachment(Root);
    VolumetricFog->SetFogDensity(0.018f);
    VolumetricFog->SetFogHeightFalloff(0.24f);
    VolumetricFog->SetVolumetricFog(true);
    VolumetricFog->SetVolumetricFogScatteringDistribution(0.62f);
    VolumetricFog->SetVolumetricFogAlbedo(FColor(118, 132, 182));

    MagicWind = CreateDefaultSubobject<UWindDirectionalSourceComponent>(TEXT("MagicWind"));
    MagicWind->SetupAttachment(Root);
    MagicWind->SetRelativeRotation(FRotator(-4.0f, 35.0f, 0.0f));
    MagicWind->SetStrength(0.12f);
    MagicWind->SetSpeed(0.18f);
    MagicWind->SetRadius(1800.0f);

    Stardust = CreateDefaultSubobject<UNiagaraComponent>(TEXT("Stardust"));
    Stardust->SetupAttachment(Root);
    Stardust->SetAutoActivate(true);

    PowderRipples = CreateDefaultSubobject<UNiagaraComponent>(TEXT("PowderRipples"));
    PowderRipples->SetupAttachment(ForgottenPowderSpill);
    PowderRipples->SetAutoActivate(true);

    SlowMeteor = CreateDefaultSubobject<UNiagaraComponent>(TEXT("SlowMeteor"));
    SlowMeteor->SetupAttachment(StarDome);
    SlowMeteor->SetAutoActivate(true);

    CharacterClass = AXinghuiCharacterActor::StaticClass();
    BuildCharacterSpecs();
}

void AXinghuiSceneDirector::BeginPlay()
{
    Super::BeginPlay();
    StarDomeBaseRotation = StarDome->GetRelativeRotation();
    if (RuneFloor->GetMaterial(0))
    {
        RuneMID = RuneFloor->CreateAndSetMaterialInstanceDynamic(0);
    }
    if (ShardGlowProxy->GetMaterial(0))
    {
        ShardMID = ShardGlowProxy->CreateAndSetMaterialInstanceDynamic(0);
    }
    if (ForgottenPowderSpill->GetMaterial(0))
    {
        SpillMID = ForgottenPowderSpill->CreateAndSetMaterialInstanceDynamic(0);
    }
    SpawnCast();
    if (APlayerController* PC = UGameplayStatics::GetPlayerController(this, 0))
    {
        PC->SetViewTargetWithBlend(this, 0.0f);
        PC->SetIgnoreLookInput(true);
        PC->SetIgnoreMoveInput(true);
        PC->bShowMouseCursor = false;
    }
}

void AXinghuiSceneDirector::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    LoopClock = FMath::Fmod(LoopClock + static_cast<double>(DeltaSeconds),
        static_cast<double>(FMath::Max(MasterLoopSeconds, 0.001f)));

    const float MasterPhase = static_cast<float>(LoopClock / MasterLoopSeconds);
    StarDome->SetRelativeRotation(StarDomeBaseRotation + FRotator(0.0f, MasterPhase * 360.0f, 0.0f));

    const float RunePhase = static_cast<float>(FMath::Fmod(LoopClock, 5.0) / 5.0);
    const float ShardBreath = 0.5f - 0.5f * FMath::Cos(2.0 * PI * LoopClock / 4.0);
    if (RuneMID)
    {
        RuneMID->SetScalarParameterValue(TEXT("LoopPhase"), RunePhase);
        RuneMID->SetScalarParameterValue(TEXT("Emission"), 1.2f + 2.4f * FMath::Sin(PI * RunePhase));
    }
    if (ShardMID)
    {
        ShardMID->SetScalarParameterValue(TEXT("Emission"), 1.0f + 2.0f * ShardBreath);
    }
    if (SpillMID)
    {
        SpillMID->SetScalarParameterValue(TEXT("RipplePhase"),
            static_cast<float>(FMath::Fmod(LoopClock, 8.0) / 8.0));
    }
    Stardust->SetVariableFloat(TEXT("LoopPhase"), MasterPhase);
    PowderRipples->SetVariableFloat(TEXT("LoopPhase"),
        static_cast<float>(FMath::Fmod(LoopClock, 8.0) / 8.0));
    SlowMeteor->SetVariableFloat(TEXT("LoopPhase"), MasterPhase);
}

const FXinghuiCharacterAssetSlot* AXinghuiSceneDirector::FindAssetSlot(FName CharacterId) const
{
    return CharacterAssets.FindByPredicate([CharacterId](const FXinghuiCharacterAssetSlot& Slot)
    {
        return Slot.CharacterId == CharacterId;
    });
}

void AXinghuiSceneDirector::SpawnCast()
{
    if (!CharacterClass)
    {
        return;
    }
    for (const FXinghuiCharacterSpec& Spec : CharacterSpecs)
    {
        AXinghuiCharacterActor* Character = GetWorld()->SpawnActorDeferred<AXinghuiCharacterActor>(
            CharacterClass, Spec.StageTransform, this, nullptr, ESpawnActorCollisionHandlingMethod::AlwaysSpawn);
        if (Character)
        {
            Character->ApplySpec(Spec, FindAssetSlot(Spec.Id));
            UGameplayStatics::FinishSpawningActor(Character, Spec.StageTransform);
        }
    }
}

void AXinghuiSceneDirector::BuildCharacterSpecs()
{
    CharacterSpecs.Reset(15);
    CharacterSpecs.Add(MakeSpec(TEXT("lu-chen"), TEXT("卫队长陆沉"),
        TEXT("麦色皮肤、眉骨旧疤、战损深青铠甲、烧灼墨色星图披风；单膝跪地紧握碎裂星盘"),
        FVector(0, 40, 0), 180, EXinghuiPose::Kneeling, 6, .4f, .20f, .08f,
        TEXT("SK_LuChen"), TEXT("ABP_LuChen_Kneel"), TEXT("SM_StarChartShard")));
    CharacterSpecs.Add(MakeSpec(TEXT("su-yue"), TEXT("星象课导师苏月"),
        TEXT("银白长发星簪半挽、月白星轨长袍、淡紫薄纱披帛、羊皮观测记录"),
        FVector(-520, 430, 0), 145, EXinghuiPose::Standing, 7, 1.1f, .14f, .05f,
        TEXT("SK_SuYue"), TEXT("ABP_SuYue_Idle"), TEXT("SM_ObservationScroll")));
    CharacterSpecs.Add(MakeSpec(TEXT("lin-xingyao"), TEXT("首席学员林星遥"),
        TEXT("俊秀稚气、月白学宫袍、紫色符文粉末、金丝腰带；指尖触地"),
        FVector(320, 55, 0), 220, EXinghuiPose::Crouching, 5, 2.2f, .16f, .07f,
        TEXT("SK_LinXingyao"), TEXT("ABP_LinXingyao_Crouch"), TEXT("None")));
    CharacterSpecs.Add(MakeSpec(TEXT("gu-yebai"), TEXT("藏书阁管理员顾夜白"),
        TEXT("清瘦短须、金丝圆框眼镜、磨损墨绿长衫、铜钥匙与皮革古籍"),
        FVector(-650, 260, 0), 125, EXinghuiPose::Leaning, 8, 2.8f, .12f, .03f,
        TEXT("SK_GuYebai"), TEXT("ABP_GuYebai_Lean"), TEXT("SM_LeatherTome")));
    CharacterSpecs.Add(MakeSpec(TEXT("shen-qingci"), TEXT("炼金术课代表沈青瓷"),
        TEXT("栗色齐刘海、淡紫短打劲装、药囊与流苏、淡蓝试管"),
        FVector(540, 360, 0), 210, EXinghuiPose::Standing, 6, 3.4f, .15f, .06f,
        TEXT("SK_ShenQingci"), TEXT("ABP_ShenQingci_Idle"), TEXT("SM_BlueVial")));
    CharacterSpecs.Add(MakeSpec(TEXT("qi-feng"), TEXT("巡逻队员齐风"),
        TEXT("方脸黝黑、暗银轻甲、巡逻队徽、垂直长枪"),
        FVector(-340, 590, 0), 170, EXinghuiPose::Standing, 7, 4.0f, .13f, .02f,
        TEXT("SK_QiFeng"), TEXT("ABP_QiFeng_Guard"), TEXT("SM_GuardSpear")));
    CharacterSpecs.Add(MakeSpec(TEXT("jiang-ci"), TEXT("访客姜瓷"),
        TEXT("浅蓝长裙、白色短斗篷、分院徽章；双手交叠绞动系带"),
        FVector(650, 125, 0), 225, EXinghuiPose::Standing, 6, 4.6f, .13f, .09f,
        TEXT("SK_JiangCi"), TEXT("ABP_JiangCi_Idle"), TEXT("None")));
    CharacterSpecs.Add(MakeSpec(TEXT("ji-fengmian"), TEXT("学院杂役季风眠"),
        TEXT("五十岁佝偻、磨损灰短褐；半蹲持抹布擦拭残液"),
        FVector(-250, 115, 0), 205, EXinghuiPose::Crouching, 8, 5.2f, .10f, .01f,
        TEXT("SK_JiFengmian"), TEXT("ABP_JiFengmian_Crouch"), TEXT("SM_WetRag")));
    CharacterSpecs.Add(MakeSpec(TEXT("rong-ruo"), TEXT("神秘访客容若"),
        TEXT("黑色厚重兜帽斗篷、苍白下半张脸、暗银纹饰；如雕塑般静止"),
        FVector(720, 590, 0), 210, EXinghuiPose::Leaning, 8, 5.8f, .06f, .00f,
        TEXT("SK_RongRuo"), TEXT("ABP_RongRuo_Still"), TEXT("None")));
    CharacterSpecs.Add(MakeSpec(TEXT("han-zhao"), TEXT("外门弟子韩昭"),
        TEXT("青色短打、外门木牌、刻遥字玉佩；一手按剑一手扶窗"),
        FVector(-730, 500, 0), 145, EXinghuiPose::Standing, 7, 6.4f, .14f, .04f,
        TEXT("SK_HanZhao"), TEXT("ABP_HanZhao_Window"), TEXT("SM_DiscipleSword")));
    CharacterSpecs.Add(MakeSpec(TEXT("chu-huaijin"), TEXT("受邀探员楚怀瑾"),
        TEXT("刚毅面容、深灰劲装、探员令牌与短刀；双臂抱胸微前倾"),
        FVector(350, 190, 0), 205, EXinghuiPose::Standing, 5, 7.0f, .16f, .06f,
        TEXT("SK_ChuHuaijin"), TEXT("ABP_ChuHuaijin_Idle"), TEXT("SM_InvestigatorKnife")));
    CharacterSpecs.Add(MakeSpec(TEXT("fu-yunshen"), TEXT("学院理事傅云深"),
        TEXT("富态、玄色锦袍、金色腰带、玉佩；折扇轻点下颌"),
        FVector(500, -50, 0), 230, EXinghuiPose::Standing, 6, 7.6f, .15f, .05f,
        TEXT("SK_FuYunshen"), TEXT("ABP_FuYunshen_Idle"), TEXT("SM_FoldingFan")));
    CharacterSpecs.Add(MakeSpec(TEXT("shen-yinqiu"), TEXT("院史研究员沈吟秋"),
        TEXT("书卷气、米白书生长衫、泛黄卷轴；蹲姿指向地面符文"),
        FVector(-120, -115, 0), 190, EXinghuiPose::Crouching, 8, 8.2f, .11f, .03f,
        TEXT("SK_ShenYinqiu"), TEXT("ABP_ShenYinqiu_Crouch"), TEXT("SM_YellowedScroll")));
    CharacterSpecs.Add(MakeSpec(TEXT("qin-zhifei"), TEXT("炼金术导师秦知非"),
        TEXT("冷峻、深紫长袍银丝边、暗红试管"),
        FVector(620, 440, 0), 205, EXinghuiPose::Standing, 7, 8.8f, .14f, .04f,
        TEXT("SK_QinZhifei"), TEXT("ABP_QinZhifei_Idle"), TEXT("SM_RedVial")));
    CharacterSpecs.Add(MakeSpec(TEXT("xie-changliu"), TEXT("护卫队副队长谢长留"),
        TEXT("整洁深青铠甲、双星肩甲；按剑前倾关切陆沉"),
        FVector(160, 150, 0), 205, EXinghuiPose::Standing, 5, 9.4f, .17f, .06f,
        TEXT("SK_XieChangliu"), TEXT("ABP_XieChangliu_Idle"), TEXT("SM_GuardSword")));
}

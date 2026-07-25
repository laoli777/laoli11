#include "XinghuiCharacterActor.h"
#include "XinghuiIdleComponent.h"
#include "Components/SceneComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Animation/AnimInstance.h"

AXinghuiCharacterActor::AXinghuiCharacterActor()
{
    PrimaryActorTick.bCanEverTick = false;
    Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
    SetRootComponent(Root);

    BodyMesh = CreateDefaultSubobject<USkeletalMeshComponent>(TEXT("BodyMesh"));
    BodyMesh->SetupAttachment(Root);
    BodyMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    BodyMesh->SetGenerateOverlapEvents(false);
    BodyMesh->bCastDynamicShadow = true;
    BodyMesh->bCastContactShadow = true;
    BodyMesh->VisibilityBasedAnimTickOption = EVisibilityBasedAnimTickOption::AlwaysTickPoseAndRefreshBones;

    PropMesh = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("PropMesh"));
    PropMesh->SetupAttachment(BodyMesh);
    PropMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    PropMesh->SetGenerateOverlapEvents(false);

    Idle = CreateDefaultSubobject<UXinghuiIdleComponent>(TEXT("IdleDriver"));
}

void AXinghuiCharacterActor::ApplySpec(const FXinghuiCharacterSpec& InSpec,
    const FXinghuiCharacterAssetSlot* AssetSlot)
{
    Spec = InSpec;
#if WITH_EDITOR
    SetActorLabel(InSpec.DisplayName.ToString());
#endif
    SetActorTransform(InSpec.StageTransform);
    Idle->Configure(BodyMesh, InSpec.BlinkPeriod, InSpec.BlinkPhase,
        InSpec.BreathPeriod, InSpec.BreathAmplitude, InSpec.EyeLookAmplitude);

    if (!AssetSlot)
    {
        return;
    }
    if (USkeletalMesh* LoadedMesh = AssetSlot->SkeletalMesh.LoadSynchronous())
    {
        BodyMesh->SetSkeletalMesh(LoadedMesh);
    }
    if (UClass* AnimClass = AssetSlot->AnimInstanceClass.LoadSynchronous())
    {
        BodyMesh->SetAnimationMode(EAnimationMode::AnimationBlueprint);
        BodyMesh->SetAnimInstanceClass(AnimClass);
    }
    if (UStaticMesh* LoadedProp = AssetSlot->PropMesh.LoadSynchronous())
    {
        PropMesh->SetStaticMesh(LoadedProp);
        PropMesh->AttachToComponent(BodyMesh,
            FAttachmentTransformRules::SnapToTargetNotIncludingScale, AssetSlot->PropSocket);
        PropMesh->SetRelativeTransform(AssetSlot->PropRelativeTransform);
    }
}

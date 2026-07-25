#include "XinghuiIdleComponent.h"
#include "Components/SkeletalMeshComponent.h"

UXinghuiIdleComponent::UXinghuiIdleComponent()
{
    PrimaryComponentTick.bCanEverTick = true;
    PrimaryComponentTick.TickGroup = TG_PostPhysics;
}

void UXinghuiIdleComponent::BeginPlay()
{
    Super::BeginPlay();
    if (!TargetMesh)
    {
        TargetMesh = GetOwner()->FindComponentByClass<USkeletalMeshComponent>();
    }
}

void UXinghuiIdleComponent::Configure(USkeletalMeshComponent* InMesh, float InBlinkPeriod,
    float InBlinkPhase, float InBreathPeriod, float InBreathAmplitude, float InEyeLookAmplitude)
{
    TargetMesh = InMesh;
    BlinkPeriod = InBlinkPeriod;
    BlinkPhase = InBlinkPhase;
    BreathPeriod = InBreathPeriod;
    BreathAmplitude = InBreathAmplitude;
    EyeLookAmplitude = InEyeLookAmplitude;
}

float UXinghuiIdleComponent::PeriodicSine(double Time, float Period, float Phase)
{
    return 0.5f - 0.5f * FMath::Cos(2.0 * PI * (Time / FMath::Max(Period, 0.001f) + Phase));
}

float UXinghuiIdleComponent::CalculateBlink(double Time) const
{
    const double Local = FMath::Fmod(Time + BlinkPhase, FMath::Max(BlinkPeriod, 0.001f));
    if (Local >= BlinkDuration)
    {
        return 0.0f;
    }
    return FMath::Sin(PI * static_cast<float>(Local / BlinkDuration));
}

void UXinghuiIdleComponent::TickComponent(float DeltaTime, ELevelTick TickType,
    FActorComponentTickFunction* ThisTickFunction)
{
    Super::TickComponent(DeltaTime, TickType, ThisTickFunction);
    if (!TargetMesh || !TargetMesh->GetSkeletalMeshAsset())
    {
        return;
    }

    LoopClock = FMath::Fmod(LoopClock + static_cast<double>(DeltaTime),
        static_cast<double>(FMath::Max(MasterLoopSeconds, 0.001f)));

    const float Breath = PeriodicSine(LoopClock, BreathPeriod) * BreathAmplitude;
    const float Blink = CalculateBlink(LoopClock);
    const float Eye = FMath::Sin(2.0 * PI * LoopClock / FMath::Max(EyeLookPeriod, 0.001f)) * EyeLookAmplitude;

    TargetMesh->SetMorphTarget(BreathMorph, Breath);
    TargetMesh->SetMorphTarget(BlinkLeftMorph, Blink);
    TargetMesh->SetMorphTarget(BlinkRightMorph, Blink);
    TargetMesh->SetMorphTarget(EyeWrinkleLeftMorph, Blink * 0.42f);
    TargetMesh->SetMorphTarget(EyeWrinkleRightMorph, Blink * 0.42f);
    TargetMesh->SetMorphTarget(EyeLookLeftMorph, FMath::Max(0.0f, -Eye));
    TargetMesh->SetMorphTarget(EyeLookRightMorph, FMath::Max(0.0f, Eye));
}

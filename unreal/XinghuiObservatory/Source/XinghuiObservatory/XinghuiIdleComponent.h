#pragma once

#include "CoreMinimal.h"
#include "Components/ActorComponent.h"
#include "XinghuiIdleComponent.generated.h"

class USkeletalMeshComponent;

UCLASS(ClassGroup=(Xinghui), meta=(BlueprintSpawnableComponent))
class XINGHUIOBSERVATORY_API UXinghuiIdleComponent : public UActorComponent
{
    GENERATED_BODY()

public:
    UXinghuiIdleComponent();

    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float MasterLoopSeconds = 840.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float BreathPeriod = 3.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float BreathAmplitude = 0.16f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float BlinkPeriod = 6.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float BlinkPhase = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float BlinkDuration = 0.18f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float EyeLookAmplitude = 0.08f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") float EyeLookPeriod = 14.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName BreathMorph = TEXT("breath_chest");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName BlinkLeftMorph = TEXT("eyeBlink_L");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName BlinkRightMorph = TEXT("eyeBlink_R");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName EyeWrinkleLeftMorph = TEXT("eyeWrinkle_L");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName EyeWrinkleRightMorph = TEXT("eyeWrinkle_R");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName EyeLookLeftMorph = TEXT("eyeLookLeft");
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Idle") FName EyeLookRightMorph = TEXT("eyeLookRight");

    UFUNCTION(BlueprintCallable) void Configure(USkeletalMeshComponent* InMesh, float InBlinkPeriod,
        float InBlinkPhase, float InBreathPeriod, float InBreathAmplitude, float InEyeLookAmplitude);

protected:
    virtual void BeginPlay() override;
    virtual void TickComponent(float DeltaTime, ELevelTick TickType,
        FActorComponentTickFunction* ThisTickFunction) override;

private:
    UPROPERTY(Transient) TObjectPtr<USkeletalMeshComponent> TargetMesh;
    double LoopClock = 0.0;
    static float PeriodicSine(double Time, float Period, float Phase = 0.0f);
    float CalculateBlink(double Time) const;
};

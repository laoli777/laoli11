#pragma once

#include "CoreMinimal.h"
#include "XinghuiTypes.generated.h"

class UAnimInstance;
class USkeletalMesh;
class UStaticMesh;

UENUM(BlueprintType)
enum class EXinghuiPose : uint8
{
    Standing,
    Kneeling,
    Crouching,
    Leaning
};

USTRUCT(BlueprintType)
struct FXinghuiCharacterSpec
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName Id;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FText DisplayName;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FText Appearance;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FTransform StageTransform;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) EXinghuiPose Pose = EXinghuiPose::Standing;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, meta=(ClampMin="5.0", ClampMax="8.0")) float BlinkPeriod = 6.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BlinkPhase = 0.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BreathPeriod = 3.0f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float BreathAmplitude = 0.16f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) float EyeLookAmplitude = 0.08f;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName RequiredSkeletalMeshSlot;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName RequiredAnimationSlot;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName RequiredPropSlot;
};

USTRUCT(BlueprintType)
struct FXinghuiCharacterAssetSlot
{
    GENERATED_BODY()

    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName CharacterId;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<USkeletalMesh> SkeletalMesh;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftClassPtr<UAnimInstance> AnimInstanceClass;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) TSoftObjectPtr<UStaticMesh> PropMesh;
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FName PropSocket = TEXT("hand_r_prop");
    UPROPERTY(EditAnywhere, BlueprintReadWrite) FTransform PropRelativeTransform;
};

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "XinghuiTypes.h"
#include "XinghuiCharacterActor.generated.h"

class USceneComponent;
class USkeletalMeshComponent;
class UStaticMeshComponent;
class UXinghuiIdleComponent;

UCLASS(Blueprintable)
class XINGHUIOBSERVATORY_API AXinghuiCharacterActor : public AActor
{
    GENERATED_BODY()

public:
    AXinghuiCharacterActor();
    void ApplySpec(const FXinghuiCharacterSpec& InSpec, const FXinghuiCharacterAssetSlot* AssetSlot);

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<USceneComponent> Root;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<USkeletalMeshComponent> BodyMesh;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> PropMesh;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UXinghuiIdleComponent> Idle;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) FXinghuiCharacterSpec Spec;
};

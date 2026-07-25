#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "XinghuiTypes.h"
#include "XinghuiSceneDirector.generated.h"

class UCineCameraComponent;
class UDirectionalLightComponent;
class UExponentialHeightFogComponent;
class UNiagaraComponent;
class USceneComponent;
class UStaticMeshComponent;
class UWindDirectionalSourceComponent;
class UMaterialInstanceDynamic;
class AXinghuiCharacterActor;

UCLASS(Blueprintable)
class XINGHUIOBSERVATORY_API AXinghuiSceneDirector : public AActor
{
    GENERATED_BODY()

public:
    AXinghuiSceneDirector();
    virtual void Tick(float DeltaSeconds) override;

    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<USceneComponent> Root;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UCineCameraComponent> FixedCamera;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UDirectionalLightComponent> StarKeyLight;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UExponentialHeightFogComponent> VolumetricFog;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UWindDirectionalSourceComponent> MagicWind;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> ObservatoryShell;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> StarDome;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> RuneFloor;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> ShardGlowProxy;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UStaticMeshComponent> ForgottenPowderSpill;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UNiagaraComponent> Stardust;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UNiagaraComponent> PowderRipples;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly) TObjectPtr<UNiagaraComponent> SlowMeteor;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Cast") TSubclassOf<AXinghuiCharacterActor> CharacterClass;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Cast") TArray<FXinghuiCharacterAssetSlot> CharacterAssets;
    UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category="Cast") TArray<FXinghuiCharacterSpec> CharacterSpecs;
    UPROPERTY(EditAnywhere, BlueprintReadWrite, Category="Loop") float MasterLoopSeconds = 840.0f;

protected:
    virtual void BeginPlay() override;

private:
    double LoopClock = 0.0;
    FRotator StarDomeBaseRotation;
    UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> RuneMID;
    UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> ShardMID;
    UPROPERTY(Transient) TObjectPtr<UMaterialInstanceDynamic> SpillMID;
    void BuildCharacterSpecs();
    void SpawnCast();
    const FXinghuiCharacterAssetSlot* FindAssetSlot(FName CharacterId) const;
};

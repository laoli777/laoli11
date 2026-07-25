#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "XinghuiGameMode.generated.h"

UCLASS(Config=Game)
class XINGHUIOBSERVATORY_API AXinghuiGameMode : public AGameModeBase
{
    GENERATED_BODY()

public:
    AXinghuiGameMode();

    UPROPERTY(Config, EditAnywhere, BlueprintReadOnly, Category="Loop") float MasterLoopSeconds = 840.0f;

protected:
    virtual void BeginPlay() override;
};

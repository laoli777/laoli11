#include "XinghuiGameMode.h"
#include "XinghuiSceneDirector.h"
#include "Kismet/GameplayStatics.h"
#include "Engine/World.h"

AXinghuiGameMode::AXinghuiGameMode()
{
    DefaultPawnClass = nullptr;
    HUDClass = nullptr;
}

void AXinghuiGameMode::BeginPlay()
{
    Super::BeginPlay();
    if (!UGameplayStatics::GetActorOfClass(this, AXinghuiSceneDirector::StaticClass()))
    {
        GetWorld()->SpawnActor<AXinghuiSceneDirector>();
    }
}

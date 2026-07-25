using UnrealBuildTool;

public class XinghuiObservatory : ModuleRules
{
    public XinghuiObservatory(ReadOnlyTargetRules Target) : base(Target)
    {
        PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;
        PublicDependencyModuleNames.AddRange(new[] {
            "Core", "CoreUObject", "Engine", "InputCore", "CinematicCamera",
            "Niagara", "PhysicsCore"
        });
    }
}

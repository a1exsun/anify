// Copyright Anify. All Rights Reserved.

using UnrealBuildTool;

public class AnifyUE : ModuleRules
{
	public AnifyUE(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[] {
			"Core",
			"CoreUObject",
			"Engine",
			"InputCore",
			"EnhancedInput",
			"UMG",
			"Slate",
			"SlateCore",
			"ApplicationCore",
			"DeveloperSettings",
			"RenderCore"
		});

		PrivateDependencyModuleNames.AddRange(new string[] {
			"ImageCore",
			"ImageWrapper",
			"Json",
			"MeshDescription",
			"PhysicsCore",
			"RHI",
			"StaticMeshDescription"
		});

		if (Target.Platform == UnrealTargetPlatform.Wasm)
		{
			PrivateDependencyModuleNames.Add("AssetRegistry");
		}

		PublicIncludePaths.AddRange(new string[] {
			"AnifyUE",
			"AnifyUE/Apartment",
			"AnifyUE/Apartment/UI",
			"AnifyUE/Character"
		});
	}
}

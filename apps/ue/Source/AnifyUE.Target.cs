// Copyright Anify. All Rights Reserved.

using UnrealBuildTool;
using System.Collections.Generic;

public class AnifyUETarget : TargetRules
{
	public AnifyUETarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Game;
		DefaultBuildSettings = BuildSettingsVersion.V8;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
		ExtraModuleNames.Add("AnifyUE");

		if (Target.Platform == UnrealTargetPlatform.Wasm)
		{
			// Keep the apartment's initial allocation low while retaining heap growth for larger viewports.
			WasmPlatform.InitialMemoryMB = 384;
		}
	}
}

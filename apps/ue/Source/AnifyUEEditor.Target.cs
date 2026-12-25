// Copyright Anify. All Rights Reserved.

using UnrealBuildTool;
using System.Collections.Generic;

public class AnifyUEEditorTarget : TargetRules
{
	public AnifyUEEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.V8;
		IncludeOrderVersion = EngineIncludeOrderVersion.Unreal5_9;
		ExtraModuleNames.Add("AnifyUE");
	}
}

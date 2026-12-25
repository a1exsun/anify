// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS && PLATFORM_MAC

#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "HAL/IConsoleManager.h"
#include "Misc/AutomationTest.h"

namespace
{
	int32 ReadDisplaySetting(const TCHAR* Name)
	{
		return IConsoleManager::Get().FindConsoleVariable(Name)->GetInt();
	}
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifySolaceDisplayTest, "Anify.Apartment.Display",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FAnifySolaceDisplayTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	if (!World->GetAuthGameMode<AAnifySuiteMode>()) return true;
	auto* PC = CastChecked<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	const int32 Selected = PC->GetSettings().GraphicsQuality;
	const int32 Cap = ReadDisplaySetting(TEXT("t.MaxFPS"));
	for (int32 Tier : {0, 1, 2, 1, 0})
	{
		PC->ApplySolacePreset(Tier);
		TestEqual(TEXT("Render scale"), ReadDisplaySetting(TEXT("r.ScreenPercentage")), 100 + 10 * Tier);
		TestEqual(TEXT("Directional shadow samples"), ReadDisplaySetting(TEXT("r.Shadow.Virtual.SMRT.SamplesPerRayDirectional")), 4 + Tier);
		TestEqual(TEXT("Output scale"), ReadDisplaySetting(TEXT("r.SecondaryScreenPercentage.GameViewport")), 100);
		TestEqual(TEXT("Texture filtering"), ReadDisplaySetting(TEXT("r.MaxAnisotropy")), 8 + 4 * Tier);
		TestEqual(TEXT("Shadow resolution"), ReadDisplaySetting(TEXT("r.Shadow.MaxResolution")), 2048 + 1024 * Tier);
		TestEqual(TEXT("Independent frame cap"), ReadDisplaySetting(TEXT("t.MaxFPS")), Cap);
		TestEqual(TEXT("Preview does not change selection"), PC->GetSettings().GraphicsQuality, Selected);
	}
	PC->ApplySolacePreset(Selected);
	return true;
}
#endif

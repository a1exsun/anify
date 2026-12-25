// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS && PLATFORM_MAC

#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "DynamicRHI.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "HAL/IConsoleManager.h"
#include "Misc/AutomationTest.h"
#include "UnrealClient.h"

namespace
{
	int32 ReadDisplaySetting(const TCHAR* Name)
	{
		return IConsoleManager::Get().FindConsoleVariable(Name)->GetInt();
	}

	// Opt in to a timed run. Keep screenshots outside the sampling windows.
	class FSolacePresetRun : public IAutomationLatentCommand
	{
	public:
		explicit FSolacePresetRun(AAnifyApartmentPlayerController* InPlayer)
			: Player(InPlayer) {}

		bool Update() override
		{
			if (!Player.IsValid()) return true;
			const double Now = FPlatformTime::Seconds();
			if (!Start)
			{
				Player->ApplySolacePreset(Index);
				Start = Now;
				Previous = Now;
				UE_LOG(LogTemp, Display, TEXT("Solace preset %d start %s"), Index, *FDateTime::UtcNow().ToIso8601());
				return false;
			}
			if (Previous - Start >= 3.0)
			{
				Samples.Add(FVector2D((Now - Previous) * 1000., FPlatformTime::ToMilliseconds64(RHIGetGPUFrameCycles())));
			}
			Previous = Now;
			if (Now - Start < 11.0) return false;
			UE_LOG(LogTemp, Display, TEXT("Solace preset %d finish %s"), Index, *FDateTime::UtcNow().ToIso8601());
			for (const FVector2D& Pair : Samples)
			{
				UE_LOG(LogTemp, Display, TEXT("Solace sample %d %.4f %.4f"), Index, Pair.X, Pair.Y);
			}
			FScreenshotRequest::RequestScreenshot(FString::Printf(TEXT("SolacePreset%d"), Index), true, false);
			Samples.Reset();
			Start = 0;
			if (++Index < 3) return false;
			Player->ApplySolacePreset(Player->GetSettings().GraphicsQuality);
			return true;
		}

	private:
		TWeakObjectPtr<AAnifyApartmentPlayerController> Player;
		int32 Index = 0;
		double Start = 0, Previous = 0;
		TArray<FVector2D> Samples;
	};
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
	if (FParse::Param(FCommandLine::Get(), TEXT("SolaceBench")))
	{
		ADD_LATENT_AUTOMATION_COMMAND(FSolacePresetRun(PC));
	}
	return true;
}
#endif

// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifySuite.h"
#include "Components/LightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/Light.h"
#include "Engine/StaticMeshActor.h"
#include "EngineUtils.h"
#include "Misc/AutomationTest.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyLightingTest, "Anify.Apartment.Lighting",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FAnifyLightingTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	TestNotNull(TEXT("Solace mode"), World->GetAuthGameMode<AAnifySuiteMode>());
	int32 Lamps = 0;
	for (TActorIterator<ALight> It(World); It; ++It)
	{
		const auto* Light = It->GetLightComponent();
		if (Light->IsVisible() && Light->Intensity > 0) ++Lamps;
	}
	TestTrue(TEXT("Living area and new rooms are lit"), Lamps >= 20);
	for (FName Tag : {FName("SuiteBody"), FName("SuiteLeftFoot"), FName("SuiteRightFoot")})
	{
		int32 Matches = 0;
		for (TActorIterator<AStaticMeshActor> It(World); It; ++It)
		{
			if (!It->ActorHasTag(Tag)) continue;
			++Matches;
			auto* Mesh = It->GetStaticMeshComponent();
			TestNotNull(TEXT("Contact material"), Mesh->GetMaterial(0));
			TestTrue(TEXT("Contact visible"), Mesh->IsVisible() && !It->IsHidden());
			TestTrue(TEXT("Floor height"), FMath::IsNearlyZero(It->GetActorLocation().Z, .51));
			TestFalse(TEXT("Contact does not obstruct player"), Mesh->IsCollisionEnabled());
		}
		TestEqual(Tag.ToString(), Matches, 1);
	}
	return true;
}
#endif

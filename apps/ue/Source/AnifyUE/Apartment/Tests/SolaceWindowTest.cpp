// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/Pawn.h"
#include "Misc/App.h"
#include "Misc/AutomationTest.h"
#include "Tests/AutomationCommon.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSolaceWindowTest, "Anify.Apartment.Window",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSolaceWindowTest::RunTest(const FString& Parameters)
{
	if (!FApp::CanEverRender())
	{
		AddInfo(TEXT("Needs a renderer: the windows count as seen only when they are drawn"));
		return true;
	}
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Player"), PC)) return false;
	const auto Look = [this, PC](double Yaw, bool bCity)
	{
		ADD_LATENT_AUTOMATION_COMMAND(FFunctionLatentCommand([PC, Yaw]
		{
			PC->GetPawn()->SetActorLocation(FVector(-160, 40, 92));
			PC->SetControlRotation(FRotator(0, Yaw, 0));
			return true;
		}));
		ADD_LATENT_AUTOMATION_COMMAND(FEngineWaitLatentCommand(.6f));
		ADD_LATENT_AUTOMATION_COMMAND(FFunctionLatentCommand([this, PC, bCity]
		{
			int32 City = 0;
			for (TActorIterator<AActor> It(PC->GetWorld()); It; ++It)
			{
				if (!It->ActorHasTag(TEXT("SolaceStreet"))) continue;
				if (It->ActorHasTag(TEXT("Meridian_Promenade"))) TestTrue(TEXT("The tower never blocks the window"), It->IsHidden());
				else if (++City && PC->HiddenActors.Contains(*It) == bCity)
				{
					AddError(FString::Printf(TEXT("%s with the window %s view"), *It->GetName(), bCity ? TEXT("in") : TEXT("out of")));
					break;
				}
			}
			TestTrue(TEXT("City installed"), City > 0);
			return true;
		}));
	};
	Look(180, true);
	Look(-50, false);
	Look(180, true);
	ADD_LATENT_AUTOMATION_COMMAND(FFunctionLatentCommand([PC] { PC->ResetPlayerPosition(); return true; }));
	return true;
}
#endif

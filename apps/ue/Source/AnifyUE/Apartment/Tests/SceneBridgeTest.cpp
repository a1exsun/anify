// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Components/CapsuleComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"
#include "SceneBridge.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSceneBridgeTest, "Anify.Apartment.SceneBridge",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSceneBridgeTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	if (!TestNotNull(TEXT("Visitor"), Visitor)) return false;

	const auto Key = [PC](FKey Name, EInputEvent Event)
	{
		return PC->InputKey(FInputKeyEventArgs::CreateSimulated(Name, Event, 1.f));
	};
	const auto Stand = [&](const TCHAR* Id)
	{
		TestTrue(Id, PC->EnterAt(Id));
	};

	// Every stand is free, level with its floor, and resolves to itself.
	const auto Body = Visitor->GetCapsuleComponent()->GetCollisionShape();
	const FCollisionQueryParams Query(NAME_None, false, Visitor);
	for (const FSceneStand& Spot : SceneBridge::Stands())
	{
		FHitResult Floor;
		TestFalse(FString(Spot.Id) + TEXT(" is clear"),
			World->OverlapBlockingTestByChannel(Spot.Location, FQuat::Identity, ECC_Pawn, Body, Query));
		TestTrue(FString(Spot.Id) + TEXT(" has a floor"), World->SweepSingleByChannel(Floor, Spot.Location,
			Spot.Location - FVector(0, 0, 12), FQuat::Identity, ECC_Pawn, Body, Query));
		TestEqual(FString(Spot.Id) + TEXT(" nearest"), FString(SceneBridge::NearestStand(Spot.Location)->Id), FString(Spot.Id));
	}
	TestFalse(TEXT("Unknown stand"), PC->EnterAt(TEXT("solace:roof")));

	Stand(TEXT("solace:painting"));
	TestTrue(TEXT("Nothing is offered without a host"), PC->GetInteractionPrompt().IsEmpty());

	TArray<FScenePoint> Points;
	FString Anchor;
	const FString A = TEXT("game:0123456789abcdef0123456789abcdef"), B = TEXT("game:fedcba9876543210fedcba9876543210");
	SceneBridge::Parse(TEXT("solace:park\nadventure:worlds\t绘画冒险\n") + A + TEXT("\t星海\n"), Points, Anchor);
	TestEqual(TEXT("Anchor"), Anchor, FString(TEXT("solace:park")));
	if (!TestEqual(TEXT("Points"), Points.Num(), 2)) return false;

	PC->OfferScenePoints(Points);
	TestTrue(TEXT("Painting names the adventure"), PC->GetInteractionPrompt().ToString().Contains(TEXT("绘画冒险")));
	PC->SetControlRotation(FRotator(0, 90, 0));
	TestTrue(TEXT("Facing away"), PC->GetInteractionPrompt().IsEmpty());
	Visitor->SetActorLocation(FVector(269, 20, 92));
	TestTrue(TEXT("Not through the wall"), PC->GetInteractionPrompt().IsEmpty());

	Stand(TEXT("solace:painting"));
	PC->OpenScenePoint(TEXT("adventure:worlds"));
	TestEqual(TEXT("Adventure"), SceneBridge::LastActivated, FString(TEXT("adventure:worlds")));

	Stand(TEXT("solace:cabinet"));
	TestTrue(TEXT("Cabinet names its only game"), PC->GetInteractionPrompt().ToString().Contains(TEXT("星海")));
	SceneBridge::bEnglish = true;
	const FString English = PC->GetInteractionPrompt().ToString();
	SceneBridge::bEnglish = false;
	TestEqual(TEXT("Cabinet in English"), English, FString(TEXT("Play  ·  星海")));
	Points.Add({B, FText::FromString(TEXT("山径"))});
	PC->OfferScenePoints(Points);
	PC->SetGameMenuOpen(true);
	TestTrue(TEXT("Menu blocks play"), PC->IsInputBlocked());
	TestTrue(TEXT("Escape closes the menu"), Key(EKeys::Escape, IE_Pressed) && !PC->IsGameMenuOpen());
	TestFalse(TEXT("Escape does not open settings"), PC->IsSettingsMenuOpen());
	PC->SetGameMenuOpen(true);
	PC->OfferScenePoints({});
	TestFalse(TEXT("Withdrawn points close the menu"), PC->IsGameMenuOpen());
	TestTrue(TEXT("Withdrawn points leave no prompt"), PC->GetInteractionPrompt().IsEmpty());

	// The page hears of a menu once when one opens and once when none is open any more, whatever closed it.
	PC->OfferScenePoints(Points);
	const auto Reports = [PC](TFunctionRef<void()> Act)
	{
		SceneBridge::MenuReports.Reset();
		Act();
		PC->Tick(0);
		PC->Tick(0);
		return SceneBridge::MenuReports;
	};
	TestEqual(TEXT("Settings open"), Reports([PC] { PC->SetSettingsMenuOpen(true); }), {true});
	TestEqual(TEXT("From settings to the games"), Reports([PC] { PC->SetSettingsMenuOpen(false); PC->SetGameMenuOpen(true); }), {});
	TestEqual(TEXT("Games closed"), Reports([PC] { PC->SetGameMenuOpen(false); }), {false});
	TestEqual(TEXT("Settings open again"), Reports([PC] { PC->ToggleSettingsMenu(); }), {true});
	TestEqual(TEXT("Closed by a pause"), Reports([PC] { PC->SetScenePaused(true); }), {false});
	TestEqual(TEXT("Closed after the pause"), Reports([PC] { PC->SetScenePaused(false); }), {});
	PC->OfferScenePoints({});

	// The page asks for the mouse unless the player uses a gamepad.
	Key(EKeys::Gamepad_DPad_Left, IE_Pressed);
	TestTrue(TEXT("The page hears of the gamepad"), SceneBridge::bGamepad);
	Key(EKeys::W, IE_Pressed);
	Key(EKeys::W, IE_Released);
	TestFalse(TEXT("The page hears of the keyboard"), SceneBridge::bGamepad);

	const FVector Place = Visitor->GetActorLocation();
	const FRotator View(-7, 71, 0);
	PC->SetControlRotation(View);
	Visitor->StartSprint();
	PC->SetScenePaused(true);
	TestTrue(TEXT("World frozen"), PC->IsPaused());
	TestTrue(TEXT("Keys are swallowed"), Key(EKeys::Escape, IE_Pressed));
	TestFalse(TEXT("No menu while paused"), PC->IsSettingsMenuOpen());
	Visitor->SetActorLocation(Place + FVector(0, 0, 400));
	PC->SetControlRotation(FRotator::ZeroRotator);
	PC->SetScenePaused(false);
	TestFalse(TEXT("World runs"), PC->IsPaused());
	TestTrue(TEXT("Place restored"), Visitor->GetActorLocation().Equals(Place, 1.));
	TestTrue(TEXT("View restored"), PC->GetControlRotation().Equals(View, .1f));
	TestFalse(TEXT("Input returned"), PC->IsInputBlocked());
	PC->ResetPlayerPosition();
	return true;
}
#endif

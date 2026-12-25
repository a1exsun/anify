// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "MeridianRoller.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	class FTideGame : public IAutomationLatentCommand
	{
	public:
		FTideGame(FAutomationTestBase& InTest, AAnifyApartmentPlayerController* Controller,
			AMeridianRoller* InMachine, UStaticMeshComponent* Pointer)
			: Test(InTest), PC(Controller), Machine(InMachine), Marker(Pointer) {}

		bool Update() override
		{
			if (!PC.IsValid() || !PC->GetPawn() || !Machine.IsValid() || !Marker.IsValid())
			{
				Test.AddError(TEXT("Lost arcade"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			if (Round < 0)
			{
				Test.TestFalse(TEXT("No access from home"), Machine->Use(*Visitor));
				Visitor->SetActorLocation(Machine->GetActorLocation()+FVector(-112,0,92),false,nullptr,ETeleportType::TeleportPhysics);
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				PC->SetControlRotation(FRotator(-12,180,0));
				Start = Now;
				Round = 0;
				return false;
			}
			if (Now - Start > 25)
			{
				Test.AddError(FString::Printf(TEXT("Game stalled on round %d"), Round));
				PC->ResetPlayerPosition();
				return true;
			}
			if (!bFacing)
			{
				Test.TestFalse(TEXT("Face the lane to play"), Machine->Use(*Visitor));
				PC->SetControlRotation(FRotator(-12,0,0));
				bFacing = true;
				return false;
			}
			if (!Machine->CanRoll(*Visitor)) return false;
			const int32 Expected[] = {10,50,100,50,10};
			if (bPending)
			{
				Test.TestEqual(TEXT("Visible target scores"),Machine->LastScore(),Expected[Round]);
				UE_LOG(LogTemp, Display, TEXT("Rolling Tide round %d score %d"), Round, Machine->LastScore());
				bPending = false;
				if (++Round == 5)
				{
					PC->ResetPlayerPosition();
					return true;
				}
			}
			if (FMath::Abs(Marker->GetRelativeLocation().Y - 42. * (Round-2)) < 8)
			{
				Test.TestFalse(TEXT("Interaction prompt"),PC->GetInteractionPrompt().IsEmpty());
				Test.TestTrue(TEXT("Release ball"),Machine->Use(*Visitor));
				Test.TestFalse(TEXT("No double entry"),Machine->Use(*Visitor));
				bPending = true;
			}
			return false;
		}

	private:
		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		TWeakObjectPtr<AMeridianRoller> Machine;
		TWeakObjectPtr<UStaticMeshComponent> Marker;
		int32 Round = -1;
		bool bFacing = false;
		bool bPending = false;
		double Start = 0;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianRollerTest, "Anify.Meridian.RollingTide",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianRollerTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	TActorIterator<AMeridianRoller> Game(World);
	if (!TestNotNull(TEXT("Controller"),PC) || !TestTrue(TEXT("Roller in district"), !!Game)) return false;
	auto* Mark = Cast<UStaticMeshComponent>(Game->GetDefaultSubobjectByName(TEXT("TideMarker")));
	if (!TestNotNull(TEXT("Pointer"), Mark)) return false;
	ADD_LATENT_AUTOMATION_COMMAND(FTideGame(*this,PC,*Game,Mark));
	return true;
}
#endif

// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "SolaceWheel.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	class FHaloLap : public IAutomationLatentCommand
	{
	public:
		FHaloLap(FAutomationTestBase& InTest, AAnifyApartmentPlayerController* Player, ASolaceWheel* Ride)
			: Test(InTest), PC(Player), Wheel(Ride) {}

		bool Update() override
		{
			if (!PC.IsValid() || !PC->GetPawn() || !Wheel.IsValid())
			{
				Test.AddError(TEXT("Lost ride"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const FVector P = Visitor->GetActorLocation();
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			auto Next = [&]()
			{
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				UE_LOG(LogTemp, Display, TEXT("Halo step %d t=%.2f %s"), Stage, Now, *P.ToString());
				++Stage;
				Start = Now;
			};
			auto Walk = [&](double Y)
			{
				const double Gap = Y - P.Y;
				if (FMath::Abs(Gap) < 5.) Next();
				else Visitor->AddMovementInput(FVector::RightVector, FMath::Clamp(Gap / 20., -1., 1.));
			};
			if (Stage > 0 && Now - Start > (Stage == 8 ? 49. : 14.))
			{
				Test.AddError(FString::Printf(TEXT("Halo stalled at step %d, %s"), Stage, *P.ToString()));
				PC->ResetPlayerPosition();
				return true;
			}
			switch (Stage)
			{
			case 0:
				Visitor->SetActorLocation({12017.5, 4820, -3472}, false, nullptr, ETeleportType::TeleportPhysics);
				PC->SetControlRotation({0,90,0});
				Next();
				break;
			case 1:
				Walk(6060);
				break;
			case 2:
				if (P.Y < 6090) Test.TestTrue(TEXT("Cannot board remotely"), FMath::Abs(P.Z + 3347) < 3 && !Wheel->Use(*Visitor));
				Walk(6320);
				break;
			case 3:
			case 7:
				if (!PC->GetInteractionPrompt().IsEmpty() && Wheel->Use(*Visitor)) Next();
				break;
			case 4:
				Walk(6060); // back out as the panels start sliding
				break;
			case 5:
				if (Now - Start > 1.4) Next();
				break;
			case 6:
				Walk(6320);
				break;
			case 8:
				PC->SetControlRotation({0, 90.+(Now-Start)*8.,0});
				if (Now - Start > 2 && Now - Start < 39)
				{
					const double Radial = FVector2D(P.X - 12017.5, P.Z + 2007).Size();
					MaxError = FMath::Max(MaxError, FMath::Abs(Radial - 1340));
					Apex = FMath::Max(Apex, P.Z);
				}
				if (Now-Start > 4 && Wheel->CanRide(*Visitor))
				{
					UE_LOG(LogTemp, Display, TEXT("Halo apex %.3f max radial error %.3f"), Apex, MaxError);
					Test.TestTrue(TEXT("Complete circle with level deck"), FMath::Abs(Apex + 667.) < 4 && MaxError < 6.);
					Next();
				}
				break;
			case 9:
				Walk(4820);
				break;
			default:
				Test.TestTrue(TEXT("Back on grass"), FMath::Abs(P.Z + 3473) < 4);
				PC->ResetPlayerPosition();
				return true;
			}
			return false;
		}

	private:
		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		TWeakObjectPtr<ASolaceWheel> Wheel;
		int32 Stage = 0;
		double Start = 0;
		double MaxError = 0;
		double Apex = -3500;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianWheelTest, "Anify.Meridian.Halo",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianWheelTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	TActorIterator<ASolaceWheel> Wheel(World);
	if (!TestNotNull(TEXT("Controller"), PC) || !TestTrue(TEXT("Halo in district"), !!Wheel)) return false;
	ADD_LATENT_AUTOMATION_COMMAND(FHaloLap(*this, PC, *Wheel));
	return true;
}
#endif

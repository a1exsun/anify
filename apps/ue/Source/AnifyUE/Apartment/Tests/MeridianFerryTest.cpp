// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "MeridianFerry.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	class FSwiftCrossing : public IAutomationLatentCommand
	{
	public:
		FSwiftCrossing(FAutomationTestBase& InTest, AAnifyApartmentPlayerController* Player, AMeridianFerry* Ride)
			: Test(InTest), PC(Player), Ferry(Ride) {}

		bool Update() override
		{
			if (!PC.IsValid() || !PC->GetPawn() || !Ferry.IsValid())
			{
				Test.AddError(TEXT("Lost passenger"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const FVector P = Visitor->GetActorLocation();
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			auto Next = [&]()
			{
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				UE_LOG(LogTemp, Display, TEXT("Swift step %d t=%.2f %s"), Step, Now, *P.ToString());
				++Step;
				Start = Now;
			};
			auto Walk = [&](double X)
			{
				const double Gap = X - P.X;
				if (FMath::Abs(Gap) < 5.) Next();
				else Visitor->AddMovementInput(FVector::ForwardVector, FMath::Clamp(Gap / 20., -1., 1.));
			};
			if (Step > 0 && Now - Start > 24.)
			{
				Test.AddError(FString::Printf(TEXT("Ferry stalled at step %d, %s"), Step, *P.ToString()));
				PC->ResetPlayerPosition();
				return true;
			}
			switch (Step)
			{
			case 0:
				Visitor->SetActorLocation({-1700, 0, -3472}, false, nullptr, ETeleportType::TeleportPhysics);
				Visitor->StartSprint();
				PC->SetControlRotation({0,180,0});
				Next();
				break;
			case 1: Walk(-3314); break;
			case 2:
			case 6:
			case 10:
				if (!PC->GetInteractionPrompt().IsEmpty() && Ferry->Use(*Visitor))
				{
					Test.TestFalse(TEXT("Duplicate crossing"), Ferry->Use(*Visitor));
					Base = Visitor->GetMovementBaseObject();
					Next();
				}
				break;
			case 3: Walk(-3020); break;
			case 4:
				if (Now - Start > 1.2)
				{
					Test.TestFalse(TEXT("Off deck"), Ferry->Use(*Visitor));
					Next();
				}
				break;
			case 5: Walk(-3711); break;
			case 7:
			case 11:
				if (Visitor->GetMovementBaseObject() != Base || FMath::Abs(P.Z + 3541.6) > 3.)
				{
					Test.AddError(TEXT("Lost deck"));
					PC->ResetPlayerPosition();
					return true;
				}
				if (!Ferry->Prompt(*Visitor).IsEmpty())
				{
					Test.TestTrue(TEXT("Reached berth"), FMath::Abs(P.X + (Step == 7 ? 11111. : 3711.)) < 7.);
					Next();
				}
				break;
			case 8: Walk(-13150); break;
			case 9:
				if (P.X < -13140)
				{
					PC->SetControlRotation({0,0,0});
					Test.TestTrue(TEXT("Egret Isle"), FMath::Abs(P.Z + 3472.) < 3.);
				}
				Walk(-11111);
				break;
			case 12: Walk(-1700); break;
			case 13:
				Test.TestTrue(TEXT("West promenade"), FMath::Abs(P.Z + 3472.) < 3.);
				// A player who teleports home may leave the launch at the other end.
				Visitor->SetActorLocation({-11794,0,-3541}, false, nullptr, ETeleportType::TeleportPhysics);
				Next();
				break;
			case 14:
				if (Ferry->Use(*Visitor)) Next();
				break;
			case 15: Walk(-11111); break;
			default:
				if (Ferry->Prompt(*Visitor).IsEmpty()) return false;
				Visitor->StopSprint();
				PC->ResetPlayerPosition();
				return true;
			}
			return false;
		}

	private:
		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		TWeakObjectPtr<AMeridianFerry> Ferry;
		TWeakObjectPtr<UObject> Base;
		int32 Step = 0;
		double Start = 0;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianFerryTest, "Anify.Meridian.Ferry",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianFerryTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	TActorIterator<AMeridianFerry> Ferry(World);
	if (!TestNotNull(TEXT("Controller"), PC) || !TestTrue(TEXT("Ferry in district"), !!Ferry)) return false;
	TInlineComponentArray<UStaticMeshComponent*> Pieces(*Ferry);
	TestEqual(TEXT("Hull and eight leaves"), Pieces.Num(), 9);
	for (auto* Mesh : Pieces)
	{
		TestTrue(*Mesh->GetName(), Mesh->GetStaticMesh() != nullptr);
	}
	ADD_LATENT_AUTOMATION_COMMAND(FSwiftCrossing(*this, PC, *Ferry));
	return true;
}
#endif

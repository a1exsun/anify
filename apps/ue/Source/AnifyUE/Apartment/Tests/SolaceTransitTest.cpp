// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "SolaceTransit.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	class FSolaceRide : public IAutomationLatentCommand
	{
	public:
		FSolaceRide(FAutomationTestBase& InTest, AAnifyApartmentPlayerController* Player, ASolaceTransit* Lift)
			: Test(InTest), PC(Player), Transit(Lift) {}

		bool Update() override
		{
			if (!PC.IsValid() || !Transit.IsValid())
			{
				Test.AddError(TEXT("Lost transit world"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			const FVector P = Visitor->GetActorLocation();
			auto Next = [&]()
			{
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				UE_LOG(LogTemp, Display, TEXT("Express step %d  t=%.2f  %s"), Stage, Now, *P.ToString());
				++Stage;
				Start = Now;
			};
			if (Stage && Now - Start > 16)
			{
				Test.AddError(FString::Printf(TEXT("Express stalled at step %d, %s"), Stage, *P.ToString()));
				PC->ResetPlayerPosition();
				return true;
			}
			auto Walk = [&](double X)
			{
				const double Gap = X - P.X;
				if (FMath::Abs(Gap) < 6.) Next();
				else Visitor->AddMovementInput(FVector::ForwardVector, FMath::Clamp(Gap / 20., -1., 1.));
			};
			auto Use = [&]()
			{
				if (!PC->GetInteractionPrompt().IsEmpty() && Transit->Use(*Visitor)) Next();
			};
			switch (Stage)
			{
			case 0:
				Visitor->SetActorLocation({1290, -23, 92}, false, nullptr, ETeleportType::TeleportPhysics);
				PC->SetControlRotation(FRotator::ZeroRotator);
				Next();
				break;
			case 1: Walk(1840); break;
			case 2: Use(); break;
			case 3: Walk(2060); break;
			case 4: Use(); break;
			case 5: Walk(1910); break; // back through the closing leaves
			case 6: Walk(2080); break;
			case 7: Use(); break;
			case 8:
			case 17:
			{
				const bool bDown = Stage == 8;
				if (auto* Base = Cast<UPrimitiveComponent>(Visitor->GetMovementBaseObject());
					Base && Base->GetOwner() == Transit.Get())
				{
					const double Offset = P.Z - Base->GetComponentLocation().Z;
					if (FParse::Param(FCommandLine::Get(), TEXT("SuiteMotion")))
						UE_LOG(LogTemp, Display, TEXT("Express deck %.4f z=%.3f offset=%.4f"), Now, P.Z, Offset);
					if (FMath::Abs(Offset - 98.) > 1.)
					{
						Test.AddError(FString::Printf(TEXT("Unstable floor: %.4f cm"), Offset));
						PC->ResetPlayerPosition();
						return true;
					}
				}
				const double Goal = bDown ? -3564. : 0.;
				if (FMath::Abs(P.Z - (Goal + 92)) < 3 && !PC->GetInteractionPrompt().IsEmpty())
				{
					auto* Suite = Visitor->GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
					Test.TestEqual(TEXT("Resident visible only upstairs"), Suite->GetResident()->IsHidden(), bDown);
					int32 StreetActorCount = 0;
					int32 FurnishedRooms = 0;
					for (TActorIterator<AActor> It(Visitor->GetWorld()); It; ++It)
					{
						if (It->ActorHasTag(TEXT("SolaceContents")))
						{
							++FurnishedRooms;
							Test.TestTrue(TEXT("Furniture hidden behind shut door"), It->IsHidden());
						}
						if (It->ActorHasTag(TEXT("SolaceStreet")))
						{
							++StreetActorCount;
							Test.TestEqual(TEXT("Street visibility"), It->IsHidden(), !bDown);
						}
						if (It->ActorHasTag(TEXT("SolaceHome")))
							Test.TestEqual(TEXT("Apartment visibility"), It->IsHidden(), bDown);
					}
					Test.TestTrue(TEXT("Furnished rooms installed"), FurnishedRooms > 0);
					Test.TestTrue(TEXT("Street installed"), StreetActorCount > 0);
					Test.TestTrue(TEXT("Passenger still grounded"), Visitor->GetCharacterMovement()->IsMovingOnGround());
					Next();
					break;
				}
				if (Now - Start > .25 && !Visitor->GetCharacterMovement()->IsMovingOnGround())
				{
					Test.AddError(FString::Printf(TEXT("Passenger lost base %s"), *P.ToString()));
					PC->ResetPlayerPosition();
					return true;
				}
				break;
			}
			case 9:
				Walk(2350.);
				if (Stage == 10)
				{
					Test.TestTrue(TEXT("A level sill in the lobby"), FMath::Abs(P.Z + 3472.) < 3.);
				}
				break;
			case 10:
				Walk(4615);
				if (Stage == 11) Test.TestTrue(TEXT("On the zebra"), FMath::Abs(P.Z + 3485.) < 3.);
				break;
			case 11:
				Walk(6080);
				if (Stage == 12)
				{
					Test.TestTrue(TEXT("Reached park"), FMath::Abs(P.Z + 3473.) < 3.);
					PC->SetControlRotation(FRotator(0, 180, 0));
				}
				break;
			case 12: Walk(3980); break;
			case 13: Walk(2315); break;
			case 14: Use(); break;
			case 15: Walk(2080); break;
			case 16: Use(); break;
			case 18: Walk(1290); break;
			default:
				for (TActorIterator<AActor> It(Visitor->GetWorld()); It; ++It)
				{
					if (It->ActorHasTag(TEXT("SolaceContents")))
						Test.TestFalse(TEXT("Furniture restored upon re-entry"), It->IsHidden());
				}
				Test.TestTrue(TEXT("Back in apartment"), FMath::Abs(P.Z - 92.) < 3.);
				PC->ResetPlayerPosition();
				return true;
			}
			return false;
		}

	private:
		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		TWeakObjectPtr<ASolaceTransit> Transit;
		int32 Stage = 0;
		double Start = 0;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSolaceTransitTest, "Anify.Meridian.ReturnTrip",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSolaceTransitTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	TActorIterator<ASolaceTransit> It(World);
	if (!TestNotNull(TEXT("Visitor"), PC) || !TestTrue(TEXT("Express installed"), !!It)) return false;
	ADD_LATENT_AUTOMATION_COMMAND(FSolaceRide(*this, PC, *It));
	return true;
}
#endif

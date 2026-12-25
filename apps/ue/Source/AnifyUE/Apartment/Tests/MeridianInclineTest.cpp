// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "MeridianIncline.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	class FLanternHillTrip : public IAutomationLatentCommand
	{
	public:
		FLanternHillTrip(FAutomationTestBase& T, AAnifyApartmentPlayerController* Player, AMeridianIncline* Ride)
			: Test(T), PC(Player), Car(Ride) {}

		bool Update() override
		{
			if (!PC.IsValid() || !PC->GetPawn() || !Car.IsValid())
			{
				Test.AddError(TEXT("Lost incline passenger"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const FVector P = Visitor->GetActorLocation();
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			auto Next = [&]()
			{
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				UE_LOG(LogTemp, Display, TEXT("Incline step %d t=%.2f %s"), Step, Now, *P.ToString());
				++Step;
				Start = Now;
			};
			auto Walk = [&](double X, double Y)
			{
				const FVector D(X-P.X, Y-P.Y, 0);
				if (D.Size() < 4.) Next();
				else Visitor->AddMovementInput(D.GetSafeNormal(), FMath::Min(1., D.Size()/23.));
			};
			auto Fail = [&](const TCHAR* Reason)
			{
				Test.AddError(FString::Printf(TEXT("%s at step %d, %s"), Reason, Step, *P.ToString()));
				Visitor->StopSprint();
				PC->ResetPlayerPosition();
				return true;
			};
			if (Step > 0 && Now - Start > 19.) return Fail(TEXT("Incline timed out"));
			switch (Step)
			{
			case 0:
				Visitor->SetActorLocation({2619,-3432,-3471}, false, nullptr, ETeleportType::TeleportPhysics);
				Visitor->StartSprint();
				PC->SetControlRotation({0,-90,0});
				Next();
				break;
			case 1: Walk(2619,-4162); break;
			case 2:
				Test.TestTrue(TEXT("Platform"), FMath::Abs(P.Z + 3359.6) < 3.);
				PC->SetControlRotation(FRotator::ZeroRotator);
				Walk(2879,-4162);
				break;
			case 3:
			case 7:
			case 11:
				if (!PC->GetInteractionPrompt().IsEmpty() && Car->Use(*Visitor))
				{
					Test.TestFalse(TEXT("Duplicate dispatch"), Car->Use(*Visitor));
					Base = Visitor->GetMovementBaseObject();
					Next();
				}
				break;
			case 4: Walk(2681,-4162); break;
			case 5:
				if (Now-Start>1.3)
				{
					Test.TestFalse(TEXT("Reopened after passenger backed out"), Car->Use(*Visitor));
					Next();
				}
				break;
			case 6: Walk(2979,-4162); break;
			case 8:
			case 12:
				if (Visitor->GetMovementBaseObject()!=Base) return Fail(TEXT("Lost cabin"));
				if (FMath::Abs(P.Z+3359.6+(P.Y+4162)*728.8/3280.)>3.) return Fail(TEXT("Off slope"));
				if (!Car->Prompt(*Visitor).IsEmpty())
				{
					Test.TestTrue(TEXT("Correct stop"),FMath::Abs(P.Y+(Step==8?7442:4162))<6.);
					Next();
				}
				break;
			case 9: Walk(2210,-7442); break;
			case 10: Walk(2979,-7442); break;
			case 13: Walk(2619,-4162); break;
			case 14: Walk(2619,-3432); break;
			case 15:
				Test.TestTrue(TEXT("Returned to Lyre Lane"), FMath::Abs(P.Z + 3472.) < 3.);
				Visitor->SetActorLocation({2642,-7442,-2630},false,nullptr,ETeleportType::TeleportPhysics);
				Next();
				break;
			case 16:
				if (Car->Use(*Visitor)) Next();
				break;
			case 17: Walk(2979,-7442); break;
			default:
				if (Car->Prompt(*Visitor).IsEmpty()) return false;
				Visitor->StopSprint();
				PC->ResetPlayerPosition();
				return true;
			}
			return false;
		}

	private:
		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		TWeakObjectPtr<AMeridianIncline> Car;
		TWeakObjectPtr<UObject> Base;
		int32 Step = 0;
		double Start = 0;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianInclineTest, "Anify.Meridian.Incline",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianInclineTest::RunTest(const FString& Parameters)
{
	UWorld* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	TActorIterator<AMeridianIncline> Ride(World);
	if (!TestNotNull(TEXT("Controller"), PC) || !TestTrue(TEXT("Incline in district"), !!Ride)) return false;
	TInlineComponentArray<UStaticMeshComponent*> Parts(*Ride);
	TestEqual(TEXT("Car and six doors"), Parts.Num(), 7);
	for (auto* Part : Parts) TestTrue(*Part->GetName(), Part->GetStaticMesh() != nullptr);
	ADD_LATENT_AUTOMATION_COMMAND(FLanternHillTrip(*this, PC, *Ride));
	return true;
}
#endif

// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"

namespace
{
	// Check each waypoint in both directions. Only the start is positioned directly.
	class FMeridianWalk : public IAutomationLatentCommand
	{
	public:
		FMeridianWalk(FAutomationTestBase& InTest, AAnifyApartmentPlayerController* InPC, TArray<FVector> InRoute)
			: Test(InTest), PC(InPC), Route(MoveTemp(InRoute)) {}

		bool Update() override
		{
			if (!PC.IsValid() || !PC->GetPawn())
			{
				Test.AddError(TEXT("Lost walker"));
				return true;
			}
			auto* Visitor = CastChecked<AAnifySuiteVisitor>(PC->GetPawn());
			const double Now = Visitor->GetWorld()->GetTimeSeconds();
			if (Step == 0)
			{
				Visitor->SetActorLocation(Route[0] + FVector(0,0,92), false, nullptr, ETeleportType::TeleportPhysics);
				Visitor->GetCharacterMovement()->StopMovementImmediately();
				Visitor->StartSprint();
				Step = 1;
				Start = Now;
				return false;
			}
			const FVector P = Visitor->GetActorLocation();
			const int32 Last = Route.Num() - 1;
			const FVector& Stop = Route[Step > Last ? Last * 2 - Step : Step];
			const FVector2D Delta = FVector2D(Stop - P);
			if (Now - Start > 12)
			{
				Test.AddError(FString::Printf(TEXT("Walk stalled on leg %d at %s"), Step, *P.ToString()));
				Finish(Visitor);
				return true;
			}
			// On stairs, stopping 7 cm short can already consume the full 3 cm height tolerance.
			if (Delta.Size() > 3)
			{
				PC->SetControlRotation(FVector(Delta, 0).Rotation());
				Visitor->AddMovementInput(FVector(Delta.GetSafeNormal(),0), FMath::Min(1., Delta.Size()/48.));
				return false;
			}
			const double Floor = Stop.Z;
			if (FMath::Abs(P.Z - Floor - 92.) > 3)
			{
				Test.AddError(FString::Printf(TEXT("Walk height, leg %d expected %.1f at %s"), Step, Floor, *P.ToString()));
				Finish(Visitor);
				return true;
			}
			UE_LOG(LogTemp, Display, TEXT("Walk leg %d %s"), Step, *P.ToString());
			Visitor->GetCharacterMovement()->StopMovementImmediately();
			Start = Now;
			if (++Step <= Last * 2) return false;
			Finish(Visitor);
			return true;
		}

	private:
		void Finish(AAnifySuiteVisitor* Visitor)
		{
			Visitor->StopSprint();
			PC->ResetPlayerPosition();
		}

		FAutomationTestBase& Test;
		TWeakObjectPtr<AAnifyApartmentPlayerController> PC;
		const TArray<FVector> Route;
		int32 Step = 0;
		double Start = 0;
	};
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSolaceStairTest, "Anify.Meridian.Stairs",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSolaceStairTest::RunTest(const FString& Parameters)
{
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Controller"), PC)) return false;
	const FVector2D Corners[] = {{1633, -104}, {1633, -518}, {1809, -518}, {1809, -104}};
	TArray<FVector> Route;
	for (int32 i = 0; i <= 44; ++i)
	{
		Route.Emplace(Corners[i % 4], -162. * ((i + 1) / 2));
	}
	ADD_LATENT_AUTOMATION_COMMAND(FMeridianWalk(*this, PC, MoveTemp(Route)));
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianLightTest, "Anify.Meridian.Beacon",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianLightTest::RunTest(const FString& Parameters)
{
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Controller"), PC)) return false;
	TArray<FVector> Route = {{6778,11777,-3562.8}};
	for (int32 i = 0; i < 16; ++i)
	{
		const double Step = 1.5 + 4 * i;
		const double Angle = Step * UE_DOUBLE_PI / 32.;
		Route.Emplace(7150. - 372. * FMath::Cos(Angle),11900. + 372. * FMath::Sin(Angle),-3562.8 + 17. * Step + 3.);
	}
	for (int32 i = 0; i < 9; ++i)
	{
		const double Angle = (2. + 5 * i) * UE_DOUBLE_PI / 32.;
		Route.Emplace(7150. - 372. * FMath::Cos(Angle),11900. + 372. * FMath::Sin(Angle),-2474.8);
	}
	ADD_LATENT_AUTOMATION_COMMAND(FMeridianWalk(*this, PC, MoveTemp(Route)));
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FMeridianStationTest, "Anify.Meridian.ClockStation",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FMeridianStationTest::RunTest(const FString& Parameters)
{
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Controller"), PC)) return false;
	// East side of Sail Park, through the viaduct, along the booking hall, up to the train gallery.
	TArray<FVector> Route = {
		{8160,-23,-3565.6}, {9580,-23,-3565.6}, {10980,-23,-3565.6}, {13090,-23,-3565.6},
		{13090,1195,-3565.6}, {12432,1195,-3351}, {11921,1195,-3138}, {11409,1195,-2925},
		{10830,1195,-2712}, {10319,1195,-2712}
	};
	ADD_LATENT_AUTOMATION_COMMAND(FMeridianWalk(*this, PC, MoveTemp(Route)));
	return true;
}
IMPLEMENT_COMPLEX_AUTOMATION_TEST(FSolaceDistrictTest, "Anify.Meridian.Street",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

namespace
{
	using FPath = TArray<FVector>;

	// Surveyed ground heights in cm, including the street gutter, arched deck and shop floors.
	const TMap<FString, FPath>& DistrictRoutes()
	{
		static const TMap<FString, FPath> Routes = {
			{TEXT("PostOffice"), {
				{14116,-1142,-3564}, {14614,-1142,-3563.3}, {14614,-848,-3563.3},
				{14614,-1290,-3563.3}, {14753,-1290,-3563.3}, {14614,-1290,-3563.3},
				{14614,-1737,-3563.3}, {14614,-1438,-3563.3}, {14116,-1438,-3564}
			}},
			{TEXT("BirchHotel"), {
				{14193,1392,-3564}, {14606,1392,-3563.3}, {14606,1684,-3563.3},
				{14606,1392,-3563.3}, {14561,1392,-3563.3}, {14561,1095,-3563.3},
				{14606,1095,-3563.3}, {14606,784,-3563.3}, {14606,1095,-3563.3},
				{14193,1095,-3564}
			}},
			{TEXT("Kestrel"), {
				{-14521,0,-3563.4}, {-14521,-935,-3563.4}, {-14521,-1773,-3563.4},
				{-15587,-1773,-3563.4}, {-16553,-1773,-3563.4}, {-16553,-701,-3563.4},
				{-17020,-659,-3563.4}, {-17020,0,-3563.4}, {-17512,0,-3563.4},
				{-18724,0,-3143.4}, {-19904,0,-2723.4}, {-21213,0,-2303.4},
				{-21213,-1811,-2303.4}, {-21213,-3516,-2303.4}, {-21213,-5145,-2303.4}
			}},
			{TEXT("Harp"), {
				{-17020,0,-3563.4}, {-17020,440,-3563.4}, {-18203,440,-3563.4},
				{-20276,440,-3563.4}, {-22078,440,-3563.4}, {-23831,440,-3563.4},
				{-24428,440,-3563.4}
			}},
			{TEXT("Club"), {
				{-7265,-5551,-3682.9}, {-8050,-5551,-3682.9}, {-8811,-5551,-3682.9},
				{-8050,-5551,-3682.9}, {-7265,-5551,-3682.9}, {-7265,-4902,-3682.9},
				{-7499,-4902,-3682.9}, // A 28 cm capsule rides 28 * (sqrt(1 + (4.2 / 9.6)^2) - 1) cm above the ramp.
				{-8050,-4902,-3470.34}, {-8625,-4902,-3262.9},
				{-8625,-5551,-3262.9}, {-8050,-5551,-3262.9}, {-7491,-5551,-3262.9}
			}},
			{TEXT("Marina"), {
				{-1563,-4112,-3563.4}, {-1563,-5551,-3563.4}, {-2612,-5551,-3562.3},
				{-3075,-5551,-3622.6}, {-3594,-5551,-3682.9}, {-3594,-4150,-3682.9},
				{-3594,-5551,-3682.9}, {-4736,-5551,-3682.9}, {-4736,-6984,-3682.9},
				{-4736,-5551,-3682.9}, {-5878,-5551,-3682.9}, {-5878,-4128,-3682.9},
				{-5878,-5551,-3682.9}, {-7265,-5551,-3682.9}
			}},
			{TEXT("OldTown"), {
				{618,-3342,-3564}, {618,-3904,-3554.7}, {618,-4103,-3554.7}, {618,-4160,-3554.7},
				{618,-4103,-3554.7}, {1350,-4103,-3562.8}, {2074,-4103,-3554.7}, {2074,-4179,-3554.7},
				{2074,-3904,-3554.7}, {2074,-3342,-3564}
			}},
			{TEXT("Belfry"), {
				{1350,-7382,-2722.8}, {836,-7382,-2716.4}, {836,-7082,-2716.4}, {86,-7082,-2716.4},
				{86,-7765,-2506.4}, {307,-7765,-2506.4}, {307,-7082,-2296.4}, {526,-7082,-2296.4},
				{526,-7382,-2296.4}
			}},
			{TEXT("LanternHill"), {
				{1350,-2084,-3564}, {1350,-2723,-3577.2}, {1350,-3338,-3564}, {1350,-4502,-3562.8},
				{1350,-4867,-3419.98}, {1350,-5250,-3282.8}, {1350,-6037,-3002.8}, {1350,-6932,-2722.8},
				{1350,-7442,-2722.8}, {2630,-7442,-2722.8}
			}},
			{TEXT("WhaleHall"), {
				{1350,2047,-3564}, {1350,2677,-3577.2}, {1350,3338,-3564}, {1350,4430,-3563.1},
				{2206,4430,-3563.1}, {2206,5116,-3329.99}, {2206,5848,-3102}, {2206,6985,-3102},
				{494,6985,-3102}, {494,5848,-3102}, {494,5116,-3329.99}, {494,4430,-3563.1},
				{1350,4430,-3563.1}, {1350,6042,-3563.1}, {1350,7651,-3563.7}
			}},
			{TEXT("LyreLane"), {
				{3415,-2071,-3564}, {1818,-2071,-3564}, {1788,-1364,-3561}, {1818,-1805,-3563},
				{918,-1805,-3563}, {918,-1197,-3561}, {918,-1805,-3563}, {17,-1805,-3563},
				{17,-1288,-3561}, {17,-1805,-3563}, {-654,-1805,-3563}, {-1485,-1805,-3563},
				{-1485,0,-3563}, {-3021,0,-3633.6}
			}},
			{TEXT("MillRoad"), {
				{-11810,0,-3633.6}, {-13350,0,-3563}, {-14521,0,-3563}, {-14521,993,-3563},
				{-14521,0,-3563}, {-15739,0,-3560.5}, {-15739,-207,-3560.5}, {-16281,-207,-3560.5},
				{-16281,220,-3560.5}, {-15739,220,-3560.5}, {-15739,0,-3560.5}
			}},
			// At mid-flight include the capsule tangent offset, r * (sec(slope) - 1) = 2.65 cm.
			{TEXT("Breakers"), {
				{13698,5415,-3565.6}, {14427,5415,-3561.7}, {14427,4375,-3561.7}, {14427,4735,-3561.7},
				{14842,4735,-3561.7}, {14842,5415,-3305.2}, {14842,6104,-3054}, {14427,6104,-3054},
				{14094,6104,-3054}, {14094,5415,-3054}
			}},
			{TEXT("Boardwalk"), {
				{14427,3490,-3565.6}, {14427,4375,-3561.7}, {14427,5415,-3561.7}, {14427,6455,-3561.7},
				{14427,7232,-3565.6}, {14427,8134,-3565.6}, {12118,8134,-3565.6}
			}},
			{TEXT("SunPier"), {
				{7150,1550,-3565.6}, {7150,2020,-3564}, {7150,2677,-3577.2}, {7150,3309,-3564},
				{7150,5380,-3563.8}, {7150,7184,-3562.8}, {7150,8952,-3562.8}, {7150,11062,-3562.8},
				{6778,11062,-3562.8}, {6778,11777,-3562.8}
			}},
			{TEXT("Rescue"), {
				{6270,6885,-3678.18}, {6070,6885,-3678.18}, {6070,6605,-3651.58}, {6070,6250,-3458.2},
				{6070,6012,-3458.2}, {6011,6012,-3458.2}
			}},
			{TEXT("Beach"), {
				{6270,5380,-3565.6}, {6270,5920,-3586.5}, {6270,7200,-3708.1}, {6270,7830,-3767.95},
				{6724,7830,-3767.95}, {6724,7200,-3708.1}
			}},
			{TEXT("Market"), {
				{7150,-1550,-3565.6}, {7150,-2073,-3564}, {7150,-2723,-3577.2}, {7150,-3387,-3564},
				{7150,-4061,-3564}, {7150,-5355,-3564}, {7150,-6390,-3564}, {7150,-6658,-3486},
				{7150,-6884,-3460}, {7150,-7110,-3486}, {7150,-7350,-3564}, {7150,-7705,-3564},
				{6310,-7705,-3564}, {6110,-7705,-3565.6}
			}},
			// Enter through the side doors on Lyre Lane and come back by the market path.
			{TEXT("WestLane"), {
				{5853,-3332,-3564}, {5853,-3975,-3564}, {5853,-4246,-3564}, {5853,-3975,-3564},
				{6253,-3975,-3564}, {6253,-4955,-3564}, {5919,-4955,-3564}, {6253,-4955,-3564},
				{6253,-5926,-3564}, {5793,-5926,-3564}, {5793,-5618,-3564}
			}},
			{TEXT("EastLane"), {
				{8538,-3319,-3564}, {8538,-3975,-3564}, {8050,-3975,-3564}, {8050,-4955,-3564},
				{8240,-4955,-3564}, {8240,-4851,-3564}, {8654,-4851,-3564}, {8654,-5058,-3564},
				{8240,-5058,-3564}, {8240,-4955,-3564}, {8050,-4955,-3564}, {8050,-5926,-3564},
				{8752,-5926,-3564}, {8752,-6256,-3564}, {8409,-6256,-3564}
			}},
			{TEXT("GlassGarden"), {
				{12050,-2084,-3564}, {12050,-2723,-3577.2}, {12050,-3320,-3564}, {12050,-5081,-3564},
				{11640,-5081,-3564}, {11640,-6066,-3187}, {11640,-6264,-3144}, {12736,-6264,-3144},
				{12736,-4895,-3144}, {11368,-4895,-3144}, {11368,-6264,-3144}
			}},
			{TEXT("BotanicalCrossing"), {
				{9160,-5573,-3564}, {11376,-5573,-3564}, {11376,-5954,-3564}, {11753,-5954,-3564},
				{11753,-5817,-3564}, {12050,-5817,-3564}, {12050,-5573,-3559}, {13500,-5573,-3564}
			}},
			{TEXT("Library"), {
				{14305,-3260,-3564}, {14305,-4210,-3562.7}, {14305,-4679,-3562.7}, {14305,-6460,-3562.7},
				{14305,-5573,-3562.7}, {14544,-5573,-3562.7}, {13434,-5573,-3564}, {13076,-5573,-3564}
			}},
			{TEXT("Cinema"), {
				{13090,-23,-3565.6}, {13970,-23,-3565.6}, {14713,-23,-3563.3}, {14713,-510,-3563.3},
				{15065,-510,-3563.3}, {15065,-23,-3563.3}, {15755,-23,-3563.3}
			}}
		};
		return Routes;
	}
}

void FSolaceDistrictTest::GetTests(TArray<FString>& OutNames, TArray<FString>& OutCommands) const
{
	for (const auto& Route : DistrictRoutes())
	{
		OutNames.Add(Route.Key);
		OutCommands.Add(Route.Key);
	}
}

bool FSolaceDistrictTest::RunTest(const FString& Parameters)
{
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Controller"), PC)) return false;
	ADD_LATENT_AUTOMATION_COMMAND(FMeridianWalk(*this, PC, DistrictRoutes().FindChecked(Parameters)));
	return true;
}
#endif

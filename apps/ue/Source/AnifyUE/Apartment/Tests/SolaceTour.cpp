// Copyright Anify. All Rights Reserved.
#if !UE_BUILD_SHIPPING
#include "AnifySuite.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/PlayerController.h"
#include "Misc/FileHelper.h"
#include "UnrealClient.h"

// Fixed path for visual comparisons. It changes the development camera only.
void AAnifySuiteVisitor::InspectGlass(FMinimalViewInfo& View)
{
	struct FStation { const TCHAR* Name; FVector Eye; FVector Target; double Reach; };
	static const FStation Stations[] = {
		{TEXT("Window"), {-115, 72, 153}, {-360, 0, 146}, 94},
		{TEXT("Oven"), {175, 20, 148}, {296, 35, 146}, 60},
		{TEXT("Mirror"), {1208, 1092, 160}, {1032, 1090, 168}, 75}
	};
	const int32 Index = GlassFrame / 360;
	if (Index >= UE_ARRAY_COUNT(Stations))
	{
		FPlatformMisc::RequestExit(false);
		return;
	}
	const auto& Station = Stations[Index];
	const int32 Phase = GlassFrame++ % 360;
	const double T = FMath::Clamp((Phase - 60.) / 120., 0., 2.);
	const double Pan = Phase < 240 ? 0. : 12. * FMath::Sin((Phase - 240.) * UE_TWO_PI / 120.);
	View.Location = Station.Eye + FVector(0, (T - 1.) * Station.Reach, 0);
	View.Rotation = (Station.Target - View.Location).Rotation();
	View.Rotation.Yaw += Pan;
	View.FOV = 70;
	if (Phase % 30 == 0)
		UE_LOG(LogTemp, Display, TEXT("Solace glass %s %d eye=%s yaw=%.3f"), Station.Name, Phase,
			*View.Location.ToString(), View.Rotation.Yaw);
}

void AAnifySuiteMode::Survey()
{
	auto* Player = GetWorld()->GetFirstPlayerController()->GetCharacter();
	const auto Capsule = Player->GetCapsuleComponent()->GetCollisionShape();
	FCollisionQueryParams Query(NAME_None, false, Player);
	Query.AddIgnoredActor(Resident); // The floor area measures fixed obstacles only.
	for (int32 Step : {4, 2, 1})
	{
		TArray<uint8> Mask;
		Mask.Reserve((1860 / Step) * (1724 / Step));
		for (int32 Y = -250; Y < 1474; Y += Step)
		{
			for (int32 X = -360; X < 1500; X += Step)
			{
				const FVector Centre(X + .5 * Step, Y + .5 * Step, 92);
				Mask.Add(GetWorld()->OverlapBlockingTestByChannel(Centre, FQuat::Identity, ECC_Pawn, Capsule, Query));
			}
		}
		const FString Path = FPaths::ProjectSavedDir() / FString::Printf(TEXT("walk%d.bin"), Step);
		UE_LOG(LogTemp, Display, TEXT("Solace survey %s cells=%d saved=%d"), *Path, Mask.Num(),
			FFileHelper::SaveArrayToFile(Mask, *Path));
	}
}

void AAnifySuiteMode::Tour(float DeltaSeconds)
{
	struct FStop { const TCHAR* Name; FVector2D XY; FVector Focus; };
	static const FStop Stops[] = {
		{TEXT("Dining"), {278, 385}, {-42, 565, 106}},
		{TEXT("Study"), {210, 880}, {-38, 1180, 115}},
		{TEXT("Music"), {455, 248}, {646, -149, 102}},
		{TEXT("Entry"), {1294, 284}, {1396, -94, 123}},
		{TEXT("Laundry"), {1091, 110}, {1100, -213, 112}},
		{TEXT("Gallery"), {424, 495}, {1290, 500, 138}},
		{TEXT("Bedroom"), {581, 684}, {712, 1326, 96}},
		{TEXT("Dressing"), {944, 772}, {1331, 770, 128}},
		{TEXT("Bath"), {1280, 970}, {1150, 1330, 94}},
		{TEXT("Shower"), {1130, 1180}, {1490, 1260, 124}},
		{TEXT("Return"), {140, 165}, {-109, -43, 110}}
	};
	const int32 Index = Frame / 100;
	const auto& Stop = Stops[Index];
	auto* PC = GetWorld()->GetFirstPlayerController();
	auto* Player = PC->GetCharacter();
	if (Frame % 100 == 0)
	{
		const FVector Location(Stop.XY, 92);
		const bool bClear = !GetWorld()->OverlapBlockingTestByChannel(Location, FQuat::Identity,
			ECC_Pawn, Player->GetCapsuleComponent()->GetCollisionShape(), FCollisionQueryParams(NAME_None, false, Player));
		UE_LOG(LogTemp, Display, TEXT("Solace tour %s clear=%d"), Stop.Name, bClear);
		Player->SetActorLocation(Location, false, nullptr, ETeleportType::TeleportPhysics);
		PC->SetControlRotation((Stop.Focus - Location - FVector(0,0,68)).Rotation());
		Seconds = 0;
	}
	if (Frame % 100 >= 30) Seconds += DeltaSeconds;
	if (Frame % 100 == 94)
	{
		UE_LOG(LogTemp, Display, TEXT("Solace shot %s fps=%.1f at %s"), Stop.Name, 65 / Seconds,
			*Player->GetActorLocation().ToString());
		FScreenshotRequest::RequestScreenshot(FString::Printf(TEXT("Home_%s.png"), Stop.Name), false, false);
	}
	if (++Frame == UE_ARRAY_COUNT(Stops)*100)
	{
		bTour = false;
		FPlatformMisc::RequestExit(false);
	}
}
#endif

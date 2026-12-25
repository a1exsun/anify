// Copyright Anify. All Rights Reserved.
#include "SolaceWheel.h"

#include "MeridianRig.h"
#include "GameFramework/Character.h"
#include "GameFramework/PlayerController.h"

namespace SolaceHalo
{
	constexpr int32 Count = 12;
	constexpr double Spacing = 360. / Count;
	constexpr double Radius = 1340;
	constexpr double Drop = 283;
	constexpr double HalfDeck = 6;
	constexpr double Dock = -Radius - Drop;
	constexpr double Speed = 10; // degrees per second
	constexpr double BrakeTime = 1.;
	constexpr double RampTime = 2.8;
	constexpr double CruiseTime = 360. / Speed - RampTime;
	constexpr double LapTime = CruiseTime + 2 * RampTime;
	constexpr double Centre = -32.5;
	constexpr double SlideDistance = 120;
	constexpr float DoorTime = .86f;

	FVector FloorAt(double Degrees)
	{
		const double A = FMath::DegreesToRadians(Degrees);
		return {Radius * FMath::Sin(A), 0, -Radius * FMath::Cos(A) - Drop};
	}

	// Integrate a trapezoidal angular velocity profile so the same lap
	// lands exactly at the platform at any browser refresh rate.
	double Lap(double Time)
	{
		if (Time < RampTime) return .5 * Speed * Time * Time / RampTime;
		if (Time < RampTime + CruiseTime) return Speed * (Time - .5 * RampTime);
		const double Left = FMath::Max(0., LapTime - Time);
		return 360. - .5 * Speed * Left * Left / RampTime;
	}

	bool Inside(const FVector& P)
	{
		return FMath::Abs(P.X) < 132 && P.Y > -82 && P.Y < 114 && P.Z > Dock && P.Z < Dock + 193;
	}
}

ASolaceWheel::ASolaceWheel()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PrePhysics;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Halo")));

	const FMeridianRig Rig{*this};
	Rim = Rig.Part(TEXT("HaloRim"), GetRootComponent(), FVector::ZeroVector);
	const TCHAR* Paint[] = {TEXT("HaloBerry"), TEXT("HaloLagoon"), TEXT("HaloGold")};
	for (int32 Index = 0; Index < SolaceHalo::Count; Index++)
	{
		auto* Gondola = Rig.Part(*FString::Printf(TEXT("%s_%d"), Paint[Index % 3], Index),
			GetRootComponent(), SolaceHalo::FloorAt(Index * SolaceHalo::Spacing));
		Cars.Add(Gondola);
		Leaves.Add(Rig.Part(*FString::Printf(TEXT("HaloLeaf_%d"), Index), Gondola, {SolaceHalo::Centre, -120, 0}));
	}

	Gate = Rig.Part(TEXT("HaloGate"), GetRootComponent(), {SolaceHalo::Centre, -134, SolaceHalo::Dock});
	// Avoid placing any moving collision shapes in the standing queue.
	Barrier = Rig.Solid(TEXT("Threshold"), GetRootComponent(), {SolaceHalo::Centre, -134, SolaceHalo::Dock+115}, {118, 9, 244});
	Deck = Rig.Solid(TEXT("Deck"), GetRootComponent(), {0, 0, SolaceHalo::Dock-SolaceHalo::HalfDeck}, {294, 250, 2*SolaceHalo::HalfDeck});
	Rig.Solid(TEXT("Ceiling"), Deck, {0, 0, 227}, {302, 249, 12});
	Rig.Solid(TEXT("Port"), Deck, {-144, 0, 117}, {12, 246, 227});
	Rig.Solid(TEXT("Starboard"), Deck, {144, 0, 117}, {12, 246, 227});
	Rig.Solid(TEXT("Rear"), Deck, {0, 117, 117}, {288, 12, 227});
	Rig.Solid(TEXT("Bench"), Deck, {0, 95, 29}, {275, 47, 47});
	Rig.Solid(TEXT("DoorLeft"), Deck, {-118, -113, 117}, {53, 10, 227});
	Rig.Solid(TEXT("DoorRight"), Deck, {85, -113, 117}, {117, 10, 227});
	Leaf = Rig.Solid(TEXT("Door"), Deck, {SolaceHalo::Centre, -120, 117}, {118, 9, 227});
}

bool ASolaceWheel::CanRide(const ACharacter& Visitor) const
{
	return Phase == EPhase::Docked && SolaceHalo::Inside(Visitor.GetActorLocation() - GetActorLocation())
		&& Visitor.GetMovementBaseObject() == Deck.Get();
}

bool ASolaceWheel::Use(const ACharacter& Visitor)
{
	if (!CanRide(Visitor)) return false;
	bBoarded = true;
	Phase = EPhase::Closing;
	return true;
}

void ASolaceWheel::Turn(double Degrees)
{
	Angle = Degrees;
	Rim->SetRelativeRotation(FRotator(Angle, 0, 0));
	for (int32 Index = 0; Index < SolaceHalo::Count; Index++)
	{
		Cars[Index]->SetRelativeLocation(SolaceHalo::FloorAt(Angle + Index * SolaceHalo::Spacing));
	}
	if (bBoarded)
	{
		Deck->SetRelativeLocation(Cars[Berth]->GetRelativeLocation() - FVector(0, 0, SolaceHalo::HalfDeck));
	}
}

void ASolaceWheel::Slide(float Aperture)
{
	Open = FMath::Clamp(Aperture, 0.f, 1.f);
	const double X = SolaceHalo::Centre + SolaceHalo::SlideDistance * Open * Open * (3 - 2 * Open);
	Leaves[Berth]->SetRelativeLocation({X, -120, 0});
	Gate->SetRelativeLocation({X, -134, SolaceHalo::Dock});
	Leaf->SetRelativeLocation({X, -120, 117});
	Barrier->SetRelativeLocation({X, -134, SolaceHalo::Dock + 115});
}

void ASolaceWheel::Approach()
{
	// Start braking before the next berth, skipping one cabin when too close.
	Stop = SolaceHalo::Spacing * FMath::CeilToDouble((Angle + .5 * SolaceHalo::Speed * SolaceHalo::BrakeTime) / SolaceHalo::Spacing);
	Berth = (SolaceHalo::Count - FMath::RoundToInt(Stop / SolaceHalo::Spacing) % SolaceHalo::Count) % SolaceHalo::Count;
	Elapsed = (Stop - Angle) / SolaceHalo::Speed + .5 * SolaceHalo::BrakeTime;
	Phase = EPhase::Braking;
}

void ASolaceWheel::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (IsHidden()) return;
	const auto* PC = GetWorld()->GetFirstPlayerController();
	const auto* Visitor = PC ? Cast<ACharacter>(PC->GetPawn()) : nullptr;
	if (!Visitor) return;
	const FVector P = Visitor->GetActorLocation() - GetActorLocation();
	const bool bWaiting = FMath::Abs(P.X) < 327 && P.Y > -1490 && P.Y < 133 && P.Z < SolaceHalo::Dock + 281;
	switch (Phase)
	{
	case EPhase::Circling:
		Turn(FMath::Fmod(Angle + SolaceHalo::Speed * DeltaSeconds, 360.));
		if (bWaiting) Approach();
		break;
	case EPhase::Braking:
		Elapsed = FMath::Max(0., Elapsed - DeltaSeconds);
		Turn(Stop - SolaceHalo::Speed * (Elapsed > SolaceHalo::BrakeTime ? Elapsed - .5 * SolaceHalo::BrakeTime : .5 * Elapsed * Elapsed / SolaceHalo::BrakeTime));
		if (Elapsed == 0) Phase = EPhase::Opening;
		break;
	case EPhase::Opening:
		Slide(Open + DeltaSeconds / SolaceHalo::DoorTime);
		if (Open == 1) Phase = EPhase::Docked;
		break;
	case EPhase::Docked:
		if (!bWaiting) Phase = EPhase::Closing;
		break;
	case EPhase::Closing:
		if (bBoarded ? !SolaceHalo::Inside(P) : bWaiting)
		{
			bBoarded = false;
			Phase = EPhase::Opening;
			break;
		}
		Slide(Open - DeltaSeconds / SolaceHalo::DoorTime);
		if (Open == 0)
		{
			Elapsed = 0;
			Phase = bBoarded ? EPhase::Riding : EPhase::Circling;
		}
		break;
	case EPhase::Riding:
		Elapsed += DeltaSeconds;
		Turn(Stop + SolaceHalo::Lap(Elapsed));
		if (Elapsed >= SolaceHalo::LapTime)
		{
			bBoarded = false;
			Phase = EPhase::Opening;
		}
		break;
	}
}

// Copyright Anify. All Rights Reserved.
#include "SolaceTransit.h"
#include "SceneText.h"

#include "Components/BoxComponent.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/PlayerController.h"

namespace
{
	// S13 architectural datums in cm. The storeys are 18 risers of 18 cm.
	constexpr double Lobby = -11 * 324;
	const FVector Car(2080, -23, 0);
	const FVector Street(3475, -23, Lobby);
	const FVector Hinge(1488.4, -84.3, 0);
	constexpr float DoorTime = .78f;
	constexpr float RideTime = 8.f;

	bool AtLanding(const FVector& P, bool bHome)
	{
		const double Approach = bHome ? 1947 - P.X : P.X - 2213;
		const double Height = bHome ? P.Z : P.Z - Lobby;
		return Approach >= 0 && Approach < 185 && FMath::Abs(P.Y - Car.Y) < 130 &&
			Height > 0 && Height < 222;
	}

	bool InCar(const FVector& P, bool bHome)
	{
		const double Height = bHome ? P.Z : P.Z - Lobby;
		const double Along = (bHome ? 1 : -1) * (P.X - Car.X);
		return Along >= -86 && Along <= 101 && FMath::Abs(P.Y - Car.Y) < 121 &&
			Height > 0 && Height < 222;
	}

	float Ease(float T)
	{
		return T * T * (3.f - 2.f * T);
	}
}

ASolaceTransit::ASolaceTransit()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PrePhysics;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Transit")));

	auto Part = [this](USceneComponent* Parent, FName Name, FVector Position)
	{
		auto* Mesh = CreateDefaultSubobject<UStaticMeshComponent>(Name);
		Mesh->SetupAttachment(Parent);
		Mesh->SetRelativeLocation(Position);
		Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Mesh->SetGenerateOverlapEvents(false);
		Mesh->SetCastShadow(false);
		return Mesh;
	};
	auto Solid = [this](USceneComponent* Parent, FName Name, FVector Position, FVector Size)
	{
		auto* Box = CreateDefaultSubobject<UBoxComponent>(Name);
		Box->SetupAttachment(Parent);
		Box->SetRelativeLocation(Position);
		Box->InitBoxExtent(Size * .5);
		Box->SetCollisionProfileName(TEXT("BlockAllDynamic"));
		Box->SetGenerateOverlapEvents(false);
		Box->SetCanEverAffectNavigation(false);
		return Box;
	};
	FrontDoor = Part(GetRootComponent(), TEXT("HomeLeaf"), Hinge);
	Solid(FrontDoor, TEXT("HomePanel"), {3.5, 61.3, 119}, {7, 122, 238});

	Platform = Solid(GetRootComponent(), TEXT("Deck"), Car - FVector(0, 0, 6), {256, 244, 12});
	for (int Side : {-1, 1})
	{
		const FString Id = FString::Printf(TEXT("Street%d"), Side);
		auto* Door = Part(GetRootComponent(), *Id, Street + FVector(0, Side * 82., 0));
		StreetDoors.Add(Door);
		Solid(Door, *(Id + TEXT("Panel")), {0, 0, 152}, {8, 164, 304});
	}

	Cabin = Part(Platform, TEXT("Cabin"), {0, 0, 6});
	Solid(Cabin, TEXT("Roof"), {0, 0, 263}, {256, 244, 10});
	for (int End : {-1, 1})
	{
		Solid(Cabin, *FString::Printf(TEXT("Side%d"), End), {0, End * 121., 129}, {250, 8, 258});
		Solid(Cabin, *FString::Printf(TEXT("Over%d"), End), {End * 124., 0, 244}, {10, 240, 28});
		for (int Side : {-1, 1})
		{
			Solid(Cabin, *FString::Printf(TEXT("Post%d_%d"), End, Side),
				{End * 123., Side * 96., 115}, {11, 48, 230});
			for (bool bLanding : {false, true})
			{
				const FString Id = FString::Printf(TEXT("%s%d_%d"), bLanding ? TEXT("Lobby") : TEXT("Lift"), End, Side);
				const FVector Offset(End * (bLanding ? 133. : 125.), Side * 36., 0);
				const FVector Datum = Car + FVector(0, 0, End < 0 ? 0. : Lobby);
				auto* Leaf = Part(bLanding ? GetRootComponent() : Cabin, *Id, bLanding ? Datum + Offset : Offset);
				Leaves.Add(Leaf);
				Solid(Leaf, *(Id + TEXT("Panel")), {0, 0, 115}, {5, 72, 230});
			}
		}
	}
}

ASolaceTransit::EAction ASolaceTransit::Action(const FVector& P) const
{
	if (Phase == EPhase::Shut && (AtLanding(P, true) || AtLanding(P, false))) return EAction::Call;
	if (Phase == EPhase::Open && InCar(P, bAtHome)) return EAction::Board;
	return EAction::None;
}

FScenePrompt ASolaceTransit::Prompt(const APawn& Visitor) const
{
	const FVector P = Visitor.GetActorLocation();
	// The buttons of Tools/Solace/harbour/tower.py.
	switch (Action(P))
	{
	case EAction::Call:
		return {SceneText::Get(TEXT("呼叫电梯")), AtLanding(P, true) ? FVector(1929, 81, 117.5) : FVector(2231, -127, Lobby + 117.5)};
	case EAction::Board:
	{
		// Each corner of the cabin has both buttons. Take the corner that the visitor looks at.
		const FVector Eye = Visitor.GetPawnViewLocation(), View = Visitor.GetControlRotation().Vector();
		FVector Best = FVector::ZeroVector;
		double Most = -2;
		for (const int32 End : {-1, 1})
		{
			for (const int32 Side : {-1, 1})
			{
				const FVector Button = Cabin->GetComponentLocation() + FVector(End * 112, Side * 95.2 + End * (bAtHome ? 5.2 : -5.2), 140);
				const double Facing = (Button - Eye).GetSafeNormal() | View;
				if (Facing <= Most) continue;
				Most = Facing;
				Best = Button;
			}
		}
		return {SceneText::Get(bAtHome ? TEXT("1F  ·  一楼大堂") : TEXT("12F  ·  回家")), Best};
	}
	default: return {};
	}
}

bool ASolaceTransit::Use(const APawn& Visitor)
{
	const FVector P = Visitor.GetActorLocation();
	const EAction Request = Action(P);
	if (Request == EAction::None) return false;
	bPassenger = Request == EAction::Board;
	if (bPassenger) Phase = EPhase::Closing;
	else Phase = AtLanding(P, bAtHome) ? EPhase::Opening : EPhase::Travelling;
	return true;
}

void ASolaceTransit::SwingDoor(const FVector& P, float DeltaSeconds)
{
	// Approach from either side. Leave enough space for the entire inward
	// sweep even at a sprint. A wider hold radius avoids reversing mid-step.
	if (Swing == 0 && P.X < 1210) return;
	const FVector D = P - (Hinge + FVector(0, 61.3, 0));
	const double Radius = Swing > 0 ? 279. : 242.;
	const bool bNear = P.Z > 0 && P.Z < 245 && D.SizeSquared2D() < Radius * Radius;
	const float Next = FMath::FInterpConstantTo(Swing, bNear ? 1.f : 0.f, DeltaSeconds, 1.95f);
	if (Next == Swing) return;
	Swing = Next;
	FrontDoor->SetRelativeRotation(FRotator(0, 92 * Ease(Swing), 0));
}

void ASolaceTransit::Portico(const FVector& P, float DeltaSeconds)
{
	if (StreetAperture == 0 && P.Z > Lobby + 310) return;
	const FVector D = P - Street;
	// Trigger early enough for a sprint, hold while anyone crosses the moving jambs.
	const bool bNear = D.Z < 310 && FMath::Abs(D.Y) < 358 &&
		FMath::Abs(D.X) < (StreetAperture > 0 ? 375 : 309);
	const float Next = FMath::FInterpConstantTo(StreetAperture, bNear ? 1.f : 0.f, DeltaSeconds, 1.65f);
	if (Next == StreetAperture) return;
	StreetAperture = Next;
	for (int32 i = 0; i < StreetDoors.Num(); ++i)
	{
		const double Offset = (i ? 1. : -1.) * (82 + 160 * Ease(StreetAperture));
		StreetDoors[i]->SetRelativeLocation(Street + FVector(0, Offset, 0));
	}
}

void ASolaceTransit::SlideDoors()
{
	// Each end has two pairs. The landing pair stays with the building.
	const int Offset = bAtHome ? 0 : 4;
	for (int Index = 0; Index < 4; ++Index)
	{
		auto* Leaf = Leaves[Offset + Index].Get();
		const int Side = Index < 2 ? -1 : 1;
		FVector Location = Leaf->GetRelativeLocation();
		Location.Y = (Index % 2 ? Car.Y : 0.) + Side * (36. + 73. * Ease(Aperture));
		Leaf->SetRelativeLocation(Location);
	}
}

void ASolaceTransit::RunLift(const FVector& P, float Dt)
{
	switch (Phase)
	{
	case EPhase::Shut:
		break;
	case EPhase::Opening:
		Aperture = FMath::Min(1.f, Aperture + Dt / DoorTime);
		SlideDoors();
		if (Aperture >= 1)
		{
			Phase = EPhase::Open;
			Dwell = 0;
		}
		break;
	case EPhase::Open:
		// Hold while the visitor is in the car, crossing or waiting outside.
		if (FMath::Abs(P.Z - (bAtHome ? 90 : Lobby + 90)) < 180 &&
			FMath::Abs(P.X - Car.X) < 345 && FMath::Abs(P.Y - Car.Y) < 169)
			Dwell = 0;
		else if ((Dwell += Dt) >= 2)
		{
			bPassenger = false;
			Phase = EPhase::Closing;
		}
		break;
	case EPhase::Closing:
		if ((bPassenger && !InCar(P, bAtHome)) || (!bPassenger && AtLanding(P, bAtHome)))
		{
			Phase = EPhase::Opening;
			break;
		}
		Aperture = FMath::Max(0.f, Aperture - Dt / DoorTime);
		SlideDoors();
		if (Aperture <= 0) Phase = bPassenger ? EPhase::Travelling : EPhase::Shut;
		break;
	case EPhase::Travelling:
		Travel = FMath::Min(1.f, Travel + Dt / RideTime);
		Platform->SetRelativeLocation(Car + FVector(0, 0, Lobby * (bAtHome ? Ease(Travel) : 1.f - Ease(Travel)) - 6));
		if (const int32 Floor = 12 + FMath::RoundToInt((Platform->GetRelativeLocation().Z + 6) / 324.);
			DisplayFloor != Floor)
		{
			DisplayFloor = Floor;
			// Twelve 160 px cells. UV0 starts at floor twelve in the Meridian chart.
			Cabin->SetCustomPrimitiveDataFloat(0, (Floor - 12) * (160.f / 2048.f));
		}
		if (Travel >= 1)
		{
			bAtHome = !bAtHome;
			Travel = 0;
			Phase = EPhase::Opening;
		}
		break;
	}
}

void ASolaceTransit::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	const auto* PC = GetWorld()->GetFirstPlayerController();
	if (const APawn* Pawn = PC ? PC->GetPawn() : nullptr)
	{
		const FVector P = Pawn->GetActorLocation();
		SwingDoor(P, DeltaSeconds);
		Portico(P, DeltaSeconds);
		RunLift(P, DeltaSeconds);
	}
}

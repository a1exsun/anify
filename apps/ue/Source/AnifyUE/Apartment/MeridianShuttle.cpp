// Copyright Anify. All Rights Reserved.
#include "MeridianShuttle.h"
#include "SceneText.h"

#include "Components/BoxComponent.h"
#include "GameFramework/Character.h"
#include "GameFramework/PlayerController.h"

AMeridianShuttle::AMeridianShuttle()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PrePhysics;
}

void AMeridianShuttle::MountLeaf(UBoxComponent* Panel, double Direction, int32 Stop)
{
	auto& Leaf = Gates.AddDefaulted_GetRef();
	Leaf.Leaf = Panel;
	Leaf.Closed = Panel->GetRelativeLocation();
	Leaf.Direction = Direction;
	Leaf.Stop = Stop;
}

void AMeridianShuttle::Slide()
{
	const double SlideBy = 98 * FMath::SmoothStep(0., 1., Aperture);
	for (const auto& Panel : Gates)
	{
		const bool bHere = Panel.Stop == INDEX_NONE || Panel.Stop == int32(bAtEnd);
		Panel.Leaf->SetRelativeLocation(Panel.Closed + FVector(0, bHere ? SlideBy * Panel.Direction : 0., 0));
	}
}

AMeridianShuttle::EAction AMeridianShuttle::Action(const ACharacter& Visitor) const
{
	if (Phase != EPhase::Stopped) return EAction::None;
	const FVector P = Visitor.GetActorLocation() - GetActorLocation();
	const FVector Stop = bAtEnd ? Line.Destination : FVector::ZeroVector;
	if (Visitor.GetMovementBaseObject() == Deck.Get() && FMath::Abs(P.X - Stop.X) < Line.InteriorHalfWidth)
		return EAction::Boarded;
	// The other stop can be reached on foot or by resetting the player position.
	const FVector AtCall = P - (bAtEnd ? FVector::ZeroVector : Line.Destination);
	const double Gate = bAtEnd ? Line.StartGateX : Line.EndGateX;
	const double Gap = (AtCall.X - Gate) * FMath::Sign(Gate);
	return Gap > 0 && Gap < 260 && FMath::Abs(AtCall.Y) < 179 && AtCall.Z > 0 && AtCall.Z < 126
		? EAction::Call : EAction::None;
}

FScenePrompt AMeridianShuttle::Prompt(const ACharacter& Visitor) const
{
	switch (Action(Visitor))
	{
	case EAction::Call:
		// The closed gate at the stop where the visitor waits.
		return {SceneText::Get(Line.Call), GetActorLocation() + (bAtEnd ? FVector::ZeroVector : Line.Destination) +
			FVector(bAtEnd ? Line.StartGateX : Line.EndGateX, 0, 125)};
	case EAction::Boarded: return {SceneText::Get(bAtEnd ? Line.Inbound : Line.Outbound)};
	default: return {};
	}
}

bool AMeridianShuttle::Use(const ACharacter& Visitor)
{
	const EAction Request = Action(Visitor);
	if (Request == EAction::None) return false;
	bOccupied = Request == EAction::Boarded;
	Phase = EPhase::Closing;
	return true;
}

void AMeridianShuttle::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (Phase == EPhase::Stopped || IsHidden()) return;

	if (Phase == EPhase::Crossing)
	{
		Travel += DeltaSeconds;
		const double Ramp = Line.AccelerationTime;
		const double Run = Line.Destination.Size();
		const double Duration = Run / Line.Speed + Ramp;
		const double Left = FMath::Max(0., Duration - Travel);
		const double S = Travel < Ramp ? Travel * Travel * Line.Speed / (2. * Ramp)
			: Left < Ramp ? Run - Left * Left * Line.Speed / (2. * Ramp)
			: (Travel - .5 * Ramp) * Line.Speed;
		const double Progress = bAtEnd ? 1. - S / Run : S / Run;
		Deck->SetRelativeLocation(Line.Destination * Progress + FVector(0,0,-8));
		if (Travel >= Duration)
		{
			bAtEnd = !bAtEnd;
			Phase = EPhase::Opening;
		}
		return;
	}

	if (Phase == EPhase::Closing && bOccupied)
	{
		const auto* PC = GetWorld()->GetFirstPlayerController();
		const APawn* Pawn = PC ? PC->GetPawn() : nullptr;
		if (!Pawn || FMath::Abs(Pawn->GetActorLocation().X - Deck->GetComponentLocation().X) > Line.InteriorHalfWidth + 23)
			Phase = EPhase::Opening;
	}
	const bool bOpening = Phase == EPhase::Opening;
	Aperture = FMath::Clamp(Aperture + (bOpening ? 1. : -1.) * DeltaSeconds / .83, 0., 1.);
	Slide();
	if (bOpening && Aperture >= 1.) Phase = EPhase::Stopped;
	if (!bOpening && Aperture <= 0.)
	{
		Travel = 0;
		Phase = EPhase::Crossing;
	}
}

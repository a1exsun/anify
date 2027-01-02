// Copyright Anify. All Rights Reserved.
#include "MeridianRoller.h"

#include "Components/StaticMeshComponent.h"
#include "GameFramework/PlayerController.h"

namespace MeridianRoll
{
	constexpr double Pitch = 42; // centre-to-centre distance of the five channels
	constexpr double StartX = 39;
	constexpr double LipX = 250;
	constexpr double GroundSpeed = 300;
	constexpr double LipTime = (LipX - StartX) / GroundSpeed;
	constexpr double Radius = 8.7;

	FVector Path(double Seconds, double Side)
	{
		const double X = StartX + Seconds * GroundSpeed;
		if (Seconds < LipTime)
		{
			const double Ramp = FMath::Max(0., (X - 184) / 66.);
			return {X, Side, 80.3 + Radius + 21.5 * Ramp * Ramp};
		}
		// Take off on the tangent of the curved lip, fall between the dividers
		// and disappear into the return slot before touching the backboard.
		const double Air = Seconds - LipTime;
		const double Rise = GroundSpeed * (43. / 66.) * Air - 490. * Air * Air;
		return {X, Side, 101.8 + Radius + Rise};
	}
}

AMeridianRoller::AMeridianRoller()
{
	PrimaryActorTick.bCanEverTick = true;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Alley")));
	auto Part = [this](FName Name, FVector Offset)
	{
		auto* Visual = CreateDefaultSubobject<UStaticMeshComponent>(Name);
		Visual->SetupAttachment(GetRootComponent());
		Visual->SetRelativeLocation(Offset);
		Visual->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Visual->SetGenerateOverlapEvents(false);
		Visual->SetCastShadow(false);
		Visual->LDMaxDrawDistance = 2800;
		return Visual;
	};
	Ball = Part(TEXT("TideBall"), MeridianRoll::Path(0,0));
	Marker = Part(TEXT("TideMarker"), {386,0,154});
	Board = Part(TEXT("TideReadout"), {397,0,181});
}

bool AMeridianRoller::CanRoll(const APawn& Visitor) const
{
	const FVector P = Visitor.GetActorLocation() - GetActorLocation();
	return Phase == EPhase::Aim && P.X > -168 && P.X < 0 && FMath::Abs(P.Y) < 122 &&
		P.Z > 0 && P.Z < 133 && Visitor.GetBaseAimRotation().Vector().X > .48;
}

FVector AMeridianRoller::GetHandle() const
{
	return Ball->GetComponentLocation();
}

bool AMeridianRoller::Use(const APawn& Visitor)
{
	if (!CanRoll(Visitor)) return false;
	// Freeze the actual visible indicator, including at low frame rates.
	Pocket = FMath::Clamp(FMath::RoundToInt(Marker->GetRelativeLocation().Y / MeridianRoll::Pitch), -2, 2);
	Time = 0;
	Phase = EPhase::Roll;
	return true;
}

void AMeridianRoller::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (IsHidden()) return;
	if (Phase == EPhase::Aim)
	{
		const auto* PC = GetWorld()->GetFirstPlayerController();
		const APawn* Visitor = PC ? PC->GetPawn() : nullptr;
		if (!Visitor || FVector::DistSquared(Visitor->GetActorLocation(), GetActorLocation()) > FMath::Square(1900.)) return;
		Sway = FMath::Fmod(Sway + DeltaSeconds * 1.83, 2. * UE_DOUBLE_PI);
		const double Side = 92. * FMath::Sin(Sway);
		Marker->SetRelativeLocation({386,Side,154});
		Ball->SetRelativeLocation(MeridianRoll::Path(0, Side));
		return;
	}

	Time += DeltaSeconds;
	if (Phase == EPhase::Roll)
	{
		const double Travel = FMath::Min(Time, MeridianRoll::LipTime + .47);
		const double Side = FMath::Lerp(Marker->GetRelativeLocation().Y, Pocket * MeridianRoll::Pitch,
			FMath::Min(1., Travel / MeridianRoll::LipTime));
		const double Spin = -FMath::RadiansToDegrees(Travel * MeridianRoll::GroundSpeed / MeridianRoll::Radius);
		Ball->SetRelativeLocationAndRotation(MeridianRoll::Path(Travel, Side), FRotator(Spin, 0, 0));
		if (Time >= MeridianRoll::LipTime + .47)
		{
			Score = Pocket == 0 ? 100 : FMath::Abs(Pocket) == 1 ? 50 : 10;
			Board->SetCustomPrimitiveDataFloat(0, (3 - FMath::Abs(Pocket)) * .25f);
			Ball->SetVisibility(false);
			Phase = EPhase::Return;
		}
	}
	else if (Time > 2.25)
	{
		Ball->SetRelativeLocationAndRotation(MeridianRoll::Path(0, Marker->GetRelativeLocation().Y), FRotator::ZeroRotator);
		Ball->SetVisibility(true);
		Phase = EPhase::Aim;
	}
}

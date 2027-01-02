// Copyright Anify. All Rights Reserved.
#include "SceneChair.h"

#include "Camera/CameraTypes.h"
#include "GameFramework/Pawn.h"

namespace
{
	// From Tools/Solace/studio/drafting: the lit part of the display faces +Y, and the chair stands before it.
	const FVector Display(-40, 1101.3, 123.9);
	constexpr double HalfWidth = 51.35, HalfHeight = 27.3;
	const FVector Seat(-40, 1186, 121);
	const FRotator Ahead(0, -90, 0);
	constexpr float SitTime = .9f, PushTime = 1.1f, StandTime = .7f;

	double Ease(double T)
	{
		return FMath::SmoothStep(0., 1., T);
	}

	FRotator Between(const FRotator& A, const FRotator& B, double Share)
	{
		return A + (B - A).GetNormalized() * Share;
	}
}

const FVector FSceneChair::Back(-40, 1222, 104);

bool FSceneChair::InReach(const APawn& Visitor)
{
	const FVector P = Visitor.GetActorLocation();
	// The wall behind the archive and the desk itself keep everyone else away.
	return P.Y > 1110 && P.Z > 0 && P.Z < 180 && FVector::Dist2D(P, Back) < 190 &&
		(Visitor.GetControlRotation().Vector() | (FVector(-40, 1160, P.Z) - P).GetSafeNormal2D()) > .5;
}

void FSceneChair::Sit()
{
	Phase = EPhase::Sitting;
	Time = 0;
}

void FSceneChair::Stand()
{
	if (Phase == EPhase::Free || Phase == EPhase::Standing) return;
	Phase = EPhase::Standing;
	Time = 0;
	FromEye = Eye;
	FromTurn = Turn;
}

bool FSceneChair::Advance(float DeltaSeconds)
{
	Time += DeltaSeconds;
	if (Phase == EPhase::Standing && Time >= StandTime) Phase = EPhase::Free;
	if (Phase != EPhase::Sitting || Time < SitTime + PushTime) return false;
	Phase = EPhase::Seated;
	return true;
}

void FSceneChair::Look(FMinimalViewInfo& View, double Aspect)
{
	if (Phase == EPhase::Free) return;
	if (Phase == EPhase::Standing)
	{
		const double Up = Ease(Time / StandTime);
		Eye = FMath::Lerp(FromEye, View.Location, Up);
		Turn = Between(FromTurn, View.Rotation, Up);
	}
	else
	{
		const double Down = Phase == EPhase::Seated ? 1 : Ease(Time / SitTime);
		const double Push = Phase == EPhase::Seated ? 1 : Ease((Time - SitTime) / PushTime);
		// The camera keeps the vertical angle that its own angle has on its own aspect ratio.
		const double Tall = FMath::Tan(FMath::DegreesToRadians(View.FOV / 2)) / View.AspectRatio;
		const FVector Close = Display + FVector(0, .97 * FMath::Min(HalfHeight / Tall, HalfWidth / (Tall * Aspect)), 0);
		// The cushion gives way under the visitor and comes back.
		const double Sink = FMath::Sin(UE_DOUBLE_PI * FMath::Clamp((Time - .55) / .6, 0., 1.)) * (1 - Push);
		Eye = FMath::Lerp(FMath::Lerp(View.Location, Seat, Down), Close, Push) - FVector(0, 0, 3 * Sink);
		Turn = Between(View.Rotation, Ahead, Down) - FRotator(1.2 * Sink, 0, 0);
	}
	View.Location = Eye;
	View.Rotation = Turn;
}

#include "AnifySuite.h"

#include "Engine/World.h"

namespace
{
	// Time is relative to the stop at Clock Station. The return leg mirrors
	// departure and the trains wrap inside the cuttings beyond the streets.
	constexpr double Period = 36.;
	constexpr double Dwell = 6.;
	constexpr double Ramp = 7.;
	constexpr double Run = (Period - Dwell) * .5;
	constexpr double Cruise = 11900. / (Run - Ramp * .5);

	double RouteOffset(double Time)
	{
		const double Phase = FMath::Fmod(Time + Period * .5, Period) - Period * .5;
		const double Moving = FMath::Max(0., FMath::Abs(Phase) - Dwell * .5);
		const double Distance = Moving < Ramp ? Cruise * Moving * Moving / (2. * Ramp)
			: Cruise * (Moving - Ramp * .5);
		return Phase < 0. ? -Distance : Distance;
	}

	// Both routes wrap out of sight in covered portals. Discard velocity on that frame.
	void SetRouteY(AActor& Vehicle, double Y)
	{
		FVector Position = Vehicle.GetActorLocation();
		if (Y == Position.Y) return;
		const bool bWrap = FMath::Abs(Y - Position.Y) > 12000.;
		Position.Y = Y;
		Vehicle.SetActorLocation(Position, false, nullptr, bWrap ? ETeleportType::TeleportPhysics : ETeleportType::None);
	}

	void TurnHands(const TArray<TWeakObjectPtr<AActor>>& Hands, double Roll)
	{
		for (const auto& Hand : Hands)
		{
			if (AActor* Pointer = Hand.Get())
			{
				Pointer->SetActorRotation(FRotator(0., Pointer->GetActorRotation().Yaw, Roll));
			}
		}
	}
}

void AAnifySuiteMode::RunTimetable()
{
	const double Time = GetWorld()->GetTimeSeconds();
	for (const auto& Train : Trains)
	{
		if (AActor* Coach = Train.Get())
		{
			const bool bSouth = Coach->GetActorRightVector().Y > 0.;
			SetRouteY(*Coach, -23. + (bSouth ? RouteOffset(Time) : -RouteOffset(Time + 15.)));
		}
	}
	for (const auto& Bus : Buses)
	{
		if (AActor* Vehicle = Bus.Get())
		{
			// The 240 m crossing takes twenty seconds at 43.2 km/h.
			const bool bSouth = Vehicle->GetActorRightVector().Y > 0.;
			const double Y = FMath::Fmod(Time + (bSouth ? 3. : 10.), 20.) * 1200. - 12000.;
			SetRouteY(*Vehicle, bSouth ? Y : -Y);
		}
	}
	if (AActor* Mill = WindSails.Get())
	{
		// The sail stock points east. A complete revolution takes fifteen seconds.
		Mill->SetActorRotation(FRotator(0., 0., FMath::Fmod(Time * 24., 360.)));
	}
	if (AActor* Stone = RunnerStone.Get())
	{
		// The great spur drives a pinion with a fifth of its teeth.
		Stone->SetActorRotation(FRotator(0., FMath::Fmod(Time * -120., 360.), 0.));
	}
	const int64 Second = FMath::FloorToInt64(Time);
	if (Second != LastClockSecond)
	{
		LastClockSecond = Second;
		TurnHands(MinuteHands, (Second % 3600) / 10.);
		TurnHands(HourHands, (Second % 43200) / 120.);
	}
}

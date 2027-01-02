// Copyright Anify. All Rights Reserved.
#include "MeridianChime.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/Pawn.h"
#include "Kismet/GameplayStatics.h"
#include "Sound/SoundBase.h"

namespace MeridianChime
{
	constexpr double Length = 194.7;
	constexpr double Pull = .63;
	constexpr double Release = 21.6;
	constexpr double Rate = 2.243;
	constexpr double Strike = 16.55;
	const double Contact = Pull + FMath::Acos(-Strike / Release) / Rate;
	constexpr double Rest = 6.5;

	double Angle(double T)
	{
		if (T < Pull) return -.5 * Release * (1. - FMath::Cos(PI * T / Pull));
		if (T < Contact) return -Release * FMath::Cos(Rate * (T - Pull));
		if (T >= Rest) return 0.;
		const double Tail = T - Contact;
		return Strike * FMath::Exp(-1.12 * Tail) * FMath::Cos(Rate * Tail);
	}
}

AMeridianChime::AMeridianChime()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.bStartWithTickEnabled = false;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Beam")));
	Cedar = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Cedar"));
	Braids = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Braids"));
	for (auto* Part : {Cedar.Get(), Braids.Get()})
	{
		Part->SetupAttachment(GetRootComponent());
		Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Part->SetGenerateOverlapEvents(false);
		Part->SetCastShadow(false);
		Part->LDMaxDrawDistance = 4400;
	}
	Braids->SetRelativeLocation({0,0,355.6});
	Cedar->SetRelativeLocation({0,0,355.6 - MeridianChime::Length});
}

bool AMeridianChime::CanRing(const APawn& Visitor) const
{
	const FVector P = Visitor.GetActorLocation() - GetActorLocation();
	return !IsActorTickEnabled() && FMath::Abs(P.X) < 192 && P.Y > -98 && P.Y < 181 &&
		P.Z > 0 && P.Z < 138 && (Visitor.GetBaseAimRotation().Vector() | -P.GetSafeNormal2D()) > .3;
}

FVector AMeridianChime::GetHandle() const
{
	return Cedar->GetComponentLocation();
}

bool AMeridianChime::Use(const APawn& Visitor)
{
	if (!CanRing(Visitor)) return false;
	Time = 0.;
	SetActorTickEnabled(true);
	return true;
}

void AMeridianChime::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	const double Previous = Time;
	Time += DeltaSeconds;
	const FRotator Rotation(0, 0, MeridianChime::Angle(Time));
	Braids->SetRelativeRotation(Rotation);
	const FVector Offset = Rotation.RotateVector({0,0,-MeridianChime::Length});
	Cedar->SetRelativeLocation(Braids->GetRelativeLocation() + Offset);
	if (Previous < MeridianChime::Contact && Time >= MeridianChime::Contact && Chord)
	{
		UGameplayStatics::PlaySoundAtLocation(this, Chord, Cedar->GetComponentLocation(), .58f);
	}
	if (Time >= MeridianChime::Rest) SetActorTickEnabled(false);
}

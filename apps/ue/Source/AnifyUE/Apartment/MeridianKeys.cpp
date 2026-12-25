// Copyright Anify. All Rights Reserved.
#include "MeridianKeys.h"

#include "GameFramework/Character.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Kismet/GameplayStatics.h"
#include "Sound/SoundBase.h"

AMeridianKeys::AMeridianKeys()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PostPhysics;
}

void AMeridianKeys::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (IsHidden() || !StringNote) return;
	const auto* Visitor = UGameplayStatics::GetPlayerCharacter(this, 0);
	if (!Visitor) return;
	const FVector P = GetActorTransform().InverseTransformPosition(Visitor->GetCharacterMovement()->GetActorFeetLocation());
	// Each sounding board is 1.25 m wide. Leave a small neutral strip on each
	// side so lingering on a seam doesn't trill between adjacent pitches.
	constexpr int32 Notes[] = {0, 4, 7, 9, 12, 7, 4, 2, 4, 7, 12, 14, 9, 7, 2, 0};
	const double Distance = -P.X;
	if (FMath::Abs(P.Z) > 12. || FMath::Abs(P.Y) > 148. ||
		Distance < 0. || Distance >= 125. * UE_ARRAY_COUNT(Notes) ||
		!Visitor->GetCharacterMovement()->IsMovingOnGround())
	{
		LastKey = INDEX_NONE;
		return;
	}
	const int32 Index = FMath::FloorToInt(Distance / 125.);
	if (LastKey == Index || FMath::Abs(Distance - (Index + .5) * 125.) > 58.) return;
	LastKey = Index;
	const float Ratio = FMath::Pow(2.f, (Notes[Index] - 7) / 12.f);
	UGameplayStatics::PlaySoundAtLocation(this, StringNote, Visitor->GetActorLocation(), .44f, Ratio);
}

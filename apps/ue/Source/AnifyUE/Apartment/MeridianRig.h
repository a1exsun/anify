// Copyright Anify. All Rights Reserved.
#pragma once

#include "Components/BoxComponent.h"
#include "Components/StaticMeshComponent.h"
#include "GameFramework/Actor.h"

// Construction only. A moving passenger deck uses simple authoritative boxes
// independent of the ornament, hull or cabin imported from the studio.
struct FMeridianRig
{
	AActor& Owner;

	UStaticMeshComponent* Part(FName Name, USceneComponent* Parent, FVector Position) const
	{
		auto* Mesh = Owner.CreateDefaultSubobject<UStaticMeshComponent>(Name);
		Mesh->SetupAttachment(Parent);
		Mesh->SetRelativeLocation(Position);
		Mesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Mesh->SetGenerateOverlapEvents(false);
		Mesh->SetCastShadow(false);
		return Mesh;
	}

	UBoxComponent* Solid(FName Name, USceneComponent* Parent, FVector Position, FVector Size) const
	{
		auto* Box = Owner.CreateDefaultSubobject<UBoxComponent>(Name);
		Box->SetupAttachment(Parent);
		Box->SetRelativeLocation(Position);
		Box->InitBoxExtent(Size * .5);
		Box->SetCollisionProfileName(TEXT("BlockAllDynamic"));
		Box->SetGenerateOverlapEvents(false);
		Box->SetCanEverAffectNavigation(false);
		return Box;
	}
};

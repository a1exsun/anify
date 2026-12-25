// Copyright Anify. All Rights Reserved.

#include "AnifyApartmentInteractable.h"
#include "AnifyApartmentCharacter.h"
#include "Components/SphereComponent.h"

AAnifyApartmentInteractable::AAnifyApartmentInteractable()
{
	PrimaryActorTick.bCanEverTick = false;

	Root = CreateDefaultSubobject<USceneComponent>(TEXT("Root"));
	SetRootComponent(Root);

	InteractionSphere = CreateDefaultSubobject<USphereComponent>(TEXT("InteractionSphere"));
	InteractionSphere->SetupAttachment(Root);
	InteractionSphere->InitSphereRadius(InteractionRadius);
	InteractionSphere->SetCollisionEnabled(ECollisionEnabled::QueryOnly);
	InteractionSphere->SetCollisionResponseToAllChannels(ECR_Ignore);
	InteractionSphere->SetCollisionResponseToChannel(ECC_Pawn, ECR_Overlap);
	InteractionSphere->SetHiddenInGame(true);
}

void AAnifyApartmentInteractable::OnConstruction(const FTransform& Transform)
{
	Super::OnConstruction(Transform);
	if (InteractionSphere)
	{
		InteractionSphere->SetSphereRadius(InteractionRadius);
	}
}

FText AAnifyApartmentInteractable::GetPromptText() const
{
	if (!ActionLabel.IsEmpty() && !DisplayName.IsEmpty())
	{
		return FText::Format(FText::FromString(TEXT("{0} · {1}")), ActionLabel, DisplayName);
	}
	if (!DisplayName.IsEmpty())
	{
		return DisplayName;
	}
	return FText::FromString(TEXT("交互"));
}

FTransform AAnifyApartmentInteractable::GetSeatWorldTransform() const
{
	const FTransform ActorXf = GetActorTransform();
	const FVector WorldLoc = ActorXf.TransformPosition(SeatLocalOffset);
	const FRotator WorldRot = GetActorRotation() + FRotator(0.0f, SeatYawOffset, 0.0f);
	return FTransform(WorldRot, WorldLoc, FVector::OneVector);
}

FTransform AAnifyApartmentInteractable::GetStandUpWorldTransform() const
{
	const FTransform ActorXf = GetActorTransform();
	const FVector WorldLoc = ActorXf.TransformPosition(StandUpLocalOffset);
	const FRotator WorldRot = GetActorRotation() + FRotator(0.0f, SeatYawOffset, 0.0f);
	return FTransform(WorldRot, WorldLoc, FVector::OneVector);
}

FText AAnifyApartmentInteractable::ExecuteInteraction(AAnifyApartmentCharacter* Interactor)
{
	if (!Interactor)
	{
		return FText::GetEmpty();
	}

	switch (InteractionType)
	{
	case EAnifyInteractableType::Sit:
	case EAnifyInteractableType::BedRest:
		if (Interactor->IsSeated())
		{
			Interactor->StandUpFromSeat();
			return FText::FromString(TEXT("已起身"));
		}
		else
		{
			Interactor->SitOnInteractable(this);
			const FString Verb = (InteractionType == EAnifyInteractableType::BedRest) ? TEXT("正在休息") : TEXT("已就座");
			return FText::FromString(FString::Printf(TEXT("%s（%s，按移动键起身）"), *Verb, *DisplayName.ToString()));
		}

	}

	return FText::GetEmpty();
}

// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "AnifyApartmentTypes.h"
#include "AnifyApartmentInteractable.generated.h"

class USphereComponent;
class AAnifyApartmentCharacter;

/**
 * Interactive apartment object (sofa, bed, floor lamp, TV, smart control panel, blinds, door).
 */
UCLASS()
class ANIFYUE_API AAnifyApartmentInteractable : public AActor
{
	GENERATED_BODY()

public:
	AAnifyApartmentInteractable();

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Components")
	TObjectPtr<USceneComponent> Root;

	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Components")
	TObjectPtr<USphereComponent> InteractionSphere;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	EAnifyInteractableType InteractionType = EAnifyInteractableType::Sit;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	FText DisplayName;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	FText ActionLabel;

	/** Local offset for sitting or resting pose */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	FVector SeatLocalOffset = FVector(0.0f, 0.0f, 38.0f);

	/** Local yaw offset for facing direction while seated */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	float SeatYawOffset = 0.0f;

	/** Local offset where character returns when standing up */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	FVector StandUpLocalOffset = FVector(75.0f, 0.0f, 0.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Interaction")
	float InteractionRadius = 170.0f;

	FText GetPromptText() const;
	FTransform GetSeatWorldTransform() const;
	FTransform GetStandUpWorldTransform() const;

	/** Execute the interaction and return a short status message for the HUD toast. */
	FText ExecuteInteraction(AAnifyApartmentCharacter* Interactor);

protected:
	virtual void OnConstruction(const FTransform& Transform) override;
};

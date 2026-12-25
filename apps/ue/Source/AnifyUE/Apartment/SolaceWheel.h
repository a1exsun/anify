// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SolaceWheel.generated.h"

class ACharacter;
class UBoxComponent;
class UStaticMeshComponent;

// One boarding position. The revolving rim and its pendants are visual;
// the cabin at the gate carries the player on a translating walkable deck.
UCLASS()
class ASolaceWheel : public AActor
{
	GENERATED_BODY()

public:
	ASolaceWheel();
	virtual void Tick(float DeltaSeconds) override;
	bool CanRide(const ACharacter& Visitor) const;
	bool Use(const ACharacter& Visitor);

private:
	enum class EPhase : uint8 { Circling, Braking, Opening, Docked, Closing, Riding };
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Rim;
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> Cars;
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> Leaves;
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Gate;
	UPROPERTY()
	TObjectPtr<UBoxComponent> Deck;
	UPROPERTY()
	TObjectPtr<UBoxComponent> Barrier;
	UPROPERTY()
	TObjectPtr<UBoxComponent> Leaf;

	EPhase Phase = EPhase::Circling;
	int32 Berth = 0;
	double Angle = 0;
	double Stop = 0;
	double Elapsed = 0;
	float Open = 0;
	bool bBoarded = false;

	void Turn(double Degrees);
	void Slide(float Aperture);
	void Approach();
};

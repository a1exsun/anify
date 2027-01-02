// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SceneBridge.h"
#include "SolaceTransit.generated.h"

class UBoxComponent;
class UStaticMeshComponent;

// A through-car serving the residence (west opening) and the street lobby
// (east opening). The visitor rides the moving floor with normal pawn physics.
UCLASS()
class ASolaceTransit : public AActor
{
	GENERATED_BODY()

public:
	ASolaceTransit();
	virtual void Tick(float DeltaSeconds) override;
	FScenePrompt Prompt(const APawn& Visitor) const;
	bool Use(const APawn& Visitor);
	bool IsFrontDoorClosed() const { return Swing == 0; }

private:
	enum class EPhase : uint8 { Shut, Opening, Open, Closing, Travelling };
	enum class EAction : uint8 { None, Call, Board };

	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> FrontDoor;
	UPROPERTY()
	TObjectPtr<UBoxComponent> Platform;
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Cabin;
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> StreetDoors;
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> Leaves;

	EPhase Phase = EPhase::Shut;
	bool bAtHome = true;
	bool bPassenger = false;
	float Travel = 0;
	float Aperture = 0;
	float Swing = 0;
	float StreetAperture = 0;
	int32 DisplayFloor = 12;
	float Dwell = 0;

	EAction Action(const FVector& P) const;
	void SwingDoor(const FVector& P, float DeltaSeconds);
	void SlideDoors();
	void Portico(const FVector& P, float DeltaSeconds);
	void RunLift(const FVector& P, float DeltaSeconds);
};

// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SceneBridge.h"
#include "MeridianShuttle.generated.h"

class ACharacter;
class UStaticMeshComponent;
class UBoxComponent;

USTRUCT()
struct FMeridianLeaf
{
	GENERATED_BODY()

	UPROPERTY()
	TObjectPtr<UBoxComponent> Leaf;
	UPROPERTY()
	FVector Closed = FVector::ZeroVector;
	UPROPERTY()
	int32 Stop = INDEX_NONE;
	UPROPERTY()
	double Direction = 0.;
};

/** Two stops, a moving walkable floor and a landing gate at either end. */
UCLASS(Abstract)
class AMeridianShuttle : public AActor
{
	GENERATED_BODY()

public:
	AMeridianShuttle();
	void Tick(float DeltaSeconds) override;
	FScenePrompt Prompt(const ACharacter& Visitor) const;
	bool Use(const ACharacter& Visitor);

protected:
	struct FLine
	{
		FVector Destination;
		double Speed;
		double AccelerationTime;
		double StartGateX;
		double EndGateX;
		double InteriorHalfWidth;
		const TCHAR* Call;
		const TCHAR* Outbound;
		const TCHAR* Inbound;
	};
	FLine Line{};
	void MountLeaf(UBoxComponent* Panel, double Direction, int32 Stop = INDEX_NONE);
	void Slide();

	// Keep the level-specific artwork on the moving parts across serialization.
	UPROPERTY()
	TArray<TObjectPtr<UStaticMeshComponent>> Visuals;
	UPROPERTY()
	TObjectPtr<UBoxComponent> Deck;
	UPROPERTY()
	TArray<FMeridianLeaf> Gates;

private:
	enum class EPhase : uint8 { Stopped, Closing, Crossing, Opening };
	enum class EAction : uint8 { None, Boarded, Call };
	EPhase Phase = EPhase::Stopped;
	bool bAtEnd = false;
	bool bOccupied = false;
	double Aperture = 1.;
	double Travel = 0.;
	EAction Action(const ACharacter& Visitor) const;
};

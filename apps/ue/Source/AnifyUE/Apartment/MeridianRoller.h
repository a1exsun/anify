// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "MeridianRoller.generated.h"

class UStaticMeshComponent;

// A single skill roll at Breakers. The player never leaves first person.
UCLASS()
class AMeridianRoller : public AActor
{
	GENERATED_BODY()

public:
	AMeridianRoller();
	virtual void Tick(float DeltaSeconds) override;
	bool CanRoll(const APawn& Visitor) const;
	bool Use(const APawn& Visitor);
	FVector GetHandle() const;
	int32 LastScore() const { return Score; }

private:
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Ball;
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Marker;
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Board;

	enum class EPhase : uint8 { Aim, Roll, Return };
	EPhase Phase = EPhase::Aim;
	double Sway = 0;
	double Time = 0;
	int32 Pocket = 0;
	int32 Score = 0;
};

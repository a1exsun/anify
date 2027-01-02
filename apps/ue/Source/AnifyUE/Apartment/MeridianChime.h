// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "MeridianChime.generated.h"

class USoundBase;
class UStaticMeshComponent;

// The suspended cedar hangs from parallel braids over a clear floor.
UCLASS()
class AMeridianChime : public AActor
{
	GENERATED_BODY()

public:
	AMeridianChime();
	virtual void Tick(float DeltaSeconds) override;
	bool CanRing(const APawn& Visitor) const;
	bool Use(const APawn& Visitor);
	FVector GetHandle() const;

	UPROPERTY(EditInstanceOnly, Category="Sound")
	TObjectPtr<USoundBase> Chord;

private:
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Braids;
	UPROPERTY()
	TObjectPtr<UStaticMeshComponent> Cedar;
	double Time = 0;
};

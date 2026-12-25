// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SceneBridge.h"
#include "SceneEntrance.generated.h"

/** Opens host content from furniture that is already in the room. Its forward axis points into that room. */
UCLASS(NotPlaceable, Transient)
class ASceneEntrance : public AActor
{
	GENERATED_BODY()

public:
	ASceneEntrance();
	virtual void Tick(float DeltaSeconds) override;

	void Dress(const TCHAR* Name, TAttribute<float> Scale);
	/** An entrance without points is inert and unmarked. */
	void Offer(TArray<FScenePoint> InPoints);
	const TArray<FScenePoint>& GetPoints() const { return Points; }
	bool CanUse(const APawn& Visitor) const;
	FText Prompt() const;

private:
	UPROPERTY()
	TObjectPtr<class UWidgetComponent> Marker;

	TArray<FScenePoint> Points;
};

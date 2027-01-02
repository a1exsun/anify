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
	/** An entrance without points is inert and unmarked. A point without an id leads back to the apartment. */
	void Offer(TArray<FScenePoint> InPoints);
	const TArray<FScenePoint>& GetPoints() const { return Points; }
	bool CanUse(const APawn& Visitor) const;
	FScenePrompt Prompt() const;
	/** Said instead of the usual prompt while a room is on its way or has failed. Takes a literal. */
	void SetStatus(const TCHAR* Text) { Status = Text; }

protected:
	UPROPERTY()
	TObjectPtr<class UWidgetComponent> Marker;

	/** Where a hand goes to use it, seen from the origin. */
	FVector Handle = FVector::ZeroVector;

private:
	TArray<FScenePoint> Points;
	const TCHAR* Status = TEXT("");
};

/** An entrance with a body of its own, which stands at a wall and whose origin is on the floor there. */
UCLASS(Abstract, NotPlaceable, Transient)
class ASceneProp : public ASceneEntrance
{
	GENERATED_BODY()

public:
	ASceneProp();

protected:
	virtual void BeginPlay() override;

	const TCHAR* Mesh = nullptr;
	UPROPERTY()
	TObjectPtr<class UStaticMeshComponent> Body;
};

/** The door between the apartment and the rooms. */
UCLASS(NotPlaceable, Transient)
class ASceneDoor : public ASceneProp
{
	GENERATED_BODY()

public:
	ASceneDoor();
};

/** The table with a small room in the making, where a player goes to create a scene. */
UCLASS(NotPlaceable, Transient)
class ASceneBench : public ASceneProp
{
	GENERATED_BODY()

public:
	ASceneBench();
};

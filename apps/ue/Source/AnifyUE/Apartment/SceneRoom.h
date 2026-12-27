// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SceneRoom.generated.h"

/** Makes engine objects from what RoomGlb has read. Every mesh shares the textures and materials. */
class FRoomMaker
{
public:
	FRoomMaker(AActor& InOwner, struct FRoomGlb& Source, class UMaterialInterface* InMaster);
	class UStaticMesh* Mesh(const struct FMeshDescription& Description, const TArray<struct FRoomMaterial>& Materials);
	/** The lamps of the file, and the scene's own lamp, so that every room is lit. It is the only one with shadows. */
	void Light(const FRoomGlb& Source, const FVector& LampAt, float LampCandela) const;

private:
	AActor& Owner;
	UMaterialInterface* Master;
	TArray<class UTexture2D*> Textures;
	TMap<FName, class UMaterialInstanceDynamic*> Paints;
};

/** The part of room.json the scene needs, with the point it was opened from, in Unreal space with the floor at the visitor's feet. */
struct FSceneRoomPlan
{
	FString PointId;
	FVector Spawn = FVector::ZeroVector;
	float Yaw = 0;
	/** Nodes whose names start with one of these are walked through. */
	TArray<FString> NoCollision;

	/** Returns false when the text is not JSON or has no usable spawn. */
	bool Parse(const FString& Text);
};

/** A room built while the game runs. It stands far below the city, and destroying it frees its mesh and textures. */
UCLASS(NotPlaceable, Transient)
class ASceneRoom : public AActor
{
	GENERATED_BODY()

public:
	ASceneRoom();
	/** Returns false when the visitor cannot stand at the spawn. */
	bool Build(FRoomGlb& Source, const FSceneRoomPlan& Plan, UMaterialInterface* Master, const class ACharacter& Visitor);
	/** Where the visitor's capsule stands on arrival. */
	const FTransform& GetEntry() const { return Entry; }
	class ASceneDoor* GetExit() const { return Exit; }
	virtual void Destroyed() override;

private:
	UPROPERTY()
	TObjectPtr<ASceneDoor> Exit;
	FTransform Entry;
};

// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "Engine/StaticMeshActor.h"
#include "MeridianKeys.generated.h"

class USoundBase;

/** Walking the brass inlays below Kestrel plucks one note at a time. */
UCLASS()
class AMeridianKeys final : public AStaticMeshActor
{
	GENERATED_BODY()

public:
	AMeridianKeys();
	virtual void Tick(float DeltaSeconds) override;

	UPROPERTY(EditInstanceOnly, Category="Sound")
	TObjectPtr<USoundBase> StringNote;

private:
	int32 LastKey = INDEX_NONE;
};

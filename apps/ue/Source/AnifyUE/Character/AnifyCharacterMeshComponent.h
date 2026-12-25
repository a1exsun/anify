// Copyright Anify. All Rights Reserved.
#pragma once

#include "Components/SkeletalMeshComponent.h"
#include "AnifyCharacterMeshComponent.generated.h"

UCLASS()
class UAnifyCharacterMeshComponent final : public USkeletalMeshComponent
{
	GENERATED_BODY()

#if defined(__EMSCRIPTEN__)
	virtual void PostInitMeshObject(FSkeletalMeshObject* Object) override;
#endif
};

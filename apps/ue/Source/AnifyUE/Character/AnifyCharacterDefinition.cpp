// Copyright Anify. All Rights Reserved.

#include "AnifyCharacterDefinition.h"
#include "AnifyCharacterAnimInstance.h"
#include "Components/SkeletalMeshComponent.h"
#include "Engine/SkeletalMesh.h"
#include "Materials/MaterialInterface.h"

UAnifyCharacterDefinition::UAnifyCharacterDefinition()
	: AnimClass(UAnifyCharacterAnimInstance::StaticClass())
{
}

const FAnifyLocomotionClip* UAnifyCharacterDefinition::FindClip(EAnifyLocomotion State) const
{
	using enum EAnifyLocomotion;
	auto Find = [this](EAnifyLocomotion Key)
	{
		const FAnifyLocomotionClip* Clip = Locomotion.Find(Key);
		return Clip && Clip->Sequence ? Clip : nullptr;
	};
	if (const auto* Clip = Find(State)) return Clip;
	if (State == Run || State == CrouchWalk)
	{
		if (const auto* Clip = Find(Walk)) return Clip;
	}
	return Find(Idle);
}

TArray<TObjectPtr<USkeletalMeshComponent>> UAnifyCharacterDefinition::AttachParts(USkeletalMeshComponent* Body) const
{
	for (const auto& Pair : SlotOverlays)
	{
		const int32 Index = Body->GetMaterialIndex(Pair.Key);
		if (ensure(Index != INDEX_NONE))
		{
			Body->SetOverlayMaterial(Pair.Value, true, Index);
		}
	}
	TArray<TObjectPtr<USkeletalMeshComponent>> PartComponents;
	for (const FAnifyCharacterPart& Part : Parts)
	{
		USkeletalMeshComponent* Component = NewObject<USkeletalMeshComponent>(Body->GetOwner(), NAME_None, RF_Transient);
		Component->SetSkeletalMesh(Part.Mesh);
		Component->SetRenderInMainPass(Part.bRenderInMainPass);
		Component->SetRenderInDepthPass(Part.bRenderInDepthPass);
		Component->SetRenderCustomDepth(Part.bRenderCustomDepth);
		Component->SetCastShadow(Part.bCastShadow);
		Component->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		Component->SetupAttachment(Body);
		Component->RegisterComponent();
		if (Part.bLeaderPose)
		{
			Component->SetLeaderPoseComponent(Body);
		}
		PartComponents.Add(Component);
	}

	return PartComponents;
}

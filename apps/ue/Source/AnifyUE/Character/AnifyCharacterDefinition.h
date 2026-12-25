// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "Engine/DataAsset.h"
#include "AnifyCharacterDefinition.generated.h"

class UAnimInstance;
class UAnimSequence;
class UAnimSequenceBase;
class UMaterialInterface;
class USkeletalMesh;
class USkeletalMeshComponent;

UENUM(BlueprintType)
enum class EAnifyLocomotion : uint8
{
	Idle, Walk, Run, Stop, JumpStart, FallLoop, Land, CrouchIdle, CrouchWalk, Seated
};

/** In-place clip for one locomotion state. */
USTRUCT(BlueprintType)
struct FAnifyLocomotionClip
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	TObjectPtr<UAnimSequenceBase> Sequence;

	/** Speed in cm/s the feet cover at play rate 1. Zero plays the clip at its authored rate. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	float GroundSpeed = 0.0f;
};

/** One-shot animation, started by name through AAnifyApartmentCharacter::PlayCharacterAction. */
USTRUCT(BlueprintType)
struct FAnifyCharacterAction
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	TObjectPtr<UAnimSequence> Sequence;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	bool bUseRootMotion = true;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	float BlendIn = 0.1f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	float BlendOut = 0.2f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	bool bInterruptibleByMove = true;
};

/** Bones a foot's contact shadow follows. */
USTRUCT(BlueprintType)
struct FAnifyCharacterFoot
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	FName Ankle;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	FName Ball;
};

/** Extra skeletal mesh that follows the main mesh, with its own render flags (e.g. a CustomDepth-only shadow caster). */
USTRUCT(BlueprintType)
struct FAnifyCharacterPart
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	TObjectPtr<USkeletalMesh> Mesh;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	bool bLeaderPose = true;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	bool bRenderInMainPass = true;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	bool bRenderInDepthPass = true;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	bool bRenderCustomDepth = false;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Part")
	bool bCastShadow = true;
};

/** Everything that makes a playable character: meshes, animation, collision, locomotion speeds and camera framing. */
UCLASS(BlueprintType)
class ANIFYUE_API UAnifyCharacterDefinition : public UPrimaryDataAsset
{
	GENERATED_BODY()

public:
	UAnifyCharacterDefinition();

	TArray<TObjectPtr<USkeletalMeshComponent>> AttachParts(USkeletalMeshComponent* Body) const;

	/** The state's own clip. Otherwise Walk for moving states and Idle for the rest. */
	const FAnifyLocomotionClip* FindClip(EAnifyLocomotion State) const;

	/** Soles at the mesh origin. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	TObjectPtr<USkeletalMesh> Mesh;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	TArray<FAnifyCharacterPart> Parts;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	TMap<FName, TObjectPtr<UMaterialInterface>> SlotOverlays;

	/** Left, then right. Contact shadows stay hidden when empty. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	TArray<FAnifyCharacterFoot> Feet;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	FVector MeshRelativeLocation = FVector(0.0f, 0.0f, -90.0f);

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Mesh")
	FRotator MeshRelativeRotation = FRotator(0.0f, -90.0f, 0.0f);

	/** Defaults to UAnifyCharacterAnimInstance, which plays Locomotion and Actions. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	TSubclassOf<UAnimInstance> AnimClass;

	/** Idle and Walk are enough. Every other state is optional. */
	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	TMap<EAnifyLocomotion, FAnifyLocomotionClip> Locomotion;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Animation")
	TMap<FName, FAnifyCharacterAction> Actions;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Collision")
	float CapsuleRadius = 34.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Collision")
	float CapsuleHalfHeight = 90.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Locomotion")
	float WalkSpeed = 200.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Locomotion")
	float RunSpeed = 600.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Locomotion")
	float SprintSpeed = 850.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Locomotion")
	float CrouchSpeed = 180.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Locomotion")
	float JumpZVelocity = 480.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Interaction")
	float SitDropZ = -22.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Interaction")
	float LieDropZ = -18.0f;

	UPROPERTY(EditAnywhere, BlueprintReadOnly, Category = "Camera")
	FVector CameraSocketOffset = FVector(0.0f, 22.0f, 56.0f);
};

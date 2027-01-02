// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "AnifyApartmentTypes.h"
#include "AnifyApartmentCharacter.generated.h"

class UCameraComponent;

/**
 * Character for the apartment scene: the resident, and the base of the first-person visitor.
 * Implements a 3-tier gait (Walk/Run/Sprint + Crouch) and movement from every input device.
 */
UCLASS()
class ANIFYUE_API AAnifyApartmentCharacter : public ACharacter
{
	GENERATED_BODY()

public:
	const class UAnifyCharacterDefinition* GetDefinition() const { return Definition; }
	explicit AAnifyApartmentCharacter(const FObjectInitializer& ObjectInitializer = FObjectInitializer::Get());

	virtual void PostInitializeComponents() override;
	virtual void BeginPlay() override;
	virtual void Tick(float DeltaSeconds) override;

	/** Movement input from KBM or Gamepad (Right = X, Forward = Y) */
	void HandleMoveInput(const FVector2D& InputVector);

	/** Look input from Mouse or Gamepad (Yaw = X, Pitch = Y, already scaled) */
	void HandleLookInput(const FVector2D& LookDelta);

	UFUNCTION(BlueprintCallable, Category = "Animation")
	bool PlayCharacterAction(FName ActionName);

	void StartSprint();
	void StopSprint();
	void ToggleWalkRun();
	void ToggleCrouchState();
	void StartJumpInput();
	void StopJumpInput();

	void ResetToEntryway(const FTransform& EntryTransform);

	void SetFieldOfView(float Degrees);
	void SetWalking(bool bWalk) { bWalkModeToggled = bWalk; }

	UFUNCTION(BlueprintPure, Category = "Locomotion")
	EAnifyGaitMode GetCurrentGait() const { return CurrentGait; }

protected:
	bool bFirstPerson = false;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Camera")
	TObjectPtr<UCameraComponent> FollowCamera;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Locomotion")
	float WalkSpeed = 200.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Locomotion")
	float RunSpeed = 460.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Locomotion")
	float SprintSpeed = 680.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Locomotion")
	float CrouchMoveSpeed = 180.0f;

private:
	UPROPERTY(Transient)
	TObjectPtr<class UAnifyCharacterDefinition> Definition;

	/** Applies UAnifyCharacterSettings::DefaultCharacter: meshes, animation, capsule and speeds. */
	void ApplyCharacterDefinition();
	void UpdateGaitAndSpeed(float DeltaSeconds);

	EAnifyGaitMode CurrentGait = EAnifyGaitMode::Run;
	bool bWalkModeToggled = false;
	bool bSprintHeld = false;
};

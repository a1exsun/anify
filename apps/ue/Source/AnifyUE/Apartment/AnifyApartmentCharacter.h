// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Character.h"
#include "AnifyApartmentTypes.h"
#include "AnifyApartmentCharacter.generated.h"

class USpringArmComponent;
class UCameraComponent;
class AAnifyApartmentInteractable;

/**
 * Third-person character for the apartment scene.
 * Implements a 3-tier gait (Walk/Run/Sprint + Crouch), indoor-aware smooth
 * orbiting/zooming camera with wall-proximity mesh fade/hide, auto-follow camera,
 * furniture sit/stand interaction, and KBM + Gamepad movement.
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

	/** Camera zoom delta (+1 zoom in / -1 zoom out) */
	void HandleZoomInput(float ZoomAxis);

	UFUNCTION(BlueprintCallable, Category = "Animation")
	bool PlayCharacterAction(FName ActionName);

	void StartSprint();
	void StopSprint();
	void ToggleWalkRun();
	void ToggleCrouchState();
	void StartJumpInput();
	void StopJumpInput();
	FText TriggerInteract();

	void SitOnInteractable(AAnifyApartmentInteractable* Target);
	void StandUpFromSeat();
	void ResetToEntryway(const FTransform& EntryTransform);

	void ApplyCameraAndControlSettings(const FAnifyApartmentSettingsData& Settings, bool bSnapZoomToDefault = false);

	UFUNCTION(BlueprintPure, Category = "Locomotion")
	EAnifyGaitMode GetCurrentGait() const { return CurrentGait; }

	UFUNCTION(BlueprintPure, Category = "Interaction")
	bool IsSeated() const { return SeatedInteractable.IsValid(); }

	UFUNCTION(BlueprintPure, Category = "Interaction")
	AAnifyApartmentInteractable* GetFocusedInteractable() const { return FocusedInteractable.Get(); }

	USpringArmComponent* GetCameraBoom() const { return CameraBoom; }
	UCameraComponent* GetFollowCamera() const { return FollowCamera; }

protected:
	bool bFirstPerson = false;
	UPROPERTY(VisibleAnywhere, BlueprintReadOnly, Category = "Camera")
	TObjectPtr<USpringArmComponent> CameraBoom;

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

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	FAnifyIndoorCameraConfig CameraConfig;


private:
	UPROPERTY(Transient)
	TObjectPtr<class UAnifyCharacterDefinition> Definition;

	/** Applies UAnifyCharacterSettings::DefaultCharacter: meshes, animation, capsule, speeds and camera framing. */
	void ApplyCharacterDefinition();
	void UpdateGaitAndSpeed(float DeltaSeconds);
	void UpdateCameraBehavior(float DeltaSeconds);
	void UpdateFocusedInteractable();

	EAnifyGaitMode CurrentGait = EAnifyGaitMode::Run;
	bool bWalkModeToggled = false;
	bool bSprintHeld = false;
	bool bAutoFollowCamera = true;
	bool bMeshHiddenByProximity = false;

	float DesiredArmLength = 280.0f;
	float TimeSinceManualLook = 10.0f;
	float InteractScanAccumulator = 0.0f;
	FVector2D LastMoveInput = FVector2D::ZeroVector;
	FVector DefaultMeshRelativeLocation = FVector(0.0f, 0.0f, -90.0f);
	float SitDropZ = -22.0f;
	float LieDropZ = -18.0f;

	/** Attached parts from the character definition; hidden together with the main mesh. */
	UPROPERTY(Transient)
	TArray<TObjectPtr<USkeletalMeshComponent>> PartComponents;

	TWeakObjectPtr<AAnifyApartmentInteractable> FocusedInteractable;
	TWeakObjectPtr<AAnifyApartmentInteractable> SeatedInteractable;
};

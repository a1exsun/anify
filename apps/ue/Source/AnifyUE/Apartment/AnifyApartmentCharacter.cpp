// Copyright Anify. All Rights Reserved.

#include "AnifyApartmentCharacter.h"
#include "AnifyCharacterMeshComponent.h"
#include "AnifyCharacterDefinition.h"
#include "AnifyCharacterAnimInstance.h"
#include "AnifyCharacterSettings.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"

AAnifyApartmentCharacter::AAnifyApartmentCharacter(const FObjectInitializer& ObjectInitializer)
	: Super(ObjectInitializer.SetDefaultSubobjectClass<UAnifyCharacterMeshComponent>(ACharacter::MeshComponentName))
{
	PrimaryActorTick.bCanEverTick = true;

	// Standard human capsule proportioned for indoor doorways & loft stairs
	GetCapsuleComponent()->InitCapsuleSize(34.0f, 90.0f);

	// The body turns with its movement, not with the view.
	bUseControllerRotationPitch = false;
	bUseControllerRotationYaw = false;
	bUseControllerRotationRoll = false;

	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	MoveComp->bOrientRotationToMovement = true;
	MoveComp->RotationRate = FRotator(0.0f, 540.0f, 0.0f);
	MoveComp->JumpZVelocity = 480.0f;
	MoveComp->AirControl = 0.35f;
	MoveComp->MaxWalkSpeed = RunSpeed;
	MoveComp->MaxWalkSpeedCrouched = CrouchMoveSpeed;
	MoveComp->MinAnalogWalkSpeed = 40.0f;
	MoveComp->BrakingDecelerationWalking = 2200.0f;
	MoveComp->BrakingDecelerationFalling = 1400.0f;
	MoveComp->MaxStepHeight = 45.0f;
	MoveComp->SetWalkableFloorAngle(50.0f);
	MoveComp->NavAgentProps.bCanCrouch = true;
	MoveComp->SetCrouchedHalfHeight(62.0f);

	FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
	FollowCamera->SetupAttachment(RootComponent);
	FollowCamera->FieldOfView = 78.0f;
}

void AAnifyApartmentCharacter::PostInitializeComponents()
{
	Super::PostInitializeComponents();
	if (!bFirstPerson)
	{
		ApplyCharacterDefinition();
	}
}

void AAnifyApartmentCharacter::ApplyCharacterDefinition()
{
	Definition = GetDefault<UAnifyCharacterSettings>()->DefaultCharacter.LoadSynchronous();
	if (!Definition || !Definition->Mesh)
	{
		UE_LOG(LogTemp, Error, TEXT("AnifyCharacterSettings.DefaultCharacter is missing or has no mesh"));
		return;
	}

	GetCapsuleComponent()->SetCapsuleSize(Definition->CapsuleRadius, Definition->CapsuleHalfHeight);
	USkeletalMeshComponent* Body = GetMesh();
	Body->SetSkeletalMesh(Definition->Mesh);
	Body->SetRelativeLocationAndRotation(Definition->MeshRelativeLocation, Definition->MeshRelativeRotation);
	Body->SetAnimInstanceClass(Definition->AnimClass);

	Definition->AttachParts(Body);

	WalkSpeed = Definition->WalkSpeed;
	RunSpeed = Definition->RunSpeed;
	SprintSpeed = Definition->SprintSpeed;
	CrouchMoveSpeed = Definition->CrouchSpeed;
	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	MoveComp->MaxWalkSpeed = RunSpeed;
	MoveComp->MaxWalkSpeedCrouched = CrouchMoveSpeed;
	MoveComp->JumpZVelocity = Definition->JumpZVelocity;
}

void AAnifyApartmentCharacter::BeginPlay()
{
	Super::BeginPlay();

	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (PC->PlayerCameraManager)
		{
			PC->PlayerCameraManager->ViewPitchMin = -62.0f;
			PC->PlayerCameraManager->ViewPitchMax = 72.0f;
		}
	}
}

void AAnifyApartmentCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	UpdateGaitAndSpeed(DeltaSeconds);
}

void AAnifyApartmentCharacter::HandleMoveInput(const FVector2D& InputVector)
{
	if (InputVector.IsNearlyZero(0.05f))
	{
		return;
	}

	if (auto* Anim = Cast<UAnifyCharacterAnimInstance>(GetMesh()->GetAnimInstance())) Anim->InterruptAction();

	if (Controller != nullptr)
	{
		const FRotator ControlRot = Controller->GetControlRotation();
		const FRotator YawRot(0.0f, ControlRot.Yaw, 0.0f);

		const FVector ForwardDir = FRotationMatrix(YawRot).GetUnitAxis(EAxis::X);
		const FVector RightDir = FRotationMatrix(YawRot).GetUnitAxis(EAxis::Y);

		AddMovementInput(ForwardDir, InputVector.Y);
		AddMovementInput(RightDir, InputVector.X);
	}
}

void AAnifyApartmentCharacter::HandleLookInput(const FVector2D& LookDelta)
{
	if (Controller != nullptr && !LookDelta.IsNearlyZero(0.0001f))
	{
		AddControllerYawInput(LookDelta.X);
		AddControllerPitchInput(LookDelta.Y);
	}
}

void AAnifyApartmentCharacter::StartSprint()
{
	bSprintHeld = true;
	if (bIsCrouched)
	{
		UnCrouch();
	}
}

void AAnifyApartmentCharacter::StopSprint()
{
	bSprintHeld = false;
}

void AAnifyApartmentCharacter::ToggleWalkRun()
{
	bWalkModeToggled = !bWalkModeToggled;
	if (bWalkModeToggled && bIsCrouched)
	{
		UnCrouch();
	}
}

void AAnifyApartmentCharacter::ToggleCrouchState()
{
	if (bIsCrouched)
	{
		UnCrouch();
	}
	else
	{
		bSprintHeld = false;
		Crouch();
	}
}

void AAnifyApartmentCharacter::StartJumpInput()
{
	if (bIsCrouched)
	{
		UnCrouch();
	}
	Jump();
}

void AAnifyApartmentCharacter::StopJumpInput()
{
	StopJumping();
}

void AAnifyApartmentCharacter::ResetToEntryway(const FTransform& EntryTransform)
{
	if (bIsCrouched)
	{
		UnCrouch();
	}

	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->StopMovementImmediately();
	}

	SetActorLocationAndRotation(
		EntryTransform.GetLocation(),
		EntryTransform.GetRotation().Rotator(),
		false, nullptr, ETeleportType::TeleportPhysics);

	if (Controller)
	{
		FRotator NewControlRot = EntryTransform.GetRotation().Rotator();
		NewControlRot.Pitch = -8.0f;
		NewControlRot.Roll = 0.0f;
		Controller->SetControlRotation(NewControlRot);
	}
}

void AAnifyApartmentCharacter::ApplyCameraAndControlSettings(const FAnifyApartmentSettingsData& Settings)
{
	if (FollowCamera)
	{
		FollowCamera->FieldOfView = FMath::Clamp(Settings.CameraFOV, 60.0f, 110.0f);
	}

	bWalkModeToggled = Settings.bDefaultWalkMode;
}

void AAnifyApartmentCharacter::UpdateGaitAndSpeed(float DeltaSeconds)
{
	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	if (!MoveComp)
	{
		return;
	}

	float TargetSpeed = RunSpeed;
	if (bIsCrouched)
	{
		CurrentGait = EAnifyGaitMode::Crouch;
		TargetSpeed = CrouchMoveSpeed;
	}
	else if (bSprintHeld && GetVelocity().Size2D() > 30.0f)
	{
		CurrentGait = EAnifyGaitMode::Sprint;
		TargetSpeed = SprintSpeed;
	}
	else if (bWalkModeToggled)
	{
		CurrentGait = EAnifyGaitMode::Walk;
		TargetSpeed = WalkSpeed;
	}
	else
	{
		CurrentGait = EAnifyGaitMode::Run;
		TargetSpeed = RunSpeed;
	}

	MoveComp->MaxWalkSpeed = FMath::FInterpTo(MoveComp->MaxWalkSpeed, TargetSpeed, DeltaSeconds, 10.0f);
}

bool AAnifyApartmentCharacter::PlayCharacterAction(FName ActionName)
{
	auto* Anim = Cast<UAnifyCharacterAnimInstance>(GetMesh()->GetAnimInstance());
	const FAnifyCharacterAction* Action = Definition ? Definition->Actions.Find(ActionName) : nullptr;
	return Anim && Action && Anim->PlayAction(*Action);
}

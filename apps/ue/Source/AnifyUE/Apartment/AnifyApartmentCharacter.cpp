// Copyright Anify. All Rights Reserved.

#include "AnifyApartmentCharacter.h"
#include "AnifyCharacterMeshComponent.h"
#include "AnifyApartmentInteractable.h"
#include "AnifyCharacterDefinition.h"
#include "AnifyCharacterAnimInstance.h"
#include "HAL/IConsoleManager.h"
#include "Kismet/GameplayStatics.h"
#include "AnifyCharacterSettings.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "EngineUtils.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"

AAnifyApartmentCharacter::AAnifyApartmentCharacter(const FObjectInitializer& ObjectInitializer)
	: Super(ObjectInitializer.SetDefaultSubobjectClass<UAnifyCharacterMeshComponent>(ACharacter::MeshComponentName))
{
	PrimaryActorTick.bCanEverTick = true;

	// Standard human capsule proportioned for indoor doorways & loft stairs
	GetCapsuleComponent()->InitCapsuleSize(34.0f, 90.0f);

	// Third-person camera orbits freely around character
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

	// Indoor-tuned spring arm
	CameraBoom = CreateDefaultSubobject<USpringArmComponent>(TEXT("CameraBoom"));
	CameraBoom->SetupAttachment(RootComponent);
	CameraBoom->TargetArmLength = CameraConfig.DefaultArmLength;
	CameraBoom->SocketOffset = CameraConfig.SocketOffset;
	CameraBoom->bUsePawnControlRotation = true;
	CameraBoom->bDoCollisionTest = true;
	CameraBoom->ProbeSize = 14.0f;
	CameraBoom->bEnableCameraLag = true;
	CameraBoom->CameraLagSpeed = CameraConfig.CameraLagSpeed;
	CameraBoom->CameraLagMaxDistance = CameraConfig.CameraLagMaxDistance;
	CameraBoom->bEnableCameraRotationLag = true;
	CameraBoom->CameraRotationLagSpeed = CameraConfig.CameraRotationLagSpeed;

	FollowCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("FollowCamera"));
	FollowCamera->SetupAttachment(CameraBoom, USpringArmComponent::SocketName);
	FollowCamera->bUsePawnControlRotation = false;
	FollowCamera->FieldOfView = 78.0f;

	DesiredArmLength = CameraConfig.DefaultArmLength;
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
	DefaultMeshRelativeLocation = Definition->MeshRelativeLocation;
	Body->SetAnimInstanceClass(Definition->AnimClass);

	PartComponents = Definition->AttachParts(Body);

	WalkSpeed = Definition->WalkSpeed;
	RunSpeed = Definition->RunSpeed;
	SprintSpeed = Definition->SprintSpeed;
	CrouchMoveSpeed = Definition->CrouchSpeed;
	SitDropZ = Definition->SitDropZ;
	LieDropZ = Definition->LieDropZ;
	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	MoveComp->MaxWalkSpeed = RunSpeed;
	MoveComp->MaxWalkSpeedCrouched = CrouchMoveSpeed;
	MoveComp->JumpZVelocity = Definition->JumpZVelocity;
	CameraConfig.SocketOffset = Definition->CameraSocketOffset;
	CameraBoom->SocketOffset = Definition->CameraSocketOffset;
}

void AAnifyApartmentCharacter::BeginPlay()
{
	Super::BeginPlay();

	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (PC->PlayerCameraManager)
		{
			PC->PlayerCameraManager->ViewPitchMin = CameraConfig.ViewPitchMin;
			PC->PlayerCameraManager->ViewPitchMax = CameraConfig.ViewPitchMax;
		}
	}
}

void AAnifyApartmentCharacter::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);

	TimeSinceManualLook += DeltaSeconds;

	UpdateGaitAndSpeed(DeltaSeconds);
	UpdateCameraBehavior(DeltaSeconds);

	InteractScanAccumulator += DeltaSeconds;
	if (InteractScanAccumulator >= 0.08f)
	{
		InteractScanAccumulator = 0.0f;
		UpdateFocusedInteractable();
	}

	// Reset per-frame input tracker after camera auto-follow check
	LastMoveInput = FVector2D::ZeroVector;
}

void AAnifyApartmentCharacter::HandleMoveInput(const FVector2D& InputVector)
{
	if (InputVector.IsNearlyZero(0.05f))
	{
		return;
	}

	// Moving stands up from seated furniture
	if (IsSeated())
	{
		StandUpFromSeat();
	}

	if (auto* Anim = Cast<UAnifyCharacterAnimInstance>(GetMesh()->GetAnimInstance())) Anim->InterruptAction();
	LastMoveInput = InputVector;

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
		TimeSinceManualLook = 0.0f;
		AddControllerYawInput(LookDelta.X);
		AddControllerPitchInput(LookDelta.Y);
	}
}

void AAnifyApartmentCharacter::HandleZoomInput(float ZoomAxis)
{
	if (FMath::IsNearlyZero(ZoomAxis))
	{
		return;
	}

	// Scroll up (+1) zooms in (shorter arm); scroll down (-1) zooms out
	DesiredArmLength = FMath::Clamp(
		DesiredArmLength - ZoomAxis * CameraConfig.ZoomStep,
		CameraConfig.MinArmLength,
		CameraConfig.MaxArmLength);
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
	if (IsSeated())
	{
		StandUpFromSeat();
		return;
	}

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
	if (IsSeated())
	{
		StandUpFromSeat();
		return;
	}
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

FText AAnifyApartmentCharacter::TriggerInteract()
{
	if (IsSeated() && SeatedInteractable.IsValid())
	{
		return SeatedInteractable->ExecuteInteraction(this);
	}

	UpdateFocusedInteractable();
	if (FocusedInteractable.IsValid())
	{
		return FocusedInteractable->ExecuteInteraction(this);
	}

	return FText::GetEmpty();
}

void AAnifyApartmentCharacter::SitOnInteractable(AAnifyApartmentInteractable* Target)
{
	if (!Target)
	{
		return;
	}

	if (bIsCrouched)
	{
		UnCrouch();
	}

	SeatedInteractable = Target;
	bSprintHeld = false;

	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->StopMovementImmediately();
		MoveComp->SetMovementMode(MOVE_None);
	}

	GetCapsuleComponent()->SetCollisionEnabled(ECollisionEnabled::NoCollision);

	const FTransform SeatXf = Target->GetSeatWorldTransform();
	SetActorLocationAndRotation(SeatXf.GetLocation(), SeatXf.GetRotation().Rotator(), false, nullptr, ETeleportType::TeleportPhysics);

	// Gently lower mesh slightly so resting/sitting reads cleanly
	if (GetMesh())
	{
		const float DropZ = (Target->InteractionType == EAnifyInteractableType::BedRest) ? LieDropZ : SitDropZ;
		GetMesh()->SetRelativeLocation(DefaultMeshRelativeLocation + FVector(0.0f, 0.0f, DropZ));
	}
}

void AAnifyApartmentCharacter::StandUpFromSeat()
{
	if (!SeatedInteractable.IsValid())
	{
		return;
	}

	const FTransform StandXf = SeatedInteractable->GetStandUpWorldTransform();
	SeatedInteractable.Reset();

	if (GetMesh())
	{
		GetMesh()->SetRelativeLocation(DefaultMeshRelativeLocation);
	}

	GetCapsuleComponent()->SetCollisionEnabled(ECollisionEnabled::QueryAndPhysics);
	SetActorLocationAndRotation(StandXf.GetLocation(), StandXf.GetRotation().Rotator(), false, nullptr, ETeleportType::TeleportPhysics);

	if (UCharacterMovementComponent* MoveComp = GetCharacterMovement())
	{
		MoveComp->SetMovementMode(MOVE_Walking);
	}
}

void AAnifyApartmentCharacter::ResetToEntryway(const FTransform& EntryTransform)
{
	if (IsSeated())
	{
		StandUpFromSeat();
	}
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

void AAnifyApartmentCharacter::ApplyCameraAndControlSettings(const FAnifyApartmentSettingsData& Settings, bool bSnapZoomToDefault)
{
	CameraConfig.DefaultArmLength = FMath::Clamp(Settings.DefaultCameraDistance, CameraConfig.MinArmLength, CameraConfig.MaxArmLength);
	if (bSnapZoomToDefault)
	{
		DesiredArmLength = CameraConfig.DefaultArmLength;
	}

	if (FollowCamera)
	{
		FollowCamera->FieldOfView = FMath::Clamp(Settings.CameraFOV, 60.0f, 110.0f);
	}

	bAutoFollowCamera = Settings.bAutoFollowCamera;
	bWalkModeToggled = Settings.bDefaultWalkMode;
}

void AAnifyApartmentCharacter::UpdateGaitAndSpeed(float DeltaSeconds)
{
	UCharacterMovementComponent* MoveComp = GetCharacterMovement();
	if (!MoveComp || IsSeated())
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

void AAnifyApartmentCharacter::UpdateCameraBehavior(float DeltaSeconds)
{
	if (!CameraBoom || !FollowCamera || bFirstPerson)
	{
		return;
	}

	// Subtle extra pull-back during sprint for speed sensation
	const float SprintBonus = (CurrentGait == EAnifyGaitMode::Sprint) ? 34.0f : 0.0f;
	const float GoalArm = FMath::Clamp(DesiredArmLength + SprintBonus, CameraConfig.MinArmLength, CameraConfig.MaxArmLength + 40.0f);
	CameraBoom->TargetArmLength = FMath::FInterpTo(CameraBoom->TargetArmLength, GoalArm, DeltaSeconds, CameraConfig.ArmLengthInterpSpeed);

	// Compact rooms can push the camera into the body
	const float ActualCameraDist = FVector::Dist(FollowCamera->GetComponentLocation(), GetActorLocation() + FVector(0.0f, 0.0f, 50.0f));
	const bool bShouldHideMesh = (ActualCameraDist < CameraConfig.PlayerHideDistance);
	if (bShouldHideMesh != bMeshHiddenByProximity)
	{
		bMeshHiddenByProximity = bShouldHideMesh;
		if (GetMesh())
		{
			GetMesh()->SetOwnerNoSee(bMeshHiddenByProximity);
		}
		for (USkeletalMeshComponent* Part : PartComponents)
		{
			Part->SetOwnerNoSee(bMeshHiddenByProximity);
		}
	}

	if (bAutoFollowCamera && !IsSeated() && TimeSinceManualLook > 1.15f && Controller != nullptr)
	{
		const FVector Vel2D(GetVelocity().X, GetVelocity().Y, 0.0f);
		// Gently turn camera only when strafing/moving sideways while running forward
		if (Vel2D.Size() > 140.0f && FMath::Abs(LastMoveInput.X) > 0.35f)
		{
			const FRotator ControlRot = Controller->GetControlRotation();
			const float DesiredYaw = Vel2D.Rotation().Yaw;
			const float NewYaw = FMath::RInterpTo(
				FRotator(0.0f, ControlRot.Yaw, 0.0f),
				FRotator(0.0f, DesiredYaw, 0.0f),
				DeltaSeconds,
				1.35f).Yaw;
			Controller->SetControlRotation(FRotator(ControlRot.Pitch, NewYaw, ControlRot.Roll));
		}
	}
}

void AAnifyApartmentCharacter::UpdateFocusedInteractable()
{
	if (IsSeated())
	{
		FocusedInteractable = SeatedInteractable;
		return;
	}

	UWorld* World = GetWorld();
	if (!World)
	{
		FocusedInteractable.Reset();
		return;
	}

	const FVector MyLoc = GetActorLocation();
	const FVector ViewForward = FollowCamera ? FollowCamera->GetForwardVector() : GetActorForwardVector();

	AAnifyApartmentInteractable* BestActor = nullptr;
	float BestScore = TNumericLimits<float>::Max();

	for (TActorIterator<AAnifyApartmentInteractable> It(World); It; ++It)
	{
		AAnifyApartmentInteractable* Candidate = *It;
		if (!Candidate)
		{
			continue;
		}

		const FVector ToCand = Candidate->GetActorLocation() - MyLoc;
		const float Dist = ToCand.Size();
		if (Dist > Candidate->InteractionRadius + 40.0f)
		{
			continue;
		}

		// Favor interactables in front of the camera/character
		const float FacingDot = FVector::DotProduct(ViewForward.GetSafeNormal(), ToCand.GetSafeNormal());
		const float Score = Dist - FacingDot * 65.0f;
		if (Score < BestScore)
		{
			BestScore = Score;
			BestActor = Candidate;
		}
	}

	FocusedInteractable = BestActor;
}

bool AAnifyApartmentCharacter::PlayCharacterAction(FName ActionName)
{
	auto* Anim = Cast<UAnifyCharacterAnimInstance>(GetMesh()->GetAnimInstance());
	const FAnifyCharacterAction* Action = Definition ? Definition->Actions.Find(ActionName) : nullptr;
	return Anim && Action && Anim->PlayAction(*Action);
}

static FAutoConsoleCommandWithWorldAndArgs GAnifyPlayAction(
	TEXT("Anify.PlayAction"), TEXT("Play a named apartment character action"),
	FConsoleCommandWithWorldAndArgsDelegate::CreateLambda([](const TArray<FString>& Args, UWorld* World)
	{
		auto* Pawn = Cast<AAnifyApartmentCharacter>(UGameplayStatics::GetPlayerCharacter(World, 0));
		if (!Pawn || Args.Num() != 1 || !Pawn->PlayCharacterAction(FName(Args[0])))
			UE_LOG(LogTemp, Warning, TEXT("Anify.PlayAction rejected"));
	}));

// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "AnifyApartmentTypes.generated.h"

/**
 * Character locomotion gait modes.
 */
UENUM(BlueprintType)
enum class EAnifyGaitMode : uint8
{
	Walk UMETA(DisplayName = "Walk"),
	Run UMETA(DisplayName = "Run"),
	Sprint UMETA(DisplayName = "Sprint"),
	Crouch UMETA(DisplayName = "Crouch")
};

/**
 * Active input device class for dynamic HUD prompts.
 */
UENUM(BlueprintType)
enum class EAnifyInputDeviceType : uint8
{
	KeyboardMouse UMETA(DisplayName = "Keyboard & Mouse"),
	Gamepad UMETA(DisplayName = "Gamepad"),
	Touch UMETA(DisplayName = "Touch")
};

/**
 * Supported apartment prop interactions.
 */
UENUM(BlueprintType)
enum class EAnifyInteractableType : uint8
{
	Sit UMETA(DisplayName = "Sit"),
	BedRest UMETA(DisplayName = "Bed Rest"),
};

/**
 * Indoor third-person camera profile.
 */
USTRUCT(BlueprintType)
struct FAnifyIndoorCameraConfig
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float DefaultArmLength = 280.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float MinArmLength = 135.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float MaxArmLength = 450.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float ZoomStep = 32.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float ArmLengthInterpSpeed = 10.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float ViewPitchMin = -62.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float ViewPitchMax = 72.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	FVector SocketOffset = FVector(0.0f, 22.0f, 56.0f);

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float CameraLagSpeed = 10.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float CameraRotationLagSpeed = 14.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float CameraLagMaxDistance = 55.0f;

	/** Hides character mesh when indoor walls push the camera very close. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float PlayerHideDistance = 76.0f;
};

/**
 * Persisted player settings for camera, controls, display, and apartment ambiance.
 */
USTRUCT(BlueprintType)
struct FAnifyApartmentSettingsData
{
	GENERATED_BODY()

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	float YawSensitivity = 1.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	float PitchSensitivity = 1.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	float GamepadTurnRate = 135.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	bool bInvertX = false;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	bool bInvertY = false;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float DefaultCameraDistance = 280.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	float CameraFOV = 78.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Camera")
	bool bAutoFollowCamera = true;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	bool bDefaultWalkMode = false;

	/** 0=Low, 1=Medium, 2=High, 3=Epic */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	int32 GraphicsQuality = 2;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	bool bVSync = true;

	/** 0 = Unlimited, otherwise 30 / 60 / 120 */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	int32 FrameRateLimit = 60;
};

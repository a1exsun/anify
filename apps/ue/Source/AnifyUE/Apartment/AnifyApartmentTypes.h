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
 * Player settings for camera, controls and display. The embedding page keeps them.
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
	float CameraFOV = 78.0f;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Controls")
	bool bDefaultWalkMode = false;

	/** Index into the presets of the player controller, from 0 to 2. */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	int32 GraphicsQuality = 0;

	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	bool bVSync = true;

	/** 0 = Unlimited, otherwise 30 / 60 / 120 */
	UPROPERTY(EditAnywhere, BlueprintReadWrite, Category = "Display")
	int32 FrameRateLimit = 120;
};

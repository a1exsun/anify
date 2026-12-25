// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/PlayerController.h"
#include "AnifyApartmentTypes.h"
#include "SceneBridge.h"
#include "AnifyApartmentPlayerController.generated.h"

class UInputMappingContext;
class UInputAction;
struct FInputActionValue;
class SAnifySettingsMenuWidget;
class SAnifyApartmentTouchWidget;
class SSceneMenuWidget;
class SWidget;

/**
 * PlayerController for the apartment scene.
 * Routes keyboard, gamepad and touch input to the apartment character and hosts the Slate UI.
 */
UCLASS()
class ANIFYUE_API AAnifyApartmentPlayerController : public APlayerController
{
	GENERATED_BODY()

public:
	AAnifyApartmentPlayerController();

	virtual void BeginPlay() override;
	virtual void EndPlay(const EEndPlayReason::Type EndPlayReason) override;
	virtual void SetupInputComponent() override;
	virtual void Tick(float DeltaTime) override;
	virtual void PlayerTick(float DeltaTime) override;
	virtual void PostProcessInput(float DeltaTime, bool bGamePaused) override;
	virtual void FlushPressedKeys() override;
	virtual bool InputKey(const FInputKeyEventArgs& Params) override;

	// Settings & UI queries
	const FAnifyApartmentSettingsData& GetSettings() const { return SettingsData; }
	EAnifyInputDeviceType GetActiveInputDevice() const { return ActiveInputDevice; }
	bool IsTouchInput() const { return ActiveInputDevice == EAnifyInputDeviceType::Touch; }
	FText GetInteractionPrompt() const;
	bool IsSettingsMenuOpen() const { return bSettingsMenuOpen; }
	bool IsGameMenuOpen() const { return bGameMenuOpen; }
	bool IsScenePaused() const { return bScenePaused; }
	/** A menu or the embedding page has the player's attention. */
	bool IsInputBlocked() const { return bSettingsMenuOpen || bGameMenuOpen || bScenePaused; }
	bool IsCursorFreeMode() const { return bAltCursorMode; }
	void ApplySolacePreset(int32 Index) const;
	static int32 PhoneScenePercent(int32 Index);
	bool IsHUDVisible() const { return bHUDVisible; }
	FText GetToastMessage() const { return ToastMessage; }
	float GetToastAlpha() const;

	// Actions invoked by input or Slate UI
	void SetSettingsMenuOpen(bool bOpen);
	void ToggleSettingsMenu();
	void SetGameMenuOpen(bool bOpen);
	void ToggleHUDVisibility();
	void UpdateSettings(const FAnifyApartmentSettingsData& NewSettings, bool bSnapZoom = false);
	void ResetSettingsToDefault();
	void ResetPlayerPosition();
	void QuitApplication();
	void ShowToast(const FText& Message, float Duration = 2.6f);

	// Requests from the embedding page
	void OfferScenePoints(const TArray<FScenePoint>& Points);
	void OpenScenePoint(const FString& PointId);
	void SetScenePaused(bool bPause);
	bool EnterAt(const FString& StandId);

private:
	friend class SAnifyApartmentTouchWidget;

	void SetActiveInputDevice(EAnifyInputDeviceType Device);
	FMargin GetWebSafeArea() const;
	float GetUIScale() const;
	void ApplyMove(FVector2D Direction);
	void ApplyLook(FVector2D Delta);
	void ApplyZoom(float Amount);

	void BuildRuntimeInputMappings();
	void LoadSettingsFromConfig();
	void SaveSettingsToConfig() const;
	void ApplySettingsToWorld(bool bSnapZoom, const FAnifyApartmentSettingsData* Previous = nullptr);
	void RefreshInputMode();
	void MountUI();
	void UnmountUI();

	// Enhanced Input callbacks
	void OnMove(const FInputActionValue& Value);
	void OnLookMouse(const FInputActionValue& Value);
	void OnLookGamepad(const FInputActionValue& Value);
	void OnZoom(const FInputActionValue& Value);
	void OnJumpStarted();
	void OnJumpCompleted();
	void OnSprintStarted();
	void OnSprintCompleted();
	void OnWalkRunToggle();
	void OnCrouchToggle();
	void OnInteract();
	void OnCursorModeStarted();
	void OnCursorModeCompleted();
	void OnPauseMenuPressed();
	void OnToggleHUDPressed();

	// Runtime Enhanced Input assets
	UPROPERTY(Transient)
	TObjectPtr<UInputMappingContext> ApartmentIMC;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Move;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_LookMouse;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_LookGamepad;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Zoom;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Jump;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Sprint;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_WalkRun;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Crouch;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_Interact;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_SwitchMouse;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_PauseMenu;

	UPROPERTY(Transient)
	TObjectPtr<UInputAction> IA_HideHUD;

	FAnifyApartmentSettingsData SettingsData;
#if PLATFORM_MAC
	uint64 MouseCaptureFrame = 0;
#endif
	EAnifyInputDeviceType ActiveInputDevice = EAnifyInputDeviceType::KeyboardMouse;

	bool bSettingsMenuOpen = false;
	bool bGameMenuOpen = false;
	bool bScenePaused = false;
	/** The pointer moved over the host page. Its first move back in the scene is a jump, not a look. */
	bool bIgnoreNextMouseMove = false;
	FVector PausedLocation = FVector::ZeroVector;
	FRotator PausedView = FRotator::ZeroRotator;
	const FSceneStand* LastStand = nullptr;
	bool bAltCursorMode = false;
	bool bHUDVisible = true;

	TWeakObjectPtr<class ASolaceTransit> Transit;
	TWeakObjectPtr<class ASolaceWheel> Wheel;
	TWeakObjectPtr<class AMeridianRoller> Roller;
	TWeakObjectPtr<class AMeridianChime> Chime;
	TArray<TWeakObjectPtr<class AMeridianShuttle>> Shuttles;
	UPROPERTY(Transient)
	TObjectPtr<class ASceneEntrance> Painting;
	UPROPERTY(Transient)
	TObjectPtr<class ASceneEntrance> Cabinet;
	bool bSolaceDisplay = false;
	bool bPhoneDisplay = false;
	double FrameWindowStart = 0.0;
	int32 WindowFrames = 0;
	TSharedPtr<class STextBlock> FrameRateText;

	FText ToastMessage;
	float ToastTimeRemaining = 0.0f;
	float ToastTotalDuration = 2.6f;

	FTransform CachedEntrywayTransform;

	TSharedPtr<SAnifyApartmentTouchWidget> TouchWidget;
	TSharedPtr<SWidget> HUDViewportContainer;
	TSharedPtr<SAnifySettingsMenuWidget> SettingsWidget;
	TSharedPtr<SWidget> SettingsViewportContainer;
	TSharedPtr<SSceneMenuWidget> GameMenuWidget;
	TSharedPtr<SWidget> GameMenuViewportContainer;
};

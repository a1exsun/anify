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
	bool IsTouchInput() const { return ActiveInputDevice == EAnifyInputDeviceType::Touch; }
	FText GetInteractionPrompt() const;
	bool IsSettingsMenuOpen() const { return bSettingsMenuOpen; }
	bool IsGameMenuOpen() const { return bGameMenuOpen; }
	/** A menu, a table game or the embedding page has the player's attention. */
	bool IsInputBlocked() const { return bSettingsMenuOpen || bGameMenuOpen || bScenePaused || GetStage(); }
	void ApplySolacePreset(int32 Index) const;
	bool IsHUDVisible() const { return bHUDVisible; }

	// Actions invoked by input or Slate UI
	void SetSettingsMenuOpen(bool bOpen);
	void ToggleSettingsMenu();
	/** Lists the points of an entrance, or of the cabinet when none is given. */
	void SetGameMenuOpen(bool bOpen, const class ASceneEntrance* From = nullptr);
	void ToggleHUDVisibility();
	void UpdateSettings(const FAnifyApartmentSettingsData& NewSettings);
	void ResetSettingsToDefault();
	void ResetPlayerPosition();
	void QuitApplication();

	// Requests from the embedding page
	void OfferScenePoints(const TArray<FScenePoint>& Points);
	void OpenScenePoint(const FString& PointId);
	/** Opens a room of the door for a player who came for it, unless they are already busy. */
	void UseDoor(const FString& PointId);
	void SetScenePaused(bool bPause);
	bool EnterAt(const FString& StandId);
	/** The page's answer to OpenScenePoint for a room. An empty model is a failed download. */
	void ReceiveRoom(const struct FSceneRoomPlan& Plan, TConstArrayView<uint8> Glb);
	/** Takes the player into the room, or leaves everything as it is. */
	bool EnterRoom(const FSceneRoomPlan& Plan, TConstArrayView<uint8> Glb);
	void LeaveRoom();
	bool IsInRoom() const;
	/** Lays a table for a game. Returns an empty string, or why everything stays as it is. */
	FString OpenStage(const TArray<FString>& Names, TConstArrayView<uint8> Glb);
	/** Shows the whole table as the game wants it. */
	void ShowStage(const FString& Show);
	void CloseStage();
	class ASceneStage* GetStage() const;
	/** The player chose a piece. An empty id is a tap beside all of them. */
	void PickPiece(const FString& Id);

private:
	friend class SAnifyApartmentTouchWidget;
	friend class SSceneStageWidget;

	void StageKey(const FKey& Key);
	/** Back to the pieces, if there is one to choose. */
	void LeaveButtons();
	void FrameStage() const;

	void SetActiveInputDevice(EAnifyInputDeviceType Device);
	FMargin GetWebSafeArea() const;
	float GetUIScale() const;
	/** A touch screen gives the canvas two pixels per point, also while the player uses a keyboard. */
	bool HasTouchCanvas() const;
	/** The words over a table keep their size when the player changes from touch to keys. */
	float GetStageScale() const;
	void ApplyMove(FVector2D Direction);
	void ApplyLook(FVector2D Delta);

	void BuildRuntimeInputMappings();
	void LoadSettingsFromConfig();
	void SaveSettingsToConfig() const;
	void ApplySettingsToWorld(const FAnifyApartmentSettingsData* Previous = nullptr);
	void RefreshInputMode();
	void MountUI();
	void UnmountUI();

	// Enhanced Input callbacks
	void OnMove(const FInputActionValue& Value);
	void OnLookMouse(const FInputActionValue& Value);
	void OnLookGamepad(const FInputActionValue& Value);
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
	bool bMenuReported = false;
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
	UPROPERTY(Transient)
	TObjectPtr<ASceneEntrance> Door;
	/** The door back, while the player is in a room. */
	UPROPERTY(Transient)
	TObjectPtr<ASceneEntrance> Exit;
	/** The room the page is fetching. */
	FString Opening;
	bool bSolaceDisplay = false;
	bool bPhoneDisplay = false;
	double FrameWindowStart = 0.0;
	int32 WindowFrames = 0;
	TSharedPtr<class STextBlock> FrameRateText;

	FTransform CachedEntrywayTransform;

	TSharedPtr<SAnifyApartmentTouchWidget> TouchWidget;
	TSharedPtr<SWidget> HUDViewportContainer;
	TSharedPtr<SAnifySettingsMenuWidget> SettingsWidget;
	TSharedPtr<SWidget> SettingsViewportContainer;
	TSharedPtr<SSceneMenuWidget> GameMenuWidget;
	TSharedPtr<SWidget> GameMenuViewportContainer;
	TSharedPtr<SWidget> StageWidget;
};

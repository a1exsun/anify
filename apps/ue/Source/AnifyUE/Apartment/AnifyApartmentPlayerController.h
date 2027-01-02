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
class SWidget;

/**
 * PlayerController for the apartment scene.
 * Routes the keyboard, the gamepad and the controls of the embedding page to the apartment character, and tells the page what the player can use.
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
	virtual void UpdateCameraManager(float DeltaSeconds) override;
	virtual bool InputKey(const FInputKeyEventArgs& Params) override;

	// Settings and state
	const FAnifyApartmentSettingsData& GetSettings() const { return SettingsData; }
	bool IsTouchInput() const { return ActiveInputDevice == EAnifyInputDeviceType::Touch; }
	FScenePrompt GetInteractionPrompt() const;
	/** The embedding page, a table game or the computer has the player's attention. */
	bool IsInputBlocked() const;
	void ApplySolacePreset(int32 Index) const;

	void ResetPlayerPosition();

	// Requests from the embedding page
	/** Takes the "settings" message, which scene-bridge.js has checked. */
	void ReceiveSettings(const FString& Text);
	void ApplyPageInput(const FScenePageInput& Input, float DeltaTime);
	/** Gets up from the computer, also while the page holds the scene. */
	void StandUp();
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
	friend class SSceneStageWidget;

	void StageKey(const FKey& Key);
	/** Hands a key of the gamepad to the page, which holds the scene and hears no gamepad. */
	void PausedKey(const FKey& Key) const;
	class FSceneChair* GetChair() const;
	bool CanSit(const APawn& Visitor) const;
	void ShowPrompt() const;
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
	void OnToggleHUDPressed() { bHUDVisible = !bHUDVisible; }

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
	UPROPERTY(Transient)
	TObjectPtr<ASceneEntrance> Bench;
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

	/** The stick of the page after smoothing, and the buttons that are down there. */
	FVector2D PageMove = FVector2D::ZeroVector;
	int32 PageHeld = 0;

	TSharedPtr<SWidget> HUDViewportContainer;
	TSharedPtr<SWidget> StageWidget;
};

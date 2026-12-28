// Copyright Anify. All Rights Reserved.

#include "AnifyApartmentPlayerController.h"
#include "AnifyApartmentCharacter.h"
#include "AnifySuite.h"
#include "SolaceTransit.h"
#include "SolaceWheel.h"
#include "MeridianRoller.h"
#include "MeridianChime.h"
#include "MeridianShuttle.h"
#include "SceneEntrance.h"
#include "SceneRoom.h"
#include "SceneStage.h"
#include "SceneText.h"
#include "UI/SAnifyApartmentTouchWidget.h"
#include "UI/SAnifySettingsMenuWidget.h"
#include "UI/SSceneMenuWidget.h"
#include "UI/SSceneStageWidget.h"

#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/LocalPlayer.h"
#include "EngineUtils.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "Components/CapsuleComponent.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/GameUserSettings.h"
#include "GameFramework/PlayerStart.h"
#include "InputAction.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Misc/ConfigCacheIni.h"
#include "Dom/JsonObject.h"
#include "Misc/FileHelper.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Widgets/Input/SVirtualJoystick.h"
#include "Widgets/Text/STextBlock.h"
#include "Widgets/Layout/SBox.h"
#include "HAL/IConsoleManager.h"
#include "Widgets/Layout/SDPIScaler.h"
#include "Widgets/Layout/SSafeZone.h"
#include "Framework/Application/SlateApplication.h"

#if defined(__EMSCRIPTEN__)
#include "Blueprint/WidgetLayoutLibrary.h"
#include <emscripten/emscripten.h>
#include <atomic>
#endif

namespace
{
	constexpr TCHAR AnifyApartmentConfigSection[] = TEXT("/Script/AnifyUE.AnifyApartmentSettings");

#if defined(__EMSCRIPTEN__)
	std::atomic<uint32> WebInsets{0};
#endif

	struct FSolacePreset
	{
		int32 ScenePercent;
		int32 Anisotropy;
		int32 ShadowSize;
	};

	constexpr FSolacePreset PhonePresets[] = {{60, 4, 512}, {75, 8, 768}, {100, 8, 1024}};
#if PLATFORM_MAC
	constexpr FSolacePreset DesktopPresets[] = {{100, 8, 2048}, {110, 12, 3072}, {120, 16, 4096}};
#else
	constexpr FSolacePreset DesktopPresets[] = {{100, 8, 2048}, {150, 12, 3072}, {200, 16, 4096}};
#endif
	static_assert(UE_ARRAY_COUNT(PhonePresets) == UE_ARRAY_COUNT(DesktopPresets));

	/** The names of the opponents in {"seats": [{"name": ...}]}. */
	TArray<FString> ReadNames(const FString& Text)
	{
		TArray<FString> Names;
		TSharedPtr<FJsonObject> Root;
		const TArray<TSharedPtr<FJsonValue>>* Seats = nullptr;
		if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Root) || !Root || !Root->TryGetArrayField(TEXT("seats"), Seats)) return Names;
		for (const TSharedPtr<FJsonValue>& Seat : *Seats)
		{
			const TSharedPtr<FJsonObject>* Source = nullptr;
			if (Seat && Seat->TryGetObject(Source)) (*Source)->TryGetStringField(TEXT("name"), Names.AddDefaulted_GetRef());
		}
		return Names;
	}
}

AAnifyApartmentPlayerController::AAnifyApartmentPlayerController()
{
	CachedEntrywayTransform = FTransform(FRotator(0.0f, 180.0f, 0.0f), FVector(385.0f, -240.0f, 96.0f));
}

void AAnifyApartmentPlayerController::BeginPlay()
{
	Super::BeginPlay();

	// Cache PlayerStart transform for Reset Position
	if (UWorld* World = GetWorld())
	{
		if (TActorIterator<APlayerStart> It(World); It)
		{
			CachedEntrywayTransform = It->GetActorTransform();
		}
	}

	bSolaceDisplay = IsLocalPlayerController() && GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
#if defined(__EMSCRIPTEN__)
	bPhoneDisplay = bSolaceDisplay && MAIN_THREAD_EM_ASM_INT({
		return /iPhone/.test(navigator.userAgent);
	});
	MAIN_THREAD_EM_ASM({
		Module['canvas'].bindSolaceInsets?.(new Int32Array(HEAP8.buffer, $0, 1));
	}, double(UPTRINT(&WebInsets)));
#elif PLATFORM_IOS
	bPhoneDisplay = true;
#endif
	LoadSettingsFromConfig();
	if (bSolaceDisplay)
	{
		if (TActorIterator<ASolaceTransit> It(GetWorld()); It) Transit = *It;
		if (TActorIterator<ASolaceWheel> It(GetWorld()); It) Wheel = *It;
		if (TActorIterator<AMeridianChime> It(GetWorld()); It) Chime = *It;
		if (TActorIterator<AMeridianRoller> It(GetWorld()); It) Roller = *It;
		for (TActorIterator<AMeridianShuttle> It(GetWorld()); It; ++It) Shuttles.Add(*It);
		const auto Scale = TAttribute<float>::Create(TAttribute<float>::FGetter::CreateUObject(this, &AAnifyApartmentPlayerController::GetUIScale));
		// The moonlit panel on the corridor wall, and the lounge shelves with their boxed sets.
		Painting = GetWorld()->SpawnActor<ASceneEntrance>(FVector(269, 86, 150), FRotator(0, 90, 0));
		Painting->Dress(TEXT("绘画冒险"), Scale);
		Cabinet = GetWorld()->SpawnActor<ASceneEntrance>(FVector(-90, 228, 122), FRotator(0, -90, 0));
		Cabinet->Dress(TEXT("游戏柜"), Scale);
		// The bare wall of the music room, a few steps from the start.
		Door = GetWorld()->SpawnActor<ASceneDoor>(FVector(466, 360, 0), FRotator(0, -90, 0));
		Door->Dress(TEXT("房间"), Scale);
	}
	ApplySettingsToWorld();

	if (IsLocalPlayerController() && FSlateApplication::IsInitialized())
	{
		if (SVirtualJoystick::ShouldDisplayTouchInterface())
		{
			ActiveInputDevice = EAnifyInputDeviceType::Touch;
		}
		MountUI();
		RefreshInputMode();
	}
	if (bSolaceDisplay) SceneBridge::Open();
}

void AAnifyApartmentPlayerController::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
	if (bSolaceDisplay)
	{
		for (const TCHAR* Name : {TEXT("r.SecondaryScreenPercentage.GameViewport"), TEXT("r.ScreenPercentage"),
			TEXT("r.MaxAnisotropy"), TEXT("r.Shadow.MaxCSMResolution"), TEXT("r.Shadow.MaxResolution")
#if PLATFORM_MAC
			, TEXT("r.Shadow.Virtual.SMRT.SamplesPerRayDirectional")
#endif
			})
		{
			if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
			{
				Var->Unset(ECVF_SetByCode, TEXT("SolaceDisplay"));
			}
		}
	}
	UnmountUI();
	Super::EndPlay(EndPlayReason);
}

void AAnifyApartmentPlayerController::SetupInputComponent()
{
	Super::SetupInputComponent();

	if (!IsLocalPlayerController())
	{
		return;
	}

	BuildRuntimeInputMappings();

	if (UEnhancedInputLocalPlayerSubsystem* Subsystem = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(GetLocalPlayer()))
	{
		if (ApartmentIMC)
		{
			Subsystem->AddMappingContext(ApartmentIMC, 10);
		}
	}

	if (UEnhancedInputComponent* EIC = Cast<UEnhancedInputComponent>(InputComponent))
	{
		EIC->BindAction(IA_Move, ETriggerEvent::Triggered, this, &AAnifyApartmentPlayerController::OnMove);
		EIC->BindAction(IA_LookMouse, ETriggerEvent::Triggered, this, &AAnifyApartmentPlayerController::OnLookMouse);
		EIC->BindAction(IA_LookGamepad, ETriggerEvent::Triggered, this, &AAnifyApartmentPlayerController::OnLookGamepad);

		EIC->BindAction(IA_Jump, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnJumpStarted);
		EIC->BindAction(IA_Jump, ETriggerEvent::Completed, this, &AAnifyApartmentPlayerController::OnJumpCompleted);

		EIC->BindAction(IA_Sprint, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnSprintStarted);
		EIC->BindAction(IA_Sprint, ETriggerEvent::Completed, this, &AAnifyApartmentPlayerController::OnSprintCompleted);

		EIC->BindAction(IA_WalkRun, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnWalkRunToggle);
		EIC->BindAction(IA_Crouch, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnCrouchToggle);
		EIC->BindAction(IA_Interact, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnInteract);

		EIC->BindAction(IA_SwitchMouse, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnCursorModeStarted);
		EIC->BindAction(IA_SwitchMouse, ETriggerEvent::Completed, this, &AAnifyApartmentPlayerController::OnCursorModeCompleted);

		EIC->BindAction(IA_PauseMenu, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnPauseMenuPressed);
		EIC->BindAction(IA_HideHUD, ETriggerEvent::Started, this, &AAnifyApartmentPlayerController::OnToggleHUDPressed);
	}
}

void AAnifyApartmentPlayerController::BuildRuntimeInputMappings()
{
	if (ApartmentIMC)
	{
		return;
	}

	ApartmentIMC = NewObject<UInputMappingContext>(this, TEXT("IMC_Solace"));

	auto MakeAction = [this](const TCHAR* Name, EInputActionValueType ValueType) -> UInputAction*
	{
		UInputAction* Action = NewObject<UInputAction>(this, Name);
		Action->ValueType = ValueType;
		return Action;
	};

	IA_Move = MakeAction(TEXT("IA_Apt_Move"), EInputActionValueType::Axis2D);
	IA_LookMouse = MakeAction(TEXT("IA_Apt_LookMouse"), EInputActionValueType::Axis2D);
	IA_LookGamepad = MakeAction(TEXT("IA_Apt_LookGamepad"), EInputActionValueType::Axis2D);
	IA_Jump = MakeAction(TEXT("IA_Apt_Jump"), EInputActionValueType::Boolean);
	IA_Sprint = MakeAction(TEXT("IA_Apt_Sprint"), EInputActionValueType::Boolean);
	IA_WalkRun = MakeAction(TEXT("IA_Apt_WalkRun"), EInputActionValueType::Boolean);
	IA_Crouch = MakeAction(TEXT("IA_Apt_Crouch"), EInputActionValueType::Boolean);
	IA_Interact = MakeAction(TEXT("IA_Apt_Interact"), EInputActionValueType::Boolean);
	IA_SwitchMouse = MakeAction(TEXT("IA_Apt_SwitchMouse"), EInputActionValueType::Boolean);
	IA_PauseMenu = MakeAction(TEXT("IA_Apt_PauseMenu"), EInputActionValueType::Boolean);
	IA_HideHUD = MakeAction(TEXT("IA_Apt_HideHUD"), EInputActionValueType::Boolean);

	auto AddSwizzleYXZ = [this](FEnhancedActionKeyMapping& Mapping)
	{
		UInputModifierSwizzleAxis* Swizzle = NewObject<UInputModifierSwizzleAxis>(ApartmentIMC);
		Swizzle->Order = EInputAxisSwizzle::YXZ;
		Mapping.Modifiers.Add(Swizzle);
	};

	auto AddNegate = [this](FEnhancedActionKeyMapping& Mapping, bool bX = true, bool bY = true, bool bZ = true)
	{
		UInputModifierNegate* Negate = NewObject<UInputModifierNegate>(ApartmentIMC);
		Negate->bX = bX;
		Negate->bY = bY;
		Negate->bZ = bZ;
		Mapping.Modifiers.Add(Negate);
	};

	auto AddDeadZone = [this](FEnhancedActionKeyMapping& Mapping, float Lower = 0.18f)
	{
		UInputModifierDeadZone* DeadZone = NewObject<UInputModifierDeadZone>(ApartmentIMC);
		DeadZone->LowerThreshold = Lower;
		DeadZone->UpperThreshold = 1.0f;
		Mapping.Modifiers.Add(DeadZone);
	};

	// --- Movement (WASD + Arrow Keys + Gamepad Left Stick) ---
	{
		FEnhancedActionKeyMapping& W = ApartmentIMC->MapKey(IA_Move, EKeys::W);
		AddSwizzleYXZ(W);

		FEnhancedActionKeyMapping& S = ApartmentIMC->MapKey(IA_Move, EKeys::S);
		AddSwizzleYXZ(S);
		AddNegate(S);

		ApartmentIMC->MapKey(IA_Move, EKeys::D);

		FEnhancedActionKeyMapping& A = ApartmentIMC->MapKey(IA_Move, EKeys::A);
		AddNegate(A);

		// Arrow keys fallback
		FEnhancedActionKeyMapping& Up = ApartmentIMC->MapKey(IA_Move, EKeys::Up);
		AddSwizzleYXZ(Up);
		FEnhancedActionKeyMapping& Down = ApartmentIMC->MapKey(IA_Move, EKeys::Down);
		AddSwizzleYXZ(Down);
		AddNegate(Down);
		ApartmentIMC->MapKey(IA_Move, EKeys::Right);
		FEnhancedActionKeyMapping& Left = ApartmentIMC->MapKey(IA_Move, EKeys::Left);
		AddNegate(Left);

		// Gamepad Left Stick 2D
		FEnhancedActionKeyMapping& LeftStick = ApartmentIMC->MapKey(IA_Move, EKeys::Gamepad_Left2D);
		AddDeadZone(LeftStick, 0.16f);
	}

	// --- Camera Look (Mouse 2D + Gamepad Right Stick 2D) ---
	{
		FEnhancedActionKeyMapping& Mouse2D = ApartmentIMC->MapKey(IA_LookMouse, EKeys::Mouse2D);
		AddNegate(Mouse2D, false, true, false); // standard UE pitch orientation

		FEnhancedActionKeyMapping& RightStick = ApartmentIMC->MapKey(IA_LookGamepad, EKeys::Gamepad_Right2D);
		AddDeadZone(RightStick, 0.16f);
		AddNegate(RightStick, false, true, false);
	}

	// --- Jump (Space + Gamepad A / Cross) ---
	ApartmentIMC->MapKey(IA_Jump, EKeys::SpaceBar);
	ApartmentIMC->MapKey(IA_Jump, EKeys::Gamepad_FaceButton_Bottom);

	// --- Sprint / Dash Hold (Left Shift + Right Mouse Button + Gamepad RB / L3) ---
	ApartmentIMC->MapKey(IA_Sprint, EKeys::LeftShift);
	ApartmentIMC->MapKey(IA_Sprint, EKeys::RightMouseButton);
	ApartmentIMC->MapKey(IA_Sprint, EKeys::Gamepad_RightShoulder);
	ApartmentIMC->MapKey(IA_Sprint, EKeys::Gamepad_LeftThumbstick);

	// --- Walk / Run Gait Toggle (Left Ctrl + CapsLock + Gamepad D-Pad Left) ---
	ApartmentIMC->MapKey(IA_WalkRun, EKeys::LeftControl);
	ApartmentIMC->MapKey(IA_WalkRun, EKeys::CapsLock);
	ApartmentIMC->MapKey(IA_WalkRun, EKeys::Gamepad_DPad_Left);

	// --- Crouch Toggle (C + Gamepad R3) ---
	ApartmentIMC->MapKey(IA_Crouch, EKeys::C);
	ApartmentIMC->MapKey(IA_Crouch, EKeys::Gamepad_RightThumbstick);

	// --- Interact (F + Gamepad B / Circle) ---
	ApartmentIMC->MapKey(IA_Interact, EKeys::F);
	ApartmentIMC->MapKey(IA_Interact, EKeys::Gamepad_FaceButton_Right);

	// --- Free Cursor Hold (Left Alt) ---
	ApartmentIMC->MapKey(IA_SwitchMouse, EKeys::LeftAlt);

	// --- Settings / Pause Menu (Escape + P + Gamepad Start/Options) ---
	ApartmentIMC->MapKey(IA_PauseMenu, EKeys::Escape);
	ApartmentIMC->MapKey(IA_PauseMenu, EKeys::Tab);
	ApartmentIMC->MapKey(IA_PauseMenu, EKeys::Gamepad_Special_Right);

	// --- Toggle Minimal HUD (H + Gamepad Select/Share) ---
	ApartmentIMC->MapKey(IA_HideHUD, EKeys::H);
	ApartmentIMC->MapKey(IA_HideHUD, EKeys::Gamepad_Special_Left);
}

void AAnifyApartmentPlayerController::Tick(float DeltaTime)
{
	// Unlike PlayerTick, this also runs while the world is paused.
	Super::Tick(DeltaTime);
	FrameStage();
	if (!bSolaceDisplay) return;
	if (const bool bOpen = bSettingsMenuOpen || bGameMenuOpen; bOpen != bMenuReported)
	{
		bMenuReported = bOpen;
		SceneBridge::ReportMenu(bOpen);
	}
#if PLATFORM_WASM
	SetScenePaused(SceneBridge::IsPaused());
	TArray<FScenePoint> Points;
	FString Anchor;
	if (SceneBridge::Receive(Points, Anchor))
	{
		OfferScenePoints(Points);
		bIgnoreNextMouseMove = true;
		if (!Anchor.IsEmpty()) EnterAt(Anchor);
	}
	FString Kind, Text;
	TArray<uint8> Model;
	if (SceneBridge::ReceiveParcel(Kind, Text, Model))
	{
		if (Kind == TEXT("room"))
		{
			FSceneRoomPlan Plan;
			// A plan without a usable spawn fails like a missing model.
			if (!Plan.Parse(Text)) Model.Reset();
			ReceiveRoom(Plan, Model);
		}
		else if (Kind == TEXT("open"))
		{
			FSceneRoomPlan Plan;
			Plan.Parse(Text); // only names the room
			UseDoor(Plan.PointId);
		}
		else if (Kind == TEXT("stage")) SceneBridge::ReportStaged(OpenStage(ReadNames(Text), Model).IsEmpty());
		else if (Kind == TEXT("show")) ShowStage(Text);
		else if (Kind == TEXT("leave")) CloseStage();
	}
	const ACharacter* Visitor = GetCharacter();
	if (!bScenePaused && Visitor && Visitor->GetCharacterMovement()->IsMovingOnGround())
	{
		const FSceneStand* Stand = SceneBridge::NearestStand(Visitor->GetActorLocation());
		if (Stand && Stand != LastStand)
		{
			LastStand = Stand;
			SceneBridge::ReportAnchor(Stand->Id);
		}
	}
#endif
}

void AAnifyApartmentPlayerController::PlayerTick(float DeltaTime)
{
	Super::PlayerTick(DeltaTime);

	// Use wall time, not a capped/smoothed game delta or display refresh rate.
	if (FrameRateText)
	{
		const double Now = FPlatformTime::Seconds();
		const double Elapsed = Now - FrameWindowStart;
		if (Elapsed >= 0.5)
		{
			FrameRateText->SetText(Elapsed > 1.5 ? FText::FromString(TEXT("— FPS")) :
				FText::FromString(FString::Printf(TEXT("%.0f FPS"), (WindowFrames + 1) / Elapsed)));
			FrameWindowStart = Now;
			WindowFrames = 0;
		}
		else
		{
			++WindowFrames;
		}
	}
}

static int32 Sideways(const FKey& Key)
{
	return Key == EKeys::Left || Key == EKeys::Gamepad_DPad_Left ? -1 : Key == EKeys::Right || Key == EKeys::Gamepad_DPad_Right ? 1 : 0;
}

bool AAnifyApartmentPlayerController::InputKey(const FInputKeyEventArgs& Params)
{
	// A held key moves on, but it never chooses twice.
	const bool bStageKey = GetStage() && !Params.Key.IsAxis1D() && !Params.Key.IsAxis2D() &&
		(Params.Event == IE_Pressed || (Params.Event == IE_Repeat && Sideways(Params.Key)));
	// Releases still pass, so a key held into the pause cannot stay down.
	if (bScenePaused && Params.Event != IE_Released)
	{
		// The page reads the keyboard itself while it covers the table, but only the scene hears the gamepad.
		if (bStageKey && Params.Key.IsGamepadKey()) StageKey(Params.Key);
		return true;
	}

	// Neutral stick noise must not switch devices.
	if (Params.Event == IE_Pressed || Params.Event == IE_Axis)
	{
		if (Params.Key.IsGamepadKey())
		{
			if (Params.Event == IE_Pressed || FMath::Abs(Params.AmountDepressed) > 0.25f)
			{
				SetActiveInputDevice(EAnifyInputDeviceType::Gamepad);
			}
		}
		else if (Params.Key.IsTouch())
		{
			SetActiveInputDevice(EAnifyInputDeviceType::Touch);
		}
		else if (Params.Key != EKeys::MouseX && Params.Key != EKeys::MouseY && Params.Key != EKeys::Mouse2D)
		{
			SetActiveInputDevice(EAnifyInputDeviceType::KeyboardMouse);
		}
		else if (FMath::Abs(Params.AmountDepressed) > 0.5f)
		{
			SetActiveInputDevice(EAnifyInputDeviceType::KeyboardMouse);
		}
	}

	// Allow Gamepad B / Circle or Escape to close an open menu cleanly
	if ((bSettingsMenuOpen || bGameMenuOpen) && Params.Event == IE_Pressed)
	{
		if (Params.Key == EKeys::Escape || Params.Key == EKeys::Gamepad_Special_Right || Params.Key == EKeys::Gamepad_FaceButton_Right)
		{
			SetSettingsMenuOpen(false);
			SetGameMenuOpen(false);
			return true;
		}
	}

	// The stick axes still pass, for the right stick.
	if (GetStage() && !Params.Key.IsAxis1D() && !Params.Key.IsAxis2D() && Params.Event != IE_Released)
	{
		if (bStageKey) StageKey(Params.Key);
		return true;
	}

	return Super::InputKey(Params);
}

void AAnifyApartmentPlayerController::StageKey(const FKey& Key)
{
	ASceneStage* Stage = GetStage();
	const int32 Step = Sideways(Key);
	const bool bPress = Key == EKeys::Enter || Key == EKeys::Gamepad_FaceButton_Bottom;
	const bool bUp = Key == EKeys::Up || Key == EKeys::Gamepad_DPad_Up, bDown = Key == EKeys::Down || Key == EKeys::Gamepad_DPad_Down;
	// The page draws the buttons of a game and marks one of them. Under its panel, and without a piece to choose, there is nothing else.
	const bool bPieces = Stage->HasChoice();
	if (bScenePaused)
	{
		if (Step || bUp || bDown) SceneBridge::Button(Step < 0 || bUp ? TEXT("previous") : TEXT("next"));
		else if (bPress) SceneBridge::Button(TEXT("press"));
	}
	else if ((Step || bPress) && (Stage->bOnButtons || !bPieces))
	{
		Stage->bOnButtons = true;
		SceneBridge::Button(bPress ? TEXT("press") : Step < 0 ? TEXT("previous") : TEXT("next"));
	}
	else if (Step) Stage->FocusNext(Step);
	else if (bPress) PickPiece(Stage->GetFocus());
	else if (bDown && bPieces && !Stage->bOnButtons)
	{
		Stage->bOnButtons = true;
		SceneBridge::Button(TEXT("next"));
	}
	else if (bUp) LeaveButtons();
	else if (Key == EKeys::R || Key == EKeys::Gamepad_RightThumbstick) Stage->FaceFront();
	else if ((Key == EKeys::Escape || Key == EKeys::Gamepad_FaceButton_Right || Key == EKeys::Gamepad_Special_Right) && !SceneBridge::AskToLeave()) CloseStage();
}

void AAnifyApartmentPlayerController::LeaveButtons()
{
	ASceneStage* Stage = GetStage();
	if (!Stage->bOnButtons || !Stage->HasChoice()) return;
	Stage->bOnButtons = false;
	SceneBridge::Button(TEXT("away"));
}

void AAnifyApartmentPlayerController::PickPiece(const FString& Id)
{
	if (!Id.IsEmpty() && !bScenePaused) SceneBridge::Pick(Id);
}

ASceneStage* AAnifyApartmentPlayerController::GetStage() const
{
	const auto* Suite = GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	return Suite ? Suite->GetStage() : nullptr;
}

void AAnifyApartmentPlayerController::FrameStage() const
{
	ASceneStage* Stage = GetStage();
	if (!Stage) return;
	int32 Width, Height;
	GetViewportSize(Width, Height);
	float Inset = 0;
#if defined(__EMSCRIPTEN__)
	Inset = WebInsets.load() >> 16;
#endif
	Stage->Frame(FVector2D(Width, Height), HasTouchCanvas() ? 2 : 1, Inset);
}

FString AAnifyApartmentPlayerController::OpenStage(const TArray<FString>& Names, TConstArrayView<uint8> Glb)
{
	auto* Suite = GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	if (!Suite) return TEXT("no apartment");
	CloseStage();
	SetSettingsMenuOpen(false);
	SetGameMenuOpen(false);
	if (const FString Error = Suite->OpenStage(Glb, Names); !Error.IsEmpty())
	{
		UE_LOG(LogTemp, Warning, TEXT("Stage refused: %s"), *Error);
		return Error;
	}
	FrameStage();
	if (TouchWidget)
	{
		TouchWidget->ResetInput();
		StageWidget = SNew(SSceneStageWidget).PlayerController(this).Stage(Suite->GetStage())
			.Scale_UObject(this, &AAnifyApartmentPlayerController::GetStageScale);
		GEngine->GameViewport->AddViewportWidgetContent(StageWidget.ToSharedRef(), 15);
	}
	RefreshInputMode();
	return {};
}

void AAnifyApartmentPlayerController::ShowStage(const FString& Show)
{
	ASceneStage* Stage = GetStage();
	const FString Error = Stage ? Stage->Show(Show) : TEXT("there is no table");
	if (Error.IsEmpty()) LeaveButtons();
	else UE_LOG(LogTemp, Warning, TEXT("Show refused: %s"), *Error);
}

void AAnifyApartmentPlayerController::CloseStage()
{
	if (!GetStage()) return;
	if (StageWidget) GEngine->GameViewport->RemoveViewportWidgetContent(StageWidget.ToSharedRef());
	StageWidget.Reset();
	GetWorld()->GetAuthGameMode<AAnifySuiteMode>()->CloseStage();
	bIgnoreNextMouseMove = true;
	RefreshInputMode();
}

void AAnifyApartmentPlayerController::SetActiveInputDevice(EAnifyInputDeviceType Device)
{
	if (ActiveInputDevice == Device)
	{
		return;
	}

	const bool bWasTouch = IsTouchInput();
	if (bWasTouch && TouchWidget)
	{
		TouchWidget->ResetInput();
	}
	ActiveInputDevice = Device;
	SceneBridge::ReportGamepad(Device == EAnifyInputDeviceType::Gamepad);
	if (bWasTouch || IsTouchInput())
	{
		bAltCursorMode = false;
		RefreshInputMode();
	}
}

void AAnifyApartmentPlayerController::PostProcessInput(float DeltaTime, bool bGamePaused)
{
	Super::PostProcessInput(DeltaTime, bGamePaused);
	if (!bGamePaused && TouchWidget)
	{
		TouchWidget->ApplyInput(DeltaTime);
	}
}

void AAnifyApartmentPlayerController::FlushPressedKeys()
{
	if (TouchWidget)
	{
		TouchWidget->ResetInput();
	}
	Super::FlushPressedKeys();
}

FText AAnifyApartmentPlayerController::GetInteractionPrompt() const
{
	if (const auto* Character = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		if (Transit.IsValid())
		{
			const FText Prompt = Transit->Prompt(*Character);
			if (!Prompt.IsEmpty()) return Prompt;
		}
		for (const auto& Shuttle : Shuttles)
		{
			if (!Shuttle.IsValid()) continue;
			const FText Prompt = Shuttle->Prompt(*Character);
			if (!Prompt.IsEmpty()) return Prompt;
		}
		if (Wheel.IsValid() && Wheel->CanRide(*Character)) return SceneText::Get(TEXT("乘坐摩天轮"));
		if (Chime.IsValid() && Chime->CanRing(*Character)) return SceneText::Get(TEXT("敲钟"));
		if (Roller.IsValid() && Roller->CanRoll(*Character)) return SceneText::Get(TEXT("放球"));
		for (const ASceneEntrance* Entrance : {Painting.Get(), Cabinet.Get(), Door.Get(), Exit.Get()})
		{
			if (Entrance && Entrance->CanUse(*Character)) return Entrance->Prompt();
		}
	}
	return FText::GetEmpty();
}

void AAnifyApartmentPlayerController::SetSettingsMenuOpen(bool bOpen)
{
	if (bSettingsMenuOpen == bOpen)
	{
		return;
	}

	if (bOpen && TouchWidget)
	{
		TouchWidget->ResetInput();
	}
	bSettingsMenuOpen = bOpen;
	if (bSettingsMenuOpen)
	{
		bAltCursorMode = false;
	}

	if (SettingsViewportContainer.IsValid())
	{
		SettingsViewportContainer->SetVisibility(bSettingsMenuOpen ? EVisibility::Visible : EVisibility::Collapsed);
		if (bSettingsMenuOpen)
		{
			SettingsWidget->RefreshFromController();
		}
	}

	RefreshInputMode();
}

void AAnifyApartmentPlayerController::ToggleSettingsMenu()
{
	if (bGameMenuOpen || bScenePaused) return SetGameMenuOpen(false);
	SetSettingsMenuOpen(!bSettingsMenuOpen);
}

void AAnifyApartmentPlayerController::SetGameMenuOpen(bool bOpen, const ASceneEntrance* From)
{
	if (bGameMenuOpen == bOpen || !GameMenuWidget)
	{
		return;
	}
	TouchWidget->ResetInput();
	bGameMenuOpen = bOpen;
	bAltCursorMode = false;
	if (bOpen) GameMenuWidget->SetPoints((From ? From : Cabinet.Get())->GetPoints());
	GameMenuViewportContainer->SetVisibility(bOpen ? EVisibility::Visible : EVisibility::Collapsed);
	RefreshInputMode();
}

void AAnifyApartmentPlayerController::OfferScenePoints(const TArray<FScenePoint>& Points)
{
	if (!Painting || !Cabinet || !Door) return;
	// An open menu may list a point that has just been withdrawn.
	SetGameMenuOpen(false);
	Painting->Offer(Points.FilterByPredicate([](const FScenePoint& Point) { return !Point.IsGame() && !Point.IsRoom(); }));
	Cabinet->Offer(Points.FilterByPredicate([](const FScenePoint& Point) { return Point.IsGame(); }));
	Door->Offer(Points.FilterByPredicate([](const FScenePoint& Point) { return Point.IsRoom(); }));
}

void AAnifyApartmentPlayerController::OpenScenePoint(const FString& PointId)
{
	SetGameMenuOpen(false);
	if (!SceneBridge::Activate(PointId) || !PointId.StartsWith(TEXT("room:"), ESearchCase::CaseSensitive)) return;
	// The page answers only the last of several requests.
	Opening = PointId;
	Door->SetStatus(TEXT("正在打开…"));
}

void AAnifyApartmentPlayerController::UseDoor(const FString& PointId)
{
	if (!Opening.IsEmpty() || GetStage() || IsInRoom() || !Door
		|| !Door->GetPoints().ContainsByPredicate([&](const FScenePoint& Point) { return Point.Id == PointId; })) return;
	OpenScenePoint(PointId);
}

void AAnifyApartmentPlayerController::SetScenePaused(bool bPause)
{
	if (bScenePaused == bPause) return;
	auto* Visitor = Cast<AAnifyApartmentCharacter>(GetPawn());
	if (bPause)
	{
		SetSettingsMenuOpen(false);
		SetGameMenuOpen(false);
		bAltCursorMode = false;
		if (Visitor)
		{
			PausedLocation = Visitor->GetActorLocation();
			Visitor->StopSprint();
			Visitor->StopJumpInput();
		}
		PausedView = GetControlRotation();
	}
	if (FSlateApplication::IsInitialized()) FSlateApplication::Get().ReleaseAllPointerCapture();
	FlushPressedKeys();
	bScenePaused = bPause;
	bIgnoreNextMouseMove = !bPause;
	SetPause(bPause);
	if (!bPause && Visitor)
	{
		// The frozen world holds the visitor and any lift or boat in place. Undo anything that still moved them.
		const auto* Movement = Visitor->GetCharacterMovement();
		if (!Visitor->GetActorLocation().Equals(PausedLocation, 1.))
		{
			Visitor->SetActorLocation(PausedLocation, false, nullptr, ETeleportType::TeleportPhysics);
		}
		// Contact with a floor or a wall is not an overlap, so test a slightly smaller body.
		const FCollisionShape Body = FCollisionShape::MakeCapsule(
			Visitor->GetCapsuleComponent()->GetScaledCapsuleRadius() - 4, Visitor->GetCapsuleComponent()->GetScaledCapsuleHalfHeight() - 6);
		if (Movement->IsMovingOnGround() && GetWorld()->OverlapBlockingTestByChannel(Visitor->GetActorLocation(),
			FQuat::Identity, ECC_Pawn, Body, FCollisionQueryParams(NAME_None, false, Visitor)))
		{
			ResetPlayerPosition();
		}
		else
		{
			SetControlRotation(PausedView);
		}
	}
	RefreshInputMode();
}

bool AAnifyApartmentPlayerController::EnterAt(const FString& StandId)
{
	// Nobody returns straight into a room: its model is not here yet, but its door is.
	const FSceneStand* Stand = SceneBridge::FindStand(StandId.StartsWith(TEXT("room:"), ESearchCase::CaseSensitive) ? TEXT("solace:rooms") : StandId);
	auto* Visitor = Cast<AAnifyApartmentCharacter>(GetPawn());
	if (!Stand || !Visitor || GetWorld()->OverlapBlockingTestByChannel(Stand->Location, FQuat::Identity, ECC_Pawn,
		Visitor->GetCapsuleComponent()->GetCollisionShape(), FCollisionQueryParams(NAME_None, false, Visitor)))
	{
		return false;
	}
	Visitor->ResetToEntryway(FTransform(FRotator(0, Stand->Yaw, 0), Stand->Location));
	return true;
}

bool AAnifyApartmentPlayerController::IsInRoom() const
{
	const auto* Suite = GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	return Suite && Suite->GetRoom();
}

void AAnifyApartmentPlayerController::ReceiveRoom(const FSceneRoomPlan& Plan, TConstArrayView<uint8> Glb)
{
	const APawn* Visitor = GetPawn();
	if (Opening.IsEmpty() || Plan.PointId != Opening || !Visitor) return;
	Opening.Empty();
	// Whoever has left the home in the meantime, perhaps on a ride, is not pulled into the room. The lift is 16 m from the door.
	// Whoever plays at a table stays there too.
	const bool bWaiting = !GetStage() && FVector::Dist(Visitor->GetActorLocation(), Door->GetActorLocation()) < 1550;
	Door->SetStatus(!bWaiting || EnterRoom(Plan, Glb) ? TEXT("") : TEXT("房间没能打开，再试一次"));
	if (!IsInRoom()) return;
	LastStand = nullptr;
	SceneBridge::ReportAnchor(*Plan.PointId);
}

bool AAnifyApartmentPlayerController::EnterRoom(const FSceneRoomPlan& Plan, TConstArrayView<uint8> Glb)
{
	auto* Suite = GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	if (!Suite || Suite->GetRoom()) return false;
	SetSettingsMenuOpen(false);
	SetGameMenuOpen(false);
	if (const FString Error = Suite->EnterRoom(Glb, Plan); !Error.IsEmpty())
	{
		UE_LOG(LogTemp, Warning, TEXT("Room refused: %s"), *Error);
		return false;
	}
	Exit = Suite->GetRoom()->GetExit();
	Exit->Dress(TEXT("回公寓"), TAttribute<float>::Create(TAttribute<float>::FGetter::CreateUObject(this, &AAnifyApartmentPlayerController::GetUIScale)));
	Exit->Offer({FScenePoint()});
	return true;
}

void AAnifyApartmentPlayerController::LeaveRoom()
{
	if (!IsInRoom()) return;
	SetSettingsMenuOpen(false);
	Exit = nullptr;
	if (!EnterAt(TEXT("solace:rooms"))) CastChecked<AAnifyApartmentCharacter>(GetPawn())->ResetToEntryway(CachedEntrywayTransform);
	GetWorld()->GetAuthGameMode<AAnifySuiteMode>()->LeaveRoom();
}

#if !UE_BUILD_SHIPPING
/** Rooms on the desktop, where no page hands them over: Anify.Room <folder with room.json and room.glb>, or nothing to leave. */
static FAutoConsoleCommandWithWorldAndArgs RoomCommand(TEXT("Anify.Room"), TEXT("Enter the room in a folder. Without one, go back to the apartment."),
	FConsoleCommandWithWorldAndArgsDelegate::CreateLambda([](const TArray<FString>& Args, UWorld* World)
	{
		auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
		if (!PC) return;
		PC->LeaveRoom();
		const FString Folder = FString::Join(Args, TEXT(" "));
		FString Text;
		TArray<uint8> Glb;
		if (Folder.IsEmpty()) return;
		if (FFileHelper::LoadFileToString(Text, *(Folder / TEXT("room.json"))) && FFileHelper::LoadFileToArray(Glb, *(Folder / TEXT("room.glb"))))
		{
			FSceneRoomPlan Plan;
			if (Plan.Parse(Text)) PC->EnterRoom(Plan, Glb);
		}
	}));

/** Table games on the desktop: Anify.Stage <folder with stage.glb, stage.json and show.json>, or nothing to leave. The JSON files are messages of the page. */
static FAutoConsoleCommandWithWorldAndArgs StageCommand(TEXT("Anify.Stage"), TEXT("Lay the table in a folder. Without one, go back to the apartment."),
	FConsoleCommandWithWorldAndArgsDelegate::CreateLambda([](const TArray<FString>& Args, UWorld* World)
	{
		auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
		if (!PC) return;
		PC->CloseStage();
		const FString Folder = FString::Join(Args, TEXT(" "));
		FString Seats, Show;
		TArray<uint8> Glb;
		if (Folder.IsEmpty()) return;
		if (FFileHelper::LoadFileToString(Seats, *(Folder / TEXT("stage.json"))) && FFileHelper::LoadFileToString(Show, *(Folder / TEXT("show.json"))) &&
			FFileHelper::LoadFileToArray(Glb, *(Folder / TEXT("stage.glb"))) && PC->OpenStage(ReadNames(Seats), Glb).IsEmpty()) PC->ShowStage(Show);
	}));

static FAutoConsoleCommandWithWorldAndArgs ShowCommand(TEXT("Anify.Show"), TEXT("Move the pieces on the table as a show file says."),
	FConsoleCommandWithWorldAndArgsDelegate::CreateLambda([](const TArray<FString>& Args, UWorld* World)
	{
		auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
		FString Show;
		if (PC && FFileHelper::LoadFileToString(Show, *FString::Join(Args, TEXT(" ")))) PC->ShowStage(Show);
	}));
#endif

void AAnifyApartmentPlayerController::ToggleHUDVisibility()
{
	bHUDVisible = !bHUDVisible;
}

void AAnifyApartmentPlayerController::UpdateSettings(const FAnifyApartmentSettingsData& NewSettings)
{
	const auto Previous = SettingsData;
	SettingsData = NewSettings;
	ApplySettingsToWorld(&Previous);
	SaveSettingsToConfig();
}

void AAnifyApartmentPlayerController::ResetSettingsToDefault()
{
	SettingsData = FAnifyApartmentSettingsData();
	ApplySettingsToWorld();
	SaveSettingsToConfig();
	if (SettingsWidget.IsValid())
	{
		SettingsWidget->RefreshFromController();
	}
}

void AAnifyApartmentPlayerController::ResetPlayerPosition()
{
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		const auto* Suite = GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
		const ASceneRoom* Room = Suite ? Suite->GetRoom() : nullptr;
		AptChar->ResetToEntryway(Room ? Room->GetEntry() : CachedEntrywayTransform);
		if (Suite && !Room) Suite->FaceResident();
	}
	SetSettingsMenuOpen(false);
}

void AAnifyApartmentPlayerController::QuitApplication()
{
	UKismetSystemLibrary::QuitGame(this, this, EQuitPreference::Quit, false);
}

void AAnifyApartmentPlayerController::LoadSettingsFromConfig()
{
	if (!GConfig)
	{
		return;
	}

	GConfig->GetFloat(AnifyApartmentConfigSection, TEXT("YawSensitivity"), SettingsData.YawSensitivity, GGameUserSettingsIni);
	GConfig->GetFloat(AnifyApartmentConfigSection, TEXT("PitchSensitivity"), SettingsData.PitchSensitivity, GGameUserSettingsIni);
	GConfig->GetFloat(AnifyApartmentConfigSection, TEXT("GamepadTurnRate"), SettingsData.GamepadTurnRate, GGameUserSettingsIni);
	GConfig->GetBool(AnifyApartmentConfigSection, TEXT("bInvertX"), SettingsData.bInvertX, GGameUserSettingsIni);
	GConfig->GetBool(AnifyApartmentConfigSection, TEXT("bInvertY"), SettingsData.bInvertY, GGameUserSettingsIni);
	GConfig->GetFloat(AnifyApartmentConfigSection, TEXT("CameraFOV"), SettingsData.CameraFOV, GGameUserSettingsIni);
	GConfig->GetBool(AnifyApartmentConfigSection, TEXT("bDefaultWalkMode"), SettingsData.bDefaultWalkMode, GGameUserSettingsIni);

	if (UGameUserSettings* GUS = UGameUserSettings::GetGameUserSettings())
	{
		SettingsData.bVSync = GUS->IsVSyncEnabled();
	}
}

void AAnifyApartmentPlayerController::SaveSettingsToConfig() const
{
	if (!GConfig)
	{
		return;
	}

	GConfig->SetFloat(AnifyApartmentConfigSection, TEXT("YawSensitivity"), SettingsData.YawSensitivity, GGameUserSettingsIni);
	GConfig->SetFloat(AnifyApartmentConfigSection, TEXT("PitchSensitivity"), SettingsData.PitchSensitivity, GGameUserSettingsIni);
	GConfig->SetFloat(AnifyApartmentConfigSection, TEXT("GamepadTurnRate"), SettingsData.GamepadTurnRate, GGameUserSettingsIni);
	GConfig->SetBool(AnifyApartmentConfigSection, TEXT("bInvertX"), SettingsData.bInvertX, GGameUserSettingsIni);
	GConfig->SetBool(AnifyApartmentConfigSection, TEXT("bInvertY"), SettingsData.bInvertY, GGameUserSettingsIni);
	GConfig->SetFloat(AnifyApartmentConfigSection, TEXT("CameraFOV"), SettingsData.CameraFOV, GGameUserSettingsIni);
	GConfig->SetBool(AnifyApartmentConfigSection, TEXT("bDefaultWalkMode"), SettingsData.bDefaultWalkMode, GGameUserSettingsIni);
	GConfig->Flush(false, GGameUserSettingsIni);
}

void AAnifyApartmentPlayerController::ApplySettingsToWorld(const FAnifyApartmentSettingsData* Previous)
{
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->ApplyCameraAndControlSettings(SettingsData);
	}

	// Changing a camera slider must not reapply scalability or rebuild shadow targets.
	const bool bPresetChanged = !Previous || Previous->GraphicsQuality != SettingsData.GraphicsQuality;
	const bool bTimingChanged = !Previous || Previous->FrameRateLimit != SettingsData.FrameRateLimit ||
		Previous->bVSync != SettingsData.bVSync;
	if (bTimingChanged)
	{
		if (UGameUserSettings* GUS = UGameUserSettings::GetGameUserSettings())
		{
			if (!Previous)
			{
				GUS->SetOverallScalabilityLevel(3);
			}
			GUS->SetVSyncEnabled(SettingsData.bVSync);
			GUS->SetFrameRateLimit(static_cast<float>(FMath::Max(0, SettingsData.FrameRateLimit)));
			GUS->ApplyNonResolutionSettings();
			GUS->SaveSettings();
		}
	}
	if (bPresetChanged)
	{
		ApplySolacePreset(SettingsData.GraphicsQuality);
	}
}

void AAnifyApartmentPlayerController::ApplySolacePreset(int32 Index) const
{
	if (!bSolaceDisplay || Index < 0 || Index >= int32(UE_ARRAY_COUNT(PhonePresets))) return;
	const auto& Preset = bPhoneDisplay ? PhonePresets[Index] : DesktopPresets[Index];
	auto Set = [](const TCHAR* Name, int32 Value)
	{
		if (IConsoleVariable* Var = IConsoleManager::Get().FindConsoleVariable(Name))
		{
			Var->Set(Value, ECVF_SetByCode, TEXT("SolaceDisplay"));
		}
	};
	Set(TEXT("r.SecondaryScreenPercentage.GameViewport"), 100);
	Set(TEXT("r.ScreenPercentage"), Preset.ScenePercent);
	Set(TEXT("r.MaxAnisotropy"), Preset.Anisotropy);
	Set(TEXT("r.Shadow.MaxCSMResolution"), Preset.ShadowSize);
	Set(TEXT("r.Shadow.MaxResolution"), Preset.ShadowSize);
#if PLATFORM_MAC
	Set(TEXT("r.Shadow.Virtual.SMRT.SamplesPerRayDirectional"), 4 + Index);
#endif
}

void AAnifyApartmentPlayerController::RefreshInputMode()
{
	if (IsInputBlocked())
	{
		bShowMouseCursor = true;
		FInputModeGameAndUI Mode;
		Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
		Mode.SetHideCursorDuringCapture(false);
		if (bSettingsMenuOpen && SettingsWidget.IsValid())
		{
			Mode.SetWidgetToFocus(SettingsWidget);
		}
		else if (bGameMenuOpen)
		{
			Mode.SetWidgetToFocus(GameMenuWidget->GetFirstChoice());
		}
		SetInputMode(Mode);
	}
	else if (IsTouchInput() || bAltCursorMode)
	{
		bShowMouseCursor = bAltCursorMode;
		FInputModeGameAndUI Mode;
		Mode.SetLockMouseToViewportBehavior(EMouseLockMode::DoNotLock);
		Mode.SetHideCursorDuringCapture(false);
		SetInputMode(Mode);
	}
	else
	{
		bShowMouseCursor = false;
		FInputModeGameOnly Mode;
		Mode.SetConsumeCaptureMouseDown(false);
#if PLATFORM_MAC
		MouseCaptureFrame = GFrameCounter;
#endif
		SetInputMode(Mode);
	}
}

FMargin AAnifyApartmentPlayerController::GetWebSafeArea() const
{
#if defined(__EMSCRIPTEN__)
	// Convert CSS insets to backing pixels, then undo the game layer's DPI scale.
	// SSafeZone wraps both the visible controls and their Slate hit geometry.
	// The page publishes inset changes on resize, without a synchronous
	// worker-to-browser call for every Slate layout pass.
	const uint32 Insets = WebInsets.load();
	const float DPI = UWidgetLayoutLibrary::GetViewportScale(this);
	return FMargin(0, (Insets & 0xffff) / DPI, 0, (Insets >> 16) / DPI);
#else
	return FMargin(0);
#endif
}

float AAnifyApartmentPlayerController::GetUIScale() const
{
	return IsTouchInput() ? GetStageScale() : 1.f;
}

bool AAnifyApartmentPlayerController::HasTouchCanvas() const
{
	return IsTouchInput() || SVirtualJoystick::ShouldDisplayTouchInterface();
}

float AAnifyApartmentPlayerController::GetStageScale() const
{
	if (!HasTouchCanvas()) return 1.f;
	if (const ULocalPlayer* LocalPlayer = GetLocalPlayer(); LocalPlayer && LocalPlayer->ViewportClient)
	{
		FVector2D Size = FVector2D::ZeroVector;
		LocalPlayer->ViewportClient->GetViewportSize(Size);
		return FMath::Max(0.75f, static_cast<float>(FMath::Min(Size.X, Size.Y)) / 400.0f);
	}
	return 1.0f;
}

void AAnifyApartmentPlayerController::MountUI()
{
	if (!GEngine || !GEngine->GameViewport)
	{
		return;
	}

	TSharedRef<SWidget> Counter = SNullWidget::NullWidget;
	if (bSolaceDisplay)
	{
		FrameWindowStart = FPlatformTime::Seconds();
		Counter = SNew(SBox)
			.HAlign(HAlign_Left).VAlign(VAlign_Top).Padding(FMargin(12, 12, 0, 0))
			.Visibility_Lambda([this]() { return bHUDVisible ? EVisibility::HitTestInvisible : EVisibility::Collapsed; })
			[
				SAssignNew(FrameRateText, STextBlock)
				.Text(FText::FromString(TEXT("— FPS")))
				.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
				.ColorAndOpacity(FLinearColor(0.12f, 1.f, 0.22f))
				.ShadowOffset(FVector2D(1, 1)).ShadowColorAndOpacity(FLinearColor::Black)
			];
	}
	HUDViewportContainer = SNew(SSafeZone)
		.Padding_UObject(this, &AAnifyApartmentPlayerController::GetWebSafeArea)
		[
			SNew(SDPIScaler)
			.DPIScale_UObject(this, &AAnifyApartmentPlayerController::GetUIScale)
			[
				SAssignNew(TouchWidget, SAnifyApartmentTouchWidget)
				.PlayerController(this)
				[
					Counter
				]
			]
		];
	GEngine->GameViewport->AddViewportWidgetContent(HUDViewportContainer.ToSharedRef(), 10);

	SettingsViewportContainer = SNew(SSafeZone)
		.Padding_UObject(this, &AAnifyApartmentPlayerController::GetWebSafeArea)
		[
			SNew(SDPIScaler)
			.DPIScale_UObject(this, &AAnifyApartmentPlayerController::GetUIScale)
			[
				SAssignNew(SettingsWidget, SAnifySettingsMenuWidget).PlayerController(this)
			]
		];
	SettingsViewportContainer->SetVisibility(EVisibility::Collapsed);
	GEngine->GameViewport->AddViewportWidgetContent(SettingsViewportContainer.ToSharedRef(), 25);

	if (!bSolaceDisplay) return;
	GameMenuViewportContainer = SNew(SSafeZone)
		.Padding_UObject(this, &AAnifyApartmentPlayerController::GetWebSafeArea)
		[
			SNew(SDPIScaler)
			.DPIScale_UObject(this, &AAnifyApartmentPlayerController::GetUIScale)
			[
				SAssignNew(GameMenuWidget, SSceneMenuWidget).PlayerController(this)
			]
		];
	GameMenuViewportContainer->SetVisibility(EVisibility::Collapsed);
	GEngine->GameViewport->AddViewportWidgetContent(GameMenuViewportContainer.ToSharedRef(), 20);
}

void AAnifyApartmentPlayerController::UnmountUI()
{
	if (TouchWidget)
	{
		TouchWidget->ResetInput();
	}
	if (GEngine && GEngine->GameViewport)
	{
		if (HUDViewportContainer.IsValid())
		{
			GEngine->GameViewport->RemoveViewportWidgetContent(HUDViewportContainer.ToSharedRef());
		}
		if (SettingsViewportContainer.IsValid())
		{
			GEngine->GameViewport->RemoveViewportWidgetContent(SettingsViewportContainer.ToSharedRef());
		}
		if (StageWidget) GEngine->GameViewport->RemoveViewportWidgetContent(StageWidget.ToSharedRef());
		if (GameMenuViewportContainer.IsValid())
		{
			GEngine->GameViewport->RemoveViewportWidgetContent(GameMenuViewportContainer.ToSharedRef());
		}
	}

	HUDViewportContainer.Reset();
	FrameRateText.Reset();
	TouchWidget.Reset();
	SettingsViewportContainer.Reset();
	SettingsWidget.Reset();
	GameMenuViewportContainer.Reset();
	StageWidget.Reset();
	GameMenuWidget.Reset();
}

void AAnifyApartmentPlayerController::OnMove(const FInputActionValue& Value)
{
	ApplyMove(Value.Get<FVector2D>());
}

void AAnifyApartmentPlayerController::ApplyMove(FVector2D Direction)
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->HandleMoveInput(Direction);
	}
}

void AAnifyApartmentPlayerController::OnLookMouse(const FInputActionValue& Value)
{
#if PLATFORM_MAC
	// macOS reports the cursor warp into the captured viewport as a mouse delta on the next frame.
	if (GFrameCounter <= MouseCaptureFrame + 1)
	{
		return;
	}
#endif
	if (bIgnoreNextMouseMove)
	{
		bIgnoreNextMouseMove = false;
		return;
	}
	ApplyLook(Value.Get<FVector2D>());
}

void AAnifyApartmentPlayerController::ApplyLook(FVector2D Delta)
{
	if (IsInputBlocked() || bAltCursorMode)
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		Delta.X *= SettingsData.YawSensitivity * (SettingsData.bInvertX ? -1.0f : 1.0f);
		Delta.Y *= SettingsData.PitchSensitivity * (SettingsData.bInvertY ? -1.0f : 1.0f);
		AptChar->HandleLookInput(Delta);
	}
}

void AAnifyApartmentPlayerController::OnLookGamepad(const FInputActionValue& Value)
{
	if (ASceneStage* Stage = GetStage(); Stage && !bScenePaused)
	{
		Stage->Turn(Value.Get<FVector2D>() * GetWorld()->GetDeltaSeconds() * FVector2D(70, -45));
		return;
	}
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		const float DeltaTime = GetWorld() ? GetWorld()->GetDeltaSeconds() : 0.016f;
		// Convert deg/s turn rate into AddControllerYawInput/PitchInput scale
		const float RateScale = (SettingsData.GamepadTurnRate * DeltaTime) / 2.5f;
		FVector2D Stick = Value.Get<FVector2D>();
		// Subtle quadratic response curve for precise indoor aiming/orbiting on analog sticks
		const float Mag = Stick.Size();
		if (Mag > KINDA_SMALL_NUMBER)
		{
			const float CurvedMag = FMath::Lerp(Mag, Mag * Mag, 0.45f);
			Stick = (Stick / Mag) * CurvedMag;
		}
		Stick.X *= RateScale * SettingsData.YawSensitivity * (SettingsData.bInvertX ? -1.0f : 1.0f);
		Stick.Y *= RateScale * 0.78f * SettingsData.PitchSensitivity * (SettingsData.bInvertY ? -1.0f : 1.0f);
		AptChar->HandleLookInput(Stick);
	}
}

void AAnifyApartmentPlayerController::OnJumpStarted()
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->StartJumpInput();
	}
}

void AAnifyApartmentPlayerController::OnJumpCompleted()
{
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->StopJumpInput();
	}
}

void AAnifyApartmentPlayerController::OnSprintStarted()
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->StartSprint();
	}
}

void AAnifyApartmentPlayerController::OnSprintCompleted()
{
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->StopSprint();
	}
}

void AAnifyApartmentPlayerController::OnWalkRunToggle()
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->ToggleWalkRun();
		SettingsData.bDefaultWalkMode = (AptChar->GetCurrentGait() == EAnifyGaitMode::Walk);
	}
}

void AAnifyApartmentPlayerController::OnCrouchToggle()
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		AptChar->ToggleCrouchState();
	}
}

void AAnifyApartmentPlayerController::OnInteract()
{
	if (IsInputBlocked())
	{
		return;
	}
	if (AAnifyApartmentCharacter* AptChar = Cast<AAnifyApartmentCharacter>(GetPawn()))
	{
		if (Transit.IsValid() && Transit->Use(*AptChar)) return;
		for (const auto& Shuttle : Shuttles)
		{
			if (Shuttle.IsValid() && Shuttle->Use(*AptChar)) return;
		}
		if (Wheel.IsValid() && Wheel->Use(*AptChar)) return;
		if (Chime.IsValid() && Chime->Use(*AptChar)) return;
		if (Roller.IsValid() && Roller->Use(*AptChar)) return;
		for (const ASceneEntrance* Entrance : {Painting.Get(), Cabinet.Get(), Door.Get(), Exit.Get()})
		{
			if (!Entrance || !Entrance->CanUse(*AptChar)) continue;
			if (Entrance == Exit) LeaveRoom();
			else if (Entrance->GetPoints().Num() > 1) SetGameMenuOpen(true, Entrance);
			else OpenScenePoint(Entrance->GetPoints()[0].Id);
			return;
		}
	}
}

void AAnifyApartmentPlayerController::OnCursorModeStarted()
{
	if (IsInputBlocked())
	{
		return;
	}
	bAltCursorMode = true;
	RefreshInputMode();
}

void AAnifyApartmentPlayerController::OnCursorModeCompleted()
{
	if (IsInputBlocked())
	{
		return;
	}
	bAltCursorMode = false;
	RefreshInputMode();
}

void AAnifyApartmentPlayerController::OnPauseMenuPressed()
{
	ToggleSettingsMenu();
}

void AAnifyApartmentPlayerController::OnToggleHUDPressed()
{
	if (!IsInputBlocked())
	{
		ToggleHUDVisibility();
	}
}

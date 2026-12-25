// Copyright Anify. All Rights Reserved.

#if WITH_DEV_AUTOMATION_TESTS

#include "AnifyApartmentPlayerController.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Layout/WidgetPath.h"
#include "Framework/Application/SlateApplication.h"
#include "UI/SAnifyApartmentTouchWidget.h"
#include "Widgets/SViewport.h"
#include "Widgets/SWindow.h"

#include "Misc/AutomationTest.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyApartmentTouchTest, "Anify.Apartment.Touch",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FAnifyApartmentTouchTest::RunTest(const FString& Parameters)
{
	UGameViewportClient* Viewport = GEngine->GameViewport;
	if (!TestNotNull(TEXT("Game viewport"), Viewport))
	{
		return false;
	}

	auto* PC = Cast<AAnifyApartmentPlayerController>(Viewport->GetWorld()->GetFirstPlayerController());
	APawn* Pawn = PC ? PC->GetPawn() : nullptr;
	if (!TestNotNull(TEXT("Apartment player"), PC) || !TestNotNull(TEXT("Apartment pawn"), Pawn))
	{
		return false;
	}

	// Use the mounted widget and deliver Slate events directly, independent of macOS window activation.
	auto& Slate = FSlateApplication::Get();
	const FGeometry ViewportGeometry = Viewport->GetGameViewportWidget()->GetTickSpaceGeometry();
	const auto Window = Viewport->GetWindow();
	const FWidgetPath Path = Slate.LocateWindowUnderMouse(
		ViewportGeometry.LocalToAbsolute(ViewportGeometry.GetLocalSize() * 0.5), {Window.ToSharedRef()});
	const FArrangedWidget* TouchLayer = nullptr;
	for (int32 Index = 0; Index < Path.Widgets.Num(); ++Index)
	{
		if (Path.Widgets[Index].Widget->GetType() == FName(TEXT("SAnifyApartmentTouchWidget")))
		{
			TouchLayer = &Path.Widgets[Index];
			break;
		}
	}
	if (!TestNotNull(TEXT("Mounted touch layer"), TouchLayer))
	{
		return false;
	}

	const auto Widget = StaticCastSharedRef<SAnifyApartmentTouchWidget>(TouchLayer->Widget);
	const FGeometry Geometry = TouchLayer->Geometry;
	const FVector2D Stick(88.0, Geometry.GetLocalSize().Y - 82.0);
	const FVector2D Camera = FVector2D(Geometry.GetLocalSize().X - 88, Stick.Y);
	auto Finger = [&Geometry](int32 Index, FVector2D Position, bool bDown = true)
	{
		const FVector2D Screen = Geometry.LocalToAbsolute(Position);
		return FPointerEvent(0u, static_cast<uint32>(Index), Screen, Screen, 1.0f, bDown);
	};

	const FRotator InitialRotationInput = PC->RotationInput;
	Pawn->ConsumeMovementInputVector();

	Widget->OnTouchStarted(Geometry, Finger(0, Stick));
	TestTrue(TEXT("First touch switches to the touch HUD"), PC->IsTouchInput());
	Widget->OnTouchMoved(Geometry, Finger(0, Stick - FVector2D(0.0, 55.0)));
	Widget->OnTouchStarted(Geometry, Finger(1, Camera));
	Widget->OnTouchMoved(Geometry, Finger(1, Camera + FVector2D(54.0, 0.0)));
	PC->PostProcessInput(1.0f / 60.0f, false);
	TestFalse(TEXT("The stick moves the pawn while a second finger aims"), Pawn->ConsumeMovementInputVector().IsNearlyZero());
	TestFalse(TEXT("Right stick reaches the player controller"), PC->RotationInput.Equals(InitialRotationInput));

	const FRotator First = PC->RotationInput;
	PC->PostProcessInput(1.f / 60, false);
	TestTrue(TEXT("Held stick turns without further events"), PC->RotationInput.Yaw > First.Yaw);
	const FRotator Last = PC->RotationInput;
	Widget->OnTouchEnded(Geometry, Finger(1, Camera + FVector2D(54.0, 0.0), false));
	PC->PostProcessInput(1.0f / 60.0f, false);
	TestTrue(TEXT("Release stops turn immediately"), Last.Equals(PC->RotationInput));
	TestFalse(TEXT("Releasing the camera leaves movement held"), Pawn->ConsumeMovementInputVector().IsNearlyZero());

	PC->SetSettingsMenuOpen(true);
	PC->SetSettingsMenuOpen(false);
	PC->PostProcessInput(1.0f / 60.0f, false);
	TestTrue(TEXT("Opening settings clears the held stick"), Pawn->ConsumeMovementInputVector().IsNearlyZero());
	for (int32 Hz : {30, 60, 120})
	{
		PC->RotationInput = FRotator::ZeroRotator;
		Widget->OnTouchStarted(Geometry, Finger(1, Camera));
		Widget->OnTouchMoved(Geometry, Finger(1, Camera + FVector2D(4, 0)));
		PC->PostProcessInput(1.f / Hz, false);
		TestTrue(TEXT("Dead zone"), PC->RotationInput.IsNearlyZero());
		Widget->OnTouchMoved(Geometry, Finger(1, Camera + FVector2D(44, 0)));
		for (int32 Frame = 0; Frame < Hz; ++Frame) PC->PostProcessInput(1.f / Hz, false);
		TestTrue(TEXT("One second with 75 ms ramp"), FMath::IsNearlyEqual(PC->RotationInput.Yaw, 59.2, .01));
		Widget->OnTouchEnded(Geometry, Finger(1, Camera, false));
	}

	PC->RotationInput = FRotator::ZeroRotator;
	Widget->OnTouchStarted(Geometry, Finger(1, Camera));
	Widget->OnTouchStarted(Geometry, Finger(0, Stick));
	Widget->OnTouchMoved(Geometry, Finger(1, Camera - FVector2D(0, 36)));
	Widget->OnTouchEnded(Geometry, Finger(0, Stick, false));
	PC->PostProcessInput(1.f / 60, false);
	TestTrue(TEXT("Pitch survives movement release"), PC->RotationInput.Pitch > 0);
	PC->FlushPressedKeys();
	PC->RotationInput = FRotator::ZeroRotator;
	PC->PostProcessInput(1.f / 60, false);
	TestTrue(TEXT("Focus loss clears pitch"), PC->RotationInput.IsNearlyZero());
	PC->RotationInput = InitialRotationInput;
	return true;
}

#endif

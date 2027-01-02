// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Camera/CameraTypes.h"
#include "Components/CapsuleComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Misc/AutomationTest.h"
#include "SceneBridge.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSceneBridgeTest, "Anify.Apartment.SceneBridge",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSceneBridgeTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	if (!TestNotNull(TEXT("Visitor"), Visitor)) return false;

	const auto Key = [PC](FKey Name, EInputEvent Event)
	{
		return PC->InputKey(FInputKeyEventArgs::CreateSimulated(Name, Event, 1.f));
	};
	const auto Stand = [&](const TCHAR* Id)
	{
		TestTrue(Id, PC->EnterAt(Id));
	};

	// Every stand is free, level with its floor, and resolves to itself.
	const auto Body = Visitor->GetCapsuleComponent()->GetCollisionShape();
	const FCollisionQueryParams Query(NAME_None, false, Visitor);
	for (const FSceneStand& Spot : SceneBridge::Stands())
	{
		FHitResult Floor;
		TestFalse(FString(Spot.Id) + TEXT(" is clear"),
			World->OverlapBlockingTestByChannel(Spot.Location, FQuat::Identity, ECC_Pawn, Body, Query));
		TestTrue(FString(Spot.Id) + TEXT(" has a floor"), World->SweepSingleByChannel(Floor, Spot.Location,
			Spot.Location - FVector(0, 0, 12), FQuat::Identity, ECC_Pawn, Body, Query));
		TestEqual(FString(Spot.Id) + TEXT(" nearest"), FString(SceneBridge::NearestStand(Spot.Location)->Id), FString(Spot.Id));
	}
	TestFalse(TEXT("Unknown stand"), PC->EnterAt(TEXT("solace:roof")));

	Stand(TEXT("solace:painting"));
	TestTrue(TEXT("Nothing is offered without a host"), PC->GetInteractionPrompt().IsEmpty());

	TArray<FScenePoint> Points;
	FString Anchor;
	const FString A = TEXT("game:0123456789abcdef0123456789abcdef"), B = TEXT("game:fedcba9876543210fedcba9876543210");
	SceneBridge::Parse(TEXT("solace:park\nadventure:worlds\t绘画冒险\n") + A + TEXT("\t星海\n"), Points, Anchor);
	TestEqual(TEXT("Anchor"), Anchor, FString(TEXT("solace:park")));
	if (!TestEqual(TEXT("Points"), Points.Num(), 2)) return false;

	PC->OfferScenePoints(Points);
	TestTrue(TEXT("Painting names the adventure"), PC->GetInteractionPrompt().Text.ToString().Contains(TEXT("绘画冒险")));
	PC->SetControlRotation(FRotator(0, 90, 0));
	TestTrue(TEXT("Facing away"), PC->GetInteractionPrompt().IsEmpty());
	Visitor->SetActorLocation(FVector(269, 20, 92));
	TestTrue(TEXT("Not through the wall"), PC->GetInteractionPrompt().IsEmpty());

	Stand(TEXT("solace:painting"));
	PC->OpenScenePoint(TEXT("adventure:worlds"));
	TestEqual(TEXT("Adventure"), SceneBridge::LastActivated, FString(TEXT("adventure:worlds")));

	Stand(TEXT("solace:cabinet"));
	TestTrue(TEXT("Cabinet names its only game"), PC->GetInteractionPrompt().Text.ToString().Contains(TEXT("星海")));
	SceneBridge::bEnglish = true;
	const FString English = PC->GetInteractionPrompt().Text.ToString();
	SceneBridge::bEnglish = false;
	TestEqual(TEXT("Cabinet in English"), English, FString(TEXT("Play  ·  星海")));
	Points.Add({B, FText::FromString(TEXT("山径"))});
	PC->OfferScenePoints(Points);
	Key(EKeys::F, IE_Pressed);
	Key(EKeys::F, IE_Released);
	SceneBridge::LastList.Empty();
	FScenePageInput Use;
	Use.Pressed = EScenePress::Interact;
	PC->ApplyPageInput(Use, .016f);
	TestEqual(TEXT("The page lists several games"), SceneBridge::LastList, FString(TEXT("game")));

	// This test has no screen, so scene_e2e.py checks where the prompt is drawn.
	PC->UpdateCameraManager(0);
	TestTrue(TEXT("The prompt hangs at the shelves"), !SceneBridge::LastPrompt.IsEmpty() && PC->GetInteractionPrompt().At.Get(FVector::ZeroVector).Equals(FVector(-90, 228, 122), 1));
	PC->SetScenePaused(true);
	TestTrue(TEXT("A pause takes the prompt away"), SceneBridge::LastPrompt.IsEmpty() && SceneBridge::LastPromptAt.IsZero());
	const auto Pad = [&](const FKey& Name) { SceneBridge::LastButton.Empty(); Key(Name, IE_Pressed); return SceneBridge::LastButton; };
	TestTrue(TEXT("The page hears the gamepad while it holds the scene"), Pad(EKeys::Gamepad_DPad_Up) == TEXT("previous") && Pad(EKeys::Gamepad_DPad_Right) == TEXT("next") &&
		Pad(EKeys::Gamepad_FaceButton_Bottom) == TEXT("press") && Pad(EKeys::Gamepad_FaceButton_Right) == TEXT("back") && Pad(EKeys::Gamepad_Special_Right) == TEXT("back") && Pad(EKeys::Escape).IsEmpty());
	PC->SetScenePaused(false);
	PC->OfferScenePoints({});
	TestTrue(TEXT("Withdrawn points leave no prompt"), PC->GetInteractionPrompt().IsEmpty());

	// The page asks for the mouse unless the player uses a gamepad.
	Key(EKeys::Gamepad_DPad_Left, IE_Pressed);
	TestEqual(TEXT("The page hears of the gamepad"), SceneBridge::LastDevice, FString(TEXT("gamepad")));
	Key(EKeys::W, IE_Pressed);
	Key(EKeys::W, IE_Released);
	TestEqual(TEXT("The page hears of the keyboard"), SceneBridge::LastDevice, FString(TEXT("keys")));

	const FVector Place = Visitor->GetActorLocation();
	const FRotator View(-7, 71, 0);
	PC->SetControlRotation(View);
	Visitor->StartSprint();
	PC->SetScenePaused(true);
	TestTrue(TEXT("World frozen"), PC->IsPaused());
	TestTrue(TEXT("Keys are swallowed"), Key(EKeys::Escape, IE_Pressed));
	Visitor->SetActorLocation(Place + FVector(0, 0, 400));
	PC->SetControlRotation(FRotator::ZeroRotator);
	PC->SetScenePaused(false);
	TestFalse(TEXT("World runs"), PC->IsPaused());
	TestTrue(TEXT("Place restored"), Visitor->GetActorLocation().Equals(Place, 1.));
	TestTrue(TEXT("View restored"), PC->GetControlRotation().Equals(View, .1f));
	TestFalse(TEXT("Input returned"), PC->IsInputBlocked());
	PC->ResetPlayerPosition();
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FScenePageTest, "Anify.Apartment.PageControls",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FScenePageTest::RunTest(const FString& Parameters)
{
	auto* PC = Cast<AAnifyApartmentPlayerController>(GEngine->GameViewport->GetWorld()->GetFirstPlayerController());
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	if (!TestNotNull(TEXT("Visitor"), Visitor)) return false;
	const auto Send = [PC](FVector2D Move, FVector2D Look, int32 Held = 0, int32 Pressed = 0, float Seconds = 1.f / 60)
	{
		PC->RotationInput = FRotator::ZeroRotator;
		FScenePageInput Input;
		Input.Move = Move;
		Input.Look = Look;
		Input.Held = Held;
		Input.Pressed = Pressed;
		PC->ApplyPageInput(Input, Seconds);
		return PC->RotationInput;
	};
	const FVector2D None = FVector2D::ZeroVector;
	const FAnifyApartmentSettingsData Before = PC->GetSettings();
	const auto Settings = [PC](const TCHAR* Yaw, const TCHAR* InvertY, const TCHAR* Fov)
	{
		PC->ReceiveSettings(FString::Printf(TEXT(R"({"yaw":%s,"pitch":1,"fov":%s,"invertX":false,"invertY":%s,"walk":false,"quality":0,"fps":120,"vsync":true})"), Yaw, Fov, InvertY));
	};

	TestTrue(TEXT("A degree is a degree, to the right and up"), Send(None, {10, 4}).Equals(FRotator(4, 10, 0), .001));
	TestTrue(TEXT("A touch on the page is a touch"), PC->IsTouchInput());
	Settings(TEXT("2"), TEXT("true"), TEXT("90"));
	TestTrue(TEXT("Sensitivity and inversion count"), Send(None, {10, 4}).Equals(FRotator(-4, 20, 0), .001));
	TestEqual(TEXT("The field of view is the page's"), PC->GetSettings().CameraFOV, 90.f);
	Settings(TEXT("1"), TEXT("false"), TEXT("78"));
	TestTrue(TEXT("The page's defaults are the scene's"), Before.YawSensitivity == 1 && Before.CameraFOV == 78 && Before.FrameRateLimit == 120 && Before.bVSync);

	// The same way at every frame rate, and none after the release.
	const double Yaw = FMath::DegreesToRadians(PC->GetControlRotation().Yaw);
	for (const int32 Hz : {30, 120})
	{
		Visitor->ConsumeMovementInputVector();
		Send(None, None);
		for (int32 Frame = 0; Frame < Hz; ++Frame) Send({0, 1}, None, 0, 0, 1.f / Hz);
		const FVector Way = Visitor->ConsumeMovementInputVector() / Hz;
		TestTrue(TEXT("Forward for a second with a 65 ms ramp"), FMath::IsNearlyEqual(Way.X * FMath::Cos(Yaw) + Way.Y * FMath::Sin(Yaw), .935, .002));
	}
	Send(None, None);
	TestTrue(TEXT("A release stops at once"), Visitor->ConsumeMovementInputVector().IsNearlyZero());

	Send(None, None, EScenePress::Jump, EScenePress::Jump);
	TestTrue(TEXT("Jump goes down"), Visitor->bPressedJump);
	Send(None, None);
	TestFalse(TEXT("And up"), Visitor->bPressedJump);
	Send(None, None, 0, EScenePress::Jump);
	TestTrue(TEXT("A tap shorter than a frame still jumps"), Visitor->bPressedJump);
	PC->SetScenePaused(true);
	TestTrue(TEXT("A pause takes nothing and lets go"), Send({0, 1}, {10, 0}, EScenePress::Jump, EScenePress::Jump).IsZero() && !Visitor->bPressedJump);
	PC->SetScenePaused(false);
	Send(None, None, EScenePress::Jump);
	TestFalse(TEXT("What was held into the pause has to go down again"), Visitor->bPressedJump);

	SceneBridge::Menus = 0;
	PC->InputKey(FInputKeyEventArgs::CreateSimulated(EKeys::W, IE_Pressed, 1.f));
	PC->InputKey(FInputKeyEventArgs::CreateSimulated(EKeys::W, IE_Released, 0.f));
	TestFalse(TEXT("The keyboard takes over again"), PC->IsTouchInput());
	PC->RotationInput = FRotator::ZeroRotator;
	PC->ResetPlayerPosition();
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSceneChairTest, "Anify.Apartment.Chair",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSceneChairTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	if (!TestNotNull(TEXT("Visitor"), Visitor)) return false;

	// The chair and the lit display stand where the view expects them.
	const auto Hits = [&](const FVector& From, const FVector& To)
	{
		FHitResult Hit;
		World->LineTraceSingleByChannel(Hit, From, To, ECC_Pawn, FCollisionQueryParams(NAME_None, false, Visitor));
		return Hit;
	};
	const FHitResult Chair = Hits({-40, 1300, 80}, {-40, 1160, 80});
	TestTrue(FString::Printf(TEXT("The chair is there: %s"), *Chair.ImpactPoint.ToString()), Chair.bBlockingHit && FMath::Abs(Chair.ImpactPoint.Y - 1225) < 25);

	const FVector Place(-40, 1275, 92);
	const FRotator View(-6, -80, 0);
	Visitor->SetActorLocation(Place, false, nullptr, ETeleportType::TeleportPhysics);
	PC->SetControlRotation(View);
	TestTrue(TEXT("Without a game nobody sits down"), PC->GetInteractionPrompt().IsEmpty());
	PC->OfferScenePoints({{TEXT("game:0123456789abcdef0123456789abcdef"), FText::FromString(TEXT("星海"))}});
	TestEqual(TEXT("The chair says so"), PC->GetInteractionPrompt().Text.ToString(), FString(TEXT("坐下来玩")));
	PC->SetControlRotation(FRotator(0, 90, 0));
	TestTrue(TEXT("Not with the back to it"), PC->GetInteractionPrompt().IsEmpty());
	PC->SetControlRotation(View);

	const auto Camera = [&](double Aspect)
	{
		FMinimalViewInfo Info;
		Visitor->CalcCamera(0, Info);
		FMinimalViewInfo Seen = Info;
		Seen.Location = Visitor->GetPawnViewLocation();
		Visitor->Chair.Look(Seen, Aspect);
		return Seen;
	};
	const auto Key = [PC](const FKey& Name) { PC->InputKey(FInputKeyEventArgs::CreateSimulated(Name, IE_Pressed, 1.f)); };
	const auto Use = [PC] { FScenePageInput Input; Input.Pressed = EScenePress::Interact; PC->ApplyPageInput(Input, .016f); };
	SceneBridge::Seated = SceneBridge::Menus = 0;
	Use();
	TestTrue(TEXT("The chair takes the input"), PC->IsInputBlocked() && PC->GetInteractionPrompt().IsEmpty());
	double Lowest = 1e9, Step = 0;
	FVector Last = Camera(1.6).Location;
	for (int32 Frame = 0; Frame < 130; ++Frame)
	{
		PC->Tick(1.f / 60);
		const FVector Eye = Camera(1.6).Location;
		Step = FMath::Max(Step, FVector::Dist(Eye, Last));
		Lowest = FMath::Min(Lowest, Eye.Z);
		Last = Eye;
	}
	TestEqual(TEXT("The page hears once that the display fills the screen"), SceneBridge::Seated, 1);
	TestTrue(FString::Printf(TEXT("The view moves without a jump: %.1f cm"), Step), Step < 4);
	TestTrue(TEXT("And gives way in the seat"), Lowest < 120 && Lowest > 115);
	for (const double Aspect : {390. / 844, 1440. / 900, 2.4})
	{
		const FMinimalViewInfo Seen = Camera(Aspect);
		const double Away = Seen.Location.Y - 1101.3, Tall = FMath::Tan(FMath::DegreesToRadians(Seen.FOV / 2)) / Seen.AspectRatio * Away;
		TestTrue(FString::Printf(TEXT("The display covers an aspect of %.2f"), Aspect), Away > 12 && Tall < 27.3 && Tall * Aspect < 51.35 && Seen.Rotation.Equals(FRotator(0, -90, 0), .01));
	}

	// The page holds the scene with its list, and may ask for standing up before it lets go.
	PC->SetScenePaused(true);
	PC->StandUp();
	PC->Tick(1);
	TestTrue(TEXT("Nothing moves in a pause"), Visitor->Chair.IsUsed());
	PC->SetScenePaused(false);
	for (int32 Frame = 0; Frame < 50; ++Frame) PC->Tick(1.f / 60);
	TestTrue(TEXT("Up again, where the player stood and looked"), !PC->IsInputBlocked() && Visitor->GetActorLocation().Equals(Place, 3.) && PC->GetControlRotation().Equals(View, .1));

	Use();
	PC->Tick(.4f);
	Key(EKeys::Escape);
	PC->Tick(.8f);
	TestTrue(TEXT("Escape on the way down stands up and opens no settings"), !PC->IsInputBlocked() && SceneBridge::Menus == 0 && SceneBridge::Seated == 1);
	Use();
	PC->ResetPlayerPosition();
	TestFalse(TEXT("The way back to the start leaves the chair"), PC->IsInputBlocked());
	PC->OfferScenePoints({});
	return true;
}
#endif

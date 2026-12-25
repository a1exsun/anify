// Copyright Anify. All Rights Reserved.
#include "AnifySuite.h"
#include "SolaceTransit.h"
#include "AnifyCharacterDefinition.h"
#include "Camera/CameraComponent.h"
#include "Components/CapsuleComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "EngineUtils.h"
#include "Engine/LocalPlayer.h"
#include "Engine/GameViewportClient.h"
#include "SceneView.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/SpringArmComponent.h"
#if PLATFORM_WASM
#include "Engine/Engine.h"
#include "Stats/ThreadIdleStats.h"
#include "Widgets/Input/SVirtualJoystick.h"
#include <emscripten/threading.h>
#include <atomic>
#endif
#if WITH_EDITOR
#include "ShaderCompiler.h"
#endif

void AAnifySuiteMode::FlushShaderCompilationForCapture()
{
#if WITH_EDITOR
	if (GShaderCompilingManager) GShaderCompilingManager->FinishAllCompilation();
#endif
}

AAnifySuiteVisitor::AAnifySuiteVisitor()
{
	bFirstPerson = true;
	FollowCamera->SetupAttachment(GetRootComponent());
	FollowCamera->SetRelativeLocation(FVector(0, 0, 68));
	FollowCamera->bUsePawnControlRotation = true;
	FollowCamera->bOverrideAspectRatioAxisConstraint = true;
	FollowCamera->AspectRatioAxisConstraint = AspectRatio_MaintainYFOV;
	CameraBoom->SetAutoActivate(false);
	GetCapsuleComponent()->InitCapsuleSize(28, 90);
	GetCharacterMovement()->MaxStepHeight = 23;
	GetCharacterMovement()->MinAnalogWalkSpeed = 0;
	WalkSpeed = 110;
	RunSpeed = 165;
	SprintSpeed = 255;
	GetCharacterMovement()->MaxWalkSpeed = RunSpeed;
}

void AAnifySuiteVisitor::CalcCamera(float DeltaTime, FMinimalViewInfo& OutResult)
{
	Super::CalcCamera(DeltaTime, OutResult);
#if !UE_BUILD_SHIPPING
	static const bool bGlass = FParse::Param(FCommandLine::Get(), TEXT("SuiteGlass"));
	if (bGlass) InspectGlass(OutResult);
	static const bool bTraceMotion = FParse::Param(FCommandLine::Get(), TEXT("SuiteMotion"));
	if (bTraceMotion)
	{
		const FVector& Eye = OutResult.Location;
		UE_LOG(LogTemp, Display, TEXT("Solace motion %llu %.6f %.6f %.4f %.4f %.4f %.5f %.5f %.4f"),
			GFrameCounter, FPlatformTime::Seconds(), DeltaTime, Eye.X, Eye.Y, Eye.Z,
			OutResult.Rotation.Yaw, OutResult.Rotation.Pitch, GetVelocity().Size2D());
	}
#endif
	const auto* PC = Cast<APlayerController>(Controller);
	if (!PC) return;
	int32 Width, Height;
	PC->GetViewportSize(Width, Height);
	if (Width > 0 && Height > Width)
	{
		// MaintainY derives the vertical angle from a reference film gate. A 16:9 gate
		// crops portrait to 24 degrees horizontally. Frame for ~46 degrees on a tall phone.
		OutResult.AspectRatio = .88f;
	}
}

AAnifySuiteMode::AAnifySuiteMode()
{
	DefaultPawnClass = AAnifySuiteVisitor::StaticClass();
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.TickGroup = TG_PostPhysics;
}

#if PLATFORM_WASM
namespace
{
	// Shared with wasm-gate.js. The browser owns the stamp, UE owns the cap.
	std::atomic<uint32> FrameStamp[2]{};
}
#endif

bool USolaceBrowserClock::Initialize(UEngine* Engine)
{
#if PLATFORM_WASM
	FrameStamp[0].store(0);
	FrameStamp[1].store(0);
	PreviousStamp = 0;
	MAIN_THREAD_EM_ASM({
		Module['stopSolaceClock'] = window.startSolaceClock(new Int32Array(HEAP8.buffer, $0, 2));
	}, double(UPTRINT(FrameStamp)));
	bActive = true;
#endif
	return bActive;
}

void USolaceBrowserClock::Shutdown(UEngine* Engine)
{
#if PLATFORM_WASM
	MAIN_THREAD_EM_ASM({
		Module['stopSolaceClock']();
		delete Module['stopSolaceClock'];
	});
	bActive = false;
#endif
}

ECustomTimeStepSynchronizationState USolaceBrowserClock::GetSynchronizationState() const
{
	return bActive ? ECustomTimeStepSynchronizationState::Synchronized : ECustomTimeStepSynchronizationState::Closed;
}

bool USolaceBrowserClock::UpdateTimeStep(UEngine* Engine)
{
#if PLATFORM_WASM
	if (!bActive || FApp::IsBenchmarking() || FApp::UseFixedTimeStep() || Engine->bUseFixedFrameRate) return true;
	const int32 Cap = FMath::RoundToInt(Engine->GetMaxFPS());
	FrameStamp[1].store(FMath::Max(0, Cap));
	const double Start = FPlatformTime::Seconds();
	if (FrameStamp[0].load() == PreviousStamp)
	{
		UE::Stats::FThreadIdleStats::FScopeIdle Idle;
		// A hidden tab can stop sending animation frames.
		emscripten_futex_wait(&FrameStamp[0], PreviousStamp, 64.0);
	}
	const double Now = FPlatformTime::Seconds();
	const uint32 Stamp = FrameStamp[0].load();
	// Unsigned subtraction handles the microsecond counter wrapping. Use
	// elapsed display time, not the variable delay between wakeups.
	const double Elapsed = (Stamp - PreviousStamp) * 1.e-6;
	const bool bContinuous = PreviousStamp && Elapsed > 0.0 && Elapsed <= 0.1;
	PreviousStamp = Stamp;
	UpdateApplicationLastTime();
	FApp::SetCurrentTime(Now);
	FApp::SetDeltaTime(bContinuous ? Elapsed : FMath::Clamp(Now - FApp::GetLastTime(), 0.0, 0.064));
	FApp::SetIdleTime(Now - Start);
	FApp::SetIdleTimeOvershoot(0.0);
	return false;
#else
	return true;
#endif
}

#if PLATFORM_WASM
void AAnifySuiteMode::EndPlay(const EEndPlayReason::Type Reason)
{
	if (BrowserClock.IsValid() && GEngine && GEngine->GetCustomTimeStep() == BrowserClock.Get())
	{
		GEngine->SetCustomTimeStep(nullptr);
	}
	Super::EndPlay(Reason);
}
#endif

void AAnifySuiteMode::StartPlay()
{
	Super::StartPlay();
#if PLATFORM_WASM
	if (SVirtualJoystick::ShouldDisplayTouchInterface() && FParse::Param(FCommandLine::Get(), TEXT("nothreading")) &&
		!emscripten_is_main_browser_thread() && !GEngine->GetCustomTimeStep())
	{
		BrowserClock = NewObject<USolaceBrowserClock>(GEngine);
		GEngine->SetCustomTimeStep(BrowserClock.Get());
	}
#endif
	// Look across the sofa and kitchen instead of silhouetting the resident against the glass.
	Resident = GetWorld()->SpawnActor<AAnifyApartmentCharacter>(FVector(78, -90, 86), FRotator(0, 75, 0));
	check(Resident && Resident->GetDefinition());
	FaceResident();
	// The resident is visible on the first draw, before the first occlusion result.
	Resident->GetMesh()->VisibilityBasedAnimTickOption = EVisibilityBasedAnimTickOption::AlwaysTickPoseAndRefreshBones;
	Upstairs.Add(Resident);
	const FName Tags[] = {TEXT("SuiteBody"), TEXT("SuiteLeftFoot"), TEXT("SuiteRightFoot")};
	for (TActorIterator<AActor> It(GetWorld()); It; ++It)
	{
		if (auto* Lift = Cast<ASolaceTransit>(*It)) Transit = Lift;
		if (It->ActorHasTag(TEXT("SolaceContents"))) Contents.Add(*It);
		if (It->ActorHasTag(TEXT("SolaceHome"))) Upstairs.Add(*It);
		if (It->ActorHasTag(TEXT("SolaceStreet")))
		{
			Street.Add(*It);
			if (It->ActorHasTag(TEXT("Meridian_SunsetCoach"))) Trains.Add(*It);
			if (It->ActorHasTag(TEXT("Meridian_PortLoop"))) Buses.Add(*It);
			if (It->ActorHasTag(TEXT("Meridian_ShortHand"))) HourHands.Add(*It);
			if (It->ActorHasTag(TEXT("Meridian_LongHand"))) MinuteHands.Add(*It);
			if (It->ActorHasTag(TEXT("Meridian_WindSails"))) WindSails = *It;
			if (It->ActorHasTag(TEXT("Meridian_RunnerStone"))) RunnerStone = *It;
		}
		for (int32 i = 0; i < UE_ARRAY_COUNT(Tags); ++i)
		{
			if (It->ActorHasTag(Tags[i])) Contact[i] = *It;
		}
	}
	check(Contact[0] && Contact[1] && Contact[2]);
#if !UE_BUILD_SHIPPING
	bTour = FParse::Param(FCommandLine::Get(), TEXT("SuiteTour"));
	if (FParse::Param(FCommandLine::Get(), TEXT("SuiteSurvey"))) Survey();
	if (FParse::Param(FCommandLine::Get(), TEXT("SuiteStill")))
		Resident->GetMesh()->GlobalAnimRateScale = 0;
#endif
	SelectFloor();
	UpdateContact();
}

void AAnifySuiteMode::FaceResident() const
{
	auto* PC = GetWorld()->GetFirstPlayerController();
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	if (Visitor && Resident)
	{
		const FVector Eye = Visitor->GetActorLocation() + FVector(0, 0, 68);
		PC->SetControlRotation((Resident->GetActorLocation() - Eye).Rotation());
	}
}

FString AAnifySuiteMode::ResidentStatus() const
{
	if (!IsValid(Resident)) return TEXT("角色 · 无实例");
	const auto* Body = Resident->GetMesh();
	const auto* PC = GetWorld()->GetFirstPlayerController();
	const auto* Camera = PC ? PC->PlayerCameraManager.Get() : nullptr;
	if (!Camera || !Body->GetSkeletalMeshAsset()) return TEXT("角色 · 无相机或网格");

	const FVector Eye = Camera->GetCameraLocation();
	const FVector Target = Resident->GetActorLocation() + FVector(0, 0, 45);
	FCollisionQueryParams Query(NAME_None, false, Resident);
	Query.AddIgnoredActor(PC->GetPawn());
	const bool bBlocked = GetWorld()->LineTraceTestByChannel(Eye, Target, ECC_Visibility, Query);
	int32 Bound = 0;
	for (int32 Index = 0; Index < Body->GetNumMaterials(); ++Index)
	{
		if (Body->GetMaterial(Index)) ++Bound;
	}
	return FString::Printf(TEXT("%s · %.1f m · %+.0f° · %s · 材质 %d/%d · 近期渲染 %d"),
		*GetNameSafe(Body->GetSkeletalMeshAsset()), FVector::Distance(Target, Eye) / 100.,
		FRotator::NormalizeAxis((Target - Eye).Rotation().Yaw - Camera->GetCameraRotation().Yaw),
		bBlocked ? TEXT("遮挡") : TEXT("直视"), Bound, Body->GetNumMaterials(), Body->WasRecentlyRendered());
}

void AAnifySuiteMode::UpdateContact()
{
	// All walking surfaces in Solace share the same floor plane.
	const TArray<FAnifyCharacterFoot>& Feet = Resident->GetDefinition()->Feet;
	if (Feet.Num() != 2)
	{
		for (AActor* Shadow : Contact) Shadow->SetActorHiddenInGame(true);
		return;
	}
	FVector Center = FVector::ZeroVector;
	for (int32 i = 0; i < 2; ++i)
	{
		const FVector Ankle = Resident->GetMesh()->GetSocketLocation(Feet[i].Ankle);
		const FVector Ball = Resident->GetMesh()->GetSocketLocation(Feet[i].Ball);
		FVector Sole = (Ankle + Ball) * .5;
		Sole.Z = .4;
		Contact[i+1]->SetActorLocationAndRotation(Sole, FRotator(0, (Ball - Ankle).Rotation().Yaw, 0));
		Center += Sole * .5;
	}
	Center.Z = .3;
	Contact[0]->SetActorLocation(Center);
}

void AAnifySuiteMode::SelectFloor()
{
	const auto* PC = GetWorld()->GetFirstPlayerController();
	const APawn* Player = PC ? PC->GetPawn() : nullptr;
	if (!Player) return;

	// Change visibility while enclosed in the lift or switchback. Never
	// unload assets, rebuild physics or toggle the shared light and stair.
	const FVector P = Player->GetActorLocation();
	// Only the stair and express stack connect the two levels. Height
	// alone must not hide the skyline on elevated city walks.
	const bool bBeyondTower = P.X < -500 || P.X > 3500 || FMath::Abs(P.Y) > 2000;
	auto Show = [](const TArray<TWeakObjectPtr<AActor>>& Actors, bool& bShown, bool bNext)
	{
		if (bShown == bNext) return;
		bShown = bNext;
		for (const auto& Item : Actors)
		{
			if (auto* Actor = Item.Get()) Actor->SetActorHiddenInGame(!bShown);
		}
	};
	Show(Upstairs, bHomeVisible, !bBeyondTower && P.Z > (bHomeVisible ? -910 : -820));
	// The shell closes the west side of the landing. Keep it and its lights
	// until the floor transition, but retire the obscured furniture sooner.
	const bool bOutside = P.X > 1512 && Transit.IsValid() && Transit->IsFrontDoorClosed();
	Show(Contents, bContentsVisible, bHomeVisible && !bOutside);
	Show(Street, bStreetVisible, bBeyondTower || P.Z < (bStreetVisible ? -2300 : -2400));
}

void AAnifySuiteMode::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	SelectFloor();
	if (bStreetVisible) RunTimetable();
	if (!Resident || !bHomeVisible) return;
	// Spawn collision may raise the capsule above the floor. Only align the resident's
	// animated mesh, after the first pose update.
	auto* Mesh = Resident->GetMesh();
	const double Lift = -Mesh->GetComponentLocation().Z;
	if (!FMath::IsNearlyZero(Lift)) Mesh->AddWorldOffset(FVector(0, 0, Lift));
	UpdateContact();
#if !UE_BUILD_SHIPPING
	// Measure the actual player projection after the camera and resident have both drawn.
	if (!bViewLogged && (Resident->GetMesh()->WasRecentlyRendered() || GetWorld()->GetTimeSeconds() > 2.f))
	{
		auto* PC = GetWorld()->GetFirstPlayerController();
		auto* Local = PC ? PC->GetLocalPlayer() : nullptr;
		FSceneViewProjectionData View;
		if (Local && Local->ViewportClient && Local->ViewportClient->Viewport &&
			Local->GetProjectionData(Local->ViewportClient->Viewport, View))
		{
			const FIntRect Rect = View.GetConstrainedViewRect();
			const FMatrix& M = View.ProjectionMatrix;
			const FVector Target = Resident->GetActorLocation() + FVector(0, 0, 45);
			const FVector4 Clip = View.ComputeViewProjectionMatrix().TransformFVector4(FVector4(Target, 1));
			UE_LOG(LogTemp, Display, TEXT("Solace view rect=%s HFOV=%.2f VFOV=%.2f rotation=%s resident=%s NDC=(%.3f,%.3f) depth=%.1f"),
				*Rect.ToString(), FMath::RadiansToDegrees(2 * FMath::Atan(1. / M.M[0][0])),
				FMath::RadiansToDegrees(2 * FMath::Atan(1. / M.M[1][1])), *PC->GetControlRotation().ToString(),
				*GetNameSafe(Resident->GetMesh()->GetSkeletalMeshAsset()), Clip.X / Clip.W, Clip.Y / Clip.W, Clip.W);
			UE_LOG(LogTemp, Display, TEXT("Solace resident %s location=%s yaw=%.1f bounds=%s visible=%d"),
				*ResidentStatus(), *Resident->GetActorLocation().ToString(), Resident->GetActorRotation().Yaw,
				*Resident->GetMesh()->Bounds.BoxExtent.ToString(), Resident->GetMesh()->IsVisible() && !Resident->IsHidden());
			bViewLogged = true;
		}
	}
	if (bTour) Tour(DeltaSeconds);
#endif
}

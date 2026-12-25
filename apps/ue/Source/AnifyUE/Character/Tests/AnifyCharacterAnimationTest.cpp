// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyCharacterAnimInstance.h"
#include "AnifyCharacterSettings.h"
#include "AnifySuite.h"
#include "Animation/AnimSequence.h"
#include "Animation/AnimationPoseData.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/SkeletalMesh.h"
#include "Misc/AutomationTest.h"

namespace
{
constexpr auto CharacterFlags = EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter;

const UAnifyCharacterDefinition* DefaultCharacter()
{
	return GetDefault<UAnifyCharacterSettings>()->DefaultCharacter.LoadSynchronous();
}

void Setup(FAnifyCharacterAnimProxy& Proxy, const UAnifyCharacterDefinition* Definition)
{
	Proxy.Definition = Definition;
	TArray<FBoneIndexType> Required;
	for (int32 I = 0; I < Definition->Mesh->GetRefSkeleton().GetNum(); ++I) Required.Add(I);
	Proxy.GetRequiredBones().InitializeTo(Required, UE::Anim::FCurveFilterSettings(), *Definition->Mesh);
}
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyCharacterStates, "Anify.Character.Anim.States", CharacterFlags)
bool FAnifyCharacterStates::RunTest(const FString&)
{
	using enum EAnifyLocomotion;
	const auto* Default = DefaultCharacter();

	// Idle and Walk alone: one-shot states last a single update.
	auto* Minimal = NewObject<UAnifyCharacterDefinition>();
	Minimal->Mesh = Default->Mesh;
	Minimal->Locomotion = {{Idle, *Default->FindClip(Idle)}, {Walk, *Default->FindClip(Walk)}};
	TestTrue(TEXT("Run borrows Walk"), Minimal->FindClip(Run) == Minimal->FindClip(Walk));
	TestTrue(TEXT("Seated borrows Idle"), Minimal->FindClip(Seated) == Minimal->FindClip(Idle));

	// The same character with its own one-shots plays each to the end.
	auto* Full = NewObject<UAnifyCharacterDefinition>();
	Full->Mesh = Default->Mesh;
	Full->Locomotion = Minimal->Locomotion;
	for (auto State : {Stop, JumpStart, Land}) Full->Locomotion.Add(State, {Default->FindClip(Walk)->Sequence, 0});

	for (const auto* Definition : {Minimal, Full})
	{
		const bool bOwn = Definition == Full;
		FAnifyCharacterAnimProxy P;
		Setup(P, Definition);
		auto Step = [&](EAnifyLocomotion Expected, float Delta = 0.1f)
		{
			P.Update(Delta);
			TestEqual(bOwn ? TEXT("State with own clips") : TEXT("State with borrowed clips"), int32(P.State), int32(Expected));
		};
		Step(Idle);
		P.Motion = {200, EAnifyGaitMode::Walk};
		Step(Walk);
		P.Motion = {600, EAnifyGaitMode::Sprint};
		Step(Run);
		P.Motion = {};
		Step(Stop);
		if (bOwn) Step(Stop, 10);
		Step(Idle);
		P.Motion.bFalling = true;
		Step(JumpStart);
		if (bOwn) Step(JumpStart, 10);
		Step(FallLoop);
		P.Motion.bFalling = false;
		Step(Land);
		if (bOwn) Step(Land, 10);
		P.Motion.bCrouched = true;
		Step(CrouchIdle);
		P.Motion.Speed = 180;
		Step(CrouchWalk);
		P.Motion.bSeated = true;
		Step(Seated);
		P.Motion = {};
		Step(Idle);
	}
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyCharacterBaked, "Anify.Character.Anim.BakedPose", CharacterFlags)
bool FAnifyCharacterBaked::RunTest(const FString&)
{
	using enum EAnifyLocomotion;
	FAnifyCharacterAnimProxy P;
	Setup(P, DefaultCharacter());
	for (auto State : {Idle, Walk})
	{
		P.Motion = {State == Walk ? P.Definition->FindClip(Walk)->GroundSpeed : 0, EAnifyGaitMode::Walk};
		for (int32 I = 0; I < 3; ++I) P.Update(0.25f);
		TestEqual(TEXT("State"), int32(P.State), int32(State));
		const auto* Clip = P.Definition->FindClip(State)->Sequence.Get();
		for (float T : {0.f, 0.25f, 0.5f, 0.75f, 0.99f})
		{
			FMemMark Mark(FMemStack::Get());
			P.Time = Clip->GetPlayLength() * T;
			FPoseContext Actual(&P), Expected(&P);
			P.Evaluate(Actual);
			FAnimationPoseData Data(Expected);
			Clip->GetAnimationPose(Data, FAnimExtractContext(double(P.Time)));
			for (auto I : Actual.Pose.ForEachBoneIndex())
				if (!Actual.Pose[I].Equals(Expected.Pose[I], 1.e-5))
					AddError(FString::Printf(TEXT("%s t=%f bone=%d"), *Clip->GetName(), P.Time, I.GetInt()));
		}
	}
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyCharacterContact, "Anify.Character.Anim.FootContact", CharacterFlags)
bool FAnifyCharacterContact::RunTest(const FString&)
{
	const auto* Definition = DefaultCharacter();
	const auto& Ref = Definition->Mesh->GetRefSkeleton();
	if (!TestEqual(TEXT("Two feet"), Definition->Feet.Num(), 2)) return false;
	for (const auto& Foot : Definition->Feet)
	{
		TestTrue(TEXT("Ankle bone"), Ref.FindBoneIndex(Foot.Ankle) != INDEX_NONE);
		TestTrue(TEXT("Ball bone"), Ref.FindBoneIndex(Foot.Ball) != INDEX_NONE);
	}
	if (HasAnyErrors()) return false;

	FAnifyCharacterAnimProxy P;
	Setup(P, Definition);
	P.Motion = {Definition->WalkSpeed, EAnifyGaitMode::Walk};
	const auto* Clip = Definition->FindClip(EAnifyLocomotion::Walk);
	constexpr int32 Steps = 120;
	const float Dt = Clip->Sequence->GetPlayLength() * Clip->GroundSpeed / P.Motion.Speed / Steps;
	const FQuat Facing = Definition->MeshRelativeRotation.Quaternion();
	double Rest = DBL_MAX;
	FVector Path[2][Steps + 1];
	for (int32 Frame = 0; Frame <= Steps; ++Frame)
	{
		FMemMark Mark(FMemStack::Get());
		P.Update(Dt);
		FPoseContext Pose(&P);
		P.Evaluate(Pose);
		FCSPose<FCompactPose> CS;
		CS.InitPose(Pose.Pose);
		for (int32 Side = 0; Side < 2; ++Side)
		{
			const FCompactPoseBoneIndex Ball(Ref.FindBoneIndex(Definition->Feet[Side].Ball));
			Path[Side][Frame] = Facing.RotateVector(CS.GetComponentSpaceTransform(Ball).GetLocation()) +
				FVector(Frame * Dt * P.Motion.Speed, 0, 0);
			Rest = FMath::Min(Rest, Path[Side][Frame].Z);
		}
	}
	// A planted foot must stay put while the body travels at walking speed.
	double Slip = 0;
	int32 Planted = 0;
	for (const auto& Foot : Path)
	{
		for (int32 Frame = 1; Frame <= Steps; ++Frame)
		{
			if (Foot[Frame - 1].Z > Rest + .1 || Foot[Frame].Z > Rest + .1) continue;
			Slip += FVector::Dist2D(Foot[Frame - 1], Foot[Frame]) / Dt;
			++Planted;
		}
	}
	const double Ratio = Planted ? Slip / Planted / P.Motion.Speed : 1;
	UE_LOG(LogTemp, Display, TEXT("Character walk planted=%d rest=%.2f slip=%.4f"), Planted, Rest, Ratio);
	TestTrue(TEXT("Each foot is planted about half the cycle"), Planted > Steps * .9);
	TestTrue(TEXT("Planted feet do not slide"), Ratio <= .06);
	return true;
}

DEFINE_LATENT_AUTOMATION_COMMAND_ONE_PARAMETER(FAnifyActionFinished, FAutomationTestBase*, Test);
bool FAnifyActionFinished::Update()
{
	auto* Mode = GEngine->GameViewport->GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	auto* Anim = CastChecked<UAnifyCharacterAnimInstance>(Mode->GetResident()->GetMesh()->GetAnimInstance());
	if (Anim->IsAnyMontagePlaying()) return false;
	Test->TestTrue(TEXT("Locomotion restored"), Anim->ReadPose().State == EAnifyLocomotion::Idle);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyCharacterActionTest, "Anify.Character.Anim.Action", CharacterFlags)
bool FAnifyCharacterActionTest::RunTest(const FString&)
{
	auto* Mode = GEngine->GameViewport->GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
	auto* Resident = Mode ? Mode->GetResident() : nullptr;
	if (!TestNotNull(TEXT("Resident"), Resident)) return false;
	auto* Anim = Cast<UAnifyCharacterAnimInstance>(Resident->GetMesh()->GetAnimInstance());
	if (!TestNotNull(TEXT("Native animation"), Anim)) return false;

	FAnifyCharacterAction Action;
	TestFalse(TEXT("Empty action rejected"), Anim->PlayAction(Action));
	TestFalse(TEXT("Unknown name rejected"), Resident->PlayCharacterAction(TEXT("NoSuchAction")));
	Action.Sequence = Cast<UAnimSequence>(DefaultCharacter()->FindClip(EAnifyLocomotion::Walk)->Sequence);
	Action.bUseRootMotion = false;
	TestTrue(TEXT("Action starts"), Anim->PlayAction(Action));
	TestTrue(TEXT("Montage active"), Anim->IsAnyMontagePlaying());
	TestFalse(TEXT("Second action waits"), Anim->PlayAction(Action));
	ADD_LATENT_AUTOMATION_COMMAND(FAnifyActionFinished(this));
	return true;
}
#endif

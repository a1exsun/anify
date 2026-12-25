// Copyright Anify. All Rights Reserved.
#include "AnifyCharacterAnimInstance.h"
#include "AnifyApartmentCharacter.h"
#include "Animation/AnimMontage.h"
#include "Animation/AnimSequence.h"
#include "AnimationRuntime.h"
#include "GameFramework/CharacterMovementComponent.h"

static const FName ActionSlot(TEXT("DefaultSlot"));

UAnifyCharacterAnimInstance::UAnifyCharacterAnimInstance()
{
	RootMotionMode = ERootMotionMode::RootMotionFromMontagesOnly;
}

bool UAnifyCharacterAnimInstance::PlayAction(const FAnifyCharacterAction& Action)
{
	if (!Action.Sequence || Montage_IsActive(ActiveAction)) return false;
	ActiveAction = PlaySlotAnimationAsDynamicMontage(Action.Sequence, ActionSlot, Action.BlendIn, Action.BlendOut);
	if (!ActiveAction) return false;
	if (!Action.bUseRootMotion)
	{
		if (auto* Playing = GetActiveInstanceForMontage(ActiveAction)) Playing->PushDisableRootMotion();
	}
	InterruptBlend = Action.bInterruptibleByMove ? Action.BlendOut : -1;
	return true;
}

void UAnifyCharacterAnimInstance::InterruptAction()
{
	if (InterruptBlend >= 0 && ActiveAction && Montage_IsPlaying(ActiveAction))
		Montage_Stop(InterruptBlend, ActiveAction);
}

EAnifyLocomotion FAnifyMotion::Next(EAnifyLocomotion State, bool bFinished) const
{
	using enum EAnifyLocomotion;
	const bool bMoving = Speed > 3;
	if (bSeated) return Seated;
	if (bFalling)
	{
		if (State == FallLoop || (State == JumpStart && bFinished)) return FallLoop;
		return JumpStart;
	}
	if (State == JumpStart || State == FallLoop || (State == Land && !bFinished)) return Land;
	if (bCrouched) return bMoving ? CrouchWalk : CrouchIdle;
	if (bMoving) return Gait == EAnifyGaitMode::Walk ? Walk : Run;
	if (State == Walk || State == Run || (State == Stop && !bFinished)) return Stop;
	return Idle;
}

void FAnifyCharacterAnimProxy::Initialize(UAnimInstance* Instance)
{
	FAnimInstanceProxy::Initialize(Instance);
	RegisterSlotNodeWithAnimInstance(ActionSlot);
}

void FAnifyCharacterAnimProxy::PreUpdate(UAnimInstance* Instance, float DeltaSeconds)
{
	FAnimInstanceProxy::PreUpdate(Instance, DeltaSeconds);
	const auto* Owner = Cast<AAnifyApartmentCharacter>(Instance->TryGetPawnOwner());
	Definition = Owner ? Owner->GetDefinition() : nullptr;
	if (Owner)
	{
		Motion = {Instance->IsAnyMontagePlaying() ? 0.f : float(Owner->GetVelocity().Size2D()), Owner->GetCurrentGait(),
			Owner->GetCharacterMovement()->IsFalling(), !!Owner->bIsCrouched, Owner->IsSeated()};
	}
}

void FAnifyCharacterAnimProxy::FClip::Advance(float& Position, float Delta) const
{
	const float Length = Sequence->GetPlayLength();
	Position += Delta * Rate;
	Position = bLoop ? FMath::Fmod(Position, Length) : FMath::Min(Position, Length);
}

void FAnifyCharacterAnimProxy::FClip::Sample(FPoseContext& Output, float Position) const
{
	FAnimationPoseData Data(Output);
	Sequence->GetAnimationPose(Data, FAnimExtractContext(double(Position), false, {}, bLoop));
}

void FAnifyCharacterAnimProxy::Update(float DeltaSeconds)
{
	using enum EAnifyLocomotion;
	if (!Definition) return;
	GetSlotWeight(ActionSlot, SlotWeight, SourceWeight, TotalWeight);
	UpdateSlotNodeWeight(ActionSlot, SlotWeight, 1.f);

	// A one-shot state that borrowed a looping clip never reaches its end, so it counts as finished.
	const bool bFinished = !Current.Sequence || Current.bLoop || Time >= Current.Sequence->GetPlayLength();
	State = Motion.Next(State, bFinished);
	const FAnifyLocomotionClip* Clip = Definition->FindClip(State);
	if (!Clip) return;
	const bool bLoop = !((State == Stop || State == JumpStart || State == Land) &&
		Clip == Definition->Locomotion.Find(State));
	if (Current.Sequence != Clip->Sequence || Current.bLoop != bLoop)
	{
		Previous = Current;
		PreviousTime = Time;
		Blend = Previous.Sequence ? 0 : 1;
		Time = 0;
		Current.Sequence = Clip->Sequence;
		Current.bLoop = bLoop;
	}
	Current.Rate = Clip->GroundSpeed > 0 ? Motion.Speed / Clip->GroundSpeed : 1;
	Current.Advance(Time, DeltaSeconds);
	Blend = FMath::Min(1.f, Blend + DeltaSeconds / 0.2f);
	if (Blend < 1) Previous.Advance(PreviousTime, DeltaSeconds);
}

bool FAnifyCharacterAnimProxy::Evaluate(FPoseContext& Output)
{
	if (!Current.Sequence)
	{
		Output.ResetToRefPose();
		return true;
	}
	Current.Sample(Output, Time);
	if (Blend < 1)
	{
		FPoseContext From(Output);
		Previous.Sample(From, PreviousTime);
		FAnimationPoseData ToData(Output), FromData(From);
		FAnimationRuntime::BlendTwoPosesTogetherInPlace(ToData, FromData, Blend);
	}
	if (FAnimWeight::IsRelevant(SlotWeight))
	{
		FPoseContext Source(Output);
		Source = Output;
		FAnimationPoseData From(Source), To(Output);
		SlotEvaluatePose(ActionSlot, From, SourceWeight, To, SlotWeight, TotalWeight);
	}
	return true;
}

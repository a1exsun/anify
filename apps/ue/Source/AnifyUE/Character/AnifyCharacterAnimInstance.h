// Copyright Anify. All Rights Reserved.
#pragma once

#include "Animation/AnimInstance.h"
#include "Animation/AnimInstanceProxy.h"
#include "AnifyApartmentTypes.h"
#include "AnifyCharacterDefinition.h"
#include "AnifyCharacterAnimInstance.generated.h"

struct FAnifyMotion
{
	float Speed = 0;
	EAnifyGaitMode Gait = EAnifyGaitMode::Run;
	bool bFalling = false;
	bool bCrouched = false;
	bool bSeated = false;

	EAnifyLocomotion Next(EAnifyLocomotion State, bool bFinished) const;
};

struct FAnifyCharacterAnimProxy final : FAnimInstanceProxy
{
	using FAnimInstanceProxy::FAnimInstanceProxy;
	void Initialize(UAnimInstance* Instance) override;
	void PreUpdate(UAnimInstance* Instance, float DeltaSeconds) override;
	void Update(float DeltaSeconds) override;
	bool Evaluate(FPoseContext& Output) override;

	FAnifyMotion Motion;
	const UAnifyCharacterDefinition* Definition = nullptr;
	EAnifyLocomotion State = EAnifyLocomotion::Idle;
	float Time = 0;

private:
	struct FClip
	{
		UAnimSequenceBase* Sequence = nullptr;
		float Rate = 1;
		bool bLoop = true;
		void Advance(float& Position, float Delta) const;
		void Sample(FPoseContext& Output, float Position) const;
	};
	FClip Current, Previous;
	float PreviousTime = 0;
	float Blend = 1;
	float SlotWeight = 0, SourceWeight = 1, TotalWeight = 0;
};

/** Plays the locomotion clips and actions of the owner's character definition. No animation blueprint needed. */
UCLASS()
class ANIFYUE_API UAnifyCharacterAnimInstance final : public UAnimInstance
{
	GENERATED_BODY()

public:
	UAnifyCharacterAnimInstance();
	bool PlayAction(const FAnifyCharacterAction& Action);
	void InterruptAction();
	const FAnifyCharacterAnimProxy& ReadPose() const { return GetProxyOnGameThread<FAnifyCharacterAnimProxy>(); }

private:
	UPROPERTY(Transient) TObjectPtr<UAnimMontage> ActiveAction;
	float InterruptBlend = 0;
	FAnimInstanceProxy* CreateAnimInstanceProxy() override { return new FAnifyCharacterAnimProxy(this); }
};

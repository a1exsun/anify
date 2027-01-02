// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"

/**
 * The desk chair of the study. Sitting down moves only the view: into the seat, and on until the display fills the screen.
 * The visitor has no body to see, and their capsule stays where it stood.
 */
class FSceneChair
{
public:
	/** Where the prompt hangs: the top of the backrest. */
	static const FVector Back;
	static bool InReach(const class APawn& Visitor);

	void Sit();
	/** Back to where the visitor stood and looked, from wherever the view is now. */
	void Stand();
	/** The same without a movement. */
	void Leave() { Phase = EPhase::Free; }
	bool IsUsed() const { return Phase != EPhase::Free; }
	/** Returns true once, when the display fills the screen. */
	bool Advance(float DeltaSeconds);
	/** Changes the view of someone who stands into that of whoever uses the chair. Aspect is the width of the screen over its height. */
	void Look(struct FMinimalViewInfo& View, double Aspect);

private:
	enum class EPhase : uint8 { Free, Sitting, Seated, Standing };
	EPhase Phase = EPhase::Free;
	float Time = 0;
	/** The last view, and the one that standing up began with. */
	FVector Eye = FVector::ZeroVector, FromEye = FVector::ZeroVector;
	FRotator Turn = FRotator::ZeroRotator, FromTurn = FRotator::ZeroRotator;
};

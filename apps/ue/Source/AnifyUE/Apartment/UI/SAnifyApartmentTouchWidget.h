// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "Widgets/SCompoundWidget.h"

class AAnifyApartmentPlayerController;

class SAnifyApartmentTouchWidget : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SAnifyApartmentTouchWidget) {}
		SLATE_ARGUMENT(TWeakObjectPtr<AAnifyApartmentPlayerController>, PlayerController)
		SLATE_DEFAULT_SLOT(FArguments, Content)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs);
	void ApplyInput(float DeltaTime);
	void ResetInput();

	virtual FReply OnTouchStarted(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual FReply OnTouchFirstMove(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual FReply OnTouchMoved(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual FReply OnTouchEnded(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual void OnMouseCaptureLost(const FCaptureLostEvent& Event) override;

private:
	EVisibility GetControlsVisibility() const;
	void ReleaseFinger(int32 Finger);

	TWeakObjectPtr<AAnifyApartmentPlayerController> OwnerPC;
	struct FStick
	{
		int32 Finger = INDEX_NONE;
		FVector2D Origin = FVector2D::ZeroVector;
		FVector2D Offset = FVector2D::ZeroVector;
		FVector2D Filtered = FVector2D::ZeroVector;

		FVector2D Sample(float DeltaTime, bool bLook);
	};
	FStick Move;
	FStick Look;
	bool bSprintHeld = false;
	bool bJumpHeld = false;
};

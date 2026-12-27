// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "Widgets/SCompoundWidget.h"

class AAnifyApartmentPlayerController;
class ASceneStage;

/** What lies over a table game: taps and drags, the opponents' names and words, the mark of the chosen piece and the way back to the front view. */
class SSceneStageWidget : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SSceneStageWidget) {}
		SLATE_ARGUMENT(TWeakObjectPtr<AAnifyApartmentPlayerController>, PlayerController)
		SLATE_ARGUMENT(TWeakObjectPtr<ASceneStage>, Stage)
		SLATE_ATTRIBUTE(float, Scale)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs);

	// Slate sends touches here too, because nothing handles them as touches.
	virtual FReply OnMouseButtonDown(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual FReply OnMouseMove(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual FReply OnMouseButtonUp(const FGeometry& Geometry, const FPointerEvent& Event) override;
	virtual void OnMouseCaptureLost(const FCaptureLostEvent& Event) override;
	virtual int32 OnPaint(const FPaintArgs& Args, const FGeometry& Geometry, const FSlateRect& Culling, FSlateWindowElementList& Out,
		int32 Layer, const FWidgetStyle& Style, bool bParentEnabled) const override;

private:
	TSharedRef<SWidget> MakeSeat(int32 Seat, TAttribute<float> Scale) const;

	TWeakObjectPtr<AAnifyApartmentPlayerController> OwnerPC;
	TWeakObjectPtr<ASceneStage> Stage;
	int32 Finger = INDEX_NONE;
	FVector2D Start = FVector2D::ZeroVector;
	bool bDragging = false;
};

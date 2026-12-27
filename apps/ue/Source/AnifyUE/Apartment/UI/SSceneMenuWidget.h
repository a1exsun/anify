// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "SceneBridge.h"
#include "Widgets/SCompoundWidget.h"

class AAnifyApartmentPlayerController;

/** Picks one point when the cabinet or the door offers several. */
class SSceneMenuWidget : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SSceneMenuWidget) {}
		SLATE_ARGUMENT(TWeakObjectPtr<AAnifyApartmentPlayerController>, PlayerController)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs);
	void SetPoints(const TArray<FScenePoint>& Points);
	TSharedPtr<SWidget> GetFirstChoice() const { return FirstChoice; }

private:
	TSharedRef<SWidget> MakeChoice(const TAttribute<FText>& Text, EHorizontalAlignment Align, TFunction<void(AAnifyApartmentPlayerController&)> Action);

	TWeakObjectPtr<AAnifyApartmentPlayerController> OwnerPC;
	TAttribute<FText> Title;
	TSharedPtr<class SScrollBox> List;
	TSharedPtr<SWidget> FirstChoice;
};

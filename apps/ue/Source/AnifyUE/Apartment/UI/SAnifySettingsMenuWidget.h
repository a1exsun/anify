// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "AnifyApartmentTypes.h"
#include "Widgets/SCompoundWidget.h"

class AAnifyApartmentPlayerController;

/**
 * Minimal, clean Settings & Controls overlay for the apartment scene.
 * Supports Keyboard/Mouse and Gamepad navigation.
 */
class SAnifySettingsMenuWidget : public SCompoundWidget
{
public:
	SLATE_BEGIN_ARGS(SAnifySettingsMenuWidget) {}
		SLATE_ARGUMENT(TWeakObjectPtr<AAnifyApartmentPlayerController>, PlayerController)
	SLATE_END_ARGS()

	void Construct(const FArguments& InArgs);
	void RefreshFromController();

	virtual bool SupportsKeyboardFocus() const override { return true; }
	virtual FReply OnKeyDown(const FGeometry& MyGeometry, const FKeyEvent& InKeyEvent) override;

private:
	bool IsTouchInput() const;
	TSharedRef<SWidget> BuildQuickAction(const TCHAR* Label, FLinearColor Color,
		void (AAnifyApartmentPlayerController::*Action)());
	TSharedRef<SWidget> BuildSliderRow(
		const FString& Label,
		TAttribute<FText> ValueText,
		TAttribute<float> NormalizedValue,
		TFunction<void(float)> OnChanged);

	TSharedRef<SWidget> BuildToggleRow(
		const FString& Label,
		TAttribute<bool> IsEnabledAttr,
		TFunction<void()> OnToggled);

	TSharedRef<SWidget> BuildSegmentedOptionButton(
		const FString& Label,
		TAttribute<bool> IsSelectedAttr,
		TFunction<void()> OnClickedFn);

	TSharedRef<SWidget> BuildControlGuideRow(const FString& Action, const FString& KBMKey, const FString& PadKey);

	void PushSettings(bool bSnapZoom = false);

	TWeakObjectPtr<AAnifyApartmentPlayerController> OwnerPC;
	FAnifyApartmentSettingsData CachedSettings;
	FText ResidentInfo;
};

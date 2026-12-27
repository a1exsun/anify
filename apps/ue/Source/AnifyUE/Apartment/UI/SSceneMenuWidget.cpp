// Copyright Anify. All Rights Reserved.
#include "SSceneMenuWidget.h"
#include "AnifyApartmentPlayerController.h"
#include "SceneText.h"

#include "Brushes/SlateRoundedBoxBrush.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SScrollBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Text/STextBlock.h"

namespace SceneMenu
{
	static const FSlateRoundedBoxBrush Card(FLinearColor(.035f, .075f, .09f, .97f), 18.f, FLinearColor(.99f, .83f, .51f, .6f), 1.f);
	static const FButtonStyle ChoiceStyle = FButtonStyle()
		.SetNormal(FSlateRoundedBoxBrush(FLinearColor(.07f, .15f, .17f, 1.f), 12.f, FLinearColor(.46f, .78f, .78f, .5f), 1.f))
		.SetHovered(FSlateRoundedBoxBrush(FLinearColor(.09f, .24f, .25f, 1.f), 12.f, FLinearColor(.99f, .83f, .51f), 2.f))
		.SetPressed(FSlateRoundedBoxBrush(FLinearColor(.19f, .38f, .39f, 1.f), 12.f));

	static TSharedRef<SWidget> Label(const TAttribute<FText>& Text, int32 Size, TAttribute<FSlateColor> Color)
	{
		return SNew(SBox).MinDesiredHeight(48).VAlign(VAlign_Center)
		[
			SNew(STextBlock).Text(Text).Font(FCoreStyle::GetDefaultFontStyle("Bold", Size)).ColorAndOpacity(Color)
			.OverflowPolicy(ETextOverflowPolicy::Ellipsis)
		];
	}
}

TSharedRef<SWidget> SSceneMenuWidget::MakeChoice(const TAttribute<FText>& Text, EHorizontalAlignment Align, TFunction<void(AAnifyApartmentPlayerController&)> Action)
{
	const auto Button = SNew(SButton).ButtonStyle(&SceneMenu::ChoiceStyle).ContentPadding(FMargin(16, 0)).HAlign(Align)
		.OnClicked_Lambda([this, Action = MoveTemp(Action)]()
		{
			if (auto* PC = OwnerPC.Get()) Action(*PC);
			return FReply::Handled();
		});
	// Keys and gamepads need to see the focus. A finger has none.
	const auto Focused = [this, Weak = Button.ToWeakPtr()]()
	{
		const auto Pinned = Weak.Pin();
		return Pinned && Pinned->HasKeyboardFocus() && OwnerPC.IsValid() && !OwnerPC->IsTouchInput();
	};
	Button->SetBorderBackgroundColor(TAttribute<FSlateColor>::CreateLambda([Focused]() -> FSlateColor
	{
		return Focused() ? FLinearColor(2.6f, 2.2f, 1.6f) : FLinearColor::White;
	}));
	Button->SetContent(SceneMenu::Label(Text, 14, TAttribute<FSlateColor>::CreateLambda([Focused]() -> FSlateColor
	{
		return Focused() ? FLinearColor(.005f, .015f, .02f) : FLinearColor::White;
	})));
	return Button;
}

void SSceneMenuWidget::Construct(const FArguments& InArgs)
{
	OwnerPC = InArgs._PlayerController;
	ChildSlot
	[
		SNew(SBorder)
		.BorderImage(FCoreStyle::Get().GetBrush(TEXT("WhiteBrush")))
		.BorderBackgroundColor(FLinearColor(.02f, .03f, .05f, .6f))
		.HAlign(HAlign_Center).VAlign(VAlign_Center).Padding(FMargin(16))
		[
			SNew(SBox).WidthOverride(340).MaxDesiredHeight(460)
			[
				SNew(SBorder).BorderImage(&SceneMenu::Card).Padding(FMargin(18, 10, 18, 18))
				[
					SNew(SVerticalBox)
					+ SVerticalBox::Slot().AutoHeight()
					[
						SceneMenu::Label(TAttribute<FText>::CreateLambda([this] { return Title.Get(); }), 17, FSlateColor(FLinearColor(.99f, .86f, .6f)))
					]
					+ SVerticalBox::Slot().FillHeight(1)
					[
						SAssignNew(List, SScrollBox)
					]
					+ SVerticalBox::Slot().AutoHeight().Padding(FMargin(0, 10, 0, 0))
					[
						MakeChoice(SceneText::Live(TEXT("返回")), HAlign_Center, [](auto& PC) { PC.SetGameMenuOpen(false); })
					]
				]
			]
		]
	];
}

void SSceneMenuWidget::SetPoints(const TArray<FScenePoint>& Points)
{
	List->ClearChildren();
	FirstChoice.Reset();
	Title = SceneText::Live(!Points.IsEmpty() && Points[0].IsRoom() ? TEXT("房间") : TEXT("游戏柜"));
	for (const FScenePoint& Point : Points)
	{
		const auto Choice = MakeChoice(Point.Title, HAlign_Fill, [Id = Point.Id](auto& PC) { PC.OpenScenePoint(Id); });
		if (!FirstChoice) FirstChoice = Choice;
		List->AddSlot().Padding(FMargin(0, 4))[Choice];
	}
}

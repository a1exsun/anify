// Copyright Anify. All Rights Reserved.
#include "SSceneStageWidget.h"
#include "AnifyApartmentPlayerController.h"
#include "SceneText.h"
#include "SceneStage.h"

#include "Blueprint/WidgetLayoutLibrary.h"
#include "Brushes/SlateRoundedBoxBrush.h"
#include "Rendering/DrawElements.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SConstraintCanvas.h"
#include "Widgets/Layout/SDPIScaler.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/Text/STextBlock.h"

namespace
{
	const FSlateRoundedBoxBrush Plate(FLinearColor(.035f, .075f, .09f, .82f), 10.f);
	const FSlateRoundedBoxBrush Speech(FLinearColor(.96f, .94f, .88f, .96f), 12.f);
	const FSlateRoundedBoxBrush Mark(FLinearColor::Transparent, 6.f, FLinearColor(.99f, .83f, .51f), 3.f);
	const FButtonStyle FrontStyle = FButtonStyle()
		.SetNormal(FSlateRoundedBoxBrush(FLinearColor(.035f, .075f, .09f, .88f), 16.f, FLinearColor(.46f, .78f, .78f, .62f), 1.f))
		.SetHovered(FSlateRoundedBoxBrush(FLinearColor(.09f, .24f, .25f, .95f), 16.f))
		.SetPressed(FSlateRoundedBoxBrush(FLinearColor(.19f, .38f, .39f, 1.f), 16.f));

	// The page draws a strip above and the buttons over the hand. Nothing of ours stands there.
	constexpr double Top = .1, Bottom = .62;

	FVector2D ToShare(const FGeometry& Geometry, const FPointerEvent& Event)
	{
		return Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition()) / Geometry.GetLocalSize();
	}
}

void SSceneStageWidget::Construct(const FArguments& InArgs)
{
	OwnerPC = InArgs._PlayerController;
	Stage = InArgs._Stage;
	const TSharedRef<SConstraintCanvas> Canvas = SNew(SConstraintCanvas);
	for (int32 i = 0; i < Stage->GetSeats().Num(); ++i)
	{
		const auto At = [this, i]
		{
			const FVector2D Neck = Stage.IsValid() ? Stage->GetNeck(i) : FVector2D(.5, .5);
			return FVector2D(FMath::Clamp(Neck.X, .02, .98), FMath::Clamp(Neck.Y, Top, Bottom));
		};
		Canvas->AddSlot()
			.AutoSize(true)
			.Offset(FMargin(0))
			.Anchors_Lambda([At] { const FVector2D Place = At(); return FAnchors(Place.X, Place.Y); })
			// The share of its own width that lies left of the anchor: whoever sits outside the view keeps the whole plate at the edge.
			.Alignment_Lambda([At] { return FVector2D(At().X, 0); })
			[
				MakeSeat(i, InArgs._Scale)
			];
	}
	Canvas->AddSlot()
		.AutoSize(true)
		.Offset(FMargin(0))
		.Anchors(FAnchors(.97f, Top))
		.Alignment(FVector2D(1, 0))
		[
			SNew(SDPIScaler).DPIScale(InArgs._Scale)
			[
				SNew(SButton)
				.ButtonStyle(&FrontStyle)
				.IsFocusable(false)
				.HAlign(HAlign_Center).VAlign(VAlign_Center)
				.Visibility_Lambda([this] { return Stage.IsValid() && Stage->IsTurned() ? EVisibility::Visible : EVisibility::Collapsed; })
				.OnClicked_Lambda([this] { if (Stage.IsValid()) Stage->FaceFront(); return FReply::Handled(); })
				[
					SNew(SBox).MinDesiredWidth(72).MinDesiredHeight(62).HAlign(HAlign_Center).VAlign(VAlign_Center)
					[
						SNew(STextBlock).Text(SceneText::Live(TEXT("回正面")))
						.Font(FCoreStyle::GetDefaultFontStyle("Bold", 13)).ColorAndOpacity(FLinearColor::White)
					]
				]
			]
		];
	ChildSlot[Canvas];
}

TSharedRef<SWidget> SSceneStageWidget::MakeSeat(int32 Seat, TAttribute<float> Scale) const
{
	const auto Line = [this, Seat](FString FStageSeat::* Part, const TCHAR* Weight, int32 Size, FLinearColor Color)
	{
		const auto Text = [this, Seat, Part] { return Stage.IsValid() ? FText::FromString(Stage->GetSeats()[Seat].*Part) : FText::GetEmpty(); };
		return SNew(STextBlock).Text_Lambda(Text).WrapTextAt(170).Justification(ETextJustify::Center)
			.Font(FCoreStyle::GetDefaultFontStyle(Weight, Size)).ColorAndOpacity(Color)
			.Visibility_Lambda([Text] { return Text().IsEmpty() ? EVisibility::Collapsed : EVisibility::HitTestInvisible; });
	};
	// The game layer shrinks with the window. Without that scale the words are as large in a narrow window with a mouse as on a phone.
	return SNew(SDPIScaler).Visibility(EVisibility::HitTestInvisible)
		.DPIScale_Lambda([this, Scale] { return Scale.Get() / UWidgetLayoutLibrary::GetViewportScale(OwnerPC.Get()); })
	[
		SNew(SVerticalBox)
		+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)
		[
			SNew(SBorder).BorderImage(&Plate).Padding(FMargin(10, 5))
			[
				SNew(SVerticalBox)
				+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)[ Line(&FStageSeat::Name, TEXT("Bold"), 14, FLinearColor(.99f, .86f, .6f)) ]
				+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center)[ Line(&FStageSeat::Note, TEXT("Regular"), 13, FLinearColor::White) ]
			]
		]
		+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Center).Padding(FMargin(0, 4, 0, 0))
		[
			SNew(SBorder).BorderImage(&Speech).Padding(FMargin(10, 6))
			.Visibility_Lambda([this, Seat] { return Stage.IsValid() && !Stage->GetSeats()[Seat].Say.IsEmpty() ? EVisibility::HitTestInvisible : EVisibility::Collapsed; })
			[
				Line(&FStageSeat::Say, TEXT("Regular"), 13, FLinearColor(.03f, .04f, .05f))
			]
		]
	];
}

FReply SSceneStageWidget::OnMouseButtonDown(const FGeometry& Geometry, const FPointerEvent& Event)
{
	auto* PC = OwnerPC.Get();
	if (!PC || PC->bScenePaused || !Stage.IsValid() || Finger != INDEX_NONE || (!Event.IsTouchEvent() && Event.GetEffectingButton() != EKeys::LeftMouseButton)) return FReply::Handled();
	PC->SetActiveInputDevice(Event.IsTouchEvent() ? EAnifyInputDeviceType::Touch : EAnifyInputDeviceType::KeyboardMouse);
	Finger = Event.GetPointerIndex();
	Start = Event.GetScreenSpacePosition();
	bDragging = false;
	return FReply::Handled().CaptureMouse(AsShared());
}

FReply SSceneStageWidget::OnMouseMove(const FGeometry& Geometry, const FPointerEvent& Event)
{
	if (!Stage.IsValid()) return FReply::Unhandled();
	if (Finger == INDEX_NONE)
	{
		if (!Event.IsTouchEvent() && !Event.GetCursorDelta().IsNearlyZero()) Stage->Focus(Stage->Pick(ToShare(Geometry, Event)));
		return FReply::Handled();
	}
	if (Event.GetPointerIndex() != Finger) return FReply::Handled();
	const FVector2D Now = Event.GetScreenSpacePosition();
	const FVector2D Moved = (Geometry.AbsoluteToLocal(Now) - Geometry.AbsoluteToLocal(Start)) / Geometry.GetLocalSize();
	// A tap wobbles: a fiftieth of the short side is about eight points on a phone.
	if (!bDragging && (Moved * Geometry.GetLocalSize()).Size() < Geometry.GetLocalSize().GetMin() * .02) return FReply::Handled();
	bDragging = true;
	Start = Now;
	// The table follows the finger.
	Stage->Turn(Moved * Stage->GetFieldOfView() * FVector2D(-1, 1));
	return FReply::Handled();
}

FReply SSceneStageWidget::OnMouseButtonUp(const FGeometry& Geometry, const FPointerEvent& Event)
{
	if (Event.GetPointerIndex() != Finger) return FReply::Handled();
	Finger = INDEX_NONE;
	if (auto* PC = OwnerPC.Get(); PC && Stage.IsValid() && !bDragging) PC->PickPiece(Stage->Pick(ToShare(Geometry, Event)));
	return FReply::Handled().ReleaseMouseCapture();
}

void SSceneStageWidget::OnMouseCaptureLost(const FCaptureLostEvent& Event)
{
	if (Event.PointerIndex == Finger) Finger = INDEX_NONE;
}

int32 SSceneStageWidget::OnPaint(const FPaintArgs& Args, const FGeometry& Geometry, const FSlateRect& Culling, FSlateWindowElementList& Out,
	int32 Layer, const FWidgetStyle& Style, bool bParentEnabled) const
{
	FBox2D Box;
	if (OwnerPC.IsValid() && !OwnerPC->IsTouchInput() && Stage.IsValid() && Stage->GetFocusBox(Box))
	{
		const FVector2D Size = Geometry.GetLocalSize();
		FSlateDrawElement::MakeBox(Out, Layer++, Geometry.ToPaintGeometry(FVector2f(Box.GetSize() * Size + 8), FSlateLayoutTransform(FVector2f(Box.Min * Size - 4))), &Mark,
			ESlateDrawEffect::None, Mark.GetTint(Style));
	}
	return SCompoundWidget::OnPaint(Args, Geometry, Culling, Out, Layer, Style, bParentEnabled);
}

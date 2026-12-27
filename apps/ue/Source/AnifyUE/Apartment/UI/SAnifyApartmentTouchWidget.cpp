// Copyright Anify. All Rights Reserved.

#include "SAnifyApartmentTouchWidget.h"
#include "AnifyApartmentPlayerController.h"
#include "SceneText.h"

#include "Brushes/SlateRoundedBoxBrush.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Images/SImage.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Text/STextBlock.h"

namespace
{
	constexpr float StickRadius = 44.0f;
	constexpr float StickDeadZone = 0.14f;
	constexpr float StickInset = 88.f;
	constexpr float StickBottom = 82.f;

	const FSlateRoundedBoxBrush StickBase(FLinearColor(0.035f, 0.075f, 0.09f, 0.68f),
		FLinearColor(0.46f, 0.78f, 0.78f, 0.72f), 1.5f, FVector2f(112.0f, 112.0f));
	const FSlateRoundedBoxBrush StickThumb(FLinearColor(0.61f, 0.91f, 0.87f, 0.84f), FVector2f(42.0f, 42.0f));

	const FButtonStyle TouchButtonStyle = FButtonStyle()
		.SetNormal(FSlateRoundedBoxBrush(FLinearColor(0.035f, 0.075f, 0.09f, 0.88f), 16.0f,
			FLinearColor(0.46f, 0.78f, 0.78f, 0.62f), 1.0f))
		.SetHovered(FSlateRoundedBoxBrush(FLinearColor(0.09f, 0.24f, 0.25f, 0.95f), 16.0f))
		.SetPressed(FSlateRoundedBoxBrush(FLinearColor(0.19f, 0.38f, 0.39f, 1.0f), 16.0f));
}

void SAnifyApartmentTouchWidget::Construct(const FArguments& InArgs)
{
	OwnerPC = InArgs._PlayerController;

	using FAction = void (AAnifyApartmentPlayerController::*)();
	auto MakeTap = [this](const TCHAR* Label, FAction Action)
	{
		return SNew(SButton)
			.Visibility(this, &SAnifyApartmentTouchWidget::GetControlsVisibility)
			.ButtonStyle(&TouchButtonStyle)
			.IsFocusable(false)
			.HAlign(HAlign_Center)
			.VAlign(VAlign_Center)
			.ContentPadding(FMargin(10.0f, 0.0f))
			.OnClicked_Lambda([this, Action]()
			{
				if (AAnifyApartmentPlayerController* PC = OwnerPC.Get(); PC && PC->IsTouchInput())
				{
					(PC->*Action)();
				}
				return FReply::Handled();
			})
			[
				SNew(SBox).MinDesiredWidth(34.0f).MinDesiredHeight(48.0f)
				.HAlign(HAlign_Center).VAlign(VAlign_Center)
				[
					SNew(STextBlock).Text(SceneText::Live(Label))
					.Font(FCoreStyle::GetDefaultFontStyle("Bold", 12))
					.ColorAndOpacity(FLinearColor::White)
				]
			];
	};

	auto MakeHold = [this](const TCHAR* Label, bool& bHeld, FAction Press, FAction Release)
	{
		return SNew(SButton)
			.ButtonStyle(&TouchButtonStyle)
			.IsFocusable(false)
			.HAlign(HAlign_Center)
			.VAlign(VAlign_Center)
			.ContentPadding(FMargin(0.0f))
			.OnPressed_Lambda([this, &bHeld, Press]()
			{
				if (AAnifyApartmentPlayerController* PC = OwnerPC.Get(); PC && PC->IsTouchInput())
				{
					bHeld = true;
					(PC->*Press)();
				}
			})
			.OnReleased_Lambda([this, &bHeld, Release]()
			{
				if (AAnifyApartmentPlayerController* PC = OwnerPC.Get(); PC && bHeld)
				{
					bHeld = false;
					(PC->*Release)();
				}
			})
			[
				SNew(SBox).WidthOverride(72.0f).HeightOverride(56.0f)
				.HAlign(HAlign_Center).VAlign(VAlign_Center)
				[
					SNew(STextBlock).Text(SceneText::Live(Label))
					.Font(FCoreStyle::GetDefaultFontStyle("Bold", 14))
					.ColorAndOpacity(FLinearColor::White)
				]
			];
	};

	auto MakeStick = [this](FStick& Stick)
	{
		return SNew(SOverlay)
			.Visibility_Lambda([this]()
			{
				return GetControlsVisibility() == EVisibility::Collapsed ? EVisibility::Collapsed : EVisibility::HitTestInvisible;
			})
			+ SOverlay::Slot()
			[
				SNew(SImage).Image(&StickBase)
			]
			+ SOverlay::Slot()
			.HAlign(HAlign_Center).VAlign(VAlign_Center)
			[
				SNew(SImage).Image(&StickThumb)
				.RenderTransform_Lambda([&Stick]() -> TOptional<FSlateRenderTransform>
				{
					return FSlateRenderTransform(FVector2f(Stick.Offset));
				})
			];
	};

	using FController = AAnifyApartmentPlayerController;
	ChildSlot
	[
		SNew(SOverlay)
		.Visibility(EVisibility::SelfHitTestInvisible)
		+ SOverlay::Slot()
		[
			InArgs._Content.Widget
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Center).VAlign(VAlign_Bottom).Padding(FMargin(0, 0, 0, 54))
		[
			SNew(SBorder)
			.BorderImage(&TouchButtonStyle.Normal)
			.Padding(FMargin(22, 10))
			.Visibility_Lambda([this]()
			{
				const auto* PC = OwnerPC.Get();
				return PC && !PC->IsTouchInput() && PC->IsHUDVisible() && !PC->IsInputBlocked()
					&& !PC->GetInteractionPrompt().IsEmpty() ? EVisibility::HitTestInvisible : EVisibility::Collapsed;
			})
			[
				SNew(STextBlock)
				.Text_Lambda([this]()
				{
					if (!OwnerPC.IsValid()) return FText::GetEmpty();
					return FText::Format(NSLOCTEXT("Apartment", "Interact", "F   /   B     {0}"), OwnerPC->GetInteractionPrompt());
				})
				.Font(FCoreStyle::GetDefaultFontStyle("Bold", 16))
				.ColorAndOpacity(FLinearColor(.99f, .86f, .6f))
			]
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Left).VAlign(VAlign_Bottom).Padding(FMargin(StickInset - 56, 0, 0, StickBottom - 56))
		[
			MakeStick(Move)
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Right).VAlign(VAlign_Bottom).Padding(FMargin(0, 0, StickInset - 56, StickBottom - 56))
		[
			MakeStick(Look)
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Right).VAlign(VAlign_Top).Padding(FMargin(0.0f, 12.0f, 14.0f, 0.0f))
		[
			MakeTap(TEXT("设置"), &FController::ToggleSettingsMenu)
		]
		+ SOverlay::Slot()
		.HAlign(HAlign_Right).VAlign(VAlign_Bottom).Padding(FMargin(0.0f, 0.0f, 14.0f, 160.0f))
		[
			SNew(SVerticalBox)
			.Visibility_Lambda([this]()
			{
				return GetControlsVisibility() == EVisibility::Collapsed ? EVisibility::Collapsed : EVisibility::SelfHitTestInvisible;
			})
			+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right).Padding(FMargin(0, 0, 0, 8))
			[
				SNew(SButton)
				.ButtonStyle(&TouchButtonStyle)
				.IsFocusable(false)
				.ContentPadding(FMargin(14, 0))
				.Visibility_Lambda([this]()
				{
					const auto* PC = OwnerPC.Get();
					return PC && !PC->GetInteractionPrompt().IsEmpty() ? EVisibility::Visible : EVisibility::Collapsed;
				})
				.OnClicked_Lambda([this]()
				{
					if (auto* PC = OwnerPC.Get(); PC && PC->IsTouchInput())
					{
						PC->OnInteract();
					}
					return FReply::Handled();
				})
				[
					SNew(SBox).MinDesiredHeight(48.0f).MaxDesiredWidth(250.0f).VAlign(VAlign_Center)
					[
						SNew(STextBlock)
						.OverflowPolicy(ETextOverflowPolicy::Ellipsis)
						.Text_Lambda([this]() { return OwnerPC.IsValid() ? OwnerPC->GetInteractionPrompt() : FText::GetEmpty(); })
						.Font(FCoreStyle::GetDefaultFontStyle("Bold", 13))
						.ColorAndOpacity(FLinearColor(0.99f, 0.83f, 0.51f))
					]
				]
			]
			+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right).Padding(FMargin(0, 0, 0, 8))
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().Padding(FMargin(0, 0, 8, 0))
				[ MakeTap(TEXT("走／跑"), &FController::OnWalkRunToggle) ]
				+ SHorizontalBox::Slot().AutoWidth()
				[ MakeTap(TEXT("蹲伏"), &FController::OnCrouchToggle) ]
			]
			+ SVerticalBox::Slot().AutoHeight().HAlign(HAlign_Right)
			[
				SNew(SHorizontalBox)
				+ SHorizontalBox::Slot().AutoWidth().Padding(FMargin(0, 0, 8, 0))
				[ MakeHold(TEXT("冲刺"), bSprintHeld, &FController::OnSprintStarted, &FController::OnSprintCompleted) ]
				+ SHorizontalBox::Slot().AutoWidth()
				[ MakeHold(TEXT("跳跃"), bJumpHeld, &FController::OnJumpStarted, &FController::OnJumpCompleted) ]
			]
		]
	];
}

EVisibility SAnifyApartmentTouchWidget::GetControlsVisibility() const
{
	const auto* PC = OwnerPC.Get();
	return PC && PC->IsTouchInput() && !PC->IsInputBlocked() ? EVisibility::Visible : EVisibility::Collapsed;
}

FReply SAnifyApartmentTouchWidget::OnTouchStarted(const FGeometry& Geometry, const FPointerEvent& Event)
{
	auto* PC = OwnerPC.Get();
	if (!PC || PC->IsInputBlocked())
	{
		return FReply::Unhandled();
	}

	PC->SetActiveInputDevice(EAnifyInputDeviceType::Touch);
	const int32 Finger = Event.GetPointerIndex();
	const FVector2D Local = Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition());
	const FVector2D Size = Geometry.GetLocalSize();
	const bool bLeft = Local.X < Size.X * .5;
	FStick& Stick = bLeft ? Move : Look;
	const FVector2D Center(bLeft ? StickInset : Size.X - StickInset, Size.Y - StickBottom);
	if (Stick.Finger != INDEX_NONE || FVector2D::Distance(Local, Center) > 72.f)
	{
		return FReply::Handled();
	}

	Stick.Finger = Finger;
	Stick.Origin = Event.GetScreenSpacePosition();
	return FReply::Handled().CaptureMouse(AsShared());
}

FReply SAnifyApartmentTouchWidget::OnTouchFirstMove(const FGeometry& Geometry, const FPointerEvent& Event)
{
	return OnTouchMoved(Geometry, Event);
}

FReply SAnifyApartmentTouchWidget::OnTouchMoved(const FGeometry& Geometry, const FPointerEvent& Event)
{
	const int32 Finger = Event.GetPointerIndex();
	for (FStick* Stick : {&Move, &Look})
	{
		if (Finger == Stick->Finger)
		{
			const FVector2D Offset = Geometry.AbsoluteToLocal(Event.GetScreenSpacePosition()) -
				Geometry.AbsoluteToLocal(Stick->Origin);
			Stick->Offset = Offset.GetSafeNormal() * FMath::Min(Offset.Size(), StickRadius);
		}
	}
	return FReply::Handled();
}

FReply SAnifyApartmentTouchWidget::OnTouchEnded(const FGeometry& Geometry, const FPointerEvent& Event)
{
	ReleaseFinger(Event.GetPointerIndex());
	return FReply::Handled().ReleaseMouseCapture();
}

void SAnifyApartmentTouchWidget::OnMouseCaptureLost(const FCaptureLostEvent& Event)
{
	ReleaseFinger(Event.PointerIndex);
}

void SAnifyApartmentTouchWidget::ReleaseFinger(int32 Finger)
{
	if (Finger == Move.Finger) Move = {};
	if (Finger == Look.Finger) Look = {};
}

FVector2D SAnifyApartmentTouchWidget::FStick::Sample(float DeltaTime, bool bLook)
{
	const float Magnitude = Offset.Size() / StickRadius;
	if (Magnitude <= StickDeadZone)
	{
		Filtered = FVector2D::ZeroVector;
		return Filtered;
	}

	const float Travel = (Magnitude - StickDeadZone) / (1.f - StickDeadZone);
	const FVector2D Target = Offset.GetSafeNormal() * (bLook ? Travel * (.45f + .55f * Travel) : Travel);
	// Integrate a first-order response over this frame. The mean rate also
	// preserves the angular travel during ramp-up at different frame rates.
	const float Step = DeltaTime / (bLook ? .075f : .065f);
	if (Step <= SMALL_NUMBER) return Filtered;
	const float Alpha = 1.f - FMath::Exp(-Step);
	const FVector2D Change = Target - Filtered;
	Filtered += Change * Alpha;
	return Target - Change * (Alpha / Step);
}

void SAnifyApartmentTouchWidget::ApplyInput(float DeltaTime)
{
	auto* PC = OwnerPC.Get();
	if (!PC || !PC->IsTouchInput() || PC->IsInputBlocked()) return;

	const FVector2D Direction = Move.Sample(DeltaTime, false);
	PC->ApplyMove({Direction.X, -Direction.Y});
	// As for the gamepad, legacy controller scales are +2.5 yaw and -2.5 pitch.
	const FVector2D Rate = Look.Sample(DeltaTime, true) * FVector2D(64, 44);
	PC->ApplyLook(Rate * (DeltaTime / 2.5f));
}

void SAnifyApartmentTouchWidget::ResetInput()
{
	Move = {};
	Look = {};
	if (auto* PC = OwnerPC.Get())
	{
		if (bJumpHeld)
		{
			PC->OnJumpCompleted();
		}
		if (bSprintHeld)
		{
			PC->OnSprintCompleted();
		}
	}
	bJumpHeld = false;
	bSprintHeld = false;
}

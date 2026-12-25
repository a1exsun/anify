// Copyright Anify. All Rights Reserved.

#include "SAnifySettingsMenuWidget.h"
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"

#include "Styling/CoreStyle.h"
#include "Widgets/Input/SButton.h"
#include "Widgets/Input/SSlider.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SBox.h"
#include "Widgets/Layout/SScrollBox.h"
#include "Widgets/SBoxPanel.h"
#include "Widgets/SOverlay.h"
#include "Widgets/Text/STextBlock.h"

#if defined(__EMSCRIPTEN__)
#include "Containers/Ticker.h"
#include <atomic>
#include <emscripten/emscripten.h>

namespace AnifySolaceDisplay
{
	// The measurement previews a preset without persisting it.
	static void Measure(TWeakObjectPtr<AAnifyApartmentPlayerController> Owner)
	{
		static std::atomic<int32> Request{0};
		const int32 Original = Owner->GetSettings().GraphicsQuality;
		const int32 Cap = IConsoleManager::Get().FindConsoleVariable(TEXT("t.MaxFPS"))->GetInt();
		const bool bOpened = MAIN_THREAD_EM_ASM_INT({
			if (document.getElementById('solace-meter')) return 0;
			const address = $2;
			window.solaceMeasure($0, $1, [$3, $4, $5], value => {
				Atomics.store(new Int32Array(HEAP8.buffer, address, 1), 0, value);
			});
			return 1;
		}, Original, Cap, double(UPTRINT(&Request)),
			Owner->PhoneScenePercent(0), Owner->PhoneScenePercent(1), Owner->PhoneScenePercent(2));
		if (!bOpened) return;

		FTSTicker::GetCoreTicker().AddTicker(TEXT("SolacePresetTest"), 0.f, [Owner](float)
		{
			const int32 Value = Request.exchange(0);
			if (!Owner.IsValid()) return false;
			if (Value != 0)
			{
				Owner->ApplySolacePreset(Value < 0 ? Owner->GetSettings().GraphicsQuality : Value - 1);
			}
			return Value != -2;
		});
	}
}
#endif

namespace AnifyMenuStyle
{
	static const FLinearColor Backdrop(0.02f, 0.03f, 0.05f, 0.72f);
	static const FLinearColor CardBg(0.07f, 0.09f, 0.13f, 0.96f);
	static const FLinearColor SectionBg(0.10f, 0.13f, 0.18f, 0.90f);
	static const FLinearColor AccentCyan(0.22f, 0.85f, 0.94f, 1.0f);
	static const FLinearColor ButtonIdle(0.15f, 0.19f, 0.26f, 1.0f);
	static const FLinearColor ButtonActive(0.18f, 0.62f, 0.74f, 1.0f);
	static const FLinearColor ButtonDanger(0.55f, 0.20f, 0.22f, 1.0f);
	static const FLinearColor TextPrimary(0.95f, 0.97f, 0.99f, 1.0f);
	static const FLinearColor TextMuted(0.68f, 0.74f, 0.82f, 1.0f);
}

void SAnifySettingsMenuWidget::Construct(const FArguments& InArgs)
{
	OwnerPC = InArgs._PlayerController;
	RefreshFromController();
	const bool bSolace = OwnerPC.IsValid() && OwnerPC->GetWorld()->GetAuthGameMode<AAnifySuiteMode>();
#if defined(__EMSCRIPTEN__)
	const TCHAR* AutoRate = bSolace ? TEXT("自动") : TEXT("不限");
	const bool bMeasure = bSolace && MAIN_THREAD_EM_ASM_INT({ return typeof window.solaceMeasure === 'function'; });
#else
	const TCHAR* AutoRate = TEXT("不限");
#endif
	const auto Presets = SNew(SHorizontalBox);
	const TCHAR* SuiteLabels[] = {TEXT("标准"), TEXT("高"), TEXT("极高")};
	const TCHAR* DefaultLabels[] = {TEXT("低"), TEXT("中"), TEXT("高"), TEXT("极高")};
	for (int32 Index = 0; Index < (bSolace ? 3 : 4); ++Index)
	{
		Presets->AddSlot().FillWidth(1.f).Padding(FMargin(2, 0))
		[
			BuildSegmentedOptionButton(bSolace ? SuiteLabels[Index] : DefaultLabels[Index],
				TAttribute<bool>::CreateLambda([this, Index]() { return CachedSettings.GraphicsQuality == Index; }),
				[this, Index]() { CachedSettings.GraphicsQuality = Index; PushSettings(false); })
		];
	}

	const FSlateBrush* WhiteBrush = FCoreStyle::Get().GetBrush(TEXT("WhiteBrush"));

	ChildSlot
	[
		SNew(SBorder)
		.BorderImage(WhiteBrush)
		.BorderBackgroundColor(AnifyMenuStyle::Backdrop)
		.HAlign(HAlign_Center)
		.VAlign(VAlign_Center)
		.Padding(FMargin(12.0f))
		[
			SNew(SBox)
			.WidthOverride(920.0f)
			.MaxDesiredHeight(660.0f)
			[
				SNew(SBorder)
				.BorderImage(WhiteBrush)
				.BorderBackgroundColor(AnifyMenuStyle::CardBg)
				.Padding(FMargin(24.0f, 20.0f))
				[
					SNew(SVerticalBox)

					// Header
					+ SVerticalBox::Slot()
					.AutoHeight()
					.Padding(FMargin(0.0f, 0.0f, 0.0f, 14.0f))
					[
						SNew(SHorizontalBox)

						+ SHorizontalBox::Slot()
						.FillWidth(1.0f)
						.VAlign(VAlign_Center)
						[
							SNew(SVerticalBox)

							+ SVerticalBox::Slot()
							.AutoHeight()
							[
								SNew(STextBlock)
								.Text(FText::FromString(TEXT("Solace · 设置与控制")))
								.Font(FCoreStyle::GetDefaultFontStyle("Bold", 18))
								.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
							]

							+ SVerticalBox::Slot()
							.AutoHeight()
							.Padding(FMargin(0.0f, 3.0f, 0.0f, 0.0f))
							[
								SNew(STextBlock)
								.Text(FText::FromString(bSolace
									? TEXT("SOLACE  ·  BASIC SETTINGS & CONTROLS")
									: TEXT("SOLACE APARTMENT  ·  BASIC SETTINGS & CONTROLS")))
								.Font(FCoreStyle::GetDefaultFontStyle("Regular", 9))
								.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
							]
						]

						+ SHorizontalBox::Slot()
						.AutoWidth()
						.VAlign(VAlign_Center)
						[
							SNew(SButton)
							.ButtonColorAndOpacity(AnifyMenuStyle::ButtonActive)
							.ContentPadding(FMargin(18.0f, 8.0f))
							.OnClicked_Lambda([this]()
							{
								if (OwnerPC.IsValid()) OwnerPC->SetSettingsMenuOpen(false);
								return FReply::Handled();
							})
							[
								SNew(STextBlock)
								.Text(FText::FromString(TEXT("继续游玩")))
								.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
								.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
							]
						]
					]

					// Accent Divider
					+ SVerticalBox::Slot()
					.AutoHeight()
					.Padding(FMargin(0.0f, 0.0f, 0.0f, 16.0f))
					[
						SNew(SBox)
						.HeightOverride(2.0f)
						[
							SNew(SBorder)
							.BorderImage(WhiteBrush)
							.BorderBackgroundColor(AnifyMenuStyle::AccentCyan)
						]
					]

					// Body: Two-Column Layout (Left: Camera/Display, Right: Controls Guide + Quick Actions)
					+ SVerticalBox::Slot()
					.FillHeight(1.0f)
					[
						SNew(SHorizontalBox)

						// LEFT COLUMN: Settings Sliders & Options
						+ SHorizontalBox::Slot()
						.FillWidth(0.56f)
						.Padding(TAttribute<FMargin>::CreateLambda([this]() { return FMargin(0, 0, IsTouchInput() ? 0.0f : 16.0f, 0); }))
						[
							SNew(SScrollBox)
							+ SScrollBox::Slot()
							[
								SNew(STextBlock)
								.Visibility_Lambda([this]() { return IsTouchInput() ? EVisibility::Visible : EVisibility::Collapsed; })
								.Text(FText::FromString(TEXT("左杆移动，右杆转向。点“回到起点”找公寓里的角色。")))
								.AutoWrapText(true)
								.Font(FCoreStyle::GetDefaultFontStyle("Regular", 12))
								.ColorAndOpacity(AnifyMenuStyle::TextMuted)
							]

							+ SScrollBox::Slot()
							[
								SNew(STextBlock)
								.Text_Lambda([this]() { return ResidentInfo; })
								.AutoWrapText(true)
								.Font(FCoreStyle::GetDefaultFontStyle("Regular", 11))
								.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
							]

							// Section 1: Camera & Controls
							+ SScrollBox::Slot()
							.Padding(FMargin(0.0f, 0.0f, 0.0f, 14.0f))
							[
								SNew(SBorder)
								.BorderImage(WhiteBrush)
								.BorderBackgroundColor(AnifyMenuStyle::SectionBg)
								.Padding(FMargin(14.0f, 12.0f))
								[
									SNew(SVerticalBox)

									+ SVerticalBox::Slot()
									.AutoHeight()
									.Padding(FMargin(0.0f, 0.0f, 0.0f, 10.0f))
									[
										SNew(STextBlock)
										.Text(FText::FromString(TEXT("视角与操控  ·  CAMERA & CONTROLS")))
										.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
										.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildSliderRow(
											TEXT("水平视角灵敏度 (Yaw)"),
											TAttribute<FText>::CreateLambda([this]() { return FText::FromString(FString::Printf(TEXT("%.2fx"), CachedSettings.YawSensitivity)); }),
											TAttribute<float>::CreateLambda([this]() { return (CachedSettings.YawSensitivity - 0.2f) / 2.8f; }),
											[this](float Norm) { CachedSettings.YawSensitivity = FMath::Lerp(0.2f, 3.0f, Norm); PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildSliderRow(
											TEXT("垂直视角灵敏度 (Pitch)"),
											TAttribute<FText>::CreateLambda([this]() { return FText::FromString(FString::Printf(TEXT("%.2fx"), CachedSettings.PitchSensitivity)); }),
											TAttribute<float>::CreateLambda([this]() { return (CachedSettings.PitchSensitivity - 0.2f) / 2.8f; }),
											[this](float Norm) { CachedSettings.PitchSensitivity = FMath::Lerp(0.2f, 3.0f, Norm); PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildSliderRow(
											TEXT("默认视距 (Camera Distance)"),
											TAttribute<FText>::CreateLambda([this]() { return FText::FromString(FString::Printf(TEXT("%.0f cm"), CachedSettings.DefaultCameraDistance)); }),
											TAttribute<float>::CreateLambda([this]() { return (CachedSettings.DefaultCameraDistance - 150.0f) / 300.0f; }),
											[this](float Norm) { CachedSettings.DefaultCameraDistance = FMath::Lerp(150.0f, 450.0f, Norm); PushSettings(true); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildSliderRow(
											TEXT("视野范围 (FOV)"),
											TAttribute<FText>::CreateLambda([this]() { return FText::FromString(FString::Printf(TEXT("%.0f°"), CachedSettings.CameraFOV)); }),
											TAttribute<float>::CreateLambda([this]() { return (CachedSettings.CameraFOV - 65.0f) / 40.0f; }),
											[this](float Norm) { CachedSettings.CameraFOV = FMath::Lerp(65.0f, 105.0f, Norm); PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildToggleRow(
											TEXT("反转垂直视角 (Invert Y)"),
											TAttribute<bool>::CreateLambda([this]() { return CachedSettings.bInvertY; }),
											[this]() { CachedSettings.bInvertY = !CachedSettings.bInvertY; PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildToggleRow(
											TEXT("反转水平视角 (Invert X)"),
											TAttribute<bool>::CreateLambda([this]() { return CachedSettings.bInvertX; }),
											[this]() { CachedSettings.bInvertX = !CachedSettings.bInvertX; PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildToggleRow(
											TEXT("奔跑时自动跟随视角 (Auto-Follow)"),
											TAttribute<bool>::CreateLambda([this]() { return CachedSettings.bAutoFollowCamera; }),
											[this]() { CachedSettings.bAutoFollowCamera = !CachedSettings.bAutoFollowCamera; PushSettings(false); })
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildToggleRow(
											TEXT("默认漫步模式 (Default Walk)"),
											TAttribute<bool>::CreateLambda([this]() { return CachedSettings.bDefaultWalkMode; }),
											[this]() { CachedSettings.bDefaultWalkMode = !CachedSettings.bDefaultWalkMode; PushSettings(false); })
									]
								]
							]

							// Section 2: Apartment Ambiance & Basic Graphics
							+ SScrollBox::Slot()
							[
								SNew(SBorder)
								.BorderImage(WhiteBrush)
								.BorderBackgroundColor(AnifyMenuStyle::SectionBg)
								.Padding(FMargin(14.0f, 12.0f))
								[
									SNew(SVerticalBox)

									+ SVerticalBox::Slot()
									.AutoHeight()
									.Padding(FMargin(0.0f, 0.0f, 0.0f, 10.0f))
									[
										SNew(STextBlock)
										.Text(FText::FromString(TEXT("画面  ·  DISPLAY")))
										.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
										.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
									]

									// Graphics Quality selector
									+ SVerticalBox::Slot()
									.AutoHeight()
									.Padding(FMargin(0.0f, 0.0f, 0.0f, 10.0f))
									[
										SNew(SHorizontalBox)
										+ SHorizontalBox::Slot().FillWidth(0.36f).VAlign(VAlign_Center)
										[
											SNew(STextBlock)
											.Text(FText::FromString(TEXT("画质预设")))
											.Font(FCoreStyle::GetDefaultFontStyle("Regular", 10))
											.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
										]
										+ SHorizontalBox::Slot().FillWidth(0.64f)
										[
											Presets
										]
									]

									// Frame Rate Cap selector
									+ SVerticalBox::Slot()
									.AutoHeight()
									.Padding(FMargin(0.0f, 0.0f, 0.0f, 8.0f))
									[
										SNew(SHorizontalBox)
										+ SHorizontalBox::Slot().FillWidth(0.36f).VAlign(VAlign_Center)
										[
											SNew(STextBlock)
											.Text(FText::FromString(TEXT("帧率上限")))
											.Font(FCoreStyle::GetDefaultFontStyle("Regular", 10))
											.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
										]
										+ SHorizontalBox::Slot().FillWidth(0.64f)
										[
											SNew(SHorizontalBox)
											+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(0, 0, 3, 0))
											[
												BuildSegmentedOptionButton(TEXT("30"),
													TAttribute<bool>::CreateLambda([this]() { return CachedSettings.FrameRateLimit == 30; }),
													[this]() { CachedSettings.FrameRateLimit = 30; PushSettings(false); })
											]
											+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(2, 0, 2, 0))
											[
												BuildSegmentedOptionButton(TEXT("60"),
													TAttribute<bool>::CreateLambda([this]() { return CachedSettings.FrameRateLimit == 60; }),
													[this]() { CachedSettings.FrameRateLimit = 60; PushSettings(false); })
											]
											+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(2, 0, 2, 0))
											[
												BuildSegmentedOptionButton(TEXT("120"),
													TAttribute<bool>::CreateLambda([this]() { return CachedSettings.FrameRateLimit == 120; }),
													[this]() { CachedSettings.FrameRateLimit = 120; PushSettings(false); })
											]
											+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(3, 0, 0, 0))
											[
												BuildSegmentedOptionButton(AutoRate,
													TAttribute<bool>::CreateLambda([this]() { return CachedSettings.FrameRateLimit == 0; }),
													[this]() { CachedSettings.FrameRateLimit = 0; PushSettings(false); })
											]
										]
									]

									+ SVerticalBox::Slot().AutoHeight()
									[
										BuildToggleRow(
											TEXT("垂直同步 (VSync)"),
											TAttribute<bool>::CreateLambda([this]() { return CachedSettings.bVSync; }),
											[this]() { CachedSettings.bVSync = !CachedSettings.bVSync; PushSettings(false); })
									]
								]
							]
						]

						+ SHorizontalBox::Slot()
						.FillWidth(0.44f)
						[
							SNew(SBorder)
							.Visibility_Lambda([this]() { return IsTouchInput() ? EVisibility::Collapsed : EVisibility::Visible; })
							.BorderImage(WhiteBrush)
							.BorderBackgroundColor(AnifyMenuStyle::SectionBg)
							.Padding(FMargin(14.0f, 12.0f))
							[
								SNew(SVerticalBox)

								+ SVerticalBox::Slot()
								.AutoHeight()
								.Padding(FMargin(0.0f, 0.0f, 0.0f, 8.0f))
								[
									SNew(STextBlock)
									.Text(FText::FromString(TEXT("操控键位参考  ·  KBM & GAMEPAD")))
									.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
									.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
								]

								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("移动"), TEXT("W A S D"), TEXT("左摇杆 LS")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("旋转视角"), TEXT("移动鼠标"), TEXT("右摇杆 RS")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("拉近/拉远视距"), TEXT("鼠标滚轮"), TEXT("十字键 ↑ / ↓")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("冲刺"), TEXT("Shift / 右键"), TEXT("RB / L3")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("走 / 跑切换"), TEXT("Ctrl / Caps"), TEXT("十字键 ←")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("跳跃"), TEXT("Space"), TEXT("A / ✕")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("蹲伏"), TEXT("C"), TEXT("右摇杆按下 R3")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("交互 / 起身"), TEXT("F"), TEXT("B / ◯")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("解锁鼠标指针"), TEXT("按住 Left Alt"), TEXT("—")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("隐藏/显示 HUD"), TEXT("H"), TEXT("View / Share")) ]
								+ SVerticalBox::Slot().AutoHeight() [ BuildControlGuideRow(TEXT("打开/关闭菜单"), TEXT("Esc / Tab"), TEXT("Start / Options")) ]
							]
						]
					]

					+ SVerticalBox::Slot()
					.AutoHeight()
					.Padding(FMargin(0, 8, 0, 0))
					[
						SNew(SHorizontalBox)
						+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(0, 0, 4, 0))
						[ BuildQuickAction(TEXT("回到起点"), AnifyMenuStyle::ButtonIdle, &AAnifyApartmentPlayerController::ResetPlayerPosition) ]
#if defined(__EMSCRIPTEN__)
						+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(4, 0))
						[
							SNew(SButton)
							.Visibility(bMeasure ? EVisibility::Visible : EVisibility::Collapsed)
							.ButtonColorAndOpacity(AnifyMenuStyle::ButtonActive)
							.ContentPadding(FMargin(10, 8))
							.HAlign(HAlign_Center)
							.OnClicked_Lambda([this]()
							{
								if (OwnerPC.IsValid())
								{
									OwnerPC->SetSettingsMenuOpen(false);
									AnifySolaceDisplay::Measure(OwnerPC);
								}
								return FReply::Handled();
							})
							[
								SNew(STextBlock)
								.Text(FText::FromString(TEXT("性能自测")))
								.Font(FCoreStyle::GetDefaultFontStyle("Bold", 10))
								.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
							]
						]
#endif
						+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(4, 0))
						[ BuildQuickAction(TEXT("恢复默认"), AnifyMenuStyle::ButtonIdle, &AAnifyApartmentPlayerController::ResetSettingsToDefault) ]
						+ SHorizontalBox::Slot().FillWidth(1.0f).Padding(FMargin(4, 0, 0, 0))
						[ BuildQuickAction(TEXT("退出场景"), AnifyMenuStyle::ButtonDanger, &AAnifyApartmentPlayerController::QuitApplication) ]
					]
				]
			]
		]
	];
}

bool SAnifySettingsMenuWidget::IsTouchInput() const
{
	return OwnerPC.IsValid() && OwnerPC->IsTouchInput();
}

TSharedRef<SWidget> SAnifySettingsMenuWidget::BuildQuickAction(const TCHAR* Label, FLinearColor Color,
	void (AAnifyApartmentPlayerController::*Action)())
{
	return SNew(SButton)
		.ButtonColorAndOpacity(Color)
		.ContentPadding(FMargin(4, 10))
		.HAlign(HAlign_Center)
		.OnClicked_Lambda([this, Action]()
		{
			if (auto* PC = OwnerPC.Get())
			{
				(PC->*Action)();
			}
			return FReply::Handled();
		})
		[
			SNew(STextBlock)
			.Text(FText::FromString(Label))
			.Font(FCoreStyle::GetDefaultFontStyle("Bold", 11))
			.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
		];
}

void SAnifySettingsMenuWidget::RefreshFromController()
{
	if (OwnerPC.IsValid())
	{
		CachedSettings = OwnerPC->GetSettings();
		if (const auto* Suite = OwnerPC->GetWorld()->GetAuthGameMode<AAnifySuiteMode>())
		{
			ResidentInfo = FText::FromString(Suite->ResidentStatus());
		}
	}
}

FReply SAnifySettingsMenuWidget::OnKeyDown(const FGeometry& MyGeometry, const FKeyEvent& InKeyEvent)
{
	const FKey Key = InKeyEvent.GetKey();
	if (Key == EKeys::Escape || Key == EKeys::Gamepad_Special_Right || Key == EKeys::Gamepad_FaceButton_Right)
	{
		if (OwnerPC.IsValid())
		{
			OwnerPC->SetSettingsMenuOpen(false);
		}
		return FReply::Handled();
	}
	return SCompoundWidget::OnKeyDown(MyGeometry, InKeyEvent);
}

TSharedRef<SWidget> SAnifySettingsMenuWidget::BuildSliderRow(
	const FString& Label,
	TAttribute<FText> ValueText,
	TAttribute<float> NormalizedValue,
	TFunction<void(float)> OnChanged)
{
	return SNew(SHorizontalBox)
		+ SHorizontalBox::Slot()
		.FillWidth(0.46f)
		.VAlign(VAlign_Center)
		.Padding(FMargin(0.0f, 5.0f))
		[
			SNew(STextBlock)
			.Text(FText::FromString(Label))
			.Font(FCoreStyle::GetDefaultFontStyle("Regular", 10))
			.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
		]
		+ SHorizontalBox::Slot()
		.FillWidth(0.38f)
		.VAlign(VAlign_Center)
		.Padding(FMargin(6.0f, 5.0f))
		[
			SNew(SSlider)
			.Value(NormalizedValue)
			.OnValueChanged_Lambda([OnChanged](float Val) { OnChanged(FMath::Clamp(Val, 0.0f, 1.0f)); })
		]
		+ SHorizontalBox::Slot()
		.FillWidth(0.16f)
		.VAlign(VAlign_Center)
		.HAlign(HAlign_Right)
		[
			SNew(STextBlock)
			.Text(ValueText)
			.Font(FCoreStyle::GetDefaultFontStyle("Bold", 10))
			.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
		];
}

TSharedRef<SWidget> SAnifySettingsMenuWidget::BuildToggleRow(
	const FString& Label,
	TAttribute<bool> IsEnabledAttr,
	TFunction<void()> OnToggled)
{
	return SNew(SHorizontalBox)
		+ SHorizontalBox::Slot()
		.FillWidth(0.74f)
		.VAlign(VAlign_Center)
		.Padding(FMargin(0.0f, 5.0f))
		[
			SNew(STextBlock)
			.Text(FText::FromString(Label))
			.Font(FCoreStyle::GetDefaultFontStyle("Regular", 10))
			.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
		]
		+ SHorizontalBox::Slot()
		.FillWidth(0.26f)
		.VAlign(VAlign_Center)
		.HAlign(HAlign_Right)
		.Padding(FMargin(0.0f, 3.0f))
		[
			SNew(SButton)
			.ButtonColorAndOpacity_Lambda([IsEnabledAttr]()
			{
				return IsEnabledAttr.Get(false) ? AnifyMenuStyle::ButtonActive : AnifyMenuStyle::ButtonIdle;
			})
			.ContentPadding(FMargin(14.0f, 5.0f))
			.OnClicked_Lambda([OnToggled]()
			{
				OnToggled();
				return FReply::Handled();
			})
			[
				SNew(STextBlock)
				.Text_Lambda([IsEnabledAttr]()
				{
					return IsEnabledAttr.Get(false) ? FText::FromString(TEXT("开启 ON")) : FText::FromString(TEXT("关闭 OFF"));
				})
				.Font(FCoreStyle::GetDefaultFontStyle("Bold", 9))
				.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
			]
		];
}

TSharedRef<SWidget> SAnifySettingsMenuWidget::BuildSegmentedOptionButton(
	const FString& Label,
	TAttribute<bool> IsSelectedAttr,
	TFunction<void()> OnClickedFn)
{
	return SNew(SButton)
		.ButtonColorAndOpacity_Lambda([IsSelectedAttr]()
		{
			return IsSelectedAttr.Get(false) ? AnifyMenuStyle::ButtonActive : AnifyMenuStyle::ButtonIdle;
		})
		.ContentPadding(FMargin(6.0f, 6.0f))
		.HAlign(HAlign_Center)
		.OnClicked_Lambda([OnClickedFn]()
		{
			OnClickedFn();
			return FReply::Handled();
		})
		[
			SNew(STextBlock)
			.Text(FText::FromString(Label))
			.Font(FCoreStyle::GetDefaultFontStyle("Bold", 9))
			.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
		];
}

TSharedRef<SWidget> SAnifySettingsMenuWidget::BuildControlGuideRow(const FString& Action, const FString& KBMKey, const FString& PadKey)
{
	return SNew(SHorizontalBox)
		+ SHorizontalBox::Slot().FillWidth(0.38f).Padding(FMargin(0.0f, 4.0f))
		[
			SNew(STextBlock)
			.Text(FText::FromString(Action))
			.Font(FCoreStyle::GetDefaultFontStyle("Regular", 9))
			.ColorAndOpacity(AnifyMenuStyle::TextMuted)
		]
		+ SHorizontalBox::Slot().FillWidth(0.32f).Padding(FMargin(0.0f, 4.0f))
		[
			SNew(STextBlock)
			.Text(FText::FromString(KBMKey))
			.Font(FCoreStyle::GetDefaultFontStyle("Bold", 9))
			.ColorAndOpacity(AnifyMenuStyle::TextPrimary)
		]
		+ SHorizontalBox::Slot().FillWidth(0.30f).Padding(FMargin(0.0f, 4.0f))
		[
			SNew(STextBlock)
			.Text(FText::FromString(PadKey))
			.Font(FCoreStyle::GetDefaultFontStyle("Bold", 9))
			.ColorAndOpacity(AnifyMenuStyle::AccentCyan)
		];
}

void SAnifySettingsMenuWidget::PushSettings(bool bSnapZoom)
{
	if (OwnerPC.IsValid())
	{
		OwnerPC->UpdateSettings(CachedSettings, bSnapZoom);
	}
}

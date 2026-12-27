// Copyright Anify. All Rights Reserved.
#include "SceneEntrance.h"
#include "SceneText.h"

#include "Brushes/SlateRoundedBoxBrush.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WidgetComponent.h"
#include "Engine/StaticMesh.h"
#include "GameFramework/PlayerController.h"
#include "Styling/CoreStyle.h"
#include "Widgets/Layout/SBorder.h"
#include "Widgets/Layout/SDPIScaler.h"
#include "Widgets/Text/STextBlock.h"

ASceneEntrance::ASceneEntrance()
{
	PrimaryActorTick.bCanEverTick = true;
	PrimaryActorTick.bStartWithTickEnabled = false;
	PrimaryActorTick.TickInterval = .1f;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Root")));
	Marker = CreateDefaultSubobject<UWidgetComponent>(TEXT("Marker"));
	Marker->SetupAttachment(GetRootComponent());
	Marker->SetWidgetSpace(EWidgetSpace::Screen);
	Marker->SetDrawAtDesiredSize(true);
	Marker->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	Marker->SetGenerateOverlapEvents(false);
	Marker->SetVisibility(false);
}

void ASceneEntrance::Dress(const TCHAR* Name, TAttribute<float> Scale)
{
	static const FSlateRoundedBoxBrush Plate(FLinearColor(.035f, .075f, .09f, .82f), 12.f,
		FLinearColor(.99f, .83f, .51f, .85f), 1.5f);
	Marker->SetSlateWidget(
		SNew(SDPIScaler)
		.Visibility(EVisibility::HitTestInvisible)
		.DPIScale(Scale)
		[
			SNew(SBorder)
			.BorderImage(&Plate)
			.Padding(FMargin(14, 7))
			[
				SNew(STextBlock)
				.Text(SceneText::Live(Name))
				.Font(FCoreStyle::GetDefaultFontStyle("Bold", 13))
				.ColorAndOpacity(FLinearColor(.99f, .86f, .6f))
			]
		]);
}

void ASceneEntrance::Offer(TArray<FScenePoint> InPoints)
{
	Points = MoveTemp(InPoints);
	SetActorTickEnabled(!Points.IsEmpty());
	if (Points.IsEmpty()) Marker->SetVisibility(false);
}

bool ASceneEntrance::CanUse(const APawn& Visitor) const
{
	const FVector P = Visitor.GetActorLocation() - GetActorLocation();
	// Stay on the room side: both pieces hang on walls that other rooms back onto.
	return !Points.IsEmpty() && (P | GetActorForwardVector()) > 0 && FMath::Abs(P.Z) < 110 &&
		P.SizeSquared2D() < FMath::Square(190.) && (Visitor.GetControlRotation().Vector() | -P.GetSafeNormal2D()) > .5;
}

FText ASceneEntrance::Prompt() const
{
	if (*Status) return SceneText::Get(Status);
	const FScenePoint& First = Points[0];
	if (Points.Num() > 1)
		return FText::Format(SceneText::Get(First.IsRoom() ? TEXT("挑选房间  ·  {0} 间") : TEXT("挑选游戏  ·  {0} 款")), FText::AsNumber(Points.Num()));
	if (First.Id.IsEmpty()) return SceneText::Get(TEXT("回公寓"));
	return FText::Format(SceneText::Get(First.IsRoom() ? TEXT("进入房间  ·  {0}") : First.IsGame() ? TEXT("开始游戏  ·  {0}") : TEXT("进入画中  ·  {0}")), First.Title);
}

ASceneDoor::ASceneDoor()
{
	Body = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Body"));
	Body->SetupAttachment(GetRootComponent());
	Body->SetCollisionProfileName(TEXT("BlockAll"));
	Body->SetGenerateOverlapEvents(false);
	Marker->SetRelativeLocation(FVector(0, 0, 150));
}

void ASceneDoor::BeginPlay()
{
	Super::BeginPlay();
	Body->SetStaticMesh(LoadObject<UStaticMesh>(nullptr, TEXT("/Game/Rooms/SM_RoomDoor.SM_RoomDoor")));
}

void ASceneEntrance::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	const auto* PC = GetWorld()->GetFirstPlayerController();
	const APawn* Visitor = PC ? PC->GetPawn() : nullptr;
	bool bSeen = false;
	if (Visitor)
	{
		const FVector Eye = Visitor->GetPawnViewLocation();
		const FVector Front = GetActorLocation() + GetActorForwardVector() * 40;
		const FVector P = Eye - GetActorLocation();
		bSeen = (P | GetActorForwardVector()) > 0 && P.SizeSquared() < FMath::Square(650.) &&
			!GetWorld()->LineTraceTestByChannel(Eye, Front, ECC_Visibility, FCollisionQueryParams(NAME_None, false, Visitor));
	}
	if (Marker->IsVisible() != bSeen) Marker->SetVisibility(bSeen);
}

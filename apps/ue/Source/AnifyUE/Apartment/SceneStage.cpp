// Copyright Anify. All Rights Reserved.
#include "SceneStage.h"
#include "AnifyApartmentCharacter.h"
#include "RoomGlb.h"
#include "SceneRoom.h"

#include "Camera/CameraTypes.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/SkeletalMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/SkeletalMesh.h"
#include "Engine/StaticMesh.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	constexpr int32 MaxObjects = 300;
	constexpr int32 MaxTriangles = 300000; // of all objects together
	constexpr int32 HandRow = 7;
	constexpr int32 MaxHand = 2 * HandRow;
	constexpr double MaxAway = 1000; // cm from the middle of the table

	// The player's eye. From here a phone held upright shows a table top of a metre and the head of whoever sits opposite.
	const FVector Eye(0, 105, 115);
	constexpr double HandDistance = 30;
	constexpr double SeatDistance = 80;
	constexpr double SeatHead = 52;

	bool Triple(const FJsonObject& Object, const TCHAR* Key, double Limit, double (&Out)[3])
	{
		const TArray<TSharedPtr<FJsonValue>>* Items = nullptr;
		if (!Object.TryGetArrayField(Key, Items) || Items->Num() != 3) return false;
		for (int32 i = 0; i < 3; ++i)
		{
			if (!(*Items)[i] || !(*Items)[i]->TryGetNumber(Out[i]) || !(FMath::Abs(Out[i]) <= Limit)) return false;
		}
		return true;
	}

	/** Turned first about its own z, then x, then y, in the axes of glTF. Swapping Y and Z mirrors space, so the angle changes sign. */
	FQuat ToTurn(const double (&Degrees)[3])
	{
		const auto About = [&](int32 Axis, const FVector& Unreal) { return FQuat(Unreal, -FMath::DegreesToRadians(Degrees[Axis])); };
		return About(1, FVector::ZAxisVector) * About(0, FVector::XAxisVector) * About(2, FVector::YAxisVector);
	}
}

FString FStageShow::Parse(const FString& Text, const TArray<FString>& Pieces)
{
	TSharedPtr<FJsonObject> Root;
	const TArray<TSharedPtr<FJsonValue>>* List = nullptr;
	double Milliseconds = 0;
	if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Root) || !Root ||
		!Root->TryGetNumberField(TEXT("ms"), Milliseconds) || !(Milliseconds >= 0 && Milliseconds <= 10000) ||
		!Root->TryGetArrayField(TEXT("objects"), List) || List->Num() > MaxObjects) return TEXT("no usable ms or objects");
	Seconds = float(Milliseconds / 1000);
	TSet<FString> Ids;
	TBitArray<> Held(false, MaxHand);
	for (const TSharedPtr<FJsonValue>& Item : *List)
	{
		const TSharedPtr<FJsonObject>* Source = nullptr;
		FStageObject& Object = Objects.AddDefaulted_GetRef();
		FString Name;
		if (!Item || !Item->TryGetObject(Source) || !(*Source)->TryGetStringField(TEXT("id"), Object.Id) || Object.Id.IsEmpty() ||
			!(*Source)->TryGetStringField(TEXT("piece"), Name)) return TEXT("an object without id or piece");
		bool bKnown = false;
		Ids.Add(Object.Id, &bKnown);
		if (bKnown) return TEXT("two objects have the id ") + Object.Id;
		Object.Piece = Pieces.IndexOfByPredicate([&](const FString& Piece) { return Piece.Equals(Name, ESearchCase::CaseSensitive); });
		if (Object.Piece == INDEX_NONE) return TEXT("the model has no piece ") + Name;
		(*Source)->TryGetBoolField(TEXT("touch"), Object.bTouch);
		(*Source)->TryGetBoolField(TEXT("raised"), Object.bRaised);
		double Slot, Scale = 1, At[3], Degrees[3] = {0, 0, 0};
		if ((*Source)->TryGetNumberField(TEXT("hand"), Slot))
		{
			if (!(Slot >= 0 && Slot < MaxHand) || Slot != FMath::FloorToDouble(Slot) || Held[int32(Slot)]) return TEXT("a wrong place in the hand: ") + Object.Id;
			Object.Hand = int32(Slot);
			Held[Object.Hand] = true;
			continue;
		}
		if (!Triple(**Source, TEXT("at"), MaxAway / 100, At)) return TEXT("a wrong place on the table: ") + Object.Id;
		if ((*Source)->HasField(TEXT("turn")) && !Triple(**Source, TEXT("turn"), 3600, Degrees)) return TEXT("a wrong turn: ") + Object.Id;
		if ((*Source)->HasField(TEXT("scale")) && (!(*Source)->TryGetNumberField(TEXT("scale"), Scale) || !(Scale >= .25 && Scale <= 4)))
			return TEXT("a wrong scale: ") + Object.Id;
		Object.Place = FTransform(ToTurn(Degrees), FVector(At[0], At[2], At[1]) * 100, FVector(Scale));
	}
	if (Root->TryGetArrayField(TEXT("seats"), List))
	{
		for (const TSharedPtr<FJsonValue>& Item : *List)
		{
			const TSharedPtr<FJsonObject>* Source = nullptr;
			FStageSeat& Seat = Seats.AddDefaulted_GetRef();
			if (!Item || !Item->TryGetObject(Source)) return TEXT("a wrong seat");
			(*Source)->TryGetStringField(TEXT("note"), Seat.Note);
			(*Source)->TryGetStringField(TEXT("say"), Seat.Say);
		}
	}
	return {};
}

ASceneStage::ASceneStage()
{
	PrimaryActorTick.bCanEverTick = true;
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Root")));
}

void ASceneStage::Build(FRoomGlb& Source, UMaterialInterface* Master, const TArray<FString>& SeatNames)
{
	FRoomMaker Maker(*this, Source, Master);
	UStaticMesh* Place = Maker.Mesh(Source.Mesh, Source.Materials);
	auto* Shell = NewObject<UStaticMeshComponent>(this);
	Shell->SetMobility(EComponentMobility::Movable);
	Shell->SetupAttachment(GetRootComponent());
	Shell->SetStaticMesh(Place);
	Shell->SetCollisionEnabled(ECollisionEnabled::NoCollision);
	const FBox Extent = Place->GetBoundingBox();
	// Closer to the table than a room's lamp is to the floor, so it is weaker: the pictures on the pieces must not wash out.
	Maker.Light(Source, FVector(0, 0, FMath::Clamp(Extent.Max.Z, 60., 210.) - 12), 8);
	for (const FRoomPiece& Piece : Source.Pieces)
	{
		Names.Add(Piece.Name);
		Meshes.Add(Maker.Mesh(Piece.Mesh, Piece.Materials));
		Triangles.Add(Piece.Mesh.Triangles().Num());
	}
	Groups.SetNum(2 * Meshes.Num());
	RegisterAllComponents();

	const FVector2D Sides[] = {{1, 0}, {0, -1}, {-1, 0}}; // right, opposite, left
	for (int32 i = 0; i < FMath::Min(SeatNames.Num(), int32(UE_ARRAY_COUNT(Sides))); ++i)
	{
		Seats.Add({SeatNames[i]});
		const FVector Side(Sides[SeatNames.Num() == 1 ? 1 : i], 0); // a single opponent sits opposite
		auto* Opponent = GetWorld()->SpawnActorDeferred<AAnifyApartmentCharacter>(AAnifyApartmentCharacter::StaticClass(),
			FTransform((-Side).Rotation(), GetActorLocation() + Side * SeatDistance), nullptr, nullptr, ESpawnActorCollisionHandlingMethod::AlwaysSpawn);
		Opponent->SetActorEnableCollision(false);
		Opponent->FinishSpawning(Opponent->GetActorTransform());
		Opponent->GetCharacterMovement()->DisableMovement();
		// The characters have no clip for sitting. They stand with the head at a seated height, and the floor hides their feet.
		const auto* Body = Opponent->GetMesh();
		const double Head = Body->GetSkeletalMeshAsset() ? Body->GetSkeletalMeshAsset()->GetBounds().GetBox().Max.Z : 170;
		Opponent->AddActorWorldOffset(FVector(0, 0, SeatHead - Head - Body->GetRelativeLocation().Z));
		Opponents.Add(Opponent);
	}
}

void ASceneStage::Destroyed()
{
	for (AActor* Opponent : Opponents) if (Opponent) Opponent->Destroy();
	Super::Destroyed();
}

FString ASceneStage::Show(const FString& Text)
{
	FStageShow Next;
	if (FString Error = Next.Parse(Text, Names); !Error.IsEmpty()) return Error;
	int32 Total = 0;
	for (const FStageObject& Object : Next.Objects) Total += Triangles[Object.Piece];
	if (Total > MaxTriangles) return FString::Printf(TEXT("more than %d triangles on the table"), MaxTriangles);
	TMap<FString, int32> Known;
	for (int32 i = 0; i < Objects.Num(); ++i) Known.Add(Objects[i].Id, i);
	for (FStageObject& Object : Next.Objects)
	{
		const int32* Old = Known.Find(Object.Id);
		const bool bHeld = Object.Hand != INDEX_NONE;
		Object.Now = Old ? Objects[*Old].Now : bHeld ? HandPlace(Object) * Head() : Object.Place;
		Object.From = bHeld ? Object.Now.GetRelativeTransform(Head()) : Object.Now;
	}
	const int32 Marked = Objects.IndexOfByPredicate([&](const FStageObject& Object) { return Object.Id == Focused; });
	Objects = MoveTemp(Next.Objects);
	if (Marked != INDEX_NONE && !Objects.ContainsByPredicate([&](const FStageObject& Object) { return Object.Id == Focused && Object.bTouch; })) Focused.Empty();
	for (int32 i = 0; i < Seats.Num(); ++i)
	{
		const FStageSeat Seat = Next.Seats.IsValidIndex(i) ? Next.Seats[i] : FStageSeat();
		Seats[i].Note = Seat.Note;
		Seats[i].Say = Seat.Say;
	}
	Seconds = Next.Seconds;
	Elapsed = 0;
	bMoving = true;
	Arrange();
	return {};
}

void ASceneStage::Arrange()
{
	for (FGroup& Group : Groups) Group.Members.Reset();
	for (int32 i = 0; i < Objects.Num(); ++i) Groups[2 * Objects[i].Piece + (Objects[i].Hand != INDEX_NONE)].Members.Add(i);
	for (int32 i = 0; i < Groups.Num(); ++i)
	{
		FGroup& Group = Groups[i];
		if (!Group.Body)
		{
			if (Group.Members.IsEmpty()) continue;
			Group.Body = NewObject<UInstancedStaticMeshComponent>(this);
			Group.Body->SetMobility(EComponentMobility::Movable);
			Group.Body->SetupAttachment(GetRootComponent());
			Group.Body->SetStaticMesh(Meshes[i / 2]);
			Group.Body->SetCollisionEnabled(ECollisionEnabled::NoCollision);
			Group.Body->SetCastShadow(i % 2 == 0);
			Group.Body->RegisterComponent();
		}
		if (Group.Body->GetInstanceCount() == Group.Members.Num()) continue;
		TArray<FTransform> Places;
		for (const int32 Member : Group.Members) Places.Add(Objects[Member].Now);
		Group.Body->ClearInstances();
		Group.Body->AddInstances(Places, false);
	}
	Move(true);
}

void ASceneStage::Move(bool bTable)
{
	const float Share = Seconds > 0 ? FMath::Min(1.f, Elapsed / Seconds) : 1.f;
	const float Eased = FMath::SmoothStep(0.f, 1.f, Share);
	for (int32 i = bTable ? 0 : 1; i < Groups.Num(); i += bTable ? 1 : 2)
	{
		if (!Groups[i].Body || Groups[i].Members.IsEmpty()) continue;
		TArray<FTransform> Places;
		for (const int32 Member : Groups[i].Members)
		{
			FStageObject& Object = Objects[Member];
			const bool bHeld = Object.Hand != INDEX_NONE;
			const FTransform Goal = bHeld ? HandPlace(Object) : Object.Place;
			if (Share < 1) Object.Now.Blend(Object.From, Goal, Eased);
			else Object.Now = Goal;
			if (bHeld) Object.Now *= Head();
			Places.Add(Object.Now);
		}
		Groups[i].Body->BatchUpdateInstancesTransforms(0, Places, false, true, true);
	}
	if (Share == 1) bMoving = false;
}

void ASceneStage::Tick(float DeltaSeconds)
{
	Super::Tick(DeltaSeconds);
	if (bReturning)
	{
		Look = FMath::Vector2DInterpTo(Look, FVector2D::ZeroVector, DeltaSeconds, 9);
		bViewChanged = true;
		if (Look.IsNearlyZero(.05)) bReturning = false;
	}
	if (bMoving) Elapsed += DeltaSeconds;
	if (bMoving || bViewChanged) Move(bMoving);
	bViewChanged = false;
}

void ASceneStage::Frame(FVector2D Size, float InPoint, float InInset)
{
	if (Size.X < 1 || Size.Y < 1 || (Viewport == Size && Point == InPoint && Inset == InInset)) return;
	Viewport = Size;
	Point = InPoint;
	Inset = InInset;
	const double Aspect = Size.X / Size.Y;
	Tangent.X = FMath::Max(.4, .58 * Aspect);
	Tangent.Y = Tangent.X / Aspect;
	// The opposite head stands below the page's strip at the top, and the table ends above the hand.
	Tilt = -FMath::RadiansToDegrees(FMath::Atan2(Eye.Z - SeatHead, Eye.Y + SeatDistance) + FMath::Atan(.7 * Tangent.Y));
	bViewChanged = true;
}

FVector2D ASceneStage::GetFieldOfView() const
{
	return {2 * FMath::RadiansToDegrees(FMath::Atan(Tangent.X)), 2 * FMath::RadiansToDegrees(FMath::Atan(Tangent.Y))};
}

void ASceneStage::Turn(FVector2D Degrees)
{
	Look.X = FMath::Clamp(Look.X + Degrees.X, -45., 45.);
	Look.Y = FMath::Clamp(Look.Y + Degrees.Y, -20., 30.);
	bReturning = false;
	bViewChanged = true;
}

FRotator ASceneStage::View() const
{
	return FRotator(Tilt + Look.Y, -90 + Look.X, 0);
}

void ASceneStage::CalcCamera(float DeltaTime, FMinimalViewInfo& OutResult)
{
	OutResult.Location = GetActorLocation() + Eye;
	OutResult.Rotation = View();
	OutResult.FOV = GetFieldOfView().X;
	OutResult.bConstrainAspectRatio = false;
	OutResult.AspectRatioAxisConstraint = AspectRatio_MaintainXFOV;
}

FVector2D ASceneStage::Project(const FVector& At) const
{
	const FVector Seen = View().UnrotateVector(At - Eye);
	const double Depth = FMath::Max(1., Seen.X);
	return {.5 + .5 * Seen.Y / (Depth * Tangent.X), .5 - .5 * Seen.Z / (Depth * Tangent.Y)};
}

FBox2D ASceneStage::ProjectBox(const FStageObject& Object) const
{
	const FBox Box = Meshes[Object.Piece]->GetBoundingBox();
	FBox2D Out(ForceInit);
	for (int32 i = 0; i < 8; ++i)
	{
		Out += Project(Object.Now.TransformPosition(FVector(i & 1 ? Box.Max.X : Box.Min.X, i & 2 ? Box.Max.Y : Box.Min.Y, i & 4 ? Box.Max.Z : Box.Min.Z)));
	}
	return Out;
}

FTransform ASceneStage::Head() const
{
	return FTransform(View(), Eye);
}

FTransform ASceneStage::HandPlace(const FStageObject& Object) const
{
	// Two rows of seven in the lowest quarter of the screen, each place at least 44 points wide.
	const FVector Size = Meshes[Object.Piece]->GetBoundingBox().GetSize();
	const double Tall = FMath::Clamp(Size.Z / Size.X, .5, 2.);
	const double Margin = Inset + 6 * Point;
	const double Room = (Viewport.Y * .25 - Margin) / 2 / Tall;
	const double Wide = FMath::Min(FMath::Max(FMath::Min(Viewport.X * .97 / HandRow, Room), 44 * Point), Viewport.X / HandRow);
	const double High = Wide * Tall;
	const double X = (Object.Hand % HandRow - (HandRow - 1) * .5) * Wide;
	const double Y = Viewport.Y / 2 - Margin - High * (Object.Hand < HandRow ? 1.5 : .5) - (Object.bRaised ? High * .25 : 0);
	const double Unit = 2 * HandDistance * Tangent.X / Viewport.X; // cm in a pixel, parallel to the screen
	// The front of a piece, +z in glTF, faces the player.
	const double Scale = Wide * .94 * Unit / Size.X;
	// The front face, and not the middle, has the measured size. A raised piece stands before the row it covers.
	const double Depth = HandDistance + Size.Y * Scale / 2 - (Object.bRaised ? .5 : 0);
	return FTransform(FMatrix(FVector::YAxisVector, -FVector::XAxisVector, FVector::ZAxisVector, FVector::ZeroVector).ToQuat(),
		FVector(Depth, X * Unit, -Y * Unit), FVector(Scale));
}

FString ASceneStage::Pick(FVector2D Screen) const
{
	const FVector Way = View().RotateVector(FVector(1, (Screen.X * 2 - 1) * Tangent.X, (1 - Screen.Y * 2) * Tangent.Y)) * MaxAway * 2;
	const FStageObject* Best = nullptr;
	double Nearest = 1;
	for (const FStageObject& Object : Objects)
	{
		const FVector Start = Object.Now.InverseTransformPosition(Eye), End = Object.Now.InverseTransformPosition(Eye + Way);
		FVector Hit, Normal;
		float Time;
		if (FMath::LineExtentBoxIntersection(Meshes[Object.Piece]->GetBoundingBox(), Start, End, FVector::ZeroVector, Hit, Normal, Time) && Time < Nearest)
		{
			Nearest = Time;
			Best = &Object;
		}
	}
	if (Best && (Best->bTouch || Best->Hand != INDEX_NONE)) return Best->bTouch ? Best->Id : FString();
	// A finger is wider than a small piece: take the closest one within half a fingertip.
	Best = nullptr;
	double Reach = 22 * Point;
	for (const FStageObject& Object : Objects)
	{
		if (!Object.bTouch) continue;
		const double Away = ((Project(Object.Now.GetLocation()) - Screen) * Viewport).Size();
		if (Away > Reach) continue;
		Reach = Away;
		Best = &Object;
	}
	return Best ? Best->Id : FString();
}

bool ASceneStage::HasChoice() const
{
	return Objects.ContainsByPredicate([](const FStageObject& Object) { return Object.bTouch; });
}

void ASceneStage::FocusNext(int32 Step)
{
	TArray<FString> Ids;
	for (const FStageObject& Object : Objects) if (Object.bTouch) Ids.Add(Object.Id);
	if (Ids.IsEmpty()) return;
	const int32 At = Ids.IndexOfByKey(Focused);
	Focused = Ids[At == INDEX_NONE ? (Step < 0 ? Ids.Num() - 1 : 0) : (At + Step + Ids.Num()) % Ids.Num()];
}

bool ASceneStage::GetFocusBox(FBox2D& Out) const
{
	const FStageObject* Object = Focused.IsEmpty() || bOnButtons ? nullptr : Objects.FindByPredicate([&](const FStageObject& Each) { return Each.Id == Focused; });
	if (Object) Out = ProjectBox(*Object);
	return Object != nullptr;
}

FVector2D ASceneStage::GetNeck(int32 Seat) const
{
	return Project(Opponents[Seat]->GetActorLocation() * FVector(1, 1, 0) + FVector(0, 0, SeatHead - 27));
}

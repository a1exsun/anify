// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "GameFramework/Actor.h"
#include "SceneStage.generated.h"

struct FStageObject
{
	FString Id;
	int32 Piece = INDEX_NONE;
	/** The place in the player's hand, or INDEX_NONE on the table. */
	int32 Hand = INDEX_NONE;
	bool bRaised = false;
	bool bTouch = false;
	FTransform Place;
	/** Where it was when the last show came, seen from the player's eye if it goes to the hand, and where it is drawn. */
	FTransform From, Now;
};

struct FStageSeat
{
	FString Name, Note, Say;
};

/** The whole table as a game wants it to look. The text is a "show" message of the embedding page, already checked by scene-bridge.js. */
struct FStageShow
{
	float Seconds = 0;
	TArray<FStageObject> Objects;
	TArray<FStageSeat> Seats;

	/** Returns an empty string, or why the show was refused. */
	FString Parse(const FString& Text, const TArray<FString>& Pieces);
};

/**
 * A table that any board, card or dice game can use. It knows no rules: it lays out pieces, moves them, and says which one was chosen.
 * Its origin is the middle of the table top, the player sits at +Y, and lengths are centimetres. It stands where rooms stand, far below the city.
 */
UCLASS(NotPlaceable, Transient)
class ASceneStage : public AActor
{
	GENERATED_BODY()

public:
	ASceneStage();
	void Build(struct FRoomGlb& Source, class UMaterialInterface* Master, const TArray<FString>& Names);
	/** Returns an empty string, or why nothing changed. */
	FString Show(const FString& Text);
	/** The viewport in pixels, the pixels in a point, and the pixels at the bottom that the device keeps for itself. */
	void Frame(FVector2D Size, float InPoint, float InInset);
	virtual void Tick(float DeltaSeconds) override;
	virtual void CalcCamera(float DeltaTime, struct FMinimalViewInfo& OutResult) override;
	virtual void Destroyed() override;

	/** Degrees, within limits. The view stays where it is left. */
	void Turn(FVector2D Degrees);
	void FaceFront() { bReturning = true; }
	bool IsTurned() const { return !Look.IsNearlyZero(2.); }
	FVector2D GetFieldOfView() const;

	/** The piece the player means at a point of the screen, each axis from 0 to 1. Empty when there is none to choose. */
	FString Pick(FVector2D Screen) const;
	/** Moves the mark of keyboard, gamepad and mouse. */
	void Focus(const FString& Id) { Focused = Id; }
	void FocusNext(int32 Step);
	const FString& GetFocus() const { return Focused; }
	bool HasChoice() const;
	/** The keys have gone to the buttons of the page, so no piece is marked. */
	bool bOnButtons = false;
	/** The screen rectangle of the marked piece. */
	bool GetFocusBox(FBox2D& Out) const;

	const TArray<FStageSeat>& GetSeats() const { return Seats; }
	/** The place below an opponent's face on the screen. */
	FVector2D GetNeck(int32 Seat) const;

#if WITH_DEV_AUTOMATION_TESTS
	const TArray<FStageObject>& GetObjects() const { return Objects; }
#endif

private:
	struct FGroup
	{
		class UInstancedStaticMeshComponent* Body = nullptr;
		TArray<int32> Members;
	};

	FRotator View() const;
	FVector2D Project(const FVector& Point) const;
	FBox2D ProjectBox(const FStageObject& Object) const;
	FTransform Head() const;
	/** Seen from the player's eye, so that a turn of the view does not disturb the hand. */
	FTransform HandPlace(const FStageObject& Object) const;
	void Arrange();
	void Move(bool bTable);

	TArray<FString> Names;
	UPROPERTY()
	TArray<TObjectPtr<class UStaticMesh>> Meshes;
	TArray<int32> Triangles;
	/** Two per piece: on the table and in the hand. Few pieces are of one kind in a hand, but only those on the table cast shadows. */
	TArray<FGroup> Groups;
	TArray<FStageObject> Objects;
	TArray<FStageSeat> Seats;
	UPROPERTY()
	TArray<TObjectPtr<class AAnifyApartmentCharacter>> Opponents;

	float Elapsed = 0, Seconds = 0;
	bool bMoving = false;
	bool bViewChanged = false;
	bool bReturning = false;
	FString Focused;

	FVector2D Viewport{1, 1};
	float Point = 1, Inset = 0;
	/** Yaw to the right and pitch upwards, from the front. */
	FVector2D Look = FVector2D::ZeroVector;
	/** Half the view at one unit of distance. */
	FVector2D Tangent{1, 1};
	double Tilt = 0;
};

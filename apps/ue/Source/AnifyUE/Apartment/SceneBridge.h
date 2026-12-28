// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"

/** A place the embedding page offers. scene-bridge.js has checked its shape and the sender. */
struct FScenePoint
{
	FString Id;
	FText Title;
	bool IsGame() const { return Id.StartsWith(TEXT("game:"), ESearchCase::CaseSensitive); }
	bool IsRoom() const { return Id.StartsWith(TEXT("room:"), ESearchCase::CaseSensitive); }
};

/** A named spot where a returning visitor may be placed. */
struct FSceneStand
{
	const TCHAR* Id;
	FVector Location;
	float Yaw;
};

/** Mailbox shared with Build/Wasm/Template/scene-bridge.js. Outside a trusted frame nothing ever arrives. */
namespace SceneBridge
{
	void Open();
	bool IsPaused();
	bool IsEnglish();
	/** Takes the latest list. Anchor is empty except for the first list of a session. */
	bool Receive(TArray<FScenePoint>& Points, FString& Anchor);
	void Parse(const FString& Text, TArray<FScenePoint>& Points, FString& Anchor);
	/** False when the page did not pass it on: the scene is paused, or the last use was less than a second ago. */
	bool Activate(const FString& PointId);
	void ReportAnchor(const TCHAR* Id);
	/**
	 * Takes the next thing the page hands over, with its JSON and model:
	 * "open" with pointId, "room" with pointId, spawn and noCollision, "stage" with the names of the seats, "show" as FStageShow reads it, and "leave".
	 * A model is empty after a failed download, and where none belongs.
	 */
	bool ReceiveParcel(FString& Kind, FString& Text, TArray<uint8>& Model);
	void ReportStaged(bool bOk);
	/** A menu lies over the scene, or none does any more. */
	void ReportMenu(bool bOpen);
	/** The player took up a gamepad, which needs no mouse, or put it down. */
	void ReportGamepad(bool bUsed);
	void Pick(const FString& Id);
	/** Hands a key to the buttons that the page draws for a game: "previous", "next", "press", or "away" when the player goes back to the pieces. */
	void Button(const TCHAR* Key);
	/** Asks the page to end the game. False when there is no page to ask. */
	bool AskToLeave();

	TConstArrayView<FSceneStand> Stands();
	const FSceneStand* FindStand(const FString& Id);
	const FSceneStand* NearestStand(const FVector& Location);

#if WITH_DEV_AUTOMATION_TESTS
	extern FString LastActivated;
	extern FString LastPicked;
	extern FString LastButton;
	extern bool bEnglish;
	extern bool bGamepad;
	extern TArray<bool> MenuReports;
#endif
}

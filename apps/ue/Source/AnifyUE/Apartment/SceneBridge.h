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
	/** Takes the latest list. Anchor is empty except for the first list of a session. */
	bool Receive(TArray<FScenePoint>& Points, FString& Anchor);
	void Parse(const FString& Text, TArray<FScenePoint>& Points, FString& Anchor);
	/** False when the page did not pass it on: the scene is paused, or the last use was less than a second ago. */
	bool Activate(const FString& PointId);
	void ReportAnchor(const TCHAR* Id);
	/** Takes the room the page has fetched: the JSON of its point, spawn and noCollision, and a model that is empty after a failed download. */
	bool ReceiveRoom(FString& Plan, TArray<uint8>& Model);

	TConstArrayView<FSceneStand> Stands();
	const FSceneStand* FindStand(const FString& Id);
	const FSceneStand* NearestStand(const FVector& Location);

#if WITH_DEV_AUTOMATION_TESTS
	extern FString LastActivated;
#endif
}

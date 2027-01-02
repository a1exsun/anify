// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"

/** A place the embedding page offers. scene-bridge.js has checked its shape and the sender. */
struct FScenePoint
{
	FString Id;
	FText Title;
	bool IsGame() const { return Id.StartsWith(TEXT("game:"), ESearchCase::CaseSensitive); }
	/** Leads to the page where a player creates a scene. It brings no room. */
	bool IsCreate() const { return Id.Equals(TEXT("room:new"), ESearchCase::CaseSensitive); }
	bool IsRoom() const { return Id.StartsWith(TEXT("room:"), ESearchCase::CaseSensitive) && !IsCreate(); }
};

/** What the player can use now. */
struct FScenePrompt
{
	FText Text;
	/** The thing to use. Unset when it is all around the player, like a cabin. */
	TOptional<FVector> At;
	bool IsEmpty() const { return Text.IsEmpty(); }
};

/** The buttons of the page, as bits that scene-bridge.js sets too. */
namespace EScenePress
{
	enum Type : int32 { Interact = 1, Jump = 2, Sprint = 4, Crouch = 8, Gait = 16 };
}

/** The player's touches on the controls of the page since the last frame. */
struct FScenePageInput
{
	/** Right and forward, up to a length of 1. */
	FVector2D Move = FVector2D::ZeroVector;
	/** Degrees to the right and up. */
	FVector2D Look = FVector2D::ZeroVector;
	/** EScenePress: down now, and gone down since the last frame. */
	int32 Held = 0, Pressed = 0;
};

/** What the page asks for from its settings, as bits that scene-bridge.js sets too. */
namespace ESceneCommand
{
	enum Type : int32 { Reset = 1, Exit = 2, Stand = 4 };
}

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
	 * "settings", "open" with pointId, "room" with pointId, spawn and noCollision, "stage" with the names of the seats, "show" as FStageShow reads it, and "leave".
	 * A model is empty after a failed download, and where none belongs.
	 */
	bool ReceiveParcel(FString& Kind, FString& Text, TArray<uint8>& Model);
	void ReportStaged(bool bOk);
	FScenePageInput TakePageInput();
	/** ESceneCommand. They wait for the end of a pause, so the caller asks only then. */
	int32 TakeCommands();
	/** "keys", "gamepad" or "touch". */
	void ReportDevice(const TCHAR* Device);
	/** At is the place on the screen, each axis from 0 to 1. Without a text there is nothing to use. */
	void ReportPrompt(const FText& Text, FVector2D At);
	/** Several points wait at the cabinet ("game") or the door ("room"), and the page lets the player choose. */
	void ReportList(const TCHAR* Kind);
	/** The player wants the settings. */
	void ReportMenu();
	/** The player sits at the computer, and its display fills the screen. */
	void ReportSeated();
	void Pick(const FString& Id);
	/** Hands a key to the buttons that the page draws: "previous", "next", "press", "back", or "away" when the player goes back to the pieces of a game. */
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
	extern FString LastDevice;
	extern FString LastPrompt;
	extern FVector2D LastPromptAt;
	extern FString LastList;
	extern int32 Menus;
	extern int32 Seated;
#endif
}

// Copyright Anify. All Rights Reserved.
#include "SceneBridge.h"

#if defined(__EMSCRIPTEN__)
#include <emscripten/emscripten.h>
#include <atomic>
#endif

namespace SceneBridge
{
#if WITH_DEV_AUTOMATION_TESTS
	FString LastActivated;
#endif

#if defined(__EMSCRIPTEN__)
	namespace
	{
		// The page writes these from the browser thread: pause flag, then the unread byte count of Inbox.
		std::atomic<int32> State[2]{};
		// 64 points of at most 43 ASCII and 320 title bytes each, plus the anchor line.
		ANSICHAR Inbox[32768];
	}
#endif

	void Open()
	{
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.bind(HEAP8.buffer, $0, $1, $2);
		}, double(UPTRINT(State)), double(UPTRINT(Inbox)), int32(sizeof(Inbox)));
#endif
	}

	bool IsPaused()
	{
#if defined(__EMSCRIPTEN__)
		return State[0].load() != 0;
#else
		return false;
#endif
	}

	bool Receive(TArray<FScenePoint>& Points, FString& Anchor)
	{
#if defined(__EMSCRIPTEN__)
		if (const int32 Size = State[1].load(); Size > 0)
		{
			const FString Text(FUTF8ToTCHAR(Inbox, FMath::Min(Size, int32(sizeof(Inbox)))));
			State[1].store(0);
			Parse(Text, Points, Anchor);
			return true;
		}
#endif
		return false;
	}

	void Parse(const FString& Text, TArray<FScenePoint>& Points, FString& Anchor)
	{
		TArray<FString> Lines;
		Text.ParseIntoArray(Lines, TEXT("\n"), false);
		Points.Reset();
		Anchor = Lines.Num() ? Lines[0] : FString();
		for (int32 Index = 1; Index < Lines.Num(); ++Index)
		{
			FString Id, Title;
			if (Lines[Index].Split(TEXT("\t"), &Id, &Title)) Points.Add({Id, FText::FromString(Title)});
		}
	}

	void Activate(const FString& PointId)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastActivated = PointId;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.activate(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(*PointId))));
#endif
	}

	void ReportAnchor(const TCHAR* Id)
	{
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.anchor(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(Id))));
#endif
	}

	TConstArrayView<FSceneStand> Stands()
	{
		// Capsule centres on floors the walking tests already cross.
		static const FSceneStand Table[] = {
			{TEXT("solace:home"), {134, 120, 92}, -105},
			{TEXT("solace:painting"), {270, 165, 92}, -90},
			{TEXT("solace:cabinet"), {-90, 125, 92}, 90},
			{TEXT("solace:gallery"), {650, 500, 92}, 0},
			{TEXT("solace:entry"), {1290, -23, 92}, 0},
			{TEXT("solace:lobby"), {2350, -23, -3472}, 0},
			{TEXT("solace:park"), {6080, -23, -3473}, 180},
		};
		return Table;
	}

	const FSceneStand* FindStand(const FString& Id)
	{
		return Stands().FindByPredicate([&](const FSceneStand& Stand) { return Id.Equals(Stand.Id, ESearchCase::CaseSensitive); });
	}

	const FSceneStand* NearestStand(const FVector& Location)
	{
		const FSceneStand* Best = nullptr;
		double Reach = FMath::Square(120.);
		for (const FSceneStand& Stand : Stands())
		{
			const double Distance = FVector::DistSquared2D(Location, Stand.Location);
			if (Distance < Reach && FMath::Abs(Location.Z - Stand.Location.Z) < 60)
			{
				Reach = Distance;
				Best = &Stand;
			}
		}
		return Best;
	}
}

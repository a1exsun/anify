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
	FString LastPicked;
	FString LastButton;
	bool bEnglish = false;
	FString LastDevice;
	FString LastPrompt;
	FVector2D LastPromptAt = FVector2D::ZeroVector;
	FString LastList;
	int32 Menus = 0;
	int32 Seated = 0;
#endif

#if defined(__EMSCRIPTEN__)
	namespace
	{
		// The page writes these from the browser thread: 0 pause flag, 1 the unread byte count of Inbox, 2 and 3 those of the next
		// parcel's text and model, 4 is 1 when the page speaks English, 5 the stick as two signed halves of 32767, right in the
		// upper one, 6 and 7 thousandths of a degree to turn right and up, 8 the held and 9 the pressed buttons, 10 commands.
		// UE takes 6, 7, 9 and 10 by setting them to 0, and writes 11: the place of the prompt as two halves of 65535, x in the upper one.
		std::atomic<int32> State[12]{};
		// 512 points of at most 51 ASCII and 320 title bytes each, plus the anchor line.
		ANSICHAR Inbox[196608];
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

	bool IsEnglish()
	{
#if defined(__EMSCRIPTEN__)
		return State[4].load() != 0;
#elif WITH_DEV_AUTOMATION_TESTS
		return bEnglish;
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

	bool Activate(const FString& PointId)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastActivated = PointId;
#endif
#if defined(__EMSCRIPTEN__)
		return MAIN_THREAD_EM_ASM_INT({
			return Module['canvas'].solaceScene?.activate(UTF8ToString($0)) ?? false;
		}, double(UPTRINT(TCHAR_TO_UTF8(*PointId)))) != 0;
#else
		return true;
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

	bool ReceiveParcel(FString& Kind, FString& Text, TArray<uint8>& Model)
	{
#if defined(__EMSCRIPTEN__)
		if (const int32 Size = State[2].load(); Size > 0)
		{
			TArray<uint8> Bytes;
			Bytes.SetNumUninitialized(Size);
			Model.SetNumUninitialized(State[3].load());
			// Another parcel may have replaced it since. The sizes then differ, and the next frame takes that one.
			const bool bTaken = MAIN_THREAD_EM_ASM_INT({
				return Module['canvas'].solaceScene.take(HEAP8.buffer, $0, $1, $2, $3);
			}, double(UPTRINT(Bytes.GetData())), Bytes.Num(), double(UPTRINT(Model.GetData())), Model.Num());
			if (!bTaken) return false;
			const FUTF8ToTCHAR Wide(reinterpret_cast<const ANSICHAR*>(Bytes.GetData()), Bytes.Num());
			return FString(Wide.Length(), Wide.Get()).Split(TEXT("\n"), &Kind, &Text);
		}
#endif
		return false;
	}

	void ReportStaged(bool bOk)
	{
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.staged($0 !== 0);
		}, int32(bOk));
#endif
	}

	FScenePageInput TakePageInput()
	{
		FScenePageInput Input;
#if defined(__EMSCRIPTEN__)
		const int32 Stick = State[5].load();
		Input.Move = FVector2D(Stick >> 16, int16(Stick & 0xffff)) / 32767.;
		const int32 Right = State[6].exchange(0), Up = State[7].exchange(0);
		Input.Look = FVector2D(Right, Up) / 1000.;
		Input.Held = State[8].load();
		Input.Pressed = State[9].exchange(0);
#endif
		return Input;
	}

	int32 TakeCommands()
	{
#if defined(__EMSCRIPTEN__)
		return State[10].exchange(0);
#else
		return 0;
#endif
	}

	void ReportDevice(const TCHAR* Device)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastDevice = Device;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.device(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(Device))));
#endif
	}

	void ReportPrompt(const FText& Text, FVector2D At)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastPrompt = Text.ToString();
		LastPromptAt = At;
#endif
#if defined(__EMSCRIPTEN__)
		// The place changes with each step and goes through the memory. The page is called only for another text.
		State[11].store(int32(uint32(FMath::RoundToInt(At.X * 65535)) << 16 | uint32(FMath::RoundToInt(At.Y * 65535))));
		static FString Shown;
		if (const FString Next = Text.ToString(); !Next.Equals(Shown, ESearchCase::CaseSensitive))
		{
			Shown = Next;
			MAIN_THREAD_EM_ASM({
				Module['canvas'].solaceScene?.prompt(UTF8ToString($0));
			}, double(UPTRINT(TCHAR_TO_UTF8(*Shown))));
		}
#endif
	}

	void ReportList(const TCHAR* Kind)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastList = Kind;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.list(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(Kind))));
#endif
	}

	void ReportMenu()
	{
#if WITH_DEV_AUTOMATION_TESTS
		++Menus;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.menu();
		});
#endif
	}

	void ReportSeated()
	{
#if WITH_DEV_AUTOMATION_TESTS
		++Seated;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.seated();
		});
#endif
	}

	void Pick(const FString& Id)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastPicked = Id;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.pick(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(*Id))));
#elif !UE_BUILD_SHIPPING
		UE_LOG(LogTemp, Display, TEXT("Stage pick: %s"), *Id);
#endif
	}

	void Button(const TCHAR* Key)
	{
#if WITH_DEV_AUTOMATION_TESTS
		LastButton = Key;
#endif
#if defined(__EMSCRIPTEN__)
		MAIN_THREAD_EM_ASM({
			Module['canvas'].solaceScene?.button(UTF8ToString($0));
		}, double(UPTRINT(TCHAR_TO_UTF8(Key))));
#elif !UE_BUILD_SHIPPING
		UE_LOG(LogTemp, Display, TEXT("Stage button: %s"), Key);
#endif
	}

	bool AskToLeave()
	{
#if defined(__EMSCRIPTEN__)
		return MAIN_THREAD_EM_ASM_INT({
			return Module['canvas'].solaceScene?.leave() ?? false;
		}) != 0;
#else
		return false;
#endif
	}

	TConstArrayView<FSceneStand> Stands()
	{
		// Capsule centres on floors the walking tests already cross.
		static const FSceneStand Table[] = {
			{TEXT("solace:home"), {134, 120, 92}, -105},
			{TEXT("solace:painting"), {270, 165, 92}, -90},
			{TEXT("solace:cabinet"), {-90, 125, 92}, 90},
			{TEXT("solace:bench"), {-75, 380, 92}, -90},
			{TEXT("solace:rooms"), {466, 250, 92}, 90},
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

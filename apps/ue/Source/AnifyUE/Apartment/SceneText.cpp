// Copyright Anify. All Rights Reserved.
#include "SceneText.h"
#include "SceneBridge.h"

namespace SceneText
{
	static const TMap<FString, FText>& English()
	{
		static const TMap<FString, FText> Table = {
			{TEXT("绘画冒险"), FText::FromString(TEXT("Painted Adventures"))},
			{TEXT("游戏柜"), FText::FromString(TEXT("Game Cabinet"))},
			{TEXT("房间"), FText::FromString(TEXT("Rooms"))},
			{TEXT("创作场景"), FText::FromString(TEXT("Create a scene"))},
			{TEXT("乘坐摩天轮"), FText::FromString(TEXT("Ride the Ferris wheel"))},
			{TEXT("敲钟"), FText::FromString(TEXT("Ring the bell"))},
			{TEXT("放球"), FText::FromString(TEXT("Drop the ball"))},
			{TEXT("正在打开…"), FText::FromString(TEXT("Opening…"))},
			{TEXT("房间没能打开，再试一次"), FText::FromString(TEXT("The room did not open. Try again"))},
			{TEXT("回公寓"), FText::FromString(TEXT("Back to the apartment"))},
			{TEXT("呼叫渡船"), FText::FromString(TEXT("Call the ferry"))},
			{TEXT("去白鹭岛"), FText::FromString(TEXT("To Egret Isle"))},
			{TEXT("回云帆港"), FText::FromString(TEXT("Back to Sail Harbour"))},
			{TEXT("呼叫缆车"), FText::FromString(TEXT("Call the cable car"))},
			{TEXT("去灯笼山"), FText::FromString(TEXT("To Lantern Hill"))},
			{TEXT("回琴叶巷"), FText::FromString(TEXT("Back to Lyre Lane"))},
			{TEXT("挑选房间  ·  {0} 间"), FText::FromString(TEXT("Choose a room  ·  {0}"))},
			{TEXT("挑选游戏  ·  {0} 款"), FText::FromString(TEXT("Choose a game  ·  {0}"))},
			{TEXT("进入房间  ·  {0}"), FText::FromString(TEXT("Enter the room  ·  {0}"))},
			{TEXT("开始游戏  ·  {0}"), FText::FromString(TEXT("Play  ·  {0}"))},
			{TEXT("进入画中  ·  {0}"), FText::FromString(TEXT("Enter the painting  ·  {0}"))},
			{TEXT("呼叫电梯"), FText::FromString(TEXT("Call the lift"))},
			{TEXT("1F  ·  一楼大堂"), FText::FromString(TEXT("1F  ·  Lobby"))},
			{TEXT("12F  ·  回家"), FText::FromString(TEXT("12F  ·  Home"))},
			{TEXT("坐下来玩"), FText::FromString(TEXT("Sit down and play"))},
			{TEXT("回正面"), FText::FromString(TEXT("Front"))},
		};
		return Table;
	}

	FText Get(const TCHAR* Chinese)
	{
		const FText* Translated = SceneBridge::IsEnglish() ? English().Find(Chinese) : nullptr;
		return Translated ? *Translated : FText::FromString(Chinese);
	}

	TAttribute<FText> Live(const TCHAR* Chinese)
	{
		return TAttribute<FText>::CreateLambda([Chinese] { return Get(Chinese); });
	}
}

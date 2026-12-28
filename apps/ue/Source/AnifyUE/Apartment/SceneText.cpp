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
			{TEXT("设置"), FText::FromString(TEXT("Menu"))},
			{TEXT("走／跑"), FText::FromString(TEXT("Walk/Run"))},
			{TEXT("蹲伏"), FText::FromString(TEXT("Crouch"))},
			{TEXT("冲刺"), FText::FromString(TEXT("Sprint"))},
			{TEXT("跳跃"), FText::FromString(TEXT("Jump"))},
			{TEXT("自动"), FText::FromString(TEXT("Auto"))},
			{TEXT("不限"), FText::FromString(TEXT("No limit"))},
			{TEXT("标准"), FText::FromString(TEXT("Standard"))},
			{TEXT("高"), FText::FromString(TEXT("High"))},
			{TEXT("极高"), FText::FromString(TEXT("Very high"))},
			{TEXT("Solace · 设置与控制"), FText::FromString(TEXT("Solace · Settings and controls"))},
			{TEXT("继续游玩"), FText::FromString(TEXT("Continue"))},
			{TEXT("左杆移动，右杆转向。点“回到起点”找公寓里的角色。"), FText::FromString(TEXT("Move with the left stick and look around with the right one. Tap “Back to start” to find the character in the apartment."))},
			{TEXT("视角与操控  ·  CAMERA & CONTROLS"), FText::FromString(TEXT("CAMERA & CONTROLS"))},
			{TEXT("水平视角灵敏度 (Yaw)"), FText::FromString(TEXT("Horizontal sensitivity"))},
			{TEXT("垂直视角灵敏度 (Pitch)"), FText::FromString(TEXT("Vertical sensitivity"))},
			{TEXT("视野范围 (FOV)"), FText::FromString(TEXT("Field of view"))},
			{TEXT("反转垂直视角 (Invert Y)"), FText::FromString(TEXT("Invert vertical look"))},
			{TEXT("反转水平视角 (Invert X)"), FText::FromString(TEXT("Invert horizontal look"))},
			{TEXT("默认漫步模式 (Default Walk)"), FText::FromString(TEXT("Walk by default"))},
			{TEXT("画面  ·  DISPLAY"), FText::FromString(TEXT("DISPLAY"))},
			{TEXT("画质预设"), FText::FromString(TEXT("Quality"))},
			{TEXT("帧率上限"), FText::FromString(TEXT("Frame rate limit"))},
			{TEXT("垂直同步 (VSync)"), FText::FromString(TEXT("VSync"))},
			{TEXT("操控键位参考  ·  KBM & GAMEPAD"), FText::FromString(TEXT("KEYBOARD, MOUSE & GAMEPAD"))},
			{TEXT("移动"), FText::FromString(TEXT("Move"))},
			{TEXT("左摇杆 LS"), FText::FromString(TEXT("Left stick"))},
			{TEXT("旋转视角"), FText::FromString(TEXT("Look around"))},
			{TEXT("移动鼠标"), FText::FromString(TEXT("Move the mouse"))},
			{TEXT("右摇杆 RS"), FText::FromString(TEXT("Right stick"))},
			{TEXT("Shift / 右键"), FText::FromString(TEXT("Shift / Right click"))},
			{TEXT("走 / 跑切换"), FText::FromString(TEXT("Walk / Run"))},
			{TEXT("十字键 ←"), FText::FromString(TEXT("D-pad ←"))},
			{TEXT("右摇杆按下 R3"), FText::FromString(TEXT("Press right stick"))},
			{TEXT("交互"), FText::FromString(TEXT("Interact"))},
			{TEXT("捕获鼠标"), FText::FromString(TEXT("Capture the mouse"))},
			{TEXT("点击画面 / 移动键"), FText::FromString(TEXT("Click / Movement keys"))},
			{TEXT("解锁鼠标指针"), FText::FromString(TEXT("Free the pointer"))},
			{TEXT("按住 Left Alt"), FText::FromString(TEXT("Hold Left Alt"))},
			{TEXT("隐藏/显示 HUD"), FText::FromString(TEXT("Hide / show HUD"))},
			{TEXT("打开/关闭菜单"), FText::FromString(TEXT("Open / close menu"))},
			{TEXT("回到起点"), FText::FromString(TEXT("Back to start"))},
			{TEXT("恢复默认"), FText::FromString(TEXT("Defaults"))},
			{TEXT("退出场景"), FText::FromString(TEXT("Quit"))},
			{TEXT("开启 ON"), FText::FromString(TEXT("ON"))},
			{TEXT("关闭 OFF"), FText::FromString(TEXT("OFF"))},
			{TEXT("返回"), FText::FromString(TEXT("Back"))},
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

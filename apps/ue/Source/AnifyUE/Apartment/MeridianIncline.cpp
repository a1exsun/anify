// Copyright Anify. All Rights Reserved.
#include "MeridianIncline.h"
#include "MeridianRig.h"

AMeridianIncline::AMeridianIncline()
{
	Line = {{0,-3280,728.8},340.,1.6,-188.3,-188.3,118,TEXT("呼叫缆车"),TEXT("去灯笼山"),TEXT("回琴叶巷")};
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Valley")));
	const FMeridianRig Rig{*this};
	Deck = Rig.Solid(TEXT("Deck"), GetRootComponent(), {0,0,-8}, {362,560,16});
	Visuals.Add(Rig.Part(TEXT("Pippin"), Deck, {0,0,8}));
	Rig.Solid(TEXT("Roof"), Deck, {0,0,275}, {360,554,18});
	Rig.Solid(TEXT("View"), Deck, {172,0,141}, {13,560,266});
	Rig.Solid(TEXT("Seat"), Deck, {136,0,31}, {57,384,46});
	for (int32 I = 0; I < 2; ++I)
	{
		const double Y = I == 0 ? -1 : 1;
		auto Name = [I](const TCHAR* Key, int32 End = 0)
		{
			return FName(*FString::Printf(TEXT("%s_%d_%d"), Key, I, End));
		};
		Rig.Solid(Name(TEXT("Window")), Deck, {0,272*Y,143}, {360,15,270});
		Rig.Solid(Name(TEXT("Pocket")), Deck, {-174,Y*186,141}, {13,188,271});
		auto* Leaf = Rig.Solid(Name(TEXT("Door")), Deck, {-168,Y*46,131}, {10,92,258});
		Visuals.Add(Rig.Part(Name(TEXT("PippinLeaf")), Leaf, {0,0,-123}));
		MountLeaf(Leaf, Y);
		for (int32 End = 0; End < 2; ++End)
		{
			const FVector Dock = End ? Line.Destination : FVector::ZeroVector;
			auto* Gate = Rig.Solid(Name(TEXT("Sill"), End), GetRootComponent(),
				Dock + FVector(Line.StartGateX,Y*46,123), {8,92,258});
			Visuals.Add(Rig.Part(Name(TEXT("PeakLeaf"), End), Gate, {0,0,-123}));
			MountLeaf(Gate, Y, End);
		}
	}
	Slide();
}

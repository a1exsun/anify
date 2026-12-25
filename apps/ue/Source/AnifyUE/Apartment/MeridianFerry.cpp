// Copyright Anify. All Rights Reserved.
#include "MeridianFerry.h"

#include "MeridianRig.h"

AMeridianFerry::AMeridianFerry()
{
	Line = {{-7400,0,0},500.,2.5,525,-525,425,TEXT("呼叫渡船"),TEXT("去白鹭岛"),TEXT("回云帆港")};
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("WestPier")));
	const FMeridianRig Rig{*this};
	Deck = Rig.Solid(TEXT("Deck"), GetRootComponent(), {0,0,-8}, {1014,418,16});
	Visuals.Add(Rig.Part(TEXT("Swift"), Deck, {0,0,8}));
	Rig.Solid(TEXT("Canopy"), Deck, {0,0,259}, {1022,442,12});
	for (int32 End = 0; End < 2; ++End)
	{
		const double Sign = End == 0 ? 1 : -1;
		const double Dock = End == 0 ? 0 : Line.Destination.X;
		auto Name = [End](const TCHAR* Label, int32 Leaf = 0)
		{
			return FName(*FString::Printf(TEXT("%s_%d_%d"), Label, End, Leaf));
		};
		Rig.Solid(Name(TEXT("Guard")), Deck, {0,Sign*201,133}, {1008,15,254});
		Rig.Solid(Name(TEXT("Seat")), Deck, {0,Sign*165,33}, {518,61,51});
		for (int32 Side = 0; Side < 2; ++Side)
		{
			const double Y = Side == 0 ? -1 : 1;
			Rig.Solid(Name(TEXT("Bow"), Side), Deck, {Sign*497,Y*150,132}, {17,118,262});
			auto* DockLeaf = Rig.Solid(Name(TEXT("Dock"), Side), GetRootComponent(),
				{Dock + Sign*Line.StartGateX,Y*46,123}, {11,92,258});
			auto* BoatLeaf = Rig.Solid(Name(TEXT("Cabin"), Side), Deck,
				{Sign*497,Y*46,131}, {11,92,258});
			Visuals.Add(Rig.Part(Name(TEXT("LandLeaf"), Side), DockLeaf, {0,0,-123}));
			Visuals.Add(Rig.Part(Name(TEXT("SwiftLeaf"), Side), BoatLeaf, {0,0,-123}));
			MountLeaf(DockLeaf, Y, End);
			MountLeaf(BoatLeaf, Y, End);
		}
	}
	Slide();
}

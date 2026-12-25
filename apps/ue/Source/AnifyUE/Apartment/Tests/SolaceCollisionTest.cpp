// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifySuite.h"
#include "Components/CapsuleComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Misc/AutomationTest.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FSolaceCollisionTest, "Anify.Apartment.Circulation",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FSolaceCollisionTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* Player = Cast<AAnifySuiteVisitor>(World->GetFirstPlayerController()->GetPawn());
	if (!TestNotNull(TEXT("First person visitor"), Player)) return false;
	const FCollisionQueryParams Query(NAME_None, false, Player);
	const auto Capsule = Player->GetCapsuleComponent()->GetCollisionShape();
	TestEqual(TEXT("Radius (cm)"), Capsule.GetCapsuleRadius(), 28.f);
	auto Sweep = [&](FVector2D A, FVector2D B, bool bBlocked)
	{
		FHitResult Hit;
		const bool bHit = World->SweepSingleByChannel(Hit, FVector(A,92), FVector(B,92), FQuat::Identity,
			ECC_Pawn, Capsule, Query);
		TestEqual(*FString::Printf(TEXT("%s -> %s"), *A.ToString(), *B.ToString()), bHit, bBlocked);
		TestFalse(TEXT("Clear start"), Hit.bStartPenetrating);
	};
	auto Route = [&](std::initializer_list<FVector2D> Points)
	{
		for (auto P = Points.begin()+1; P != Points.end(); ++P) Sweep(P[-1], *P, false);
	};
	Route({{1400,0},{1300,185},{1100,185},{1100,-65}});
	Route({{1300,185},{650,185},{485,185},{134,160},{100,160},{100,368},{248,377},{248,506}});
	Route({{134,160},{134,0},{165,-60},{165,-102},{235,-102}});
	Route({{1300,185},{1280,500},{240,500},{214,766},{214,966},{150,1035}});
	Route({{650,185},{650,500},{605,500},{605,799},{870,775},{1280,775},{1280,1100},
		{1170,1100},{1170,1250},{1380,1250}});
	Route({{605,799},{605,1065},{799,1065}});
	struct FProbe { FVector2D Start, End; };
	for (auto Pair : std::initializer_list<FProbe>{
		{{1400,0},{1530,0}}, {{1100,-65},{1100,-234}}, {{625,89},{625,-225}},
		{{165,-102},{165,-217}}, {{165,-102},{78,-90}}, {{-167,63},{-167,-222}}, {{-167,63},{-398,63}},
		{{248,506},{0,506}}, {{150,1085},{0,1085}}, {{700,1065},{700,1310}},
		{{1280,775},{1280,650}}, {{1170,1100},{1025,1100}}, {{1380,1250},{1380,1085}}})
	{
		Sweep(Pair.Start, Pair.End, true);
	}
	return true;
}
#endif

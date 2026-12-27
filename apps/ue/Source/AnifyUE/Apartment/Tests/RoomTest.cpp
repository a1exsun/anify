// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Components/CapsuleComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/DirectionalLight.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/StaticMesh.h"
#include "EngineUtils.h"
#include "Misc/AutomationTest.h"
#include "RoomGlb.h"
#include "SceneRoom.h"

namespace
{
	/** A binary glTF file with one triangle, whose sides are 1 m along X and -Z. */
	TArray<uint8> Build(const FString& Json, uint16 LastIndex)
	{
		const float Floats[] = {0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 1, 0, 0, 1, 0, 0, 1, 0};
		const uint16 Indices[] = {0, 1, LastIndex, 0};
		TArray<uint8> Bin(reinterpret_cast<const uint8*>(Floats), sizeof(Floats));
		Bin.Append(reinterpret_cast<const uint8*>(Indices), sizeof(Indices));
		FTCHARToUTF8 Utf8(*Json);
		TArray<uint8> Text(reinterpret_cast<const uint8*>(Utf8.Get()), Utf8.Length());
		while (Text.Num() % 4) Text.Add(' ');
		TArray<uint8> File;
		auto Word = [&](uint32 V) { File.Append(reinterpret_cast<const uint8*>(&V), 4); };
		Word(0x46546C67); Word(2); Word(28 + Text.Num() + Bin.Num()); Word(Text.Num()); Word(0x4E4F534A);
		File.Append(Text); Word(Bin.Num()); Word(0x004E4942); File.Append(Bin);
		return File;
	}

	const FString Good = TEXT(R"({"scene":0,"scenes":[{"nodes":[0]}],"nodes":[{"name":"floor","mesh":0,"translation":[0,2,0]}],
		"meshes":[{"primitives":[{"attributes":{"POSITION":0,"NORMAL":1},"indices":2}]}],
		"accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3"},{"bufferView":1,"componentType":5126,"count":3,"type":"VEC3"},
		{"bufferView":2,"componentType":5123,"count":3,"type":"SCALAR"}],
		"bufferViews":[{"buffer":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":36},{"buffer":0,"byteOffset":72,"byteLength":6}]})");
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FRoomGlbTest, "Anify.Apartment.RoomGlb",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FRoomGlbTest::RunTest(const FString& Parameters)
{
	const TArray<uint8> File = Build(Good, 2);
	FRoomGlb Room;
	TestEqual(TEXT("valid file"), Room.Load(File), FString());
	TestEqual(TEXT("one triangle"), Room.Mesh.Triangles().Num(), 1);
	TestTrue(TEXT("metres become centimetres, Y up becomes Z up"), Room.Mesh.GetBounds().Origin.Equals(FVector(50, -50, 200), .01));
	TestEqual(TEXT("one box"), Room.Boxes.Num(), 1);
	for (int32 Size = 0; Size < File.Num(); ++Size)
	{
		if (FRoomGlb().Load(MakeArrayView(File.GetData(), Size)).IsEmpty()) AddError(FString::Printf(TEXT("accepted %d bytes"), Size));
	}
	auto Refused = [&](const TCHAR* What, const TCHAR* From, const TCHAR* To)
	{
		TestFalse(What, FRoomGlb().Load(Build(Good.Replace(From, To), 2)).IsEmpty());
	};
	TestFalse(TEXT("index out of range"), FRoomGlb().Load(Build(Good, 3)).IsEmpty());
	Refused(TEXT("accessor past its view"), TEXT("\"count\":3"), TEXT("\"count\":4"));
	Refused(TEXT("view past the buffer"), TEXT("\"byteOffset\":72"), TEXT("\"byteOffset\":2000000000"));
	Refused(TEXT("negative offset"), TEXT("\"byteOffset\":36"), TEXT("\"byteOffset\":-36"));
	Refused(TEXT("node cycle"), TEXT("\"name\":\"floor\""), TEXT("\"children\":[0]"));
	Refused(TEXT("extension"), TEXT("\"scene\":0"), TEXT("\"extensionsUsed\":[\"KHR_draco_mesh_compression\"]"));
	Refused(TEXT("far away"), TEXT("[0,2,0]"), TEXT("[0,900,0]"));
	const auto Nested = [](int32 Levels) { return Build(Good.Replace(TEXT("\"scene\":0"), *(TEXT("\"extras\":[\"[\\\"[\",") + FString::ChrN(Levels, '[') + FString::ChrN(Levels, ']') + TEXT("]"))), 2); };
	TestEqual(TEXT("64 levels, brackets in a text not counted"), FRoomGlb().Load(Nested(62)), FString());
	TestFalse(TEXT("65 levels"), FRoomGlb().Load(Nested(63)).IsEmpty());
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FRoomVisitTest, "Anify.Apartment.RoomVisit",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FRoomVisitTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	auto* Visitor = PC ? Cast<AAnifySuiteVisitor>(PC->GetPawn()) : nullptr;
	auto* Suite = World->GetAuthGameMode<AAnifySuiteMode>();
	if (!TestNotNull(TEXT("Visitor"), Visitor) || !TestNotNull(TEXT("Suite"), Suite)) return false;
	const auto SunShines = [World] { TActorIterator<ADirectionalLight> Sun(World); return Sun && !Sun->IsHidden(); };

	// A floor of 10 by 10 m, and a scrap of ceiling 3 m above it.
	const TArray<uint8> Glb = Build(Good.Replace(TEXT("\"nodes\":[0]"), TEXT("\"nodes\":[0,1]"))
		.Replace(TEXT("\"translation\":[0,2,0]}"), TEXT("\"scale\":[10,1,10]},{\"name\":\"ceiling\",\"mesh\":0,\"translation\":[0,3,0]}")), 2);
	const auto Read = [](const FString& Text) { FSceneRoomPlan Plan; Plan.Parse(Text); return Plan; };
	const FString Text = TEXT(R"({"pointId":"room:test","spawn":{"position":[5,0,-5],"yaw":90},"noCollision":[]})");
	const FVector Home = Visitor->GetActorLocation();
	TestFalse(TEXT("A damaged file is refused"), PC->EnterRoom(Read(Text), MakeArrayView(Glb.GetData(), Glb.Num() - 1)));
	TestFalse(TEXT("A plan needs a spawn"), FSceneRoomPlan().Parse(TEXT("{}")));
	TestFalse(TEXT("A spawn outside the room is refused"), PC->EnterRoom(Read(Text.Replace(TEXT("[5,0,-5]"), TEXT("[50,0,-5]"))), Glb));
	TestTrue(TEXT("A refusal moves nobody"), !PC->IsInRoom() && Visitor->GetActorLocation().Equals(Home, 1.) && SunShines());

	// The door offers the room, waits for the page and can be tried again.
	const auto Says = [PC](const TCHAR* Part) { return PC->GetInteractionPrompt().ToString().Contains(Part); };
	TestTrue(TEXT("Someone who was in a room returns to the door"), PC->EnterAt(TEXT("room:test")));
	TestTrue(TEXT("No room, no prompt"), PC->GetInteractionPrompt().IsEmpty());
	PC->OfferScenePoints({{TEXT("room:test"), FText::FromString(TEXT("粉色房间"))}});
	TestTrue(TEXT("The door names the room"), Says(TEXT("粉色房间")));
	PC->ReceiveRoom(Read(Text), Glb);
	TestFalse(TEXT("Nobody asked for this room"), PC->IsInRoom());
	PC->OpenScenePoint(TEXT("room:test"));
	TestEqual(TEXT("The page is asked"), SceneBridge::LastActivated, FString(TEXT("room:test")));
	TestTrue(TEXT("It is on its way"), Says(TEXT("正在打开")));
	PC->ReceiveRoom(Read(Text), {});
	TestTrue(TEXT("A failed download is said at the door"), !PC->IsInRoom() && Says(TEXT("没能打开")));
	PC->OpenScenePoint(TEXT("room:other"));
	PC->OpenScenePoint(TEXT("room:test"));
	PC->ReceiveRoom(Read(Text.Replace(TEXT("room:test"), TEXT("room:other"))), Glb);
	TestTrue(TEXT("Only the last choice counts"), !PC->IsInRoom() && Says(TEXT("正在打开")));
	PC->OpenScenePoint(TEXT("adventure:worlds")); // the player looks at the painting while the page still loads
	PC->ReceiveRoom(Read(Text), Glb);
	if (!TestTrue(TEXT("The room opens"), PC->IsInRoom())) return false;
	TestTrue(TEXT("No prompt with the back to the door"), PC->GetInteractionPrompt().IsEmpty());
	const FVector Floor = Suite->GetRoom()->GetActorLocation();
	const auto Local = [&] { return Visitor->GetActorLocation() - Floor; };
	TestTrue(TEXT("The visitor stands at the spawn"), Local().Equals(FVector(500, -500, 92), 5.));
	TestTrue(TEXT("Yaw 90 looks to -X"), FMath::IsNearlyEqual(FMath::Abs(FRotator::NormalizeAxis(PC->GetControlRotation().Yaw)), 180., .1));
	TestFalse(TEXT("The sun stays outside"), SunShines());
	TestTrue(TEXT("The resident came along"), !Suite->GetResident()->IsHidden() && FVector::Dist2D(Suite->GetResident()->GetActorLocation(), Visitor->GetActorLocation()) < 260);
	Visitor->SetActorLocation(Visitor->GetActorLocation() + FVector(60, 0, 0));
	PC->SetControlRotation(FRotator::ZeroRotator);
	TestTrue(TEXT("The door back is behind the spawn"), Says(TEXT("回公寓")));
	Visitor->SetActorLocation(Visitor->GetActorLocation() - FVector(900, 0, 0), true);
	TestTrue(TEXT("The edge of the room holds"), FMath::IsNearlyEqual(Local().X, Visitor->GetCapsuleComponent()->GetScaledCapsuleRadius(), 2.));
	PC->ResetPlayerPosition();
	TestTrue(TEXT("Back to the start stays in the room"), PC->IsInRoom() && Local().Equals(FVector(500, -500, 92), 5.));

	const TWeakObjectPtr<UStaticMesh> Mesh = Suite->GetRoom()->FindComponentByClass<UStaticMeshComponent>()->GetStaticMesh();
	PC->LeaveRoom();
	TestTrue(TEXT("Home again, at the door"), !PC->IsInRoom() && SunShines() && Visitor->GetActorLocation().Equals(SceneBridge::FindStand(TEXT("solace:rooms"))->Location, 5.));
	TestTrue(TEXT("The door offers the room again"), Says(TEXT("粉色房间")));
	PC->OfferScenePoints({});
	TestTrue(TEXT("The resident is home too"), !Suite->GetResident()->IsHidden() && FMath::Abs(Suite->GetResident()->GetActorLocation().Z) < 120);
	PC->ResetPlayerPosition();
	AddCommand(new FDelayedFunctionLatentCommand([this, Mesh] { TestFalse(TEXT("The room's memory is free"), Mesh.IsValid(true)); }, .5f));
	return true;
}
#endif

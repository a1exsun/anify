// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "AnifyApartmentPlayerController.h"
#include "AnifySuite.h"
#include "Components/CapsuleComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WidgetComponent.h"
#include "Engine/DirectionalLight.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/StaticMesh.h"
#include "EngineUtils.h"
#include "Misc/AutomationTest.h"
#include "RoomGlb.h"
#include "SceneEntrance.h"
#include "SceneRoom.h"
#include "SceneStage.h"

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
	const auto Says = [PC](const TCHAR* Part) { return PC->GetInteractionPrompt().Text.ToString().Contains(Part); };
	TestTrue(TEXT("Someone who was in a room returns to the door"), PC->EnterAt(TEXT("room:test")));
	TestTrue(TEXT("No room, no prompt"), PC->GetInteractionPrompt().IsEmpty());
	PC->OfferScenePoints({{TEXT("room:test"), FText::FromString(TEXT("粉色房间"))}});
	TestTrue(TEXT("The door names the room"), Says(TEXT("粉色房间")));
	PC->ReceiveRoom(Read(Text), Glb);
	TestFalse(TEXT("Nobody asked for this room"), PC->IsInRoom());

	// The table for creating a scene has its own point, which the door does not count.
	const TArray<FScenePoint> Both = {{TEXT("room:test"), FText::FromString(TEXT("粉色房间"))}, {TEXT("room:new"), FText::FromString(TEXT("做一间自己的房间"))}};
	PC->EnterAt(TEXT("solace:bench"));
	TestTrue(TEXT("Without its point the table offers nothing"), PC->GetInteractionPrompt().IsEmpty());
	PC->OfferScenePoints(Both);
	TActorIterator<ASceneBench> Bench(World);
	const auto Signed = [&] { Bench->Tick(0); return Bench->FindComponentByClass<UWidgetComponent>()->IsVisible(); };
	TestFalse(TEXT("The prompt takes the place of the sign"), Signed());
	Visitor->SetActorLocation(FVector(150, 400, 92));
	TestTrue(TEXT("The table does not hide its own sign"), Signed());
	PC->EnterAt(TEXT("solace:bench"));
	TestEqual(TEXT("The table says what the page calls it"), PC->GetInteractionPrompt().Text.ToString(), Both[1].Title.ToString());
	FScenePageInput Use;
	Use.Pressed = EScenePress::Interact;
	PC->ApplyPageInput(Use, .016f);
	TestEqual(TEXT("The page opens it"), SceneBridge::LastActivated, FString(TEXT("room:new")));
	PC->EnterAt(TEXT("room:test"));
	TestTrue(TEXT("The door lists one room and waits for none"), Says(TEXT("进入房间")) && Says(TEXT("粉色房间")));
	PC->OfferScenePoints({Both[0]});
	SceneBridge::LastActivated.Empty();
	PC->UseDoor(TEXT("room:other"));
	TestTrue(TEXT("The page opens only a room of the list"), SceneBridge::LastActivated.IsEmpty() && !Says(TEXT("正在打开")));
	PC->UseDoor(TEXT("room:test"));
	TestEqual(TEXT("The page is asked"), SceneBridge::LastActivated, FString(TEXT("room:test")));
	TestTrue(TEXT("It is on its way"), Says(TEXT("正在打开")));
	PC->ReceiveRoom(Read(Text), {});
	TestTrue(TEXT("A failed download is said at the door"), !PC->IsInRoom() && Says(TEXT("没能打开")));
	PC->OpenScenePoint(TEXT("room:test"));
	PC->OpenScenePoint(TEXT("room:other"));
	PC->UseDoor(TEXT("room:test"));
	TestEqual(TEXT("The page does not replace the choice of the player"), SceneBridge::LastActivated, FString(TEXT("room:other")));
	PC->OpenScenePoint(TEXT("room:test"));
	PC->ReceiveRoom(Read(Text.Replace(TEXT("room:test"), TEXT("room:other"))), Glb);
	TestTrue(TEXT("Only the last choice counts"), !PC->IsInRoom() && Says(TEXT("正在打开")));
	PC->OpenScenePoint(TEXT("adventure:worlds")); // the player looks at the painting while the page still loads
	PC->ReceiveRoom(Read(Text), Glb);
	if (!TestTrue(TEXT("The room opens"), PC->IsInRoom())) return false;
	TestTrue(TEXT("No prompt with the back to the door"), PC->GetInteractionPrompt().IsEmpty());
	SceneBridge::LastActivated.Empty();
	PC->UseDoor(TEXT("room:test"));
	TestTrue(TEXT("Nothing opens from inside a room"), SceneBridge::LastActivated.IsEmpty());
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

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FStageTest, "Anify.Apartment.Stage",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

bool FStageTest::RunTest(const FString& Parameters)
{
	auto* World = GEngine->GameViewport->GetWorld();
	auto* PC = Cast<AAnifyApartmentPlayerController>(World->GetFirstPlayerController());
	if (!TestNotNull(TEXT("Player"), PC)) return false;
	// The surroundings, and one piece that lies 5 m away in the file.
	const FString Table = Good.Replace(TEXT("\"nodes\":[0]"), TEXT("\"nodes\":[0,1]")).Replace(TEXT("\"name\":\"floor\""), TEXT("\"name\":\"place\""))
		.Replace(TEXT("[0,2,0]}"), TEXT("[0,-1,0]},{\"name\":\"tile\",\"mesh\":0,\"translation\":[5,0,0],\"rotation\":[0.0015,0,0,1],\"scale\":[0.05,0.05,0.05]}"));
	const TArray<uint8> Glb = Build(Table, 2);
	FRoomGlb Source;
	TestEqual(TEXT("The file is a table"), Source.Load(Glb, true), FString());
	TestTrue(TEXT("The piece is on its own, around its origin"), Source.Pieces.Num() == 1 && Source.Pieces[0].Name == TEXT("tile") &&
		Source.Mesh.Triangles().Num() == 1 && Source.Pieces[0].Mesh.GetBounds().Origin.Equals(FVector(2.5, -2.5, 0), .01));
	TestFalse(TEXT("Two pieces of one name"), FRoomGlb().Load(Build(Table.Replace(TEXT("[0,1]"), TEXT("[0,1,2]"))
		.Replace(TEXT("],\n\t\t\"meshes\""), TEXT(",{\"name\":\"tile\",\"mesh\":0}],\"meshes\"")), 2), true).IsEmpty());

	TestFalse(TEXT("A piece without thickness"), FRoomGlb().Load(Build(Table.Replace(TEXT("0.0015"), TEXT("0")), 2), true).IsEmpty());

	const TArray<FString> Pieces = {TEXT("tile")};
	const FString Show = TEXT(R"({"ms":100,"objects":[{"id":"a","piece":"tile","at":[0.1,0,0.2],"turn":[0,90,0],"scale":2,"touch":true},
		{"id":"b","piece":"tile","hand":0,"touch":true},{"id":"c","piece":"tile","hand":13}],"seats":[{"note":"n","say":"s"}]})");
	const auto Refused = [&](const TCHAR* What, const TCHAR* From, const TCHAR* To)
	{
		const FString Changed = Show.Replace(From, To);
		TestTrue(What, Changed != Show && !FStageShow().Parse(Changed, Pieces).IsEmpty());
	};
	TestEqual(TEXT("The show is good"), FStageShow().Parse(Show, Pieces), FString());
	Refused(TEXT("Unknown piece"), TEXT("\"tile\",\"hand\":0"), TEXT("\"coin\",\"hand\":0"));
	Refused(TEXT("Same id"), TEXT("\"b\""), TEXT("\"a\""));
	Refused(TEXT("Same place in the hand"), TEXT("13"), TEXT("0"));
	Refused(TEXT("No such place in the hand"), TEXT("13"), TEXT("14"));
	Refused(TEXT("Too large"), TEXT("\"scale\":2"), TEXT("\"scale\":5"));
	Refused(TEXT("Far away"), TEXT("[0.1,"), TEXT("[11,"));
	Refused(TEXT("Not a number"), TEXT("[0.1,"), TEXT("[null,"));

	const AActor* Before = PC->GetViewTarget();
	TestFalse(TEXT("A damaged file is refused"), PC->OpenStage({}, MakeArrayView(Glb.GetData(), Glb.Num() - 1)).IsEmpty());
	TestTrue(TEXT("A refusal changes nothing"), !PC->GetStage() && !PC->IsInputBlocked() && PC->GetViewTarget() == Before);
	if (!TestEqual(TEXT("The table opens"), PC->OpenStage({TEXT("阿澄")}, Glb), FString())) return false;
	ASceneStage* Stage = PC->GetStage();
	Stage->Frame({390, 844}, 1, 34);
	PC->ShowStage(Show);
	const TArray<FStageObject>& Objects = Stage->GetObjects();
	TestTrue(TEXT("The view and the input belong to the table"), PC->GetViewTarget() == Stage && PC->IsInputBlocked());
	TestTrue(TEXT("A single opponent sits opposite"), FMath::IsNearlyEqual(Stage->GetNeck(0).X, .5, .02));
	TestTrue(TEXT("The seat speaks"), Stage->GetSeats()[0].Name == TEXT("阿澄") && Stage->GetSeats()[0].Say == TEXT("s"));
	// x stays, z becomes Y, y becomes Z. A quarter turn about y takes the piece's right side away from the player.
	TestTrue(TEXT("The piece lies where the game says"), Objects[0].Now.GetLocation().Equals(FVector(10, 20, 0), .01) &&
		Objects[0].Now.TransformVector(FVector::XAxisVector).Equals(FVector(0, -2, 0), .01));

	FBox2D First, Last;
	Stage->Focus(TEXT("b"));
	TestTrue(TEXT("The first place is on the upper row at the left"), Stage->GetFocusBox(First) && First.Min.X >= 0 && First.Min.Y > .7 && First.GetSize().X * 390 > 40);
	Stage->Focus(TEXT("c"));
	TestTrue(TEXT("The last place is on the lower row at the right"), Stage->GetFocusBox(Last) && Last.Min.X > .8 && Last.Min.Y > First.Min.Y && Last.Max.Y * 844 <= 844 - 33);
	TestEqual(TEXT("A tap finds the piece in the hand"), Stage->Pick(First.GetCenter()), FString(TEXT("b")));
	TestEqual(TEXT("A piece that cannot be chosen is not"), Stage->Pick(Last.GetCenter()), FString());
	Stage->Turn({30, 10});
	Stage->Tick(.05f);
	TestTrue(TEXT("The hand stays on the screen while the view turns"), Stage->GetFocusBox(Last) && Last.Min.X > .8 && Stage->IsTurned());
	Stage->Focus(FString());
	Stage->FocusNext(1);
	Stage->FocusNext(1);
	TestEqual(TEXT("The keys move between the pieces that can be chosen"), Stage->GetFocus(), FString(TEXT("b")));
	Stage->FocusNext(1);
	PC->PickPiece(Stage->GetFocus());
	TestEqual(TEXT("The page hears the choice"), SceneBridge::LastPicked, FString(TEXT("a")));

	const FVector Held = Objects[1].Now.GetLocation();
	PC->ShowStage(Show.Replace(TEXT("\"hand\":0"), TEXT("\"at\":[0,0,0]")));
	TestTrue(TEXT("A played piece starts in the hand"), Objects[1].Now.GetLocation().Equals(Held, .5));
	PC->ShowStage(TEXT("{}"));
	Stage->Tick(.05f);
	TestFalse(TEXT("It is on its way"), Objects[1].Now.GetLocation().Equals(Held, .5) || Objects[1].Now.GetLocation().IsNearlyZero(.5));
	Stage->Tick(.06f);
	TestTrue(TEXT("It arrives"), Objects[1].Now.GetLocation().IsNearlyZero(.01) && Objects[1].Now.GetScale3D().Equals(FVector::OneVector, .001));

	// The keys of the page's buttons.
	const auto Press = [PC](const FKey& Key, EInputEvent Event = IE_Pressed)
	{
		SceneBridge::LastButton.Empty();
		SceneBridge::LastPicked.Empty();
		PC->InputKey(FInputKeyEventArgs::CreateSimulated(Key, Event, 1.f));
		return SceneBridge::LastButton;
	};
	PC->ShowStage(Show);
	Stage->Focus(TEXT("a"));
	Press(EKeys::Enter, IE_Repeat);
	TestTrue(TEXT("A held key does not choose"), SceneBridge::LastPicked.IsEmpty());
	Press(EKeys::Right, IE_Repeat);
	TestEqual(TEXT("But it moves on"), Stage->GetFocus(), FString(TEXT("b")));
	TestTrue(TEXT("Down goes to the buttons"), Press(EKeys::Gamepad_DPad_Down) == TEXT("next") && !Stage->GetFocusBox(First));
	TestTrue(TEXT("Where sideways and choose belong to them"), Press(EKeys::Left) == TEXT("previous") && Press(EKeys::Right) == TEXT("next") &&
		Press(EKeys::Enter) == TEXT("press") && SceneBridge::LastPicked.IsEmpty());
	TestTrue(TEXT("Up goes back to the piece"), Press(EKeys::Up) == TEXT("away") && Stage->GetFocusBox(First) && Press(EKeys::Right).IsEmpty());
	Press(EKeys::Down);
	SceneBridge::LastButton.Empty();
	PC->ShowStage(Show);
	TestEqual(TEXT("So does a show with a piece to choose"), SceneBridge::LastButton, FString(TEXT("away")));
	PC->ShowStage(TEXT(R"({"ms":0,"objects":[]})"));
	TestTrue(TEXT("Without one there are only buttons"), Press(EKeys::Right) == TEXT("next") && Press(EKeys::Gamepad_FaceButton_Bottom) == TEXT("press") && Press(EKeys::Up).IsEmpty());
	PC->SetScenePaused(true);
	TestTrue(TEXT("Under a panel the page hears the gamepad and has the keyboard itself"),
		Press(EKeys::Gamepad_DPad_Right) == TEXT("next") && Press(EKeys::Gamepad_FaceButton_Bottom) == TEXT("press") && Press(EKeys::Enter).IsEmpty());
	PC->SetScenePaused(false);

	const auto SunShines = [World] { TActorIterator<ADirectionalLight> Sun(World); return Sun && !Sun->IsHidden(); };
	FSceneRoomPlan Plan;
	Plan.Parse(TEXT(R"({"pointId":"room:test","spawn":{"position":[5,0,-5],"yaw":90},"noCollision":[]})"));
	const TArray<uint8> Room = Build(Good.Replace(TEXT("\"nodes\":[0]"), TEXT("\"nodes\":[0,1]"))
		.Replace(TEXT("\"translation\":[0,2,0]}"), TEXT("\"scale\":[10,1,10]},{\"name\":\"ceiling\",\"mesh\":0,\"translation\":[0,3,0]}")), 2);
	PC->EnterAt(TEXT("solace:rooms"));
	PC->OfferScenePoints({{TEXT("room:test"), FText::FromString(TEXT("粉色房间"))}});
	PC->OpenScenePoint(TEXT("room:test"));
	PC->ReceiveRoom(Plan, Room);
	TestFalse(TEXT("A room that comes late does not pull the player from the table"), PC->IsInRoom());
	SceneBridge::LastActivated.Empty();
	PC->UseDoor(TEXT("room:test"));
	TestTrue(TEXT("Nor does one that the page opens"), SceneBridge::LastActivated.IsEmpty());
	PC->CloseStage();
	TestTrue(TEXT("Back in the apartment"), !PC->GetStage() && !PC->IsInputBlocked() && PC->GetViewTarget() == PC->GetPawn() && SunShines());
	TestFalse(TEXT("Nor afterwards"), PC->GetInteractionPrompt().Text.ToString().Contains(TEXT("正在打开")));

	// A piece of 1001 triangles.
	const FString Triangle = TEXT("{\"attributes\":{\"POSITION\":0,\"NORMAL\":1},\"indices\":2}");
	FString Triangles = Triangle;
	for (int32 i = 0; i < 1000; ++i) Triangles += TEXT(",") + Triangle;
	const TArray<uint8> Heavy = Build(Table.Replace(*Triangle, *Triangles), 2);
	const auto Many = [](int32 Count)
	{
		FString Objects;
		for (int32 i = 0; i < Count; ++i) Objects += FString::Printf(TEXT("%s{\"id\":\"%d\",\"piece\":\"tile\",\"at\":[0,0,0]}"), i ? TEXT(",") : TEXT(""), i);
		return TEXT("{\"ms\":0,\"objects\":[") + Objects + TEXT("]}");
	};
	TestTrue(TEXT("In a room"), PC->EnterRoom(Plan, Room));
	const FVector There = PC->GetPawn()->GetActorLocation();
	TestTrue(TEXT("The table opens there too, away from the room"), PC->OpenStage({}, Heavy).IsEmpty() && PC->GetStage() && FVector::Dist(PC->GetStage()->GetActorLocation(), There) > 50000);
	PC->ShowStage(Many(299));
	PC->ShowStage(Many(300));
	TestEqual(TEXT("More than 300000 triangles are refused"), PC->GetStage()->GetObjects().Num(), 299);
	PC->CloseStage();
	TestTrue(TEXT("And the player is back in the room, without the sun"), PC->IsInRoom() && !SunShines() && PC->GetViewTarget() == PC->GetPawn() && PC->GetPawn()->GetActorLocation().Equals(There, 1.));
	PC->LeaveRoom();
	PC->OfferScenePoints({});
	PC->ResetPlayerPosition();
	return true;
}
#endif

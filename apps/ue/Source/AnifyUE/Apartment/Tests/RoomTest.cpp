// Copyright Anify. All Rights Reserved.
#if WITH_DEV_AUTOMATION_TESTS
#include "Misc/AutomationTest.h"
#include "RoomGlb.h"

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
	return true;
}
#endif

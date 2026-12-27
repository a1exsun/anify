// Copyright Anify. All Rights Reserved.
#include "RoomGlb.h"
#include "Dom/JsonObject.h"
#include "IImageWrapper.h"
#include "IImageWrapperModule.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "StaticMeshAttributes.h"

namespace
{
	// The limits a phone holds. checkRoom in packages/module-contract checks the same ones before a room is published.
	constexpr int32 MaxBytes = 3 * 1024 * 1024;
	constexpr int32 MaxTriangles = 100000;
	constexpr int32 MaxVertices = 3 * MaxTriangles;
	constexpr int32 MaxImageSide = 2048;
	constexpr int64 MaxTexels = int64(MaxImageSide) * MaxImageSide;
	constexpr int32 MaxMaterials = 25;
	constexpr int32 MaxNodes = 4096;
	constexpr int32 MaxLights = 4;
	constexpr int32 MaxDepth = 64; // the reader frees each level inside the one before, so a deep file ends the stack
	constexpr int32 MaxPieces = 128;
	constexpr double MinSide = .01; // cm
	constexpr double MaxReach = 20000; // cm from the room's origin
	constexpr double MaxNumber = 1e9; // keeps every value finite as a float

	using FObject = TSharedPtr<FJsonObject>;
	using FArray = TArray<TSharedPtr<FJsonValue>>;

	const FArray& List(const FObject& Object, const TCHAR* Key)
	{
		static const FArray Empty;
		const FArray* Found = nullptr;
		return Object && Object->TryGetArrayField(Key, Found) ? *Found : Empty;
	}

	FObject Child(const FObject& Object, const TCHAR* Key)
	{
		const FObject* Found = nullptr;
		return Object && Object->TryGetObjectField(Key, Found) ? *Found : nullptr;
	}

	FObject At(const FArray& Items, int32 Index)
	{
		const FObject* Found = nullptr;
		return Items.IsValidIndex(Index) && Items[Index] && Items[Index]->TryGetObject(Found) ? *Found : nullptr;
	}

	/** Missing gives Default; anything that is not a whole number in int32 range gives -1, which every caller refuses. */
	int32 Int(const FObject& Object, const TCHAR* Key, int32 Default)
	{
		double Value;
		if (!Object || !Object->HasField(Key)) return Default;
		return Object->TryGetNumberField(Key, Value) && Value >= 0 && Value <= MAX_int32 && Value == FMath::FloorToDouble(Value)
			? int32(Value) : -1;
	}

	float Number(const FObject& Object, const TCHAR* Key, float Default)
	{
		double Value;
		return Object && Object->TryGetNumberField(Key, Value) && FMath::Abs(Value) <= MaxNumber ? float(Value) : Default;
	}

	bool Numbers(const FObject& Object, const TCHAR* Key, TArrayView<double> Out)
	{
		const FArray& Items = List(Object, Key);
		if (Items.Num() != Out.Num()) return false;
		for (int32 i = 0; i < Out.Num(); ++i)
		{
			if (!Items[i] || !Items[i]->TryGetNumber(Out[i]) || !(FMath::Abs(Out[i]) <= MaxNumber)) return false;
		}
		return true;
	}

	bool IsTooDeep(TConstArrayView<uint8> Json)
	{
		int32 Depth = 0;
		bool bQuoted = false;
		for (int32 i = 0; i < Json.Num(); ++i)
		{
			const uint8 C = Json[i];
			if (C == '"') bQuoted = !bQuoted;
			else if (bQuoted) i += C == '\\';
			else if (C == '[' || C == '{') ++Depth;
			else if (C == ']' || C == '}') --Depth;
			if (Depth > MaxDepth) return true;
		}
		return false;
	}

	struct FReader
	{
		FObject Root;
		TConstArrayView<uint8> Bin;

		struct FView { const uint8* Data = nullptr; int32 Count = 0; int32 Stride = 0; int32 Component = 0; };

		TConstArrayView<uint8> BufferView(int32 Index, int32* Stride = nullptr) const
		{
			const FObject View = At(List(Root, TEXT("bufferViews")), Index);
			const int64 Offset = Int(View, TEXT("byteOffset"), 0), Length = Int(View, TEXT("byteLength"), -1);
			if (!View || Int(View, TEXT("buffer"), -1) != 0 || Offset < 0 || Length <= 0 || Offset + Length > Bin.Num()) return {};
			if (Stride) *Stride = Int(View, TEXT("byteStride"), 0);
			return Bin.Slice(int32(Offset), int32(Length));
		}

		bool Accessor(int32 Index, const TCHAR* Type, int32 Width, FView& Out) const
		{
			const FObject Object = At(List(Root, TEXT("accessors")), Index);
			if (!Object || Object->HasField(TEXT("sparse")) || Object->GetStringField(TEXT("type")) != Type) return false;
			Out.Component = Int(Object, TEXT("componentType"), -1);
			Out.Count = Int(Object, TEXT("count"), -1);
			const int32 Size = Out.Component == 5121 ? 1 : Out.Component == 5123 ? 2 : Out.Component == 5125 || Out.Component == 5126 ? 4 : 0;
			const int64 Offset = Int(Object, TEXT("byteOffset"), 0);
			int32 Stride = 0;
			const TConstArrayView<uint8> Bytes = BufferView(Int(Object, TEXT("bufferView"), -1), &Stride);
			Out.Stride = Stride ? Stride : Size * Width;
			if (!Size || Out.Count <= 0 || Offset < 0 || Out.Stride < Size * Width || Bytes.IsEmpty() ||
				Offset + int64(Out.Count - 1) * Out.Stride + Size * Width > Bytes.Num()) return false;
			Out.Data = Bytes.GetData() + Offset;
			return true;
		}
	};

	template <typename T> T Read(const FReader::FView& View, int32 Index)
	{
		T Value;
		FMemory::Memcpy(&Value, View.Data + int64(Index) * View.Stride, sizeof(T));
		return Value;
	}

	FVector ToUnreal(const FVector& V) { return FVector(V.X, V.Z, V.Y); }

	FString DecodeImage(TConstArrayView<uint8> Bytes, int64& Texels, FImage& Out)
	{
		IImageWrapperModule& Module = FModuleManager::LoadModuleChecked<IImageWrapperModule>("ImageWrapper");
		const EImageFormat Format = Module.DetectImageFormat(Bytes.GetData(), Bytes.Num());
		if (Format != EImageFormat::PNG && Format != EImageFormat::JPEG) return TEXT("image is not PNG or JPEG");
		const TSharedPtr<IImageWrapper> Wrapper = Module.CreateImageWrapper(Format);
		// The header gives the size, so an oversized image is refused before its pixels are decoded.
		if (!Wrapper || !Wrapper->SetCompressed(Bytes.GetData(), Bytes.Num())) return TEXT("image is damaged");
		if (Wrapper->GetWidth() < 1 || Wrapper->GetHeight() < 1 || Wrapper->GetWidth() > MaxImageSide || Wrapper->GetHeight() > MaxImageSide)
			return FString::Printf(TEXT("image is larger than %d"), MaxImageSide);
		Texels += Wrapper->GetWidth() * Wrapper->GetHeight();
		if (Texels > MaxTexels) return TEXT("the images hold too many pixels");
		if (!Wrapper->GetRaw(ERGBFormat::BGRA, 8, Out.RawData)) return TEXT("image is damaged");
		Out.SizeX = int32(Wrapper->GetWidth());
		Out.SizeY = int32(Wrapper->GetHeight());
		if (Out.RawData.Num() != int64(Out.SizeX) * Out.SizeY * 4) return TEXT("image is damaged");
		return {};
	}
}

FString FRoomGlb::Load(TConstArrayView<uint8> File, bool bTable)
{
	auto Word = [&](int64 At) { uint32 V = 0; if (At + 4 <= File.Num()) FMemory::Memcpy(&V, File.GetData() + At, 4); return V; };
	const uint32 JsonSize = Word(12);
	const int64 BinStart = 28 + int64(JsonSize);
	if (File.Num() > MaxBytes) return FString::Printf(TEXT("larger than %d bytes"), MaxBytes);
	if (File.Num() < 28 || Word(0) != 0x46546C67 || Word(4) != 2 || Word(16) != 0x4E4F534A || BinStart > File.Num() ||
		Word(24 + JsonSize) != 0x004E4942 || BinStart + Word(20 + JsonSize) > File.Num())
		return TEXT("not a glTF 2.0 binary file with one buffer");

	FReader Reader;
	Reader.Bin = File.Slice(int32(BinStart), int32(Word(20 + JsonSize)));
	if (IsTooDeep(File.Slice(20, int32(JsonSize)))) return FString::Printf(TEXT("glTF JSON nests more than %d levels"), MaxDepth);
	const FUTF8ToTCHAR Text(reinterpret_cast<const ANSICHAR*>(File.GetData() + 20), int32(JsonSize));
	if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(FString(Text.Length(), Text.Get())), Reader.Root) || !Reader.Root)
		return TEXT("glTF JSON is damaged");
	const FObject& Root = Reader.Root;
	for (const TCHAR* Key : {TEXT("extensionsUsed"), TEXT("extensionsRequired")})
	{
		for (const TSharedPtr<FJsonValue>& Name : List(Root, Key))
		{
			FString Extension;
			if (!Name || !Name->TryGetString(Extension) || Extension != TEXT("KHR_lights_punctual")) return TEXT("the file uses a glTF extension: ") + Extension;
		}
	}

	const FArray& MaterialList = List(Root, TEXT("materials"));
	const FArray& TextureList = List(Root, TEXT("textures"));
	const FArray& ImageList = List(Root, TEXT("images"));
	if (MaterialList.Num() > MaxMaterials) return FString::Printf(TEXT("more than %d materials"), MaxMaterials);
	for (int32 i = 0; i < MaterialList.Num(); ++i)
	{
		const FObject Source = At(MaterialList, i);
		const FObject Pbr = Child(Source, TEXT("pbrMetallicRoughness"));
		FRoomMaterial& Material = Materials.AddDefaulted_GetRef();
		Material.Slot = FName(TEXT("Room"), i + 1);
		double C[4], E[3];
		if (Numbers(Pbr, TEXT("baseColorFactor"), C)) Material.Color = FLinearColor(C[0], C[1], C[2]);
		Material.Roughness = Number(Pbr, TEXT("roughnessFactor"), 1);
		Material.Metallic = Number(Pbr, TEXT("metallicFactor"), 1);
		if (Numbers(Source, TEXT("emissiveFactor"), E)) Material.Emissive = FLinearColor(E[0], E[1], E[2]);
		const TPair<FObject, int32*> Uses[] = {
			{Child(Pbr, TEXT("baseColorTexture")), &Material.Image}, {Child(Source, TEXT("emissiveTexture")), &Material.GlowImage}};
		for (const TPair<FObject, int32*>& Use : Uses)
		{
			if (!Use.Key) continue;
			*Use.Value = Int(At(TextureList, Int(Use.Key, TEXT("index"), -1)), TEXT("source"), -1);
			if (!ImageList.IsValidIndex(*Use.Value)) return TEXT("a material names a missing image");
		}
	}
	Materials.AddDefaulted_GetRef().Slot = FName(TEXT("Room"), MaterialList.Num() + 1); // glTF's default material

	FStaticMeshAttributes(Mesh).Register();
	// Materials in the order of the mesh's sections: the editor build drew section N with material N whatever the slot names said.
	TArray<FRoomMaterial> RoomUsed;
	TBitArray<> ImageUsed(false, ImageList.Num());

	const FArray& Nodes = List(Root, TEXT("nodes"));
	const FObject LightRoot = Child(Child(Root, TEXT("extensions")), TEXT("KHR_lights_punctual"));
	const FArray& LightList = List(LightRoot, TEXT("lights"));
	const FArray& Meshes = List(Root, TEXT("meshes"));
	if (Nodes.Num() > MaxNodes) return TEXT("too many nodes");
	int32 Triangles = 0, Vertices = 0;

	auto AddNode = [&](const FObject& Node, const FMatrix& ToWorld, FRoomPiece* Piece) -> FString
	{
		FMeshDescription& Target = Piece ? Piece->Mesh : Mesh;
		TArray<FRoomMaterial>& Used = Piece ? Piece->Materials : RoomUsed;
		FStaticMeshAttributes Attributes(Target);
		auto Positions = Attributes.GetVertexPositions();
		auto Normals = Attributes.GetVertexInstanceNormals();
		auto Tangents = Attributes.GetVertexInstanceTangents();
		auto Signs = Attributes.GetVertexInstanceBinormalSigns();
		auto UVs = Attributes.GetVertexInstanceUVs();
		const FObject Source = At(Meshes, Int(Node, TEXT("mesh"), -1));
		if (!Source) return TEXT("a node names a missing mesh");
		// Swapping Y and Z mirrors the mesh, which already turns glTF's winding into Unreal's. A mirrored node turns it back.
		const bool bFlip = ToWorld.Determinant() < 0;
		const FMatrix ForNormals = ToWorld.InverseFast().GetTransposed();
		FBox Bounds(ForceInit);
		const FArray& Primitives = List(Source, TEXT("primitives"));
		for (int32 p = 0; p < Primitives.Num(); ++p)
		{
			const FObject Primitive = At(Primitives, p);
			const FObject Names = Child(Primitive, TEXT("attributes"));
			FReader::FView Position, Normal, UV, Index;
			if (Int(Primitive, TEXT("mode"), 4) != 4 ||
				!Reader.Accessor(Int(Names, TEXT("POSITION"), -1), TEXT("VEC3"), 3, Position) || Position.Component != 5126 ||
				!Reader.Accessor(Int(Names, TEXT("NORMAL"), -1), TEXT("VEC3"), 3, Normal) || Normal.Component != 5126 ||
				!Reader.Accessor(Int(Primitive, TEXT("indices"), -1), TEXT("SCALAR"), 1, Index) || Index.Component == 5126 ||
				Normal.Count != Position.Count || Index.Count % 3)
				return TEXT("a mesh is not indexed triangles with float positions and normals");
			const bool bUV = Names->HasField(TEXT("TEXCOORD_0"));
			if (bUV && (!Reader.Accessor(Int(Names, TEXT("TEXCOORD_0"), -1), TEXT("VEC2"), 2, UV) || UV.Component != 5126 ||
				UV.Count != Position.Count)) return TEXT("texture coordinates are not floats");
			Triangles += Index.Count / 3;
			Vertices += Position.Count;
			if (Triangles > MaxTriangles || Vertices > MaxVertices) return FString::Printf(TEXT("more than %d triangles"), MaxTriangles);

			const int32 MaterialIndex = Int(Primitive, TEXT("material"), MaterialList.Num());
			if (!Materials.IsValidIndex(MaterialIndex)) return TEXT("a mesh names a missing material");
			int32 Section = Used.IndexOfByPredicate([&](const FRoomMaterial& Material) { return Material.Slot == Materials[MaterialIndex].Slot; });
			if (Section == INDEX_NONE)
			{
				Section = Used.Add(Materials[MaterialIndex]);
				Attributes.GetPolygonGroupMaterialSlotNames()[Target.CreatePolygonGroup()] = Used[Section].Slot;
				for (const int32 Image : {Used[Section].Image, Used[Section].GlowImage}) if (Image != INDEX_NONE) ImageUsed[Image] = true;
			}
			const FPolygonGroupID Group(Section);

			Target.ReserveNewVertices(Position.Count);
			Target.ReserveNewVertexInstances(Position.Count);
			Target.ReserveNewTriangles(Index.Count / 3);
			TArray<FVertexInstanceID> Corners;
			Corners.Reserve(Position.Count);
			for (int32 i = 0; i < Position.Count; ++i)
			{
				const FVector Local(Read<FVector3f>(Position, i));
				if (Local.ContainsNaN() || Local.GetAbsMax() > 1e4) return TEXT("a position is out of range");
				Bounds += Local;
				const FVertexID Vertex = Target.CreateVertex();
				Positions[Vertex] = FVector3f(ToUnreal(ToWorld.TransformPosition(Local)) * 100);
				const FVertexInstanceID Corner = Target.CreateVertexInstance(Vertex);
				FVector N = ToUnreal(ForNormals.TransformVector(FVector(Read<FVector3f>(Normal, i))));
				if (N.ContainsNaN() || !N.Normalize()) N = FVector::UpVector;
				FVector T, B;
				N.FindBestAxisVectors(T, B);
				Normals[Corner] = FVector3f(N);
				Tangents[Corner] = FVector3f(T);
				Signs[Corner] = 1;
				if (bUV) UVs.Set(Corner, 0, Read<FVector2f>(UV, i));
				Corners.Add(Corner);
			}
			for (int32 i = 0; i < Index.Count; i += 3)
			{
				uint32 V[3];
				for (int32 k = 0; k < 3; ++k)
				{
					V[k] = Index.Component == 5121 ? Read<uint8>(Index, i + k) : Index.Component == 5123 ? Read<uint16>(Index, i + k) : Read<uint32>(Index, i + k);
					if (V[k] >= uint32(Position.Count)) return TEXT("an index is out of range");
				}
				if (V[0] == V[1] || V[1] == V[2] || V[2] == V[0]) continue;
				if (bFlip) Swap(V[1], V[2]);
				const FVertexInstanceID Triangle[] = {Corners[V[0]], Corners[V[1]], Corners[V[2]]};
				Target.CreateTriangle(Group, Triangle);
			}
		}
		if (!Bounds.IsValid) return TEXT("a mesh is empty");
		if (Piece) return {};

		const FVector Half = Bounds.GetExtent();
		const FVector X = ToUnreal(ToWorld.TransformVector(FVector(Half.X, 0, 0))) * 100;
		const FVector Y = ToUnreal(ToWorld.TransformVector(FVector(0, 0, Half.Z))) * 100;
		const FVector Z = ToUnreal(ToWorld.TransformVector(FVector(0, Half.Y, 0))) * 100;
		FKBoxElem Box(FMath::Max(1., X.Size() * 2), FMath::Max(1., Y.Size() * 2), FMath::Max(1., Z.Size() * 2));
		Box.Center = ToUnreal(ToWorld.TransformPosition(Bounds.GetCenter())) * 100;
		// A flat box has no direction along its thin side.
		const FMatrix Axes = X.IsNearlyZero() ? FRotationMatrix::MakeFromYZ(Y, Z) : Y.IsNearlyZero() ? FRotationMatrix::MakeFromXZ(X, Z) : FRotationMatrix::MakeFromXY(X, Y);
		Box.Rotation = Axes.Rotator();
		FString Name;
		Node->TryGetStringField(TEXT("name"), Name);
		Boxes.Emplace(MoveTemp(Name), Box);
		return {};
	};

	struct FItem { int32 Node; FMatrix Parent; int32 Piece; bool bRoot; };
	TArray<FItem> Stack;
	const FObject Scene = At(List(Root, TEXT("scenes")), Int(Root, TEXT("scene"), 0));
	auto Push = [&](const FArray& Items, const FMatrix& Parent, int32 Piece, bool bRoot)
	{
		for (const TSharedPtr<FJsonValue>& Item : Items)
		{
			double Index = -1;
			if (Item) Item->TryGetNumber(Index);
			Stack.Add({Index >= 0 && Index < Nodes.Num() ? int32(Index) : -1, Parent, Piece, bRoot});
		}
	};
	Push(List(Scene, TEXT("nodes")), FMatrix::Identity, INDEX_NONE, true);
	if (bTable) Pieces.Reserve(MaxPieces); // a mesh description must not move while it is filled
	TBitArray<> Seen(false, Nodes.Num());
	while (Stack.Num())
	{
		FItem Item = Stack.Pop();
		const FObject Node = At(Nodes, Item.Node);
		if (!Node || Seen[Item.Node]) return TEXT("the node tree is damaged");
		Seen[Item.Node] = true;
		double T[3] = {0, 0, 0}, R[4] = {0, 0, 0, 1}, S[3] = {1, 1, 1}, M[16];
		FMatrix Local;
		if (Numbers(Node, TEXT("matrix"), M))
		{
			for (int32 i = 0; i < 16; ++i) Local.M[i / 4][i % 4] = M[i];
		}
		else
		{
			Numbers(Node, TEXT("translation"), T);
			Numbers(Node, TEXT("rotation"), R);
			Numbers(Node, TEXT("scale"), S);
			Local = FTransform(FQuat(R[0], R[1], R[2], R[3]).GetNormalized(), FVector(T[0], T[1], T[2]), FVector(S[0], S[1], S[2])).ToMatrixWithScale();
		}
		if (FString Name; bTable && Item.bRoot && (!Node->TryGetStringField(TEXT("name"), Name) || Name != TEXT("place")))
		{
			if (Name.IsEmpty() || Pieces.ContainsByPredicate([&](const FRoomPiece& Other) { return Other.Name.Equals(Name, ESearchCase::CaseSensitive); }))
				return TEXT("two pieces have the same name, or one has none: ") + Name;
			if (Pieces.Num() == MaxPieces) return FString::Printf(TEXT("more than %d pieces"), MaxPieces);
			Item.Piece = Pieces.AddDefaulted();
			Pieces[Item.Piece].Name = Name;
			FStaticMeshAttributes(Pieces[Item.Piece].Mesh).Register();
			Local.SetOrigin(FVector::ZeroVector); // the author may have laid the pieces out side by side
		}
		const FMatrix World = Local * Item.Parent;
		if (World.ContainsNaN() || FMath::IsNearlyZero(World.Determinant(), 1e-12)) return TEXT("a node transform is not usable");
		if (Node->HasField(TEXT("mesh")))
		{
			if (FString Error = AddNode(Node, World, Item.Piece == INDEX_NONE ? nullptr : &Pieces[Item.Piece]); !Error.IsEmpty()) return Error;
		}
		if (const FObject Use = Child(Child(Node, TEXT("extensions")), TEXT("KHR_lights_punctual")))
		{
			const FObject Light = At(LightList, Int(Use, TEXT("light"), -1));
			FString Type;
			if (Item.Piece != INDEX_NONE) return TEXT("a light is not below the node named place");
			if (!Light || !Light->TryGetStringField(TEXT("type"), Type)) return TEXT("a node names a missing light");
			if (Type != TEXT("point") || Lights.Num() == MaxLights) return FString::Printf(TEXT("only %d point lights are supported"), MaxLights);
			double C[3] = {1, 1, 1};
			Numbers(Light, TEXT("color"), C);
			Lights.Add({ToUnreal(World.GetOrigin()) * 100, FLinearColor(C[0], C[1], C[2]), Number(Light, TEXT("intensity"), 1)});
		}
		Push(List(Node, TEXT("children")), World, Item.Piece, false);
	}
	if (!Mesh.Triangles().Num()) return TEXT("the room is empty");
	auto Reaches = [](const FMeshDescription& Part)
	{
		const FBoxSphereBounds Extent = Part.GetBounds();
		return Extent.Origin.GetAbsMax() + Extent.BoxExtent.GetMax() < MaxReach;
	};
	if (!Reaches(Mesh)) return TEXT("the room is too large or too far from its origin");
	for (const FRoomPiece& Piece : Pieces)
	{
		if (!Piece.Mesh.Triangles().Num() || !Reaches(Piece.Mesh)) return TEXT("a piece is empty or too large: ") + Piece.Name;
		// The hand makes every piece as wide as its place, so no side may be nothing.
		if (Piece.Mesh.GetBounds().BoxExtent.GetMin() * 2 < MinSide) return TEXT("a piece is thinner than 0.01 cm: ") + Piece.Name;
	}
	Materials = MoveTemp(RoomUsed);

	int64 Texels = 0;
	Images.SetNum(ImageList.Num());
	for (int32 i = 0; i < ImageList.Num(); ++i)
	{
		if (!ImageUsed[i]) continue;
		const TConstArrayView<uint8> Bytes = Reader.BufferView(Int(At(ImageList, i), TEXT("bufferView"), -1));
		if (FString Error = DecodeImage(Bytes, Texels, Images[i]); !Error.IsEmpty()) return Error;
	}
	return {};
}

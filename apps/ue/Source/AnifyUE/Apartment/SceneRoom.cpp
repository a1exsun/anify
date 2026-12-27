// Copyright Anify. All Rights Reserved.
#include "SceneRoom.h"
#include "RoomGlb.h"
#include "SceneEntrance.h"

#include "Components/CapsuleComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/SpotLightComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/StaticMesh.h"
#include "Engine/Texture2D.h"
#include "GameFramework/Character.h"
#include "Materials/MaterialInstanceDynamic.h"
#include "PhysicsEngine/BodySetup.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace
{
	template <typename T> T* Add(AActor* Owner)
	{
		T* Component = NewObject<T>(Owner);
		Component->SetMobility(EComponentMobility::Movable);
		Component->SetupAttachment(Owner->GetRootComponent());
		return Component;
	}

	UTexture2D* MakeTexture(FImage& Image)
	{
		UTexture2D* Texture = UTexture2D::CreateTransient(Image.SizeX, Image.SizeY, PF_B8G8R8A8);
		Texture->SRGB = true;
		Texture->NeverStream = true;
		TArray64<uint8> Level = MoveTemp(Image.RawData);
		for (int32 W = Image.SizeX, H = Image.SizeY, Index = 0;; ++Index)
		{
			if (Index) Texture->GetPlatformData()->Mips.Add(new FTexture2DMipMap(W, H, 1));
			FByteBulkData& Bulk = Texture->GetPlatformData()->Mips[Index].BulkData;
			Bulk.Lock(LOCK_READ_WRITE);
			FMemory::Memcpy(Bulk.Realloc(Level.Num()), Level.GetData(), Level.Num());
			Bulk.Unlock();
			Bulk.SetBulkDataFlags(BULKDATA_SingleUse); // give the memory back after the upload: a 2K texture is 21 MiB
			if (W == 1 && H == 1) break;
			// shortcut: averages sRGB values, so small mips of high-contrast art come out slightly dark. Filter in linear
			// light, or ship ready-made mips, when the room format gets compressed textures.
			const int32 NextW = FMath::Max(1, W / 2), NextH = FMath::Max(1, H / 2);
			TArray64<uint8> Next;
			Next.SetNumUninitialized(int64(NextW) * NextH * 4);
			for (int32 y = 0; y < NextH; ++y)
			{
				const uint8* A = &Level[int64(FMath::Min(y * 2, H - 1)) * W * 4];
				const uint8* B = &Level[int64(FMath::Min(y * 2 + 1, H - 1)) * W * 4];
				uint8* Out = &Next[int64(y) * NextW * 4];
				for (int32 x = 0; x < NextW; ++x)
				{
					const int32 L = FMath::Min(x * 2, W - 1) * 4, R = FMath::Min(x * 2 + 1, W - 1) * 4;
					for (int32 c = 0; c < 4; ++c) *Out++ = uint8((A[L + c] + A[R + c] + B[L + c] + B[R + c] + 2) / 4);
				}
			}
			Level = MoveTemp(Next);
			W = NextW;
			H = NextH;
		}
		Texture->UpdateResource();
		return Texture;
	}
}

FRoomMaker::FRoomMaker(AActor& InOwner, FRoomGlb& Source, UMaterialInterface* InMaster) : Owner(InOwner), Master(InMaster)
{
	for (FImage& Image : Source.Images) Textures.Add(Image.RawData.Num() ? MakeTexture(Image) : nullptr);
}

UStaticMesh* FRoomMaker::Mesh(const FMeshDescription& Description, const TArray<FRoomMaterial>& Materials)
{
	UStaticMesh* Mesh = NewObject<UStaticMesh>(&Owner);
	Mesh->bSupportRayTracing = false;
	for (const FRoomMaterial& Material : Materials)
	{
		UMaterialInstanceDynamic*& Instance = Paints.FindOrAdd(Material.Slot);
		if (!Instance)
		{
			Instance = UMaterialInstanceDynamic::Create(Master, &Owner);
			Instance->SetVectorParameterValue(TEXT("Color"), Material.Color);
			Instance->SetVectorParameterValue(TEXT("Glow"), Material.Emissive);
			Instance->SetScalarParameterValue(TEXT("Roughness"), Material.Roughness);
			Instance->SetScalarParameterValue(TEXT("Metallic"), Material.Metallic);
			if (Material.Image != INDEX_NONE) Instance->SetTextureParameterValue(TEXT("Paint"), Textures[Material.Image]);
			if (Material.GlowImage != INDEX_NONE) Instance->SetTextureParameterValue(TEXT("GlowPaint"), Textures[Material.GlowImage]);
		}
		Mesh->GetStaticMaterials().Emplace(Instance, Material.Slot);
	}
	UStaticMesh::FBuildMeshDescriptionsParams Params;
	Params.bFastBuild = true;
	Params.bCommitMeshDescription = false;
	Params.bMarkPackageDirty = false;
	Mesh->BuildFromMeshDescriptions({&Description}, Params);
	return Mesh;
}

void FRoomMaker::Light(const FRoomGlb& Source, const FVector& LampAt, float LampCandela) const
{
	for (const FRoomLight& Light : Source.Lights)
	{
		UPointLightComponent* Lamp = Add<UPointLightComponent>(&Owner);
		const float Candela = FMath::Clamp(Light.Candela, 0.f, 100.f);
		Lamp->SetRelativeLocation(Light.At);
		Lamp->SetIntensityUnits(ELightUnits::Candelas);
		Lamp->SetIntensity(Candela);
		Lamp->SetLightColor(Light.Color);
		Lamp->SetAttenuationRadius(FMath::Clamp(FMath::Sqrt(Candela / .01f), 2.f, 8.f) * 100);
		Lamp->SetSourceRadius(10);
		Lamp->SetCastShadows(false);
	}
	// A wide lamp under the ceiling.
	USpotLightComponent* Base = Add<USpotLightComponent>(&Owner);
	Base->SetRelativeLocationAndRotation(LampAt, FRotator(-90, 0, 0));
	Base->SetIntensityUnits(ELightUnits::Candelas);
	Base->SetIntensity(LampCandela);
	Base->SetOuterConeAngle(80);
	Base->SetInnerConeAngle(20);
	Base->SetAttenuationRadius(900);
	Base->SetSourceRadius(60);
}

bool FSceneRoomPlan::Parse(const FString& Text)
{
	TSharedPtr<FJsonObject> Root;
	const TSharedPtr<FJsonObject>* At = nullptr;
	const TArray<TSharedPtr<FJsonValue>>* Place = nullptr;
	double Turn = 0, V[3];
	if (!FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Root) || !Root) return false;
	Root->TryGetStringField(TEXT("pointId"), PointId);
	if (!Root->TryGetObjectField(TEXT("spawn"), At) ||
		!(*At)->TryGetArrayField(TEXT("position"), Place) || Place->Num() != 3 || !(*At)->TryGetNumberField(TEXT("yaw"), Turn) ||
		!FMath::IsFinite(Turn)) return false;
	for (int32 i = 0; i < 3; ++i)
	{
		if (!(*Place)[i] || !(*Place)[i]->TryGetNumber(V[i]) || !(FMath::Abs(V[i]) <= 200)) return false;
	}
	// glTF: metres, Y up, and yaw 0 looks along -Z.
	Spawn = FVector(V[0], V[2], V[1]) * 100;
	Yaw = -90 - FMath::Fmod(Turn, 360.);
	Root->TryGetStringArrayField(TEXT("noCollision"), NoCollision);
	return true;
}

ASceneRoom::ASceneRoom()
{
	SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Root")));
}

bool ASceneRoom::Build(FRoomGlb& Source, const FSceneRoomPlan& Plan, UMaterialInterface* Master, const ACharacter& Visitor)
{
	FRoomMaker Maker(*this, Source, Master);
	UStaticMesh* Mesh = Maker.Mesh(Source.Mesh, Source.Materials);

	UBodySetup* Body = Mesh->GetBodySetup();
	Body->CollisionTraceFlag = CTF_UseSimpleAsComplex;
	const float Radius = Visitor.GetCapsuleComponent()->GetScaledCapsuleRadius();
	const float Height = Visitor.GetCapsuleComponent()->GetScaledCapsuleHalfHeight();
	const FVector Chest = Plan.Spawn + FVector(0, 0, Height + 2);
	for (const TPair<FString, FKBoxElem>& Box : Source.Boxes)
	{
		if (Plan.NoCollision.ContainsByPredicate([&](const FString& Prefix) { return Box.Key.StartsWith(Prefix, ESearchCase::CaseSensitive); })) continue;
		// All walls in one node, or an arch, give one box around the visitor. It cannot hold them, so it holds nobody.
		const FVector Inside = Box.Value.GetTransform().InverseTransformPosition(Chest).GetAbs();
		if (Inside.X < Box.Value.X / 2 + Radius && Inside.Y < Box.Value.Y / 2 + Radius && Inside.Z < Box.Value.Z / 2 + Radius) continue;
		Body->AggGeom.BoxElems.Add(Box.Value);
	}
	// A doorway may be open with nothing behind it: keep the visitor inside the room's bounds.
	const FBox Extent = Mesh->GetBoundingBox();
	if (!Extent.ExpandBy(1).IsInside(Plan.Spawn)) return false;
	for (int32 Side = 0; Side < 6; ++Side)
	{
		FVector Center = Extent.GetCenter(), Size = Extent.GetSize() + FVector(40);
		const int32 Axis = Side / 2;
		Center[Axis] = Side % 2 ? Extent.Max[Axis] + 10 : Extent.Min[Axis] - 10;
		Size[Axis] = 20;
		FKBoxElem Edge(Size.X, Size.Y, Size.Z);
		Edge.Center = Center;
		Body->AggGeom.BoxElems.Add(Edge);
	}
	Body->CreatePhysicsMeshes();
	UStaticMeshComponent* Shell = Add<UStaticMeshComponent>(this);
	Shell->SetStaticMesh(Mesh);
	Shell->SetCollisionProfileName(TEXT("BlockAll"));

	Maker.Light(Source, FVector(Extent.GetCenter().X, Extent.GetCenter().Y, FMath::Min(Extent.Max.Z, Plan.Spawn.Z + 280) - 12), 22);
	RegisterAllComponents();

	// The way back: a door behind the visitor, on the first wall there.
	const FVector Arrival = GetActorLocation() + Chest, Back = -FRotator(0, Plan.Yaw, 0).Vector();
	FVector Threshold = Arrival + Back * 100, Out = -Back;
	FHitResult Wall;
	if (GetWorld()->LineTraceSingleByChannel(Wall, Arrival, Arrival + Back * 300, ECC_Pawn, FCollisionQueryParams(NAME_None, false, &Visitor)))
	{
		Threshold = Wall.ImpactPoint;
		if (const FVector Flat = Wall.ImpactNormal.GetSafeNormal2D(); !Flat.IsZero()) Out = Flat;
	}
	Threshold.Z = GetActorLocation().Z + Plan.Spawn.Z;
	Exit = GetWorld()->SpawnActor<ASceneDoor>(Threshold, Out.Rotation());

	Entry = FTransform(FRotator(0, Plan.Yaw, 0), Arrival);
	FVector Spot = Entry.GetLocation();
	if (!GetWorld()->FindTeleportSpot(&Visitor, Spot, Entry.Rotator())) return false;
	Entry.SetLocation(Spot);
	return true;
}

void ASceneRoom::Destroyed()
{
	if (Exit) Exit->Destroy();
	Super::Destroyed();
}

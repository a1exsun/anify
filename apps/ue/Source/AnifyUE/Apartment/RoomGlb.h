// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"
#include "ImageCore.h"
#include "MeshDescription.h"
#include "PhysicsEngine/BoxElem.h"

/**
 * The part of glTF 2.0 a room may use, in Unreal space (centimetres, Z up):
 * one binary buffer, indexed triangles, POSITION, NORMAL and TEXCOORD_0, node transforms, point lights, opaque materials
 * with a colour and an emissive factor and texture (PNG or JPEG inside the file), roughness and metallic factors.
 * A file that uses any extension but KHR_lights_punctual is refused. The file is untrusted: every range is checked before it is read.
 */
struct FRoomMaterial
{
	FName Slot;
	FLinearColor Color = FLinearColor::White;
	FLinearColor Emissive = FLinearColor::Black;
	float Roughness = 1;
	float Metallic = 1;
	int32 Image = INDEX_NONE;
	int32 GlowImage = INDEX_NONE;
};

struct FRoomLight
{
	FVector At;
	FLinearColor Color;
	float Candela;
};

/** What a table game lays on the table: one root node of its file, with the node's place in the file as its origin. */
struct FRoomPiece
{
	FString Name;
	FMeshDescription Mesh;
	TArray<FRoomMaterial> Materials;
};

struct FRoomGlb
{
	/** One polygon group per used material, so the whole room draws in as many calls as it has materials. */
	FMeshDescription Mesh;
	TArray<FRoomMaterial> Materials;
	TArray<FImage> Images;
	/** One box per mesh node, named after the node. */
	TArray<TPair<FString, FKBoxElem>> Boxes;
	TArray<FRoomLight> Lights;
	/** Empty for a room. */
	TArray<FRoomPiece> Pieces;

	/**
	 * Returns an empty string, or why the file was refused.
	 * In the file of a table game the root node "place" holds the surroundings, and every other root node is a piece.
	 */
	FString Load(TConstArrayView<uint8> File, bool bTable = false);
};

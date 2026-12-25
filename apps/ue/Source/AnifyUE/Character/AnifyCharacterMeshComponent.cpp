// Copyright Anify. All Rights Reserved.
#include "AnifyCharacterMeshComponent.h"

#if defined(__EMSCRIPTEN__)
#include "Engine/SkeletalMesh.h"
#include "GPUSkinVertexFactory.h"
#include "Rendering/SkeletalMeshRenderData.h"
#include "SkeletalRenderPublic.h"

void UAnifyCharacterMeshComponent::PostInitMeshObject(FSkeletalMeshObject* Object)
{
	Super::PostInitMeshObject(Object);
	if (!Object || Object->IsCPUSkinned() || !GetSkeletalMeshAsset()->GetMorphTargets().IsEmpty()) return;

	// UE 5.9 binds a 65535-entry null morph stream even in the default depth
	// shader. WebKit rejects indexed draws whose vertex range exceeds it.
	// Replace only this mesh's inline skin slots, before caching draw commands.
	ENQUEUE_RENDER_COMMAND(AnifyBindNullMorph)([Object](FRHICommandListImmediate& RHICmdList)
	{
		const auto& LODs = Object->GetSkeletalMeshRenderData().LODRenderData;
		for (int32 Index = 0; Index < LODs.Num(); ++Index)
		{
			const auto& LOD = LODs[Index];
			const uint32 Count = LOD.GetNumVertices();
			if (Count <= MAX_uint16) continue;

			FBufferRHIRef Zeros;
			for (int32 Section = 0; Section < LOD.RenderSections.Num(); ++Section)
			{
				const auto* Factory = Object->GetStaticSkinVertexFactory(Index, Section, ESkinVertexFactoryMode::Default);
				if (!Factory || Factory->GetType() != &TGPUSkinVertexFactory<DefaultBoneInfluence>::StaticType) continue;

				FVertexInputStreamArray Overrides;
				static_cast<const FGPUBaseSkinVertexFactory*>(Factory)->GetOverrideVertexStreams(Overrides);
				for (const FVertexInputStream& Stream : Overrides)
				{
					if (!Stream.bStreamSourceSlot) continue;
					if (!Zeros)
					{
						struct FMorphDelta { FVector3f Position; FVector3f TangentZ; };
						Zeros = RHICmdList.CreateBuffer(
							FRHIBufferCreateDesc::CreateVertex<FMorphDelta>(TEXT("AnifyNullMorph"), Count)
							.AddUsage(EBufferUsageFlags::Static)
							.SetInitialState(ERHIAccess::VertexOrIndexBuffer)
							.SetInitActionZeroData());
					}
					RHICmdList.UpdateStreamSourceSlot(Stream.StreamSourceSlot, Zeros);
				}
			}
		}
	});
}
#endif

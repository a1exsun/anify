// Copyright Anify. All Rights Reserved.

#include "AnifyUE.h"
#include "Modules/ModuleManager.h"
#if PLATFORM_WASM
#include "AssetRegistry/AssetRegistryModule.h"
#include "Engine/AssetManager.h"
#include "Engine/StaticMesh.h"
#include "Engine/StreamableManager.h"
#include "Misc/CommandLine.h"
#endif

#if PLATFORM_WASM
/** Stages the apartment's meshes in batches, so a single-threaded page never holds them all at once. */
class FAnifyUEModule : public FDefaultGameModuleImpl
{
public:
	virtual void StartupModule() override
	{
		if (FParse::Param(FCommandLine::Get(), TEXT("nothreading")))
		{
			FCoreUObjectDelegates::PreLoadMap.AddRaw(this, &FAnifyUEModule::StageSolaceMeshes);
			FCoreUObjectDelegates::PostLoadMapWithWorld.AddRaw(this, &FAnifyUEModule::ReleaseSolaceMeshes);
		}
	}

	virtual void ShutdownModule() override
	{
		FCoreUObjectDelegates::PreLoadMap.RemoveAll(this);
		FCoreUObjectDelegates::PostLoadMapWithWorld.RemoveAll(this);
	}

private:
	void StageSolaceMeshes(const FString& Map)
	{
		if (Map != TEXT("/Game/Solace/Lvl_Solace")) return;

		// Let each batch finish its uploads before deserializing more geometry.
		// Keep the meshes across LoadMap's GC until the level owns them.
		FARFilter Filter;
		Filter.PackagePaths.Add(TEXT("/Game/Solace"));
		Filter.ClassPaths.Add(UStaticMesh::StaticClass()->GetClassPathName());
		TArray<FAssetData> Meshes;
		FAssetRegistryModule::GetRegistry().GetAssets(Filter, Meshes);
		constexpr int32 BatchSize = 24;
		FStreamableManager& Streamable = UAssetManager::GetStreamableManager();
		for (int32 First = 0; First < Meshes.Num(); First += BatchSize)
		{
			TArray<FSoftObjectPath> Batch;
			for (int32 Index = First; Index < FMath::Min(First + BatchSize, Meshes.Num()); ++Index)
			{
				Batch.Add(Meshes[Index].GetSoftObjectPath());
			}
			MeshLoads.Add(Streamable.RequestSyncLoad(MoveTemp(Batch)));
		}
	}

	void ReleaseSolaceMeshes(UWorld*)
	{
		MeshLoads.Reset();
	}

	TArray<TSharedPtr<FStreamableHandle>> MeshLoads;
};
#else
using FAnifyUEModule = FDefaultGameModuleImpl;
#endif

IMPLEMENT_PRIMARY_GAME_MODULE(FAnifyUEModule, AnifyUE, "AnifyUE");

DEFINE_LOG_CATEGORY(LogAnifyUE)

// Copyright Anify. All Rights Reserved.

#if WITH_DEV_AUTOMATION_TESTS

#include "AnifySuite.h"
#include "AnifyCharacterDefinition.h"
#include "AnifyCharacterSettings.h"
#include "Components/CapsuleComponent.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "GameFramework/CharacterMovementComponent.h"
#include "GameFramework/PlayerController.h"
#include "Misc/AutomationTest.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FAnifyCharacterDefinitionTest, "Anify.Character.Definition",
	EAutomationTestFlags::ClientContext | EAutomationTestFlags::EngineFilter)

/** Runs against the live resident: the configured definition is applied. */
bool FAnifyCharacterDefinitionTest::RunTest(const FString& Parameters)
{
	const UAnifyCharacterDefinition* Definition = GetDefault<UAnifyCharacterSettings>()->DefaultCharacter.LoadSynchronous();
	UGameViewportClient* Viewport = GEngine->GameViewport;
	auto* Suite = Viewport ? Viewport->GetWorld()->GetAuthGameMode<AAnifySuiteMode>() : nullptr;
	auto* Character = Suite ? Suite->GetResident() : nullptr;
	if (!TestNotNull(TEXT("Default character definition"), Definition) || !TestNotNull(TEXT("Apartment character"), Character))
	{
		return false;
	}

	TestEqual(TEXT("Body mesh"), Character->GetMesh()->GetSkeletalMeshAsset(), Definition->Mesh.Get());
	TestEqual(TEXT("Capsule half height"), Character->GetCapsuleComponent()->GetUnscaledCapsuleHalfHeight(), Definition->CapsuleHalfHeight);
	// Check the shared offset before the suite grounds its resident on the finished floor.
	auto* Unplaced = Suite->GetWorld()->SpawnActor<AAnifyApartmentCharacter>(FVector(0, 0, 1000), FRotator::ZeroRotator);
	if (!TestNotNull(TEXT("Unplaced character"), Unplaced)) return false;
	TestEqual(TEXT("Mesh offset"), Unplaced->GetMesh()->GetRelativeLocation(), Definition->MeshRelativeLocation);
	Unplaced->Destroy();
	FVector Placed = Definition->MeshRelativeLocation;
	Placed.Z = -Character->GetActorLocation().Z;
	TestEqual(TEXT("Resident grounded without lateral drift"), Character->GetMesh()->GetRelativeLocation(), Placed);
	TestEqual(TEXT("Resident spawn unaffected by mesh offset"), Character->GetActorLocation(), FVector(78, -90, 90));
	TestEqual(TEXT("Jump velocity"), Character->GetCharacterMovement()->JumpZVelocity, Definition->JumpZVelocity);

	TArray<USkeletalMeshComponent*> Meshes;
	Character->GetComponents(Meshes);
	TArray<USkeletalMeshComponent*> Parts = Meshes.FilterByPredicate([&](const USkeletalMeshComponent* M) { return M != Character->GetMesh(); });
	if (!TestEqual(TEXT("Part components"), Parts.Num(), Definition->Parts.Num()))
	{
		return false;
	}
	for (int32 I = 0; I < Parts.Num(); ++I)
	{
		const FAnifyCharacterPart& Want = Definition->Parts[I];
		const USkeletalMeshComponent* Got = Parts[I];
		TestEqual(TEXT("Part mesh"), Got->GetSkeletalMeshAsset(), Want.Mesh.Get());
		TestEqual(TEXT("Part main pass"), (bool)Got->bRenderInMainPass, Want.bRenderInMainPass);
		TestEqual(TEXT("Part depth pass"), (bool)Got->bRenderInDepthPass, Want.bRenderInDepthPass);
		TestEqual(TEXT("Part custom depth"), (bool)Got->bRenderCustomDepth, Want.bRenderCustomDepth);
		TestEqual(TEXT("Part cast shadow"), (bool)Got->CastShadow, Want.bCastShadow);
		TestEqual(TEXT("Part leader pose"), Got->LeaderPoseComponent.Get() == Character->GetMesh(), Want.bLeaderPose);
	}
	return true;
}

#endif

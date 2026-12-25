// Copyright Anify. All Rights Reserved.

#pragma once

#include "CoreMinimal.h"
#include "Engine/DeveloperSettings.h"
#include "AnifyCharacterSettings.generated.h"

class UAnifyCharacterDefinition;

UCLASS(config = Game, defaultconfig, meta = (DisplayName = "Anify Character"))
class ANIFYUE_API UAnifyCharacterSettings : public UDeveloperSettings
{
	GENERATED_BODY()

public:
	UPROPERTY(config, EditAnywhere, Category = "Character")
	TSoftObjectPtr<UAnifyCharacterDefinition> DefaultCharacter;
};

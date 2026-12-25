// Copyright Anify. All Rights Reserved.

#include "AnifyApartmentGameMode.h"
#include "AnifyApartmentCharacter.h"
#include "AnifyApartmentPlayerController.h"

AAnifyApartmentGameMode::AAnifyApartmentGameMode()
{
	DefaultPawnClass = AAnifyApartmentCharacter::StaticClass();
	PlayerControllerClass = AAnifyApartmentPlayerController::StaticClass();
}

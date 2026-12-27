// Copyright Anify. All Rights Reserved.
#pragma once

#include "AnifyApartmentCharacter.h"
#include "AnifyApartmentGameMode.h"
#include "Engine/EngineCustomTimeStep.h"
#include "AnifySuite.generated.h"

// Synchronize simulation and presentation to the same browser frame timestamp.
UCLASS(Transient)
class USolaceBrowserClock final : public UEngineCustomTimeStep
{
	GENERATED_BODY()
public:
	virtual bool Initialize(UEngine* Engine) override;
	virtual void Shutdown(UEngine* Engine) override;
	virtual bool UpdateTimeStep(UEngine* Engine) override;
	virtual ECustomTimeStepSynchronizationState GetSynchronizationState() const override;
private:
	uint32 PreviousStamp = 0;
	bool bActive = false;
};

UCLASS()
class AAnifySuiteVisitor : public AAnifyApartmentCharacter
{
	GENERATED_BODY()
public:
	AAnifySuiteVisitor();
	virtual void CalcCamera(float DeltaTime, FMinimalViewInfo& OutResult) override;
};

UCLASS()
class AAnifySuiteMode : public AAnifyApartmentGameMode
{
	GENERATED_BODY()
public:
	AAnifySuiteMode();
	AAnifyApartmentCharacter* GetResident() const { return Resident; }
	virtual void StartPlay() override;
	void FaceResident() const;
	FString ResidentStatus() const;
	virtual void Tick(float DeltaSeconds) override;

private:
#if PLATFORM_WASM
	virtual void EndPlay(const EEndPlayReason::Type Reason) override;
	TWeakObjectPtr<USolaceBrowserClock> BrowserClock;
#endif
	UPROPERTY()
	TObjectPtr<AAnifyApartmentCharacter> Resident;
	UPROPERTY()
	TObjectPtr<AActor> Contact[3];

	TWeakObjectPtr<class ASolaceTransit> Transit;
	TArray<TWeakObjectPtr<AActor>> Contents;
	bool bContentsVisible = true;
	TArray<TWeakObjectPtr<AActor>> Upstairs;
	TArray<TWeakObjectPtr<AActor>> Tower;
	TArray<TWeakObjectPtr<AActor>> Windows;
	UPROPERTY()
	TArray<TObjectPtr<AActor>> Street;
	bool bHomeVisible = true;
	bool bTowerVisible = true;
	bool bStreetVisible = true;
	void SelectFloor();
	TArray<TWeakObjectPtr<AActor>> Trains;
	TArray<TWeakObjectPtr<AActor>> Buses;
	TArray<TWeakObjectPtr<AActor>> HourHands;
	TArray<TWeakObjectPtr<AActor>> MinuteHands;
	TWeakObjectPtr<AActor> WindSails;
	TWeakObjectPtr<AActor> RunnerStone;
	int64 LastClockSecond = -1;
	void RunTimetable();
	void UpdateContact();
#if !UE_BUILD_SHIPPING
	bool bViewLogged = false;
#endif
};

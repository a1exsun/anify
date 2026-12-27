// Copyright Anify. All Rights Reserved.
#pragma once

#include "CoreMinimal.h"

/** The scene's own words in the language of the page. The code holds the Chinese, SceneText.cpp the English for it. */
namespace SceneText
{
	FText Get(const TCHAR* Chinese);
	/** For words that stay on the screen while the language changes. Takes a literal, because it keeps the pointer. */
	TAttribute<FText> Live(const TCHAR* Chinese);
}

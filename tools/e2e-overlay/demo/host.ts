import {mountOverlay} from '../src/overlay.ts';

// serve.ts serves the game page on the next port, so the demo crosses origins like a real embed.
const game = document.querySelector<HTMLIFrameElement>('#game')!;
const gameUrl = new URL('game.html' + location.search, location.href);
gameUrl.port = String(Number(location.port) + 1);
game.src = gameUrl.href;
mountOverlay({gameWindow: game.contentWindow!, gameOrigin: gameUrl.origin, focusTarget: game});

import {mountOverlay} from '../src/overlay.js';

// serve.mjs serves the game page on the next port, so the demo crosses origins like a real embed.
const game = document.getElementById('game');
const gameUrl = new URL('game.html' + location.search, location.href);
gameUrl.port = Number(location.port) + 1;
game.src = gameUrl;
mountOverlay({gameWindow: game.contentWindow, gameOrigin: gameUrl.origin, focusTarget: game});

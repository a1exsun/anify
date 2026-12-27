import { createRoot } from 'react-dom/client';

import '@/index.css';
import { CharacterPortrait } from '@/components/ui/CharacterPortrait';

// Shows a portrait in the ways that pages do, without a page, since no page has one yet.
const figure = { x: 300 / 1024, y: 180 / 1536, width: 424 / 1024, height: 1200 / 1536 };
const face = { x: 392 / 1024, y: 230 / 1536, width: 240 / 1024, height: 240 / 1536 };
const shown = { src: '/portrait-for-tests.webp', figure, face };
createRoot(document.body).render(
  <div className="flex items-start gap-4 bg-slate-700 p-4">
    <CharacterPortrait {...shown} alt="figure" className="h-96" />
    <CharacterPortrait {...shown} alt="head by face" className="w-24 rounded-full" show="head" />
    <CharacterPortrait {...shown} alt="head by figure" className="w-24 rounded-full" face={null} show="head" />
    <CharacterPortrait {...shown} alt="whole" className="h-96" figure={null} />
  </div>,
);

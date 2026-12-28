import { createFileRoute } from '@tanstack/react-router';

import { CharacterEditor } from '@/create/CharacterEditor';
import { useDraft } from '@/create/drafts';
import { RoomEditor } from '@/create/RoomEditor';

export const Route = createFileRoute('/_game/create/$draftId')({
  component: EditorPage,
});

function EditorPage() {
  const { draftId } = Route.useParams();
  // The page of a room also says that a draft is still loading or not there.
  const Editor = useDraft(draftId).data?.kind === 'character' ? CharacterEditor : RoomEditor;
  return <Editor key={draftId} draftId={draftId} />;
}

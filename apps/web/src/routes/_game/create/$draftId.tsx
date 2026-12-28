import { createFileRoute } from '@tanstack/react-router';

import { CharacterEditor } from '@/create/CharacterEditor';
import { DraftEditor } from '@/create/DraftEditor';
import { useDraft } from '@/create/drafts';

export const Route = createFileRoute('/_game/create/$draftId')({
  component: EditorPage,
});

function EditorPage() {
  const { draftId } = Route.useParams();
  // The other one also says that a draft is still loading or not there.
  const Editor = useDraft(draftId).data?.kind === 'character' ? CharacterEditor : DraftEditor;
  return <Editor key={draftId} draftId={draftId} />;
}

import { createFileRoute } from '@tanstack/react-router';

import { RoomEditor } from '@/create/RoomEditor';

export const Route = createFileRoute('/_game/create/$draftId')({
  component: EditorPage,
});

function EditorPage() {
  const { draftId } = Route.useParams();
  return <RoomEditor key={draftId} draftId={draftId} />;
}

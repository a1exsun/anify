import { createFileRoute } from '@tanstack/react-router';

import { CreateKind } from '@/create/CreateKind';

export const Route = createFileRoute('/_game/create/characters')({
  component: () => <CreateKind kind="character" />,
});

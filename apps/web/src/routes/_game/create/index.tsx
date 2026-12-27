import { createFileRoute } from '@tanstack/react-router';

import { CreateHome } from '@/create/CreateHome';

export const Route = createFileRoute('/_game/create/')({
  component: CreateHome,
});

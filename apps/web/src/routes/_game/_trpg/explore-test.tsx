import { createFileRoute, redirect } from '@tanstack/react-router';

// Old bookmarks cannot select an area, world or renderer.
export const Route = createFileRoute('/_game/_trpg/explore-test')({
  beforeLoad: () => { throw redirect({ to: '/explore', replace: true }); },
});

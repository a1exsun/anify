import { createFileRoute } from "@tanstack/react-router";

import { AuthEntryPage } from "./login";

export const Route = createFileRoute("/_auth/register")({
  component: Register,
});

function Register() {
  return <AuthEntryPage mode="register" />;
}

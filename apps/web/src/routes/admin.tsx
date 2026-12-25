import { createFileRoute, Outlet } from "@tanstack/react-router";

import styles from "./admin/admin.module.css";

export const Route = createFileRoute("/admin")({
  component: AdminLayout,
});

function AdminLayout() {
  return (
    <div className={styles.shell}>
      <main className={styles.adminContent}>
        <Outlet />
      </main>
    </div>
  );
}

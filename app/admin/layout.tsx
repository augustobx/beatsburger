import AdminLoginForm from "./AdminLoginForm";
import { isAdminAuthenticated } from "@/lib/admin-session";
import { AdminShell } from "./AdminShell";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const isAdmin = await isAdminAuthenticated();

  if (!isAdmin) {
    return <AdminLoginForm />;
  }

  return <AdminShell>{children}</AdminShell>;
}

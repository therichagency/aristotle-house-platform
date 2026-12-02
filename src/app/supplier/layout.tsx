import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PortalShell } from "@/components/PortalShell";

export default async function SupplierLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  if (u.kind !== "supplier") redirect(u.kind === "client" ? "/client" : "/app");
  return <PortalShell label="Supplier portal" name={u.name}>{children}</PortalShell>;
}

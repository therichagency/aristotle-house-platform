import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { PortalShell } from "@/components/PortalShell";

export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const u = await requireUser();
  if (u.kind !== "client") redirect(u.kind === "supplier" ? "/supplier" : "/app");
  return <PortalShell label="Client portal" name={u.name} nav={[{ href: "/client", label: "Proposals" }, { href: "/client/creative", label: "Creative review" }, { href: "/client/brief", label: "Submit a brief" }]}>{children}</PortalShell>;
}

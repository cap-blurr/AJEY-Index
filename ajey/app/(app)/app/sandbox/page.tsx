import { redirect } from "next/navigation";

export default function SandboxRedirectPage() {
  redirect("/app/discover");
}

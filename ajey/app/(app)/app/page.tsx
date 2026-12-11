import { redirect } from "next/navigation";

export default async function AppIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ vault?: string }>;
}) {
  const sp = await searchParams;
  const vault = sp?.vault?.trim();
  if (vault) {
    redirect(`/app/vaults/${encodeURIComponent(vault)}`);
  }
  redirect("/app/discover");
}

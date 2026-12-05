import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");

  const { data: profile, error } = await supabase.from("profiles")
    .select("role,full_name")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.role !== "admin") redirect("/");

  return <main className="container page-shell">
    <div className="eyebrow gold-text">BUSINESS CONTROL CENTRE</div>
    <h1 className="page-title">Admin <em>workspace.</em></h1>
    <p className="muted">Welcome{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}. This private route is restricted to the manually approved Super Admin role.</p>
    <div className="notice"><strong>Admin tools are not yet enabled</strong><p>Dealer approval, private document review, property moderation, enquiries and reporting still need their database-backed workflows. This page is protected, but it is not yet a complete admin console.</p></div>
    <Link className="btn btn-outline" href="/">Return to website</Link>
  </main>;
}

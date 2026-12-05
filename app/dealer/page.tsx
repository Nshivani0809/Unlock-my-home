import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import SellerPropertyForm from "@/components/SellerPropertyForm";

export default async function DealerPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/dealer");

  const { data: profile } = await supabase.from("profiles")
    .select("full_name,role,account_type,onboarding_status,dealer_status,business_name,phone_verified_at")
    .eq("id", user.id).maybeSingle();

  if (!profile) redirect("/login");
  if (profile.role === "admin") redirect("/admin");
  if (profile.account_type !== "dealer" && profile.account_type !== "owner") redirect("/properties");

  const { data: properties, error: propertiesError } = await supabase.from("properties")
    .select("id,title,listing_status,rejection_reason,created_at")
    .eq("owner_id", user.id)
    .order("created_at", { ascending: false });

  const status = profile.onboarding_status ?? "incomplete";
  const approved = profile.dealer_status === "approved" && status === "approved" && Boolean(profile.phone_verified_at);
  return <main className="container page-shell">
    <div className="eyebrow gold-text">SELLER WORKSPACE</div>
    <h1 className="page-title">Welcome{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}.</h1>
    <p className="muted">Your private workspace for seller verification and property listings.</p>
    <section className="seller-status-card">
      <div><span className="eyebrow gold-text">ACCOUNT REVIEW</span><h2>{status.replaceAll("_", " ")}</h2><p>{approved ? "Your seller account and phone number are verified. You can now submit properties for approval." : "Complete phone verification and submit your seller documents. Our team must approve your account before listing access is enabled."}</p></div>
      <span className={approved ? "status-pill status-approved" : "status-pill"}>{approved ? "Approved" : "Review required"}</span>
    </section>
    {!approved && <div className="portal-tile"><h3>Seller verification required</h3><p>Verify your mobile number and upload the required identity and ownership/business documents.</p><Link className="btn btn-gold" href="/dealer/onboarding">Continue seller verification →</Link></div>}
    <section className="portal-tile">
      <div className="eyebrow gold-text">MY PROPERTY LISTINGS</div>
      <h2>Your submitted properties</h2>
      {propertiesError ? <p className="auth-message">Unable to load your property listings. Please refresh or contact support.</p> :
        properties?.length ? <div className="seller-listing-list">{properties.map(item=><article className="seller-listing-row" key={item.id}>
          <div><strong>{item.title}</strong><small>{new Date(item.created_at).toLocaleDateString("en-IN")}</small>{item.rejection_reason && <p className="field-note">Review note: {item.rejection_reason}</p>}</div>
          <span className="status-pill">{item.listing_status.replaceAll("_"," ")}</span>
        </article>)}</div> : <p className="muted">You have not submitted any properties yet.</p>}
    </section>
    {approved && <SellerPropertyForm/>}
    <div className="portal-grid">
      <div className="portal-tile"><b>01</b><h3>Seller verification</h3><p>Review your submitted seller information and verification status.</p><Link className="text-link" href="/dealer/onboarding">Open verification →</Link></div>
      <div className="portal-tile"><b>02</b><h3>Buyer enquiries</h3><p>Buyer enquiries are handled through Unlock My Home. Your private phone number is not displayed publicly.</p></div>
    </div>
  </main>;
}

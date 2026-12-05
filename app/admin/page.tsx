import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import AdminReviewPanel from "@/components/AdminReviewPanel";\nimport AdminLeadManager from "@/components/AdminLeadManager";

export default async function AdminPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/admin");

  const { data: profile, error } = await supabase.from("profiles")
    .select("role,full_name")
    .eq("id", user.id)
    .maybeSingle();

  if (error || profile?.role !== "admin") redirect("/");

  const { data: sellerRows } = await supabase.from("profiles")
    .select("id,full_name,phone,seller_kind,business_name,onboarding_status")
    .in("account_type", ["owner","dealer"])
    .in("onboarding_status", ["submitted","under_review","rejected"])
    .order("created_at", { ascending: true });

  const sellerIds = (sellerRows ?? []).map(row => row.id);
  const { data: verificationRows } = sellerIds.length
    ? await supabase.from("seller_verifications").select("id,profile_id,verification_type,status,document_path").in("profile_id", sellerIds)
    : { data: [] };

  const sellers = await Promise.all((sellerRows ?? []).map(async seller => {
    const docs = await Promise.all((verificationRows ?? []).filter(doc => doc.profile_id === seller.id).map(async doc => {
      const { data } = await supabase.storage.from("property-private").createSignedUrl(doc.document_path, 300);
      return { id: doc.id, verification_type: doc.verification_type, status: doc.status, url: data?.signedUrl ?? null };
    }));
    return { ...seller, docs };
  }));

  const { data: listingRows } = await supabase.from("properties")
    .select("id,title,city,locality,property_type,price_amount,area_sq_yards,description,owner_id")
    .eq("listing_status", "pending_review")
    .order("created_at", { ascending: true });

  const listingIds = (listingRows ?? []).map(row => row.id);
  const { data: mediaRows } = listingIds.length
    ? await supabase.from("property_media").select("id,property_id,media_type,storage_path").in("property_id", listingIds)
    : { data: [] };

  const { data: enquiryRows } = await supabase.from("enquiries")
    .select("id,property_id,buyer_name,buyer_email,buyer_phone,message,status,created_at")
    .order("created_at", { ascending: false }).limit(100);
  const enquiryPropertyIds = [...new Set((enquiryRows ?? []).map(row => row.property_id))];
  const { data: enquiryProperties } = enquiryPropertyIds.length
    ? await supabase.from("properties").select("id,title").in("id", enquiryPropertyIds)
    : { data: [] };
  const enquiries = (enquiryRows ?? []).map(row => ({
    ...row,
    property_title: (enquiryProperties ?? []).find(property => property.id === row.property_id)?.title ?? "Property enquiry",
  }));
  const { data: contactRows } = await supabase.from("contact_messages")
    .select("id,sender_name,sender_email,sender_phone,enquiry_purpose,message,status,created_at")
    .order("created_at", { ascending: false }).limit(100);

  const listings = await Promise.all((listingRows ?? []).map(async listing => {
    const media = await Promise.all((mediaRows ?? []).filter(item => item.property_id === listing.id).map(async item => {
      const { data } = await supabase.storage.from("property-private").createSignedUrl(item.storage_path, 300);
      return { id: item.id, media_type: item.media_type, url: data?.signedUrl ?? null };
    }));
    return { ...listing, media };
  }));

  return <main className="container page-shell">
    <div className="eyebrow gold-text">BUSINESS CONTROL CENTRE</div>
    <h1 className="page-title">Admin <em>workspace.</em></h1>
    <p className="muted">Welcome{profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}. Review seller documents and property listings before anything is published.</p>
    <div className="portal-grid">
      <div className="portal-tile"><b>{sellers.length}</b><h3>Seller applications</h3><p>Waiting for identity, business and ownership document review.</p></div>
      <div className="portal-tile"><b>{listings.length}</b><h3>Property approvals</h3><p>Submitted property listings awaiting moderation.</p></div>
    </div>
    <AdminReviewPanel sellers={sellers} listings={listings}/>\n    <AdminLeadManager enquiries={enquiries} contacts={contactRows ?? []}/>
    <Link className="btn btn-outline" href="/">Return to website</Link>
  </main>;
}

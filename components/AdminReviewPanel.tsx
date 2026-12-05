"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Doc = { id: string; verification_type: string; status: string; url: string | null };
type Seller = { id: string; full_name: string; phone: string | null; seller_kind: string | null; business_name: string | null; onboarding_status: string; docs: Doc[] };
type Media = { id: string; media_type: string; url: string | null };
type Listing = { id: string; title: string; city: string; locality: string; property_type: string; price_amount: number; area_sq_yards: number; description: string; owner_id: string; media: Media[] };

export default function AdminReviewPanel({ sellers, listings }: { sellers: Seller[]; listings: Listing[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function reviewSeller(seller: Seller, approve: boolean) {
    setBusy(seller.id); setMessage("");
    try {
      const supabase = createClient();
      if (approve && seller.docs.length === 0) throw new Error("This seller has not uploaded any verification documents.");
      const { data: { user } } = await supabase.auth.getUser();
      const role = seller.seller_kind === "individual" ? "seller" : seller.seller_kind === "builder" ? "builder" : seller.seller_kind === "agent" ? "agent" : "dealer";
      const { error: docsError } = await supabase.from("seller_verifications").update({
        status: approve ? "approved" : "rejected",
        reviewer_id: user?.id ?? null,
        reviewer_note: approve ? "Approved by Unlock My Home admin." : "Please contact Unlock My Home for the review outcome.",
        reviewed_at: new Date().toISOString(),
      }).eq("profile_id", seller.id).eq("status", "pending");
      if (docsError) throw docsError;
      const { error } = await supabase.from("profiles").update({
        role: approve ? role : "buyer",
        dealer_status: approve ? "approved" : "suspended",
        seller_status: approve ? "approved" : "suspended",
        onboarding_status: approve ? "approved" : "rejected",
      }).eq("id", seller.id);
      if (error) throw error;
      setMessage(approve ? "Seller approved. Listing access is now enabled." : "Seller verification rejected.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Seller review could not be saved.");
    } finally { setBusy(null); }
  }

  async function reviewListing(listing: Listing, approve: boolean) {
    setBusy(listing.id); setMessage("");
    try {
      const supabase = createClient();
      if (approve) {
        const { error: mediaError } = await supabase.from("property_media").update({ is_public: true })
          .eq("property_id", listing.id).in("media_type", ["image", "video"]);
        if (mediaError) throw mediaError;
      }
      const { error } = await supabase.from("properties").update({
        listing_status: approve ? "published" : "rejected",
        admin_verified: approve,
        published_at: approve ? new Date().toISOString() : null,
        rejection_reason: approve ? null : "Please review the listing details and resubmit.",
      }).eq("id", listing.id);
      if (error) throw error;
      setMessage(approve ? "Property published. Approved photos and videos are now available to buyers." : "Property rejected and returned to the seller.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Property review could not be saved.");
    } finally { setBusy(null); }
  }

  return <div className="admin-review-panel">
    {message && <p className="auth-message" role="status">{message}</p>}
    <section className="portal-tile">
      <div className="eyebrow gold-text">SELLER VERIFICATION QUEUE</div><h2>Seller applications ({sellers.length})</h2>
      {sellers.length === 0 ? <p className="muted">No seller applications are waiting for review.</p> : sellers.map(seller=><article className="admin-review-card" key={seller.id}>
        <div><h3>{seller.full_name}</h3><p>{seller.seller_kind || "Seller"} · {seller.business_name || "Individual / no business name"}</p><p>Phone: {seller.phone || "Not provided"} · Status: {seller.onboarding_status}</p></div>
        <div className="admin-document-list">{seller.docs.map(doc=><div key={doc.id}><span>{doc.verification_type.replaceAll("_"," ")} · {doc.status}</span>{doc.url ? <a href={doc.url} target="_blank" rel="noreferrer">View secure document</a> : <small>Document unavailable</small>}</div>)}</div>
        <div className="auth-two-col"><button className="btn btn-gold" disabled={busy===seller.id || seller.docs.length===0} onClick={()=>reviewSeller(seller,true)}>Approve seller</button><button className="btn btn-outline" disabled={busy===seller.id} onClick={()=>reviewSeller(seller,false)}>Reject</button></div>
      </article>)}
    </section>
    <section className="portal-tile">
      <div className="eyebrow gold-text">PROPERTY MODERATION</div><h2>Listings awaiting approval ({listings.length})</h2>
      {listings.length === 0 ? <p className="muted">No property listings are waiting for review.</p> : listings.map(listing=><article className="admin-review-card" key={listing.id}>
        <h3>{listing.title}</h3><p>{listing.property_type.replaceAll("_"," ")} · {listing.locality}, {listing.city}</p><p>{listing.area_sq_yards} sq. yd. · ₹{Number(listing.price_amount).toLocaleString("en-IN")}</p><p>{listing.description}</p>
        <div className="admin-media-preview">{listing.media.map(media=>media.url ? media.media_type==="video" ? <video key={media.id} src={media.url} controls /> : <a key={media.id} href={media.url} target="_blank" rel="noreferrer"><img src={media.url} alt="Seller submitted property media"/></a> : null)}</div>
        <div className="auth-two-col"><button className="btn btn-gold" disabled={busy===listing.id} onClick={()=>reviewListing(listing,true)}>Approve & publish</button><button className="btn btn-outline" disabled={busy===listing.id} onClick={()=>reviewListing(listing,false)}>Reject listing</button></div>
      </article>)}
    </section>
  </div>;
}

"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type SellerKind = "individual" | "builder" | "agent" | "dealer";
type DocumentKind = "identity" | "ownership_authority" | "business" | "rera";
type Profile = { id: string; full_name: string | null; phone: string | null; phone_verified_at: string | null; account_type: string; onboarding_status: string; business_name: string | null; seller_kind: SellerKind | null; dealer_status: string };

const documentLabels: Record<DocumentKind, string> = {
  identity: "Government-issued identity proof",
  ownership_authority: "Property ownership / owner authorisation proof",
  business: "Business / agency / builder proof",
  rera: "RERA registration proof (if applicable)",
};

export default function DealerOnboardingPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sellerKind, setSellerKind] = useState<SellerKind>("dealer");
  const [businessName, setBusinessName] = useState("");
  const [phone, setPhone] = useState("");\n  const [otp, setOtp] = useState("");\n  const [otpSent, setOtpSent] = useState(false);\n  const [phoneVerified, setPhoneVerified] = useState(false);
  const [files, setFiles] = useState<Partial<Record<DocumentKind, File>>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const supabase = createClient();
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!user) { router.replace("/login?next=/dealer/onboarding"); return; }
        const { data, error } = await supabase.from("profiles")
          .select("id,full_name,phone,phone_verified_at,account_type,onboarding_status,business_name,seller_kind,dealer_status")
          .eq("id", user.id).single();
        if (error) throw error;
        if (!active) return;
        if (data.account_type !== "owner" && data.account_type !== "dealer") { router.replace("/register"); return; }
        setProfile(data as Profile);
        setBusinessName(data.business_name ?? "");
        setPhone(data.phone ?? (user.user_metadata?.phone as string | undefined) ?? "");\n        setPhoneVerified(Boolean(data.phone_verified_at));
        if (data.seller_kind) setSellerKind(data.seller_kind);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load your seller profile.");
      } finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  function canonicalPhone(value: string) {
    const digits = value.replace(/\D/g, "");
    const national = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (!/^[6-9]\d{9}$/.test(national)) throw new Error("Enter a valid 10-digit Indian mobile number.");
    return "+91" + national;
  }

  async function sendPhoneOtp() {
    setMessage("");
    try {
      const normalized = canonicalPhone(phone);
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ phone: normalized });
      if (error) {
        if (/already|registered|duplicate/i.test(error.message)) throw new Error("This phone number already exists. Please sign in with the account that uses it.");
        throw error;
      }
      setPhone(normalized);
      setOtpSent(true);
      setPhoneVerified(false);
      setMessage("OTP sent. Enter the verification code received on your mobile.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not send the OTP. Check the number and SMS configuration.");
    }
  }

  async function verifyPhoneOtp() {
    setMessage("");
    try {
      const normalized = canonicalPhone(phone);
      if (!/^\d{6}$/.test(otp.trim())) throw new Error("Enter the 6-digit OTP.");
      const supabase = createClient();
      const { error } = await supabase.auth.verifyOtp({ phone: normalized, token: otp.trim(), type: "phone_change" });
      if (error) throw error;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("Your session expired. Please sign in again.");
      const { error: profileError } = await supabase.from("profiles").update({
        phone: normalized, phone_verified_at: new Date().toISOString()
      }).eq("id", user.id);
      if (profileError) {
        if (/profiles_phone_last10_unique|duplicate key/i.test(profileError.message)) throw new Error("This phone number already exists. Please use the number linked to your account.");
        throw profileError;
      }
      setPhoneVerified(true);
      setMessage("Mobile number verified successfully.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "OTP verification failed. Please try again.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    if (!files.identity) { setMessage("Please attach an identity document to continue."); return; }
    if ((sellerKind === "dealer" || sellerKind === "agent" || sellerKind === "builder") && !files.business) {
      setMessage("Please attach a business, agency or builder proof document."); return;
    }
    if (sellerKind === "individual" && !files.ownership_authority) {
      setMessage("Please attach ownership or authorisation proof for an individual seller."); return;
    }
    setBusy(true); setMessage("");
    try {
      const supabase = createClient();
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError || !user) throw userError ?? new Error("Please sign in again.");

      const selected = Object.entries(files) as [DocumentKind, File][];
      const verificationRows: { profile_id: string; verification_type: DocumentKind; document_path: string; status: "pending" }[] = [];
      for (const [kind, file] of selected) {
        if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) throw new Error("Please upload documents as PDF, JPG or PNG files.");
        if (file.size > 20 * 1024 * 1024) throw new Error("Each document must be smaller than 20 MB.");
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-").slice(-90);
        const path = user.id + "/verification/" + crypto.randomUUID() + "-" + kind + "-" + safeName;
        const { error: uploadError } = await supabase.storage.from("property-private").upload(path, file, { upsert: false, contentType: file.type });
        if (uploadError) throw uploadError;
        verificationRows.push({ profile_id: user.id, verification_type: kind, document_path: path, status: "pending" });
      }
      if (verificationRows.length) {
        const { error: recordError } = await supabase.from("seller_verifications").insert(verificationRows);
        if (recordError) throw recordError;
      }
      const { error: profileError } = await supabase.from("profiles").update({
        phone: phone.trim(),
        business_name: businessName.trim() || null,
        seller_kind: sellerKind,
        onboarding_status: "submitted",
      }).eq("id", user.id);
      if (profileError) throw profileError;
      setMessage("Your seller details and documents have been submitted. Our team will review them. Your account cannot publish listings until approval.");
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not submit your documents. Please try again.");
    } finally { setBusy(false); }
  }

  if (loading) return <main className="auth-shell"><section className="auth-card"><p className="muted">Loading your seller profile…</p></section></main>;
  if (!profile) return <main className="auth-shell"><section className="auth-card"><h1>Seller onboarding</h1><p className="auth-message" role="alert">{message || "Please sign in to continue."}</p><Link className="btn btn-gold auth-button-link" href="/login">Go to sign in</Link></section></main>;

  const alreadySubmitted = profile.onboarding_status === "submitted" || profile.onboarding_status === "under_review" || profile.onboarding_status === "approved";
  return <main className="auth-shell seller-onboarding-shell"><section className="auth-card auth-card-wide">
    <div className="eyebrow gold-text">SELLER VERIFICATION</div>
    <h1>Build trust before you <em>list.</em></h1>
    <p className="muted">Complete your seller profile and submit the documents needed for our team to review your account.</p>
    <div className="verification-status"><span>Current review status</span><strong>{profile.onboarding_status.replaceAll("_", " ")}</strong><small>{profile.dealer_status === "approved" ? "Your dealer access is approved." : "Listings remain unavailable until an administrator approves your account."}</small></div>
    {alreadySubmitted ? <div className="auth-hint">Your onboarding has already been submitted. If you need to provide additional information, please contact Unlock My Home support. You can return to your dashboard to check your status.</div> :
    <form className="auth-form" onSubmit={submit}>
      <div className="auth-two-col">
        <label>Seller type<select value={sellerKind} onChange={e=>setSellerKind(e.target.value as SellerKind)}><option value="individual">Individual property owner</option><option value="dealer">Property dealer</option><option value="agent">Real-estate agent</option><option value="builder">Builder / developer</option></select></label>
        <label>Business / agency name (if applicable)<input value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder="Business or agency name"/></label>
      </div>
      <label>Mobile number<input type="tel" value={phone} onChange={e=>{setPhone(e.target.value);setPhoneVerified(false);setOtpSent(false);}} placeholder="+91 98765 43210" required/><small className="field-note">Your mobile number is private and is not shown on public listings.</small></label>
      <div className="auth-two-col"><button type="button" className="btn btn-outline" onClick={sendPhoneOtp} disabled={!phone.trim() || phoneVerified}>{phoneVerified ? "Mobile verified ✓" : otpSent ? "Resend OTP" : "Send OTP"}</button><label>6-digit OTP<input inputMode="numeric" maxLength={6} value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,""))} placeholder="Enter OTP" disabled={!otpSent}/></label></div>
      {otpSent && !phoneVerified && <button type="button" className="btn btn-outline" onClick={verifyPhoneOtp} disabled={otp.length!==6}>Verify mobile number</button>}
      {phoneVerified && <p className="field-note">Your mobile number is verified.</p>}
      <div className="document-upload-list">
        {(Object.keys(documentLabels) as DocumentKind[]).map(kind => <label className="document-upload" key={kind}>
          <span>{documentLabels[kind]}{(kind === "identity" || (sellerKind === "individual" && kind === "ownership_authority") || (sellerKind !== "individual" && kind === "business")) ? " *" : " (optional)"}</span>
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={e=>setFiles(current=>({...current,[kind]:e.target.files?.[0]}))}/>
          <small>{files[kind]?.name ?? "PDF, JPG or PNG · maximum 20 MB"}</small>
        </label>)}
      </div>
      <div className="privacy-note"><strong>Protect your identity:</strong> Do not upload an unmasked Aadhaar copy or share your full Aadhaar number. Use a suitable alternative ID or a properly masked document. Documents are stored in private storage for authorised review only.</div>
      <button className="btn btn-gold" disabled={busy}>{busy ? "Submitting securely…" : "Submit for verification"}</button>
    </form>}
    {message && <p className="auth-message" role="status">{message}</p>}
    <p className="demo-note">Your identity documents and phone number are not displayed publicly. Only approved property information will appear on the website.</p>
    <Link className="text-link" href="/dealer">← Back to dealer workspace</Link>
  </section></main>;
}

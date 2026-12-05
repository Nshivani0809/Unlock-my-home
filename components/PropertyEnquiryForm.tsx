"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function PropertyEnquiryForm({ propertyId, propertyTitle }: { propertyId: string; propertyTitle: string }) {
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [phone,setPhone]=useState("");
  const [message,setMessage]=useState("I am interested in " + propertyTitle + ". Please contact me with more details.");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setStatus("");
    try {
      const supabase=createClient();
      const {data:{user}}=await supabase.auth.getUser();
      const {error}=await supabase.from("enquiries").insert({
        property_id:propertyId,buyer_id:user?.id ?? null,buyer_name:name.trim(),
        buyer_email:email.trim(),buyer_phone:phone.trim() || null,message:message.trim()
      });
      if(error) throw error;
      setStatus("Thank you. Your enquiry has been sent to Unlock My Home. Our team will contact you.");
      setName("");setEmail("");setPhone("");
    } catch(error) {
      setStatus(error instanceof Error ? error.message : "We could not send your enquiry. Please try again.");
    } finally {setBusy(false);}
  }

  return <section className="portal-tile property-enquiry-panel" id="enquire">
    <div className="eyebrow gold-text">REQUEST A CALLBACK</div><h2>Interested in this property?</h2>
    <p className="muted">Send your enquiry to Unlock My Home. You do not need an account, and the seller&apos;s private phone number is never displayed.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Your name<input value={name} onChange={e=>setName(e.target.value)} required minLength={2}/></label>
      <div className="auth-two-col"><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Mobile number<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)} /></label></div>
      <label>Message<textarea value={message} onChange={e=>setMessage(e.target.value)} required minLength={10} maxLength={3000} rows={4}/></label>
      <button className="btn btn-gold" disabled={busy}>{busy ? "Sending…" : "Send enquiry"}</button>
    </form>
    {status && <p className="auth-message" role="status">{status}</p>}
  </section>;
}

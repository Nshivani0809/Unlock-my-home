"use client";

import { FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function ContactMessageForm() {
  const [name,setName]=useState("");const [phone,setPhone]=useState("");const [email,setEmail]=useState("");
  const [purpose,setPurpose]=useState("buy");const [message,setMessage]=useState("");const [consent,setConsent]=useState(false);
  const [status,setStatus]=useState("");const [busy,setBusy]=useState(false);
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();setBusy(true);setStatus("");
    try{
      const supabase=createClient();
      const {error}=await supabase.from("contact_messages").insert({
        sender_name:name.trim(),sender_phone:phone.trim()||null,sender_email:email.trim(),
        enquiry_purpose:purpose,message:message.trim(),consent_to_contact:consent
      });
      if(error)throw error;
      setStatus("Thank you. Your message has been received by Unlock My Home.");
      setName("");setPhone("");setEmail("");setPurpose("buy");setMessage("");setConsent(false);
    }catch(error){setStatus(error instanceof Error?error.message:"Your message could not be sent. Please try again.");}
    finally{setBusy(false);}
  }
  return <section className="portal-tile">
    <div className="eyebrow gold-text">SEND US A MESSAGE</div><h2>How can we help?</h2>
    <form className="auth-form" onSubmit={submit}>
      <label>Full name<input value={name} onChange={e=>setName(e.target.value)} required minLength={2}/></label>
      <div className="auth-two-col"><label>Phone number<input type="tel" value={phone} onChange={e=>setPhone(e.target.value)}/></label><label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required/></label></div>
      <label>I want to…<select value={purpose} onChange={e=>setPurpose(e.target.value)}><option value="buy">Buy a property</option><option value="sell">Sell a property</option><option value="invest">Invest</option><option value="other">Something else</option></select></label>
      <label>Message<textarea value={message} onChange={e=>setMessage(e.target.value)} required minLength={10} maxLength={3000} rows={4}/></label>
      <label className="checkbox-label"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} required/> I agree that Unlock My Home may contact me about this enquiry.</label>
      <button className="btn btn-gold" disabled={busy||!consent}>{busy?"Sending…":"Send message"}</button>
    </form>
    {status&&<p className="auth-message" role="status">{status}</p>}
  </section>;
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Enquiry={id:string;property_id:string;buyer_name:string;buyer_email:string;buyer_phone:string|null;message:string;status:string;created_at:string;property_title:string};
type Contact={id:string;sender_name:string;sender_email:string;sender_phone:string|null;enquiry_purpose:string;message:string;status:string;created_at:string};

export default function AdminLeadManager({enquiries,contacts}:{enquiries:Enquiry[];contacts:Contact[]}){
  const [busy,setBusy]=useState<string|null>(null);const [message,setMessage]=useState("");const router=useRouter();
  async function update(table:"enquiries"|"contact_messages",id:string,status:string){
    setBusy(id);setMessage("");
    try{const supabase=createClient();const {error}=await supabase.from(table).update({status}).eq("id",id);if(error)throw error;setMessage("Lead status updated.");router.refresh();}
    catch(error){setMessage(error instanceof Error?error.message:"Could not update this lead.");}
    finally{setBusy(null);}
  }
  return <div className="admin-review-panel">
    {message&&<p className="auth-message" role="status">{message}</p>}
    <section className="portal-tile"><div className="eyebrow gold-text">PROPERTY ENQUIRIES</div><h2>Buyer leads ({enquiries.length})</h2>
      {enquiries.length===0?<p className="muted">No buyer enquiries received yet.</p>:enquiries.map(item=><article className="admin-review-card" key={item.id}>
        <h3>{item.property_title}</h3><p><strong>{item.buyer_name}</strong> · {item.buyer_email} · {item.buyer_phone||"No phone provided"}</p><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString("en-IN")}</small>
        <div className="auth-two-col"><label>Lead status<select value={item.status} onChange={e=>update("enquiries",item.id,e.target.value)} disabled={busy===item.id}><option value="new">New</option><option value="contacted">Contacted</option><option value="visit_requested">Visit requested</option><option value="closed">Closed</option><option value="spam">Spam</option></select></label></div>
      </article>)}
    </section>
    <section className="portal-tile"><div className="eyebrow gold-text">CONTACT MESSAGES</div><h2>General enquiries ({contacts.length})</h2>
      {contacts.length===0?<p className="muted">No contact messages received yet.</p>:contacts.map(item=><article className="admin-review-card" key={item.id}>
        <h3>{item.sender_name} · {item.enquiry_purpose}</h3><p>{item.sender_email} · {item.sender_phone||"No phone provided"}</p><p>{item.message}</p><small>{new Date(item.created_at).toLocaleString("en-IN")}</small>
        <label>Message status<select value={item.status} onChange={e=>update("contact_messages",item.id,e.target.value)} disabled={busy===item.id}><option value="new">New</option><option value="contacted">Contacted</option><option value="closed">Closed</option><option value="spam">Spam</option></select></label>
      </article>)}
    </section>
  </div>;
}

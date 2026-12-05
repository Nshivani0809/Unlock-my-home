"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const types = [
  ["apartment", "Apartment"], ["villa", "Villa"], ["house", "Independent house"],
  ["residential_plot", "Residential plot"], ["commercial_plot", "Commercial plot"],
  ["commercial_space", "Commercial space"], ["commercial_building", "Commercial building"],
  ["industrial_land", "Industrial land"],
] as const;

export default function SellerPropertyForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState<string>("apartment");
  const [city, setCity] = useState("Hyderabad");
  const [locality, setLocality] = useState("");
  const [stateName, setStateName] = useState("Telangana");
  const [area, setArea] = useState("");
  const [price, setPrice] = useState("");
  const [bedrooms, setBedrooms] = useState("");
  const [bathrooms, setBathrooms] = useState("");
  const [builder, setBuilder] = useState("");
  const [year, setYear] = useState("");
  const [possession, setPossession] = useState("ready_to_move");
  const [gated, setGated] = useState(false);
  const [security, setSecurity] = useState("");
  const [rera, setRera] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [floorPlan, setFloorPlan] = useState<File | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setMessage("");
    if (title.trim().length < 10 || description.trim().length < 30) {
      setMessage("Enter a property title of at least 10 characters and description of at least 30 characters.");
      return;
    }
    if (!locality.trim() || Number(area) <= 0 || Number(price) <= 0) {
      setMessage("Please enter the locality, plot/built-up area and asking price.");
      return;
    }
    if (files.length === 0) {
      setMessage("Please upload at least one property photo.");
      return;
    }
    setBusy(true);
    try {
      const supabase = createClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError || !user) throw authError ?? new Error("Please sign in again.");

      const slugBase = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 65);
      const slug = slugBase + "-" + crypto.randomUUID().slice(0, 8);
      const { data: property, error: insertError } = await supabase.from("properties").insert({
        owner_id: user.id, title: title.trim(), slug, description: description.trim(),
        property_type: type, listing_status: "draft", state: stateName.trim(),
        city: city.trim(), locality: locality.trim(), area_sq_yards: Number(area),
        price_amount: Number(price), bedrooms: bedrooms ? Number(bedrooms) : null,
        bathrooms: bathrooms ? Number(bathrooms) : null,
        builder_name: builder.trim() || null, built_year: year ? Number(year) : null,
        gated_community: gated, security_details: security.trim() || null, possession_status: possession,
        rera_number: rera.trim() || null,
      }).select("id").single();
      if (insertError || !property) throw insertError ?? new Error("Property could not be created.");

      const mediaRows: { property_id: string; uploaded_by: string; storage_path: string; media_type: "image" | "video" | "document"; is_public: false; sort_order: number }[] = [];
      const selectedFiles = files.slice(0, 12);
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        const allowed = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime"];
        if (!allowed.includes(file.type)) throw new Error("Photos must be JPG, PNG or WebP. Videos must be MP4 or MOV.");
        if (file.size > 100 * 1024 * 1024) throw new Error("Each upload must be smaller than 100 MB.");
        const path = user.id + "/" + property.id + "/" + crypto.randomUUID() + "-" + file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const { error } = await supabase.storage.from("property-private").upload(path, file, { contentType: file.type, upsert: false });
        if (error) throw error;
        mediaRows.push({ property_id: property.id, uploaded_by: user.id, storage_path: path, media_type: file.type.startsWith("video/") ? "video" : "image", is_public: false, sort_order: i });
      }

      if (floorPlan) {
        if (!["application/pdf", "image/jpeg", "image/png"].includes(floorPlan.type) || floorPlan.size > 20 * 1024 * 1024) {
          throw new Error("Floor plan must be a PDF, JPG or PNG smaller than 20 MB.");
        }
        const path = user.id + "/" + property.id + "/" + crypto.randomUUID() + "-floor-plan-" + floorPlan.name.replace(/[^a-zA-Z0-9._-]/g, "-");
        const { error } = await supabase.storage.from("property-private").upload(path, floorPlan, { contentType: floorPlan.type, upsert: false });
        if (error) throw error;
        mediaRows.push({ property_id: property.id, uploaded_by: user.id, storage_path: path, media_type: "document", is_public: false, sort_order: 99 });
        const { error: floorError } = await supabase.from("properties").update({ floor_plan_path: path }).eq("id", property.id);
        if (floorError) throw floorError;
      }

      const { error: mediaError } = await supabase.from("property_media").insert(mediaRows);
      if (mediaError) throw mediaError;

      const { error: submitError } = await supabase.from("properties").update({ listing_status: "pending_review" }).eq("id", property.id);
      if (submitError) throw submitError;

      setMessage("Your property has been submitted for review. It will appear publicly only after the Unlock My Home team approves it.");
      setTitle(""); setDescription(""); setLocality(""); setArea(""); setPrice("");
      setBedrooms(""); setBathrooms(""); setBuilder(""); setYear(""); setSecurity(""); setRera("");
      form.reset();
      setFiles([]); setFloorPlan(null);
      router.refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "We could not submit this property. Please try again.");
    } finally { setBusy(false); }
  }

  return <section className="portal-tile seller-property-form">
    <div className="eyebrow gold-text">NEW PROPERTY LISTING</div>
    <h2>Add a property for sale</h2>
    <p className="muted">Your photos, videos and documents stay private until an administrator approves the listing.</p>
    <form className="auth-form" onSubmit={submit}>
      <label>Property title<input value={title} onChange={e=>setTitle(e.target.value)} minLength={10} maxLength={120} required placeholder="Example: 3 BHK apartment in Kondapur"/></label>
      <label>Property description<textarea value={description} onChange={e=>setDescription(e.target.value)} minLength={30} maxLength={5000} required rows={4} placeholder="Describe the property, condition, features and important details."/></label>
      <div className="auth-two-col">
        <label>Property type<select value={type} onChange={e=>setType(e.target.value)}>{types.map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
        <label>Builder / project name<input value={builder} onChange={e=>setBuilder(e.target.value)} placeholder="If applicable"/></label>
      </div>
      <div className="auth-two-col">
        <label>City<input value={city} onChange={e=>setCity(e.target.value)} required/></label>
        <label>Locality<input value={locality} onChange={e=>setLocality(e.target.value)} required placeholder="Kokapet, Kondapur…"/></label>
      </div>
      <div className="auth-two-col">
        <label>State<input value={stateName} onChange={e=>setStateName(e.target.value)} required/></label>
        <label>Area (square yards)<input type="number" min="1" step="0.01" value={area} onChange={e=>setArea(e.target.value)} required/></label>
      </div>
      <div className="auth-two-col">
        <label>Asking price (₹)<input type="number" min="1" step="1" value={price} onChange={e=>setPrice(e.target.value)} required/></label>
        <label>Year built<input type="number" min="1800" max="2200" value={year} onChange={e=>setYear(e.target.value)} placeholder="If applicable"/></label>
      </div>
      <div className="auth-two-col">
        <label>Bedrooms / BHK<input type="number" min="0" max="20" value={bedrooms} onChange={e=>setBedrooms(e.target.value)} placeholder="For homes"/></label>
        <label>Bathrooms<input type="number" min="0" max="20" value={bathrooms} onChange={e=>setBathrooms(e.target.value)} placeholder="For homes"/></label>
      </div>
      <label className="checkbox-label"><input type="checkbox" checked={gated} onChange={e=>setGated(e.target.checked)}/> Gated community</label>
      <label>Security details<input value={security} onChange={e=>setSecurity(e.target.value)} placeholder="Security, CCTV, access control…"/></label>
      <div className="auth-two-col"><label>Possession status<select value={possession} onChange={e=>setPossession(e.target.value)}><option value="ready_to_move">Ready to move</option><option value="under_construction">Under construction</option><option value="new_launch">New launch</option><option value="not_applicable">Not applicable</option></select></label><label>RERA registration number (if applicable)<input value={rera} onChange={e=>setRera(e.target.value)}/></label></div>
      <label>Property photos / videos<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple onChange={e=>setFiles(Array.from(e.target.files ?? []))} required/><small className="field-note">Upload up to 12 photos/videos. Maximum 100 MB each.</small></label>
      <label>Floor plan (optional)<input type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={e=>setFloorPlan(e.target.files?.[0] ?? null)}/></label>
      <button className="btn btn-gold" disabled={busy}>{busy ? "Uploading securely…" : "Submit property for approval"}</button>
    </form>
    {message && <p className="auth-message" role="status">{message}</p>}
  </section>;
}

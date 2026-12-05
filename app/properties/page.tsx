import PropertyCard from "@/components/PropertyCard";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";

export default async function PropertiesPage({ searchParams }: { searchParams: Promise<{ location?: string; type?: string; budget?: string; bhk?: string; possession?: string; rera?: string }> }) {
  const params = await searchParams;
  const supabase = await createClient();
  let query = supabase.from("properties")
    .select("id,title,slug,city,locality,property_type,area_sq_yards,price_amount,facing,road_width_ft,description")
    .eq("listing_status","published").eq("admin_verified",true)
    .order("published_at",{ascending:false});

  if (params.location?.trim()) { const term = params.location.trim().replace(/[^a-zA-Z0-9 -]/g, " "); query = query.or(`city.ilike.%${term}%,locality.ilike.%${term}%`); }
  if (params.type) query = query.eq("property_type",params.type);
  if (params.budget && Number.isFinite(Number(params.budget))) query = query.lte("price_amount",Number(params.budget));
  if (params.bhk && Number.isFinite(Number(params.bhk))) query = Number(params.bhk) >= 4 ? query.gte("bedrooms",4) : query.eq("bedrooms",Number(params.bhk));
  if (params.possession) query = query.eq("possession_status",params.possession);
  if (params.rera === "registered") query = query.not("rera_number","is",null);
  if (params.rera === "not_registered") query = query.is("rera_number",null);

  const {data: rows,error} = await query;
  const ids=(rows ?? []).map(row=>row.id);
  const {data: media}=ids.length ? await supabase.from("property_media").select("property_id,storage_path").in("property_id",ids).eq("is_public",true).eq("media_type","image").order("sort_order") : {data:[]};
  const items=await Promise.all((rows ?? []).map(async row=>{
    const first=(media ?? []).find(item=>item.property_id===row.id);
    const image=first ? await supabase.storage.from("property-private").createSignedUrl(first.storage_path,3600) : {data:null};
    return {
      id:row.id,title:row.title,slug:row.slug,city:row.city,locality:row.locality,
      property_type:row.property_type.replaceAll("_"," "),area_sq_yards:Number(row.area_sq_yards),
      price_inr:Number(row.price_amount),facing:row.facing,road_width_ft:row.road_width_ft,
      image_url:image.data?.signedUrl ?? null,verified:true,description:row.description
    };
  }));

  return <main className="container page-shell">
    <div className="eyebrow gold-text">THE PROPERTY COLLECTION</div><h1 className="page-title">Explore properties <em>for sale.</em></h1>
    <p className="muted">Explore approved apartments, villas, independent homes, residential plots and commercial spaces across Hyderabad.</p>
    <form className="filter-bar">
      <input name="location" placeholder="Search locality or city" defaultValue={params.location}/>
      <select name="type" defaultValue={params.type || ""}><option value="">All property types</option><option value="apartment">Apartment</option><option value="villa">Villa</option><option value="house">Independent Home</option><option value="residential_plot">Residential Plot</option><option value="commercial_plot">Commercial Plot</option><option value="commercial_space">Commercial Space</option><option value="commercial_building">Commercial Building</option></select>
      <select name="budget" defaultValue={params.budget || ""}><option value="">Any budget</option><option value="5000000">Up to ₹50 lakh</option><option value="10000000">Up to ₹1 crore</option><option value="20000000">Up to ₹2 crore</option><option value="50000000">Up to ₹5 crore</option></select>
      <select name="bhk" defaultValue={params.bhk || ""}><option value="">Any BHK</option><option value="1">1 BHK</option><option value="2">2 BHK</option><option value="3">3 BHK</option><option value="4">4+ BHK</option></select><select name="possession" defaultValue={params.possession || ""}><option value="">Any possession</option><option value="ready_to_move">Ready to move</option><option value="under_construction">Under construction</option><option value="new_launch">New launch</option></select><select name="rera" defaultValue={params.rera || ""}><option value="">Any RERA status</option><option value="registered">RERA registered</option><option value="not_registered">RERA number not provided</option></select>
      <button className="btn btn-gold">Apply filters</button>
    </form>
    {error ? <div className="notice"><strong>Property listings are temporarily unavailable.</strong><p>Please try again shortly.</p></div> :
      <div className="property-grid">{items.map(item=><PropertyCard key={item.id} property={item}/>)}</div>}
    {!error && items.length===0 && <div className="empty-properties"><h2>No approved properties match your search</h2><p>Try another locality, property type or budget. Only verified and approved listings are shown here.</p><Link href="/properties">Clear filters</Link></div>}
  </main>;
}

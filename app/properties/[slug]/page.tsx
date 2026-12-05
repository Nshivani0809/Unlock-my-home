import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import PropertyEnquiryForm from "@/components/PropertyEnquiryForm";
import { formatINR } from "@/lib/properties";

export default async function PropertyDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const {slug}=await params;
  const supabase=await createClient();
  const {data:property,error}=await supabase.from("properties")
    .select("id,title,slug,description,property_type,city,state,locality,area_sq_yards,area_sq_ft,price_amount,facing,road_width_ft,bedrooms,bathrooms,built_year,possession_status,gated_community,security_details,amenities,rera_number,builder_name,builder_project_name,floor_plan_path")
    .eq("slug",slug).eq("listing_status","published").eq("admin_verified",true).maybeSingle();
  if(error || !property) notFound();

  const {data:media}=await supabase.from("property_media")
    .select("id,storage_path,media_type,sort_order").eq("property_id",property.id).eq("is_public",true)
    .in("media_type",["image","video"]).order("sort_order");
  const gallery=await Promise.all((media ?? []).map(async item=>{
    const {data}=await supabase.storage.from("property-private").createSignedUrl(item.storage_path,3600);
    return {...item,url:data?.signedUrl ?? null};
  }));
  const floorPlan=property.floor_plan_path ? await supabase.storage.from("property-private").createSignedUrl(property.floor_plan_path,3600) : {data:null};
  const type=property.property_type.replaceAll("_"," ");
  return <main className="container page-shell">
    <Link className="text-link" href="/properties">← Back to properties</Link>
    <div className="property-detail-heading"><div><div className="eyebrow gold-text">{type} · {property.locality}</div><h1 className="page-title">{property.title}</h1><p className="muted">{property.locality}, {property.city}, {property.state}</p></div><span className="verified">✓ VERIFIED LISTING</span></div>
    <div className="property-detail-gallery">{gallery.map(item=>item.url ? item.media_type==="video" ? <video key={item.id} src={item.url} controls /> : <img key={item.id} src={item.url} alt={property.title}/> : null)}</div>
    <div className="property-detail-layout">
      <section className="portal-tile">
        <div className="eyebrow gold-text">PROPERTY OVERVIEW</div><h2>{formatINR(Number(property.price_amount))}</h2>
        <div className="property-detail-specs">
          <span><b>{Number(property.area_sq_yards).toLocaleString("en-IN")}</b><small>Square yards</small></span>
          {property.area_sq_ft && <span><b>{Number(property.area_sq_ft).toLocaleString("en-IN")}</b><small>Square feet</small></span>}
          {property.bedrooms !== null && <span><b>{property.bedrooms}</b><small>Bedrooms / BHK</small></span>}
          {property.bathrooms !== null && <span><b>{property.bathrooms}</b><small>Bathrooms</small></span>}
          {property.facing && <span><b>{property.facing}</b><small>Facing</small></span>}
          {property.road_width_ft && <span><b>{property.road_width_ft} ft</b><small>Road width</small></span>}
        </div>
        <h2>About this property</h2><p>{property.description}</p>
        <h2>Property details</h2><dl className="property-detail-list">
          <dt>Property type</dt><dd>{type}</dd><dt>Locality</dt><dd>{property.locality}</dd>
          {property.builder_name && <><dt>Builder</dt><dd>{property.builder_name}</dd></>}
          {property.builder_project_name && <><dt>Project</dt><dd>{property.builder_project_name}</dd></>}
          {property.built_year && <><dt>Year built</dt><dd>{property.built_year}</dd></>}\n          {property.possession_status && <><dt>Possession</dt><dd>{property.possession_status.replaceAll("_"," ")}</dd></>}
          {property.gated_community !== null && <><dt>Gated community</dt><dd>{property.gated_community ? "Yes" : "No"}</dd></>}
          {property.security_details && <><dt>Security</dt><dd>{property.security_details}</dd></>}
          {property.rera_number && <><dt>RERA number</dt><dd>{property.rera_number}</dd></>}
        </dl>
        {property.amenities?.length>0 && <><h2>Amenities</h2><ul>{property.amenities.map((item:string)=><li key={item}>{item}</li>)}</ul></>}
        {floorPlan.data?.signedUrl && <p><a className="text-link" href={floorPlan.data.signedUrl} target="_blank" rel="noreferrer">View floor plan →</a></p>}
      </section>
      <PropertyEnquiryForm propertyId={property.id} propertyTitle={property.title}/>
    </div>
  </main>;
}

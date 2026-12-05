import Link from "next/link";
import ContactMessageForm from "@/components/ContactMessageForm";
const phone = "8790158510";
export default function ContactPage() {
  return <main className="container page-shell"><div className="eyebrow gold-text">WE ARE HERE TO HELP</div><h1 className="page-title">Contact <em>us.</em></h1><p className="muted">Whether you want to buy, sell or ask a question, reach our team directly. You can contact us without creating an account.</p>
    <div className="portal-grid"><section className="portal-tile"><b>CALL US</b><h3>Speak to our team</h3><p>Call for property enquiries, seller questions or general assistance.</p><a className="btn btn-gold" href={`tel:${phone}`}>Call 8790158510</a></section><section className="portal-tile"><b>WHATSAPP</b><h3>Message us</h3><p>Send a WhatsApp message and tell us how we can help.</p><a className="btn btn-outline" href={`https://wa.me/91${phone}`} target="_blank" rel="noreferrer">WhatsApp 8790158510</a></section><section className="portal-tile"><b>EMAIL</b><h3>Write to us</h3><p>For general enquiries, email our team.</p><a className="text-link" href="mailto:hello@unlockmyhome.in">hello@unlockmyhome.in</a></section></div>
    <div className="property-detail-layout"><ContactMessageForm/><section className="portal-tile"><div className="eyebrow gold-text">HYDERABAD, TELANGANA</div><h2>Let&apos;s find the right property.</h2><p>Our team can help with buyer enquiries, seller onboarding and property information.</p><Link className="text-link" href="/properties">Browse approved properties →</Link></section></div>
  </main>;
}

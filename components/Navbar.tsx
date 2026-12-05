"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const links = [
  { label: "Home", href: "/" },
  { label: "Buy", href: "/properties" },
  { label: "New Projects", href: "/properties?category=new-projects" },
  { label: "Resale", href: "/properties?category=resale" },
  { label: "Plots", href: "/properties?type=Residential%20Plot" },
  { label: "Commercial", href: "/properties?type=Commercial%20Space" },
  { label: "Sell With Us", href: "/sell" },
  { label: "Partner With Us", href: "/partner" },
  { label: "About Us", href: "/about" },
];

export default function Navbar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [destination, setDestination] = useState("/properties");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    let client: ReturnType<typeof createClient>;
    try {
      client = createClient();
    } catch {
      return;
    }

    const syncUser = async (userId: string | null) => {
      if (!active) return;
      setSignedIn(Boolean(userId));
      if (!userId) {
        setDestination("/properties");
        return;
      }
      const { data } = await client.from("profiles").select("role,account_type").eq("id", userId).maybeSingle();
      if (!active) return;
      if (data?.role === "admin") setDestination("/admin");
      else if (data?.account_type === "dealer" || data?.account_type === "owner") setDestination("/dealer");
      else setDestination("/properties");
    };

    void client.auth.getUser().then(({ data }) => syncUser(data.user?.id ?? null));
    const { data: listener } = client.auth.onAuthStateChange((_event, session) => {
      void syncUser(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  async function signOut() {
    setBusy(true);
    try {
      const client = createClient();
      const { error } = await client.auth.signOut();
      if (error) throw error;
      setSignedIn(false);
      setOpen(false);
      router.refresh();
      router.push("/");
    } finally {
      setBusy(false);
    }
  }

  return <header className="nav-wrap">
    <nav className="nav wrap" aria-label="Main navigation">
      <Link href="/" className="brand" onClick={() => setOpen(false)}>
        <span className="brand-mark">⌂</span>
        <span><span className="brand-name">Unlock My Home</span><small>Discover · Compare · Visit · Own</small></span>
      </Link>
      <div className={`nav-links ${open ? "open" : ""}`}>
        {links.map(link => <Link key={link.label} href={link.href} onClick={() => setOpen(false)}>{link.label}</Link>)}
        {signedIn ? <Link className="mobile-login" href={destination} onClick={() => setOpen(false)}>My account</Link> : <Link className="mobile-login" href="/login" onClick={() => setOpen(false)}>Login</Link>}
      </div>
      <div className="nav-actions">
        {signedIn ? <>
          <Link className="login-link" href={destination}>My account</Link>
          <button className="login-link nav-signout" type="button" onClick={signOut} disabled={busy}>{busy ? "Signing out…" : "Sign out"}</button>
        </> : <Link className="login-link" href="/login">Login</Link>}
        {!signedIn && <Link className="btn-cta" href="/register">Get Started</Link>}
        <button className="menu-btn" type="button" aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(value => !value)}><span/><span/><span/></button>
      </div>
    </nav>
  </header>;
}

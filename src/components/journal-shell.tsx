"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, type ReactNode } from "react";
import { logout } from "../app/actions/auth";
import { JournalIcon } from "./journal-icon";
import { ThemeSelect } from "./theme-select";

const JournalDraftContext = createContext<((dirty: boolean) => void) | null>(null);

export function useJournalDraft(dirty: boolean) {
  const setDirty = useContext(JournalDraftContext);
  useEffect(() => {
    if (!dirty) return;
    setDirty?.(true);
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => {
      setDirty?.(false);
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty, setDirty]);
}

const destinations = [
  { icon: "meals", label: "Obroci" },
  { icon: "symptoms", label: "Simptomi" },
  { icon: "foods", label: "Namirnice" },
  { icon: "diet", label: "Dijeta" },
] as const;

const ProfileContext = createContext<ReactNode>(null);

export function PageHeading({ title, children }: { title: string; children?: ReactNode }) {
  const profile = useContext(ProfileContext);
  return <header className="page-heading">
    <h1>{title}</h1>
    <div className="page-actions">{children}{profile}</div>
  </header>;
}

export function JournalShell({ account, children }: { account: string; children: ReactNode }) {
  const pathname = usePathname();
  const draft = useRef(false);
  const setDirty = useCallback((dirty: boolean) => { draft.current = dirty; }, []);
  const confirmLeave = () => !draft.current || window.confirm("Odbaciti nesnimljene izmene?");
  function navigation() {
    return <nav aria-label="Glavna navigacija">
      {destinations.map(({ icon, label }) => {
        const href = `/${icon}`;
        return <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}
          aria-label={label} className="nav-link" onNavigate={event => {
            if (href !== pathname && !confirmLeave()) event.preventDefault();
          }}>
          <JournalIcon name={icon} /><span>{label}</span>
        </Link>;
      })}
    </nav>;
  }
  function profile() {
    return <div className="account">
      <p>{account}</p>
      <ThemeSelect />
      <form action={logout} onSubmit={event => {
        if (!confirmLeave()) event.preventDefault();
      }}><button className="secondary" type="submit">Odjavi se</button></form>
    </div>;
  }
  const mobileProfile = <div className="mobile-profile">
    <button type="button" className="icon-button secondary" aria-label="Profil" popoverTarget="journal-profile">
      <JournalIcon name="user" />
    </button>
    <div id="journal-profile" popover="auto" className="profile-popover" aria-label="Nalog i tema">{profile()}</div>
  </div>;
  return <div className="journal-shell" data-section={pathname.slice(1)} data-quick-add={pathname !== "/diet"}>
    <a className="skip-link" href="#main">Preskoči na sadržaj</a>
    <aside className="desktop-sidebar glass">
      <div className="brand">Tracking Food</div>{navigation()}{profile()}
    </aside>
    <main id="main" className="journal-main">
      <JournalDraftContext.Provider value={setDirty}>
        <ProfileContext.Provider value={mobileProfile}>{children}</ProfileContext.Provider>
      </JournalDraftContext.Provider>
    </main>
    <div className="mobile-navigation glass">{navigation()}</div>
  </div>;
}

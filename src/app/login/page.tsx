import { JournalIcon } from "../../components/journal-icon";
import { ThemeSelect } from "../../components/theme-select";
import { redirect } from "next/navigation";
import { auth } from "../../lib/auth";
import { loginWithGoogle } from "../actions/auth";

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const session = await auth();
  if (session?.user?.id) redirect("/");
  const { error } = await searchParams;

  return (
    <main className="login">
      <section aria-labelledby="welcome" className="login-card">
        <span className="login-icon"><JournalIcon name="meals" /></span>
        <h1 id="welcome">Tracking Food</h1>
        <p>Privatni dnevnik obroka i simptoma.</p>
        {error && <p role="alert" className="login-error">Prijava nije uspela. Pokušajte ponovo.</p>}
        <form action={loginWithGoogle}>
          <button type="submit" className="primary">Nastavi preko Google-a</button>
        </form>
        <ThemeSelect />
      </section>
    </main>
  );
}

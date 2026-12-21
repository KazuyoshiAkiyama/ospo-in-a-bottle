import Link from "next/link";
import { getLocale } from "@/src/server/locale";
import { messages } from "@/src/shared/messages";

export default async function NotFound() {
  const m = messages(await getLocale());
  return (
    <section className="card">
      <h1>{m.notFound}</h1>
      <Link href="/">{m.navHome}</Link>
    </section>
  );
}

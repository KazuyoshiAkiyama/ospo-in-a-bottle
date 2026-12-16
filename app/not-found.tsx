import Link from "next/link";

export default function NotFound() {
  return (
    <section className="card">
      <h1>見つかりません</h1>
      <Link href="/">ホームへ</Link>
    </section>
  );
}

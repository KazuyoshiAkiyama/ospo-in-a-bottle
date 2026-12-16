export function Badge({ status, children }: { status: string; children: React.ReactNode }) {
  return <span className={`badge badge-${status}`}>{children}</span>;
}

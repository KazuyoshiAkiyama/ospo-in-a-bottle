import { Icon, type IconName } from "@/components/icons";

export function Callout({
  icon = "warning",
  title,
  children,
}: {
  icon?: IconName;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <aside className="callout" role="status">
      <Icon name={icon} />
      <div>
        <strong>{title}</strong>
        {children ? <p>{children}</p> : null}
      </div>
    </aside>
  );
}

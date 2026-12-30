import Link from "next/link";
import { Icon, type IconName } from "./icons";

type Destination = { href: string; label: string };

export function RecordNav({ back, related }: {
  back: Destination;
  related?: Destination & { icon: IconName };
}) {
  return <nav className="record-nav" aria-label="Related pages">
    <Link href={back.href}><Icon name="arrow" size={17} />{back.label}</Link>
    {related && <Link className="button button-quiet" href={related.href}>
      <Icon name={related.icon} size={17} />{related.label}
    </Link>}
  </nav>;
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CartCount, CartCountProvider } from "./cart-count";
import { useContext, type ReactNode } from "react";
import { invoicesEnabled } from "../features";
import { pageRole } from "../session-recovery";
import { Icon, type IconName } from "./icons";

type NavItem = { href: string; label: string; icon: IconName };

const shopNav: NavItem[] = [
  { href: "/shop", label: "Shop", icon: "cake" },
  { href: "/events", label: "Catering", icon: "spark" },
  { href: "/orders", label: "Orders", icon: "list" },
  { href: "/cart", label: "Cart", icon: "bag" },
];

const salesNav: NavItem[] = [
  { href: "/sales", label: "Dashboard", icon: "chart" },
  { href: "/sales/profile", label: "My profile", icon: "user" },
];

const merchantNav: NavItem[] = [
  { href: "/merchant", label: "Overview", icon: "grid" },
  { href: "/merchant/work", label: "Work queue", icon: "inbox" },
  { href: "/merchant/catalog", label: "Catalogue", icon: "cake" },
  { href: "/merchant/capacity", label: "Calendar", icon: "calendar" },
  { href: "/merchant/reports", label: "Reports", icon: "chart" },
  { href: "/merchant/commissions", label: "Sales & Commissions", icon: "percent" },
];
if (invoicesEnabled) {
  merchantNav.push({ href: "/merchant/invoice-template", label: "Invoice template", icon: "list" });
}

function currentSection(path: string, href: string) {
  if (path === href) return true;
  if (href === "/merchant" || href === "/sales") return false;
  if (href === "/cart" && path === "/checkout") return true;
  if (href === "/merchant/work" && /^\/merchant\/(orders|events|charges|notices)(\/|$)/.test(path)) return true;
  return path.startsWith(href + "/");
}

function Navigation({ items, path, label }: { items: NavItem[]; path: string; label: string }) {
  const count = useContext(CartCount);
  return <nav aria-label={label} className="shell-nav">
    {items.map(item => <Link key={item.href} href={item.href} prefetch={false}
      aria-current={path === item.href ? "page" : undefined} data-active={currentSection(path, item.href) || undefined}>
      {item.href === "/cart" ? <span className="cart-nav-icon">
        <Icon name="bag" size={17} />
        {count > 0 && <span className="cart-nav-count" aria-hidden="true">{count}</span>}
      </span> : <Icon name={item.icon} size={17} />}
      <span>{item.label}{item.href === "/cart" && count > 0 && <span className="visually-hidden"> ({count} {count === 1 ? "item" : "items"})</span>}</span>
    </Link>)}
  </nav>;
}

export function SiteShell({ children, merchant = false, displayName, customerSignedIn = false }: {
  children: ReactNode;
  merchant?: boolean;
  displayName?: string | null;
  customerSignedIn?: boolean;
}) {
  const path = usePathname();
  const merchantAuth = merchant && (path === "/merchant/login" || path === "/merchant/recover");
  const workspace = merchant && !merchantAuth;
  const sales = pageRole(path) === "SALESPERSON";
  const salesAuth = path === "/sales/login" || path === "/sales/join";
  const storefront = !merchant && !sales;
  const home = workspace ? "/merchant" : sales && !salesAuth ? "/sales" : "/";
  const portal = merchant ? "Merchant portal" : sales ? "Sales portal" : null;
  const shell = <div className={workspace ? "site-shell workspace-shell" : "site-shell"}>
    <a href="#page-content" className="skip-link">Skip to content</a>
    <header className="site-header">
      <div className={sales ? "site-header-inner sales-portal" : "site-header-inner"}>
        <Link className="wordmark" href={home} aria-label={workspace ? "Gather Dessert merchant overview" : home === "/sales" ? "Gather Dessert sales dashboard" : "Gather Dessert home"}>
          <span className="wordmark-icon"><img src="/gather-dessert-logo.webp" alt="" width={360} height={237} /></span>
          <span>Gather Dessert{portal && <small>{portal}</small>}</span>
        </Link>
        {storefront && <Navigation items={shopNav} path={path} label="Storefront" />}
        {sales && !salesAuth && <Navigation items={salesNav} path={path} label="Sales navigation" />}
        {(merchant || salesAuth) && <div className="site-header-actions">
          <Link href="/" className="button button-quiet">Storefront <Icon name="arrow" size={15} /></Link>
          {workspace && <Link href="/merchant/profile" className="customer-display-name" aria-label="My account">
            <Icon name="user" size={17} /><span>My account</span>
          </Link>}
        </div>}
        {storefront && customerSignedIn && path !== "/login" && <Link className="customer-display-name" href="/profile" aria-label="My account">
          <Icon name="user" size={17} /><span>{displayName ? "Hi, " + displayName : "My account"}</span>
        </Link>}
        {storefront && !customerSignedIn && path === "/" && <Link className="button button-quiet site-sign-in" href="/login">Sign in</Link>}
      </div>
    </header>
    {workspace && <div className="workspace-navigation">
      <div className="workspace-navigation-inner">
        <p className="eyebrow">Operations</p>
        <Navigation items={merchantNav} path={path} label="Merchant navigation" />
      </div>
    </div>}
    <div className="shell-body">
      <div id="page-content" className="page-content" tabIndex={-1}>{children}</div>
    </div>
    <footer className="site-footer">
      <span>Gather Dessert</span>
      {storefront ? <nav aria-label="Staff sign-in">
        <Link href="/sales/login">Salesperson sign-in</Link>
        <Link href="/merchant/login">Merchant sign-in</Link>
      </nav> : <Link href="/">Customer storefront</Link>}
    </footer>
  </div>;
  return storefront && customerSignedIn ? <CartCountProvider>{shell}</CartCountProvider> : shell;
}

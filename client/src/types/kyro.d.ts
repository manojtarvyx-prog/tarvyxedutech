import "react";

declare global {
  interface Window {
    __KYRO_API_BASE__?: string;
    __KYRO_ASSET_BASE__?: string;
    __KYRO_NAVIGATE__?: (href: string) => void;
    __KYRO_ACCOUNT__?: { role: string; id: number | string } | null;
  }

  namespace JSX {
    interface IntrinsicElements {
      "kyro-assistant": React.DetailedHTMLProps<
        React.HTMLAttributes<HTMLElement> & { portal?: string; account?: string | number },
        HTMLElement
      >;
      "kyro-hero": React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement>;
    }
  }
}

export function openKyro(tab: "Chat" | "Today" | "Plans" | "Pages" = "Chat"): boolean {
  const el = document.querySelector("kyro-assistant") as (HTMLElement & { open?: (t?: string) => void }) | null;
  if (el?.open) {
    el.open(tab);
    return true;
  }
  return false;
}

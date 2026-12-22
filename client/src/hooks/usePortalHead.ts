import { useEffect } from "react";

/** Ensures the exact existing TarvyX stylesheets are loaded in identical cascade order. */
export function useStylesheets(hrefs: string[]) {
  const key = hrefs.join("|");
  useEffect(() => {
    const added: HTMLLinkElement[] = [];
    for (const href of hrefs) {
      if (document.querySelector(`link[rel="stylesheet"][href="${href}"]`)) continue;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.setAttribute("data-tx-style", "1");
      document.head.appendChild(link);
      added.push(link);
    }
    return () => {
      for (const l of added) l.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
}

export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}

export function useBodyClass(className: string) {
  useEffect(() => {
    if (!className) return;
    const classes = className.split(/\s+/).filter(Boolean);
    document.body.classList.add(...classes);
    return () => {
      document.body.classList.remove(...classes);
    };
  }, [className]);
}

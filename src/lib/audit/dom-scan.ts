export type DomIssue = {
  rule: string;
  severity: "critical" | "high" | "medium" | "low" | "info";
  category: "accessibility" | "content" | "functional" | "security";
  message: string;
  selector: string;
  evidence?: string;
};

/** Runs inside the page. Keep this self-contained. */
export function collectDomIssues(): DomIssue[] {
  const issues: DomIssue[] = [];
  const seen = new Set<string>();

  function add(issue: DomIssue) {
    const key = `${issue.rule}|${issue.selector}|${issue.message}`;
    if (seen.has(key)) return;
    seen.add(key);
    issues.push(issue);
  }

  function cssPath(el: Element) {
    if (el.id) return `#${cssEscape(el.id)}`;
    const parts: string[] = [];
    let node: Element | null = el;
    while (node && parts.length < 4) {
      const tag = node.tagName.toLowerCase();
      const parent: Element | null = node.parentElement;
      if (!parent) {
        parts.unshift(tag);
        break;
      }
      const siblings = Array.from(parent.children).filter(
        (child) => child.tagName === node!.tagName,
      );
      const index = siblings.indexOf(node) + 1;
      parts.unshift(
        siblings.length > 1 ? `${tag}:nth-of-type(${index})` : tag,
      );
      node = parent;
    }
    return parts.join(" > ");
  }

  function cssEscape(value: string) {
    return value.replace(/([^\w-])/g, "\\$1");
  }

  function accessibleName(el: Element) {
    const aria = el.getAttribute("aria-label")?.trim();
    if (aria) return aria;
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const text = labelledBy
        .split(/\s+/)
        .map((id) => document.getElementById(id)?.textContent?.trim() ?? "")
        .join(" ")
        .trim();
      if (text) return text;
    }
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      if (el.labels && el.labels.length > 0) {
        return Array.from(el.labels)
          .map((label) => label.innerText.trim())
          .join(" ")
          .trim();
      }
      if (el.placeholder) return el.placeholder;
    }
    if (el instanceof HTMLImageElement) return el.alt?.trim() ?? "";
    return (el.textContent ?? "").replace(/\s+/g, " ").trim();
  }

  if (!document.documentElement.getAttribute("lang")) {
    add({
      rule: "html-has-lang",
      severity: "medium",
      category: "accessibility",
      message: "The root <html> element has no lang attribute.",
      selector: "html",
    });
  }

  if (!document.title.trim()) {
    add({
      rule: "document-title",
      severity: "medium",
      category: "content",
      message: "This page has an empty document title.",
      selector: "title",
    });
  }

  const headings = Array.from(document.querySelectorAll("h1,h2,h3,h4,h5,h6"));
  if (!document.querySelector("h1")) {
    add({
      rule: "page-has-heading-one",
      severity: "medium",
      category: "accessibility",
      message: "No h1 heading on the page.",
      selector: "body",
    });
  }
  let previousLevel = 0;
  for (const heading of headings) {
    const level = Number(heading.tagName[1]);
    if (previousLevel && level > previousLevel + 1) {
      add({
        rule: "heading-order",
        severity: "low",
        category: "accessibility",
        message: `Heading level skipped: ${heading.tagName} follows h${previousLevel}.`,
        selector: cssPath(heading),
        evidence: heading.textContent?.trim().slice(0, 80),
      });
    }
    previousLevel = level;
  }

  document.querySelectorAll("img").forEach((img) => {
    const alt = img.getAttribute("alt");
    if (alt === null) {
      add({
        rule: "image-alt",
        severity: "high",
        category: "accessibility",
        message: "Image is missing an alt attribute.",
        selector: cssPath(img),
        evidence: img.getAttribute("src") ?? "",
      });
    }
    if (img.naturalWidth === 0 && img.getAttribute("src")) {
      add({
        rule: "broken-image",
        severity: "high",
        category: "content",
        message: "Image failed to load.",
        selector: cssPath(img),
        evidence: img.getAttribute("src") ?? "",
      });
    }
  });

  document
    .querySelectorAll("input, textarea, select")
    .forEach((control) => {
      if (!(control instanceof HTMLElement)) return;
      if (
        control instanceof HTMLInputElement &&
        ["hidden", "submit", "button", "image"].includes(control.type)
      ) {
        return;
      }
      if (!accessibleName(control)) {
        add({
          rule: "label-control",
          severity: "high",
          category: "accessibility",
          message: "Form control has no accessible name.",
          selector: cssPath(control),
          evidence: `${control.tagName.toLowerCase()}${
            control instanceof HTMLInputElement ? `[type=${control.type}]` : ""
          }`,
        });
      }
    });

  document.querySelectorAll("button, [role='button'], a").forEach((el) => {
    const name = accessibleName(el);
    if (!name) {
      add({
        rule: "control-name",
        severity: "high",
        category: "accessibility",
        message: "Interactive control has no accessible name.",
        selector: cssPath(el),
        evidence: el.outerHTML.slice(0, 160),
      });
    }
  });

  document.querySelectorAll("a[href]").forEach((anchor) => {
    const href = anchor.getAttribute("href") ?? "";
    if (href.trim() === "" || href === "#") {
      add({
        rule: "empty-link",
        severity: "low",
        category: "functional",
        message: "Link has an empty or placeholder href.",
        selector: cssPath(anchor),
      });
    }
    if (
      anchor.getAttribute("target") === "_blank" &&
      !`${anchor.getAttribute("rel") ?? ""}`.includes("noopener")
    ) {
      add({
        rule: "link-noopener",
        severity: "low",
        category: "security",
        message: "target=_blank without rel=noopener.",
        selector: cssPath(anchor),
        evidence: href,
      });
    }
  });

  const ids = new Map<string, Element[]>();
  document.querySelectorAll("[id]").forEach((el) => {
    const id = el.id;
    if (!id) return;
    const list = ids.get(id) ?? [];
    list.push(el);
    ids.set(id, list);
  });
  ids.forEach((elements, id) => {
    if (elements.length > 1) {
      add({
        rule: "duplicate-id",
        severity: "medium",
        category: "accessibility",
        message: `Duplicate id "${id}" found ${elements.length} times.`,
        selector: `#${cssEscape(id)}`,
      });
    }
  });

  const textNodes = Array.from(
    document.querySelectorAll("p, span, a, button, label, li, h1, h2, h3, h4"),
  );
  for (const el of textNodes) {
    if (!(el instanceof HTMLElement)) continue;
    const text = el.innerText.trim();
    if (text.length < 4 || text.length > 180) continue;
    const style = getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") continue;
    const fg = parseColor(style.color);
    const bg = nearestBackground(el);
    if (!fg || !bg) continue;
    const ratio = contrastRatio(fg, bg);
    if (ratio < 3) {
      add({
        rule: "color-contrast",
        severity: "medium",
        category: "accessibility",
        message: `Text contrast is ${ratio.toFixed(2)}:1 (needs 4.5:1 for body text).`,
        selector: cssPath(el),
        evidence: text.slice(0, 80),
      });
    }
  }

  document.querySelectorAll("div, span").forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    if (el.closest("a, button, [role='button'], label, summary")) return;
    const style = getComputedStyle(el);
    if (style.cursor !== "pointer") return;
    const text = el.innerText.trim();
    const marked = el.getAttribute("data-clickable") === "true";
    const looksLikeAction =
      /^(new|create|save|delete|send|submit|add|edit|share)\b/i.test(text);
    if (!marked && !looksLikeAction) return;
    add({
      rule: "clickable-non-semantic",
      severity: "high",
      category: "accessibility",
      message:
        "Clickable element is not a button or link, so keyboard and screen reader users cannot use it.",
      selector: cssPath(el),
      evidence: text.slice(0, 80),
    });
  });

  document.querySelectorAll("a, button, [role='button']").forEach((el) => {
    if (!(el instanceof HTMLElement)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const minSide = Math.min(rect.width, rect.height);
    if (minSide >= 18) return;
    add({
      rule: "target-size",
      severity: "low",
      category: "accessibility",
      message: `Hit target is ${Math.round(rect.width)}×${Math.round(rect.height)}px (recommend 24×24px minimum).`,
      selector: cssPath(el),
      evidence: el.innerText.trim().slice(0, 40),
    });
  });

  document.querySelectorAll("form").forEach((form) => {
    const controls = form.querySelectorAll("input, textarea, select");
    const required = form.querySelectorAll("[required]");
    if (controls.length > 0 && required.length === 0) {
      add({
        rule: "form-required",
        severity: "medium",
        category: "functional",
        message:
          "Form has no required fields. Empty submits may be accepted without validation.",
        selector: cssPath(form),
      });
    }
  });

  return issues;

  function parseColor(value: string): [number, number, number] | null {
    const match = value.match(
      /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)(?:[,\s/]+([\d.]+))?/,
    );
    if (!match) return null;
    if (match[4] !== undefined && Number(match[4]) === 0) return null;
    return [Number(match[1]), Number(match[2]), Number(match[3])];
  }

  function nearestBackground(el: HTMLElement): [number, number, number] | null {
    let node: HTMLElement | null = el;
    while (node) {
      const color = parseColor(getComputedStyle(node).backgroundColor);
      if (color) return color;
      node = node.parentElement;
    }
    return [255, 255, 255];
  }

  function contrastRatio(
    fg: [number, number, number],
    bg: [number, number, number],
  ) {
    const L1 = relativeLuminance(fg);
    const L2 = relativeLuminance(bg);
    const light = Math.max(L1, L2);
    const dark = Math.min(L1, L2);
    return (light + 0.05) / (dark + 0.05);
  }

  function relativeLuminance([r, g, b]: [number, number, number]) {
    const conv = (channel: number) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * conv(r) + 0.7152 * conv(g) + 0.0722 * conv(b);
  }
}

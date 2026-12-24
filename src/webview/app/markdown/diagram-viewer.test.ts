import { describe, expect, it } from "bun:test";
import { capAtOwnWidth, prepareModalSvg } from "./diagram-viewer.tsx";

describe("prepareModalSvg", () => {
  it("safely handles server / non-DOM environments", () => {
    expect(() => prepareModalSvg({} as HTMLElement)).not.toThrow();
  });

  it("updates SVG attributes and styles on a mock element", () => {
    const styles: Record<string, string> = {};
    const attrs: Record<string, string> = { width: "800", height: "600" };
    const mockSvg = {
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = v;
      },
      getBoundingClientRect: () => ({ width: 800, height: 600 }),
      style: styles,
    };
    const mockContainer = {
      querySelector: (selector: string) => (selector === "svg" ? mockSvg : null),
    } as unknown as HTMLElement;

    prepareModalSvg(mockContainer);

    expect(attrs.viewBox).toBe("0 0 800 600");
    expect(styles.maxWidth).toBe("100%");
    expect(styles.maxHeight).toBe("100%");
    expect(styles.width).toBe("100%");
    expect(styles.height).toBe("100%");
  });
});

describe("capAtOwnWidth", () => {
  const capped = (viewBox: string | null, maxWidth = "") => {
    const svg = { getAttribute: () => viewBox, style: { maxWidth } };
    capAtOwnWidth({ querySelector: () => svg } as unknown as HTMLElement);
    return svg.style.maxWidth;
  };

  it("caps a drawing that only gives its size in the viewBox", () => {
    expect(capped("0 0 92 416")).toBe("92px");
  });

  it("leaves a drawing alone that has its own cap, or no size at all", () => {
    expect(capped("0 0 656 64", "600px")).toBe("600px");
    expect(capped(null)).toBe("");
  });
});

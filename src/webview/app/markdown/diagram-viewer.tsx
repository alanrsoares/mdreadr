import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";
import { IconButton } from "@astryxdesign/core/IconButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExpandIcon, MinusIcon, PlusIcon, RefreshIcon } from "../icons.tsx";
import { MermaidBlock as DiagramFrame } from "../ui/layout.tsx";

export type DiagramState = "loading" | "ready" | "error";

export type DiagramViewerProps = {
  state: DiagramState;
  svgContent: string | null;
  errorMessage: string | null;
  /** e.g. "Mermaid Diagram" / "D2 Diagram" — used for aria labels + dialog title. */
  label: string;
};

/** Prepares SVG for full-screen view by ensuring viewBox exists and overriding restrictive inline dimensions. */
export function prepareModalSvg(container: HTMLElement) {
  if (!container?.querySelector) return;
  const svg = container.querySelector("svg");
  if (!svg) return;

  if (!svg.getAttribute("viewBox")) {
    const w = svg.getAttribute("width") || svg.getBoundingClientRect().width;
    const h = svg.getAttribute("height") || svg.getBoundingClientRect().height;
    const numW = parseFloat(String(w));
    const numH = parseFloat(String(h));
    if (!Number.isNaN(numW) && !Number.isNaN(numH) && numW > 0 && numH > 0) {
      svg.setAttribute("viewBox", `0 0 ${numW} ${numH}`);
    }
  }

  svg.style.maxWidth = "100%";
  svg.style.maxHeight = "100%";
  svg.style.width = "100%";
  svg.style.height = "100%";
}

/** Keeps a small drawing from being blown up to the whole column. Mermaid caps
 *  its own; D2 gives its size in the `viewBox` only. */
export function capAtOwnWidth(container: HTMLElement) {
  const svg = container.querySelector("svg");
  const width = Number(svg?.getAttribute("viewBox")?.split(" ")[2]);
  if (svg && !svg.style.maxWidth && width > 0) svg.style.maxWidth = `${width}px`;
}

/** Shared zoom/pan/modal chrome around a rendered diagram SVG. */
export function DiagramViewer({ state, svgContent, errorMessage, label }: DiagramViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const modalContainerRef = useRef<HTMLDivElement>(null);

  // Inline zoom/pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const initialPan = useRef({ x: 0, y: 0 });

  // Modal state
  const [isExpanded, setIsExpanded] = useState(false);
  const [modalZoom, setModalZoom] = useState(1);
  const [modalPan, setModalPan] = useState({ x: 0, y: 0 });
  const [isModalDragging, setIsModalDragging] = useState(false);
  const modalDragStart = useRef({ x: 0, y: 0 });
  const modalInitialPan = useRef({ x: 0, y: 0 });

  // Hover state for showing toolbar
  const [isHovered, setIsHovered] = useState(false);

  // Sync SVG content to container
  useEffect(() => {
    if (state === "ready" && svgContent && containerRef.current) {
      containerRef.current.innerHTML = svgContent;
      capAtOwnWidth(containerRef.current);
    }
  }, [state, svgContent]);

  // Sync SVG content to modal container & prepare scaling
  useEffect(() => {
    if (isExpanded && svgContent && modalContainerRef.current) {
      modalContainerRef.current.innerHTML = svgContent;
      prepareModalSvg(modalContainerRef.current);
    }
  }, [isExpanded, svgContent]);

  // Zoom helpers
  const zoomIn = useCallback(() => setZoom((z) => Math.min(z * 1.25, 8)), []);
  const zoomOut = useCallback(() => setZoom((z) => Math.max(z / 1.25, 0.2)), []);
  const reset = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const modalZoomIn = useCallback(() => setModalZoom((z) => Math.min(z * 1.25, 8)), []);
  const modalZoomOut = useCallback(() => setModalZoom((z) => Math.max(z / 1.25, 0.2)), []);
  const modalReset = useCallback(() => {
    setModalZoom(1);
    setModalPan({ x: 0, y: 0 });
  }, []);

  // Dragging handlers (Inline)
  const handleMouseDown = (e: React.MouseEvent) => {
    if (state !== "ready") return;
    e.preventDefault();
    setIsDragging(true);
    dragStart.current = { x: e.clientX, y: e.clientY };
    initialPan.current = { ...pan };
  };

  useEffect(() => {
    if (!isDragging) return;
    const handleWindowMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - dragStart.current.x;
      const dy = e.clientY - dragStart.current.y;
      setPan({
        x: initialPan.current.x + dx,
        y: initialPan.current.y + dy,
      });
    };
    const handleWindowMouseUp = () => setIsDragging(false);

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseUp);
    };
  }, [isDragging]);

  // Wheel Zoom handler (Inline)
  const handleWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const zoomFactor = 1.1;
      if (e.deltaY < 0) {
        setZoom((z) => Math.min(z * zoomFactor, 8));
      } else {
        setZoom((z) => Math.max(z / zoomFactor, 0.2));
      }
    }
  };

  // Dragging handlers (Modal)
  const handleModalMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsModalDragging(true);
    modalDragStart.current = { x: e.clientX, y: e.clientY };
    modalInitialPan.current = { ...modalPan };
  };

  useEffect(() => {
    if (!isModalDragging) return;
    const handleWindowMouseMove = (e: MouseEvent) => {
      const dx = e.clientX - modalDragStart.current.x;
      const dy = e.clientY - modalDragStart.current.y;
      setModalPan({
        x: modalInitialPan.current.x + dx,
        y: modalInitialPan.current.y + dy,
      });
    };
    const handleWindowMouseUp = () => setIsModalDragging(false);

    window.addEventListener("mousemove", handleWindowMouseMove);
    window.addEventListener("mouseup", handleWindowMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleWindowMouseMove);
      window.removeEventListener("mouseup", handleWindowMouseUp);
    };
  }, [isModalDragging]);

  // Keyboard navigation for Modal view
  useEffect(() => {
    if (!isExpanded) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
      ) {
        return;
      }

      if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        modalZoomIn();
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        modalZoomOut();
      } else if (e.key === "0" || e.key === "r" || e.key === "R") {
        e.preventDefault();
        modalReset();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setModalPan((p) => ({ ...p, x: p.x + 40 }));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setModalPan((p) => ({ ...p, x: p.x - 40 }));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setModalPan((p) => ({ ...p, y: p.y + 40 }));
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setModalPan((p) => ({ ...p, y: p.y - 40 }));
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isExpanded, modalReset, modalZoomIn, modalZoomOut]);

  // Wheel Zoom / Trackpad Pan handler (Modal)
  const handleModalWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const zoomFactor = 1.1;
      if (e.deltaY < 0) {
        setModalZoom((z) => Math.min(z * zoomFactor, 8));
      } else {
        setModalZoom((z) => Math.max(z / zoomFactor, 0.2));
      }
    } else {
      setModalPan((p) => ({
        x: p.x - e.deltaX,
        y: p.y - e.deltaY,
      }));
    }
  };

  // Double click toggle zoom
  const handleModalDoubleClick = () => {
    if (modalZoom !== 1 || modalPan.x !== 0 || modalPan.y !== 0) {
      modalReset();
    } else {
      setModalZoom(2.5);
    }
  };

  return (
    <>
      <section
        className="group relative overflow-hidden rounded-(--radius-container) border border-(--color-border) bg-(--color-background-surface)"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => {
          setIsHovered(false);
          setIsDragging(false);
        }}
        aria-label={label}
      >
        {state === "ready" && (isHovered || isDragging) && (
          <div className="absolute top-2 right-2 z-10 flex items-center gap-1 rounded-(--radius-inner) border border-(--color-border) bg-(--color-background-popover) p-1 shadow-(--shadow-low)">
            <IconButton
              icon={<PlusIcon className="h-4 w-4" />}
              label="Zoom In"
              tooltip="Zoom In"
              variant="ghost"
              size="sm"
              onClick={zoomIn}
            />
            <IconButton
              icon={<MinusIcon className="h-4 w-4" />}
              label="Zoom Out"
              tooltip="Zoom Out"
              variant="ghost"
              size="sm"
              onClick={zoomOut}
            />
            <IconButton
              icon={<RefreshIcon className="h-4 w-4" />}
              label="Reset Zoom"
              tooltip="Reset Zoom"
              variant="ghost"
              size="sm"
              onClick={reset}
            />
            <div className="mx-1 h-4 w-px bg-(--color-border)" />
            <IconButton
              icon={<ExpandIcon className="h-4 w-4" />}
              label="Expand to Fullscreen"
              tooltip="Expand to Fullscreen"
              variant="ghost"
              size="sm"
              onClick={() => {
                setModalZoom(1);
                setModalPan({ x: 0, y: 0 });
                setIsExpanded(true);
              }}
            />
          </div>
        )}

        {state === "ready" && (isHovered || isDragging) && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 rounded-(--radius-inner) bg-(--color-background-muted) px-1.5 py-0.5 text-[10px] text-(--color-text-secondary)">
            {isDragging ? "Panning…" : "Drag to pan • Cmd/Ctrl + Scroll to zoom"}
          </div>
        )}

        <DiagramFrame
          aria-busy={state === "loading"}
          className="relative flex min-h-37.5 cursor-grab items-center justify-center select-none active:cursor-grabbing"
          onMouseDown={handleMouseDown}
          onWheel={handleWheel}
        >
          {state === "loading" ? (
            <span className="reader-mermaid-status">Rendering diagram…</span>
          ) : null}
          {state === "error" ? (
            <span className="reader-mermaid-status reader-mermaid-status-error" role="alert">
              {errorMessage ?? "Diagram failed to render"}
            </span>
          ) : null}
          <div
            ref={containerRef}
            hidden={state !== "ready"}
            // Full width, because the drawing is sized as a share of this box:
            // a box that shrinks to its content shows every drawing 300px wide.
            className="w-full transition-transform duration-75 ease-out [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:w-full [&>svg]:max-w-full"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: "center center",
            }}
          />
        </DiagramFrame>
      </section>

      <Dialog isOpen={isExpanded} onOpenChange={setIsExpanded} variant="fullscreen">
        <DialogHeader
          title={`${label} View`}
          subtitle={`Zoom: ${Math.round(modalZoom * 100)}%`}
          onOpenChange={setIsExpanded}
          endContent={
            <div className="flex items-center gap-1 rounded-(--radius-inner) border border-(--color-border) bg-(--color-background-muted) p-1">
              <IconButton
                icon={<PlusIcon className="h-4 w-4" />}
                label="Zoom In"
                tooltip="Zoom In (+)"
                variant="ghost"
                size="sm"
                onClick={modalZoomIn}
              />
              <IconButton
                icon={<MinusIcon className="h-4 w-4" />}
                label="Zoom Out"
                tooltip="Zoom Out (-)"
                variant="ghost"
                size="sm"
                onClick={modalZoomOut}
              />
              <IconButton
                icon={<RefreshIcon className="h-4 w-4" />}
                label="Reset View"
                tooltip="Reset View (0)"
                variant="ghost"
                size="sm"
                onClick={modalReset}
              />
            </div>
          }
        />

        <div
          className="relative flex min-h-0 flex-1 cursor-grab items-center justify-center overflow-hidden p-6 select-none active:cursor-grabbing sm:p-8"
          onMouseDown={handleModalMouseDown}
          onDoubleClick={handleModalDoubleClick}
          onWheel={handleModalWheel}
          role="application"
          aria-label="Interactive Diagram Canvas"
        >
          <div
            ref={modalContainerRef}
            className="flex h-full w-full items-center justify-center transition-transform duration-75 ease-out [&>svg]:h-full! [&>svg]:max-h-full! [&>svg]:w-full! [&>svg]:max-w-full! [&>svg]:overflow-visible"
            style={{
              transform: `translate(${modalPan.x}px, ${modalPan.y}px) scale(${modalZoom})`,
              transformOrigin: "center center",
            }}
          />

          <div className="pointer-events-none absolute bottom-4 left-4 z-10 rounded-(--radius-inner) border border-(--color-border) bg-(--color-background-popover) px-2.5 py-1 text-xs text-(--color-text-secondary) shadow-(--shadow-low)">
            {isModalDragging
              ? "Panning…"
              : modalZoom === 1 && modalPan.x === 0 && modalPan.y === 0
                ? "Fitted to screen • Drag or scroll to pan • +/- to zoom • Double-click to expand"
                : `Zoom: ${Math.round(modalZoom * 100)}% • Double-click or press 0 to reset`}
          </div>
        </div>
      </Dialog>
    </>
  );
}

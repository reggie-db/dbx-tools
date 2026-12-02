/** Reactive element dimensions backed by one ResizeObserver. */

import { useEffect, useState, type RefObject } from "react";

/** Current content-box dimensions for an observed element. */
export interface ElementSize {
  readonly width: number;
  readonly height: number;
}

const EMPTY_SIZE: ElementSize = { width: 0, height: 0 };

/** Observe an element and return its latest non-negative content-box size. */
export function useElementSize(ref: RefObject<HTMLElement | null>): ElementSize {
  const [size, setSize] = useState<ElementSize>(EMPTY_SIZE);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const update = (width: number, height: number) => {
      if (width < 0 || height < 0) return;
      setSize((current) =>
        current.width === width && current.height === height ? current : { width, height },
      );
    };
    update(element.clientWidth, element.clientHeight);
    const observer = new ResizeObserver((entries) => {
      const bounds = entries[0]?.contentRect;
      update(bounds?.width ?? element.clientWidth, bounds?.height ?? element.clientHeight);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

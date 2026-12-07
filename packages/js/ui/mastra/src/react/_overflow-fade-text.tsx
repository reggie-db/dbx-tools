import {
  type ComponentPropsWithoutRef,
  type CSSProperties,
  useEffect,
  useRef,
  useState,
} from "react";

interface OverflowFadeState {
  overflow: boolean;
  overflowWithActions: boolean;
}

/** Determine whether text reaches the normal edge or an overlaid action area. */
export const overflowFadeState = (
  contentWidth: number,
  visibleWidth: number,
  actionInset: number,
): OverflowFadeState => ({
  overflow: contentWidth > visibleWidth + 1,
  overflowWithActions: contentWidth > Math.max(0, visibleWidth - actionInset) + 1,
});

interface OverflowFadeTextProps extends ComponentPropsWithoutRef<"span"> {
  /** Width occupied by actions that overlay the text on hover. */
  actionInset?: number;
}

/** Text that exposes fade state only when its rendered content reaches an edge. */
export const OverflowFadeText = ({
  actionInset = 0,
  children,
  style,
  ...props
}: OverflowFadeTextProps) => {
  const textRef = useRef<HTMLSpanElement>(null);
  const [fadeState, setFadeState] = useState<OverflowFadeState>({
    overflow: false,
    overflowWithActions: false,
  });

  useEffect(() => {
    const text = textRef.current;
    if (!text) return;

    const update = () => {
      const next = overflowFadeState(text.scrollWidth, text.clientWidth, actionInset);
      setFadeState((current) =>
        current.overflow === next.overflow &&
        current.overflowWithActions === next.overflowWithActions
          ? current
          : next,
      );
    };

    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(text);
    return () => observer.disconnect();
  }, [actionInset, children]);

  return (
    <span
      {...props}
      ref={textRef}
      data-overflow={fadeState.overflow || undefined}
      data-overflow-with-actions={fadeState.overflowWithActions || undefined}
      style={
        {
          ...style,
          "--aui-overflow-action-inset": `${actionInset}px`,
        } as CSSProperties
      }
    >
      {children}
    </span>
  );
};

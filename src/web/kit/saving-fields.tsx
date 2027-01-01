import { type ReactNode, useLayoutEffect, useRef } from "react";

/** Disable the group, not individual fields: pickers and line buttons count too. Keep the
 * submit button outside so a keyboard user can stay on it. */
export function SavingFields({ busy, children }: { busy: boolean; children: ReactNode }) {
  const group = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => {
    const fields = group.current;
    if (!fields || !busy) return;
    const focus = document.activeElement;
    fields.disabled = true;
    return () => {
      fields.disabled = false;
      if (focus instanceof HTMLElement && fields.contains(focus))
        focus.focus({ preventScroll: true });
    };
  }, [busy]);
  return (
    <fieldset ref={group} style={{ display: "contents" }}>
      {children}
    </fieldset>
  );
}

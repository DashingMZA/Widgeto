import { useEffect, useState, type ReactNode } from "react";

/** Asks once more in place: the first click arms it, the second one does it. */
export function ConfirmButton({
  onConfirm,
  confirm,
  children,
}: {
  onConfirm: () => void;
  /** what it says once armed */
  confirm: string;
  children: ReactNode;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);

  return (
    <button
      className="btn btn-danger"
      data-armed={armed}
      onBlur={() => setArmed(false)}
      onClick={() => {
        if (armed) onConfirm();
        setArmed(!armed);
      }}
    >
      {armed ? confirm : children}
    </button>
  );
}

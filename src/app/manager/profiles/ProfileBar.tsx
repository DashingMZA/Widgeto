import { memo, useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { Bookmark, Briefcase, Check, Ellipsis, Gamepad2, Pencil, Plus, Save, Target, Trash2, X } from "lucide-react";
import { useApp } from "@/app/manager/store";
import { cn } from "@/app/manager/ui/cn";
import { useT } from "@/app/manager/i18n";

/** The built-ins are named in the UI's language; saved ones keep what the user typed. */
const BUILTIN_NAME = { work: "Work", focus: "Focus", gaming: "Gaming" } as const;

const BUILTIN_ICON = { work: Briefcase, focus: Target, gaming: Gamepad2 } as const;

const ITEM =
  "flex cursor-default items-center gap-2 rounded-[5px] px-2 py-1.5 text-[12px] text-ink-200 outline-none select-none data-highlighted:bg-(--accent-soft) data-highlighted:text-white";

/**
 * Profiles: one click reshapes the desktop. The built-ins lay themselves out
 * for the current screen, saved ones restore exact positions.
 *
 * Takes no props, so memoising it pins the whole row: it re-renders when the
 * profile list or the active one changes and at no other time.
 */
export const ProfileBar = memo(function ProfileBar() {
  const t = useT();
  const nameOf = (p: { id: string; name: string; builtin?: boolean }) =>
    p.builtin && p.id in BUILTIN_NAME ? t(BUILTIN_NAME[p.id as keyof typeof BUILTIN_NAME]) : p.name;
  const profiles = useApp((s) => s.profiles);
  const active = useApp((s) => s.activeProfile);
  const applyProfile = useApp((s) => s.applyProfile);
  const saveProfile = useApp((s) => s.saveProfile);
  const updateProfile = useApp((s) => s.updateProfile);
  const renameProfile = useApp((s) => s.renameProfile);
  const deleteProfile = useApp((s) => s.deleteProfile);

  const [naming, setNaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const commitNew = () => {
    if (draft.trim()) saveProfile(draft);
    setDraft("");
    setNaming(false);
  };

  const commitRename = () => {
    if (editing) renameProfile(editing, editDraft);
    setEditing(null);
  };

  return (
    <section>
      <h2 className="mb-2 text-[12.5px] font-semibold text-ink-200">{t("Profiles")}</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        {profiles.map((p) => {
          const on = active === p.id;
          const Icon = p.builtin && p.id in BUILTIN_ICON ? BUILTIN_ICON[p.id as keyof typeof BUILTIN_ICON] : Bookmark;
          if (editing === p.id) {
            return (
              <input
                key={p.id}
                autoFocus
                aria-label={t("Profile name")}
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") commitRename();
                  if (e.key === "Escape") setEditing(null);
                }}
                className="field h-7 w-28"
              />
            );
          }
          return (
            <span key={p.id} className="inline-flex">
              <button
                className={cn("btn", !p.builtin && "rounded-e-none pe-2")}
                data-selected={on}
                aria-pressed={on}
                onClick={() => applyProfile(p.id)}
                title={
                  p.builtin
                    ? t("{name} — lays its widgets out for this screen", { name: nameOf(p) })
                    : t("{name} — restores saved positions", { name: nameOf(p) })
                }
              >
                <Icon size={13} className={on ? undefined : "text-accent-text"} />
                <span dir="auto">{nameOf(p)}</span>
              </button>

              {/* saved profiles can be re-captured, renamed and removed */}
              {!p.builtin && (
                <Menu.Root>
                  <Menu.Trigger
                    className="btn ms-px rounded-s-none px-1"
                    data-selected={on}
                    aria-label={t("{name} options", { name: p.name })}
                  >
                    <Ellipsis size={13} />
                  </Menu.Trigger>
                  <Menu.Portal>
                    <Menu.Positioner sideOffset={6} align="start" className="z-900 outline-none">
                      <Menu.Popup
                        className="popup min-w-44 rounded-lg border border-white/10 bg-ink-800 p-1 outline-none
                                   shadow-[0_16px_40px_-12px_rgba(0,0,0,0.8)]"
                      >
                        <Menu.Item className={ITEM} onClick={() => updateProfile(p.id)}>
                          <Save size={13} /> {t("Update to the current layout")}
                        </Menu.Item>
                        <Menu.Item
                          className={ITEM}
                          onClick={() => {
                            setEditing(p.id);
                            setEditDraft(p.name);
                          }}
                        >
                          <Pencil size={13} /> {t("Rename")}
                        </Menu.Item>
                        <Menu.Item className={cn(ITEM, "text-[#f3a6a0]")} onClick={() => deleteProfile(p.id)}>
                          <Trash2 size={13} /> {t("Delete")}
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              )}
            </span>
          );
        })}

        {naming ? (
          <span className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commitNew();
                if (e.key === "Escape") {
                  setDraft("");
                  setNaming(false);
                }
              }}
              placeholder={t("Profile name")}
              aria-label={t("Profile name")}
              className="field h-7 w-32"
            />
            <IconBtn label={t("Save")} onClick={commitNew}>
              <Check size={13} />
            </IconBtn>
            <IconBtn
              label={t("Cancel")}
              onClick={() => {
                setDraft("");
                setNaming(false);
              }}
            >
              <X size={13} />
            </IconBtn>
          </span>
        ) : (
          <button
            className="btn btn-ghost"
            onClick={() => setNaming(true)}
            title={t("Save the current desktop as a new profile")}
          >
            <Plus size={13} /> {t("Save current")}
          </button>
        )}
      </div>
    </section>
  );
});

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button className="btn btn-ghost size-7 px-0" title={label} aria-label={label} onClick={onClick}>
      {children}
    </button>
  );
}

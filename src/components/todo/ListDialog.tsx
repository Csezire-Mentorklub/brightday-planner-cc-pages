import { useState, type FormEvent } from "react";
import { Check } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTodoMutation } from "@/hooks/use-todo-mutation";
import { useI18n, type TranslationKey } from "@/i18n";
import { LIST_COLORS, LIST_ICONS, colorClass } from "@/lib/list-style";
import { createList, updateList, type ListRow } from "@/lib/todo-data";
import { cn } from "@/lib/utils";

import { fieldClass } from "./fields";

export const dialogClass =
  "max-h-[92dvh] w-[calc(100%-1.5rem)] gap-5 overflow-y-auto rounded-3xl p-5 sm:rounded-3xl sm:p-6";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  list?: ListRow | undefined;
  nextPosition: number;
}

export function ListDialog({ open, onOpenChange, list, nextPosition }: Props) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={dialogClass}>
        <DialogHeader>
          <DialogTitle className="text-2xl">
            {list ? t("lists.editTitle") : t("lists.newTitle")}
          </DialogTitle>
          <DialogDescription className="sr-only">{t("lists.emptyText")}</DialogDescription>
        </DialogHeader>
        {open ? (
          <ListForm list={list} nextPosition={nextPosition} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ListForm({
  list,
  nextPosition,
  onDone,
}: {
  list: ListRow | undefined;
  nextPosition: number;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const [name, setName] = useState(list?.name ?? "");
  const [color, setColor] = useState(list?.color ?? "violet");
  const [icon, setIcon] = useState(list?.icon ?? "list");

  const create = useTodoMutation(createList, onDone);
  const update = useTodoMutation(updateList, onDone);
  const pending = create.isPending || update.isPending;

  function submit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    if (list) update.mutate({ id: list.id, patch: { name: trimmed, color, icon } });
    else create.mutate({ name: trimmed, color, icon, position: nextPosition });
  }

  return (
    <form onSubmit={submit} className={cn("space-y-5", colorClass(color))}>
      <div className="space-y-1.5">
        <Label htmlFor="list-name" className="font-semibold">
          {t("lists.name")}
        </Label>
        <Input
          id="list-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t("lists.namePlaceholder")}
          maxLength={80}
          required
          autoFocus
          className={fieldClass}
        />
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("lists.color")}</legend>
        <div className="grid grid-cols-8 gap-2">
          {LIST_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={t(`color.${c}` as TranslationKey)}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn(
                colorClass(c),
                "flex aspect-square cursor-pointer items-center justify-center rounded-full bg-(--lc) text-(color:--lc-on) transition-transform focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                color === c && "scale-110 ring-3 ring-foreground ring-offset-2 ring-offset-background",
              )}
            >
              {color === c ? <Check className="size-5" strokeWidth={3} /> : null}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">{t("lists.icon")}</legend>
        <div className="grid grid-cols-8 gap-2">
          {Object.entries(LIST_ICONS).map(([key, Icon], index) => (
            <button
              key={key}
              type="button"
              aria-label={`${t("lists.icon")} ${index + 1}`}
              aria-pressed={icon === key}
              onClick={() => setIcon(key)}
              className={cn(
                "flex aspect-square cursor-pointer items-center justify-center rounded-xl border-2 border-transparent bg-muted text-muted-foreground transition-colors focus-visible:ring-3 focus-visible:ring-ring focus-visible:outline-hidden",
                icon === key && "border-(color:--lc) bg-(--lc) text-(color:--lc-on)",
              )}
            >
              <Icon className="size-5" />
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          className="h-12 rounded-full text-base"
          onClick={onDone}
        >
          {t("common.cancel")}
        </Button>
        <Button
          type="submit"
          disabled={pending || !name.trim()}
          className="h-12 rounded-full bg-(--lc) text-base text-(color:--lc-on) hover:bg-(--lc)/90"
        >
          {t("common.save")}
        </Button>
      </div>
    </form>
  );
}

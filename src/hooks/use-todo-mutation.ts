import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { useI18n } from "@/i18n";

/** Runs a write, refreshes all to-do data and shows a friendly message if it fails. */
export function useTodoMutation<V>(fn: (input: V) => Promise<unknown>, onDone?: () => void) {
  const queryClient = useQueryClient();
  const { t } = useI18n();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      onDone?.();
      await queryClient.invalidateQueries({ queryKey: ["todo"] });
    },
    onError: (error) => {
      console.error(error);
      toast.error(t("common.errorGeneric"));
    },
  });
}

import type { OrchestrationV2TurnItem } from "@t3tools/contracts";
import {
  classifyWorkEntry,
  findAnswerBeforeWrapUp,
  type TurnSequenceItem,
} from "@t3tools/shared/turnAnswer";

interface WrapUpRow {
  readonly sourceItemId: unknown;
  readonly item: Pick<OrchestrationV2TurnItem, "type"> & {
    readonly text?: string | null | undefined;
  };
}

/**
 * The answer a settled run's short wrap-up follows, which a folded turn keeps
 * visible on web and mobile. Deferred turns must keep it inline too. `isReply`
 * leaves out withdrawn and blank replies, as the fold rules do.
 */
export function wrapUpAnswerId<Row extends WrapUpRow>(
  rows: ReadonlyArray<Row>,
  isReply: (row: Row) => boolean,
): string | null {
  return findAnswerBeforeWrapUp(
    rows.flatMap((row): TurnSequenceItem[] => {
      if (row.item.type === "assistant_message") {
        return isReply(row)
          ? [{ kind: "assistant", id: String(row.sourceItemId), text: row.item.text ?? "" }]
          : [];
      }
      const item = classifyWorkEntry({ itemType: row.item.type });
      return item === null ? [] : [item];
    }),
  );
}

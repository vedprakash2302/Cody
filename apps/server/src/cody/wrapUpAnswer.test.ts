import { MessageId, RunId, ThreadId, TurnItemId } from "@t3tools/contracts";
import { describe, expect, it } from "@effect/vitest";
import * as DateTime from "effect/DateTime";

import { deferWorkHistoryRows } from "../orchestration-v2/threadHistoryPaging.ts";

const NOW = DateTime.makeUnsafe("2026-12-07T00:00:00.000Z");
const THREAD = ThreadId.make("thread-1");
const RUN = RunId.make("run-1");

function row(index: number, item: Record<string, unknown>) {
  const id = TurnItemId.make(`item-${index}`);
  return {
    position: index,
    visibility: "local" as const,
    sourceThreadId: THREAD,
    sourceItemId: id,
    item: {
      id,
      type: "command_execution" as const,
      threadId: THREAD,
      runId: RUN,
      runStatus: "completed",
      nodeId: null,
      parentItemId: null,
      ordinal: index + 1,
      status: "completed" as const,
      startedAt: NOW,
      completedAt: NOW,
      updatedAt: NOW,
      ...item,
    },
  };
}

const reply = (index: number, text: string) =>
  row(index, {
    type: "assistant_message",
    messageId: MessageId.make(`msg-${index}`),
    text,
    streaming: false,
  });

describe("deferred turns keep Cody's answer before a wrap-up", () => {
  it("leaves the answer inline when a short wrap-up follows a few tool calls", () => {
    const answer = "The full answer with every detail the user asked for. ".repeat(8);
    const timeline = [
      row(0, { type: "user_message", inputIntent: "turn_start", text: "Do the work" }),
      ...Array.from({ length: 200 }, (_, offset) => row(1 + offset, {})),
      reply(201, "Interim progress note"),
      reply(202, answer),
      row(203, {}),
      row(204, {}),
      reply(205, "Done."),
    ];

    const kept = new Set(
      deferWorkHistoryRows(timeline, undefined, undefined, "turn").map((entry) =>
        String(entry.sourceItemId),
      ),
    );

    expect(kept.has("item-201")).toBe(false);
    expect(kept.has("item-202")).toBe(true);
    expect(kept.has("item-205")).toBe(true);
  });
});

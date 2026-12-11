import { assert, describe, it } from "@effect/vitest";
import type { DesktopTelemetryControlMessage, DesktopUpdateStatusReport } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as HttpClient from "effect/http/HttpClient";
import * as HttpClientResponse from "effect/http/HttpClientResponse";
import * as UrlParams from "effect/http/UrlParams";

import {
  DESKTOP_CONTROL_PATH,
  DESKTOP_UPDATE_STATUS_PATH,
  runDesktopControlRelay,
} from "./DesktopControlRelay.ts";

const TOKEN = "desktop-bootstrap-token";

const report: DesktopUpdateStatusReport = {
  version: 1,
  type: "desktopUpdateStatus",
  requestId: "request-1",
  outcome: "up-to-date",
  state: {
    enabled: true,
    status: "up-to-date",
    channel: "latest",
    currentVersion: "1.2.3",
    hostArch: "x64",
    appArch: "x64",
    runningUnderArm64Translation: false,
    availableVersion: null,
    downloadedVersion: null,
    releaseNotes: [],
    downloadPercent: null,
    checkedAt: null,
    message: null,
    errorContext: null,
    canRetry: false,
    omittedReleaseCount: 0,
  },
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

describe("Cody's desktop control relay", () => {
  it.effect("forwards a WSL backend's update requests and posts update reports back", () =>
    Effect.gen(function* () {
      const handled = yield* Ref.make<ReadonlyArray<DesktopTelemetryControlMessage>>([]);
      const posted = yield* Deferred.make<{ readonly auth: string; readonly body: unknown }>();
      const polls = yield* Ref.make<ReadonlyArray<string>>([]);
      const polledAgain = yield* Deferred.make<void>();
      const layerHttpClient = Layer.succeed(
        HttpClient.HttpClient,
        HttpClient.make((request) =>
          Effect.gen(function* () {
            const url = new URL(request.url);
            const auth = request.headers.authorization ?? "";
            if (url.pathname === DESKTOP_UPDATE_STATUS_PATH) {
              const body =
                request.body._tag === "Uint8Array"
                  ? JSON.parse(new TextDecoder().decode(request.body.body))
                  : null;
              yield* Deferred.succeed(posted, { auth, body });
              return HttpClientResponse.fromWeb(request, new Response(null, { status: 204 }));
            }
            assert.strictEqual(url.pathname, DESKTOP_CONTROL_PATH);
            assert.strictEqual(auth, `Bearer ${TOKEN}`);
            const seen = yield* Ref.getAndUpdate(polls, (all) => [
              ...all,
              Option.getOrElse(UrlParams.getFirst(request.urlParams, "after"), () => ""),
            ]);
            if (seen.length > 0) {
              yield* Deferred.succeed(polledAgain, undefined);
              return yield* Effect.never;
            }
            return HttpClientResponse.fromWeb(
              request,
              json({
                cursor: 2,
                messages: [
                  { version: 1, type: "revealItemInFolder", path: "/etc/passwd" },
                  { version: 1, type: "requestDesktopUpdate", requestId: "request-1" },
                ],
              }),
            );
          }),
        ),
      );
      const encoder = new TextEncoder();
      const fiber = yield* runDesktopControlRelay({
        httpBaseUrl: new URL("http://127.0.0.1:3773"),
        token: TOKEN,
        telemetry: Stream.make(
          encoder.encode(`${JSON.stringify({ version: 1, type: "desktopTelemetryHello" })}\n`),
          encoder.encode(`${JSON.stringify(report)}\n`),
        ),
        handleControl: (message) => Ref.update(handled, (all) => [...all, message]),
      }).pipe(Effect.provide(layerHttpClient), Effect.scoped, Effect.forkChild);

      const sent = yield* Deferred.await(posted);
      assert.strictEqual(sent.auth, `Bearer ${TOKEN}`);
      assert.deepStrictEqual(sent.body, report);
      // The next poll starts only after the previous batch was handled.
      yield* Deferred.await(polledAgain);
      assert.deepStrictEqual(yield* Ref.get(handled), [
        { version: 1, type: "requestDesktopUpdate", requestId: "request-1" },
      ]);
      assert.deepStrictEqual(yield* Ref.get(polls), ["0", "2"]);
      yield* Fiber.interrupt(fiber);
    }),
  );
});

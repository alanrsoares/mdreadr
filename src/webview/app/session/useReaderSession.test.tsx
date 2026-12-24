import { expect, test } from "bun:test";
import { LayerProvider } from "@astryxdesign/core/Layer";
import type { PickFileInput } from "@mdreadr/domain";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReaderApi } from "./reader-api.ts";
import { type DocumentTabs, useDocumentTabs } from "./useReaderSession.ts";

type ProbeProps = {
  api: ReaderApi;
  onSaved?: (tabId: string, written: string, current: string) => void;
  onTabs: (tabs: DocumentTabs) => void;
};

function Probe({ api, onSaved, onTabs }: ProbeProps) {
  onTabs(useDocumentTabs(api, { onSaved }));
  return null;
}

/** Two unsaved Tabs save at once: A's file is slow, and B is cancelled in its
 *  picker. Says what was reported saved, given what A says it holds. */
async function saveBoth(readA: () => string): Promise<string[][]> {
  const firstWrite = Promise.withResolvers<void>();
  const api = {
    pickPath: async (input: PickFileInput) => (input.defaultPath === "a.md" ? "/tmp/a.md" : null),
    createDocument: async (path: string, content: string) => {
      await firstWrite.promise;
      return { path, content };
    },
  } as unknown as ReaderApi;

  const saved: string[][] = [];
  let tabs: DocumentTabs | undefined;
  renderToStaticMarkup(
    <LayerProvider>
      <QueryClientProvider client={new QueryClient()}>
        <Probe
          api={api}
          onSaved={(...report) => saved.push(report)}
          onTabs={(current) => {
            tabs = current;
          }}
        />
      </QueryClientProvider>
    </LayerProvider>,
  );

  tabs?.saveDropped("tab-a", { name: "a.md", readContent: readA });
  await Bun.sleep(1);
  tabs?.saveDropped("tab-b", { name: "b.md", readContent: () => "b" });
  await Bun.sleep(1);
  firstWrite.resolve();
  await Bun.sleep(5);
  return saved;
}

test("a finished Save As names the Tab it was for, not the last one that asked", async () => {
  expect(await saveBoth(() => "a")).toEqual([["tab-a", "a", "a"]]);
});

test("a Tab typed in during the write is told apart from what was written", async () => {
  let reads = 0;
  expect(await saveBoth(() => `a${reads++}`)).toEqual([["tab-a", "a0", "a1"]]);
});

test("a Document reopened right after its close waits for the close", async () => {
  const closing = Promise.withResolvers<void>();
  const calls: string[] = [];
  const api = {
    closeTab: async () => {
      calls.push("close");
      await closing.promise;
      calls.push("closed");
      return { tabs: [], activeId: null };
    },
    openDocument: async () => {
      calls.push("open");
      return { tabs: [], activeId: null };
    },
  } as unknown as ReaderApi;
  let tabs: DocumentTabs | undefined;
  renderToStaticMarkup(
    <LayerProvider>
      <QueryClientProvider client={new QueryClient()}>
        <Probe
          api={api}
          onTabs={(current) => {
            tabs = current;
          }}
        />
      </QueryClientProvider>
    </LayerProvider>,
  );

  tabs?.closeTab("/a.md");
  tabs?.open("/a.md");
  await Bun.sleep(5);
  closing.resolve();
  await Bun.sleep(5);

  expect(calls).toEqual(["close", "closed", "open"]);
});

import { expect, test } from "bun:test";
import { LayerProvider } from "@astryxdesign/core/Layer";
import type { PickFileInput } from "@mdreadr/domain";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReaderApi } from "./reader-api.ts";
import { type DocumentTabs, useDocumentTabs } from "./useReaderSession.ts";

type ProbeProps = {
  api: ReaderApi;
  onSaved: (tabId: string) => void;
  onTabs: (tabs: DocumentTabs) => void;
};

function Probe({ api, onSaved, onTabs }: ProbeProps) {
  onTabs(useDocumentTabs(api, { onSaved }));
  return null;
}

test("a finished Save As names the Tab it was for, not the last one that asked", async () => {
  const firstWrite = Promise.withResolvers<void>();
  const api = {
    // The second save is cancelled in its picker.
    pickPath: async (input: PickFileInput) => (input.defaultPath === "a.md" ? "/tmp/a.md" : null),
    createDocument: async (path: string, content: string) => {
      await firstWrite.promise;
      return { path, content };
    },
  } as unknown as ReaderApi;

  const saved: string[] = [];
  let tabs: DocumentTabs | undefined;
  renderToStaticMarkup(
    <LayerProvider>
      <QueryClientProvider client={new QueryClient()}>
        <Probe
          api={api}
          onSaved={(id) => saved.push(id)}
          onTabs={(current) => {
            tabs = current;
          }}
        />
      </QueryClientProvider>
    </LayerProvider>,
  );

  tabs?.saveDropped("tab-a", { name: "a.md", content: "a" });
  await Bun.sleep(1);
  tabs?.saveDropped("tab-b", { name: "b.md", content: "b" });
  await Bun.sleep(1);
  firstWrite.resolve();
  await Bun.sleep(5);

  expect(saved).toEqual(["tab-a"]);
});

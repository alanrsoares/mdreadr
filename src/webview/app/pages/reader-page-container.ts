import type { BlockAnchor } from "@mdreadr/domain";
import { defineContainer } from "@re-reduced/react";
import type { DocumentViewMode } from "../components/DocumentView.tsx";
import {
  type DraftState,
  discardDraft,
  draftSaved,
  editDraft,
  emptyDraft,
} from "../session/document-draft.ts";

export type ReaderPageState = {
  pendingAnchor: BlockAnchor | null;
  documentViewMode: DocumentViewMode;
  draft: DraftState;
};

export const readerPageContainer = defineContainer("reader-page", {
  state: {
    pendingAnchor: null,
    documentViewMode: "preview",
    draft: emptyDraft,
  } as ReaderPageState,
  actions: (on) => ({
    pendingAnchorChanged: on<BlockAnchor | null>((_s, pendingAnchor) => ({ pendingAnchor })),
    documentViewModeChanged: on<DocumentViewMode>((_s, documentViewMode) => ({
      documentViewMode,
    })),
    draftEdited: on<{ path: string; text: string; savedContent: string }>(
      (_s, { path, text, savedContent }) => ({ draft: editDraft(path, text, savedContent) }),
    ),
    draftMarkedSaved: on<string>((s, savedText) => ({ draft: draftSaved(s.draft, savedText) })),
    draftDiscarded: on<void>((s) => ({ draft: discardDraft(s.draft) })),
  }),
});

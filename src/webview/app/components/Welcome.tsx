import { Button } from "@astryxdesign/core/Button";
import { EmptyState } from "@astryxdesign/core/EmptyState";
import { VStack } from "@astryxdesign/core/VStack";
import { useEffect, useState } from "react";
// The markup itself, not an image of it: the stylesheet moves its parts.
import artwork from "../assets/reader-logo.svg?raw";
import { ReaderDropHint } from "./ReaderDropHint.tsx";

type WelcomeProps = { isOpening: boolean; onOpen: () => void };

/** The book opens the first time this page shows in a launch, which with Tabs to
 *  restore is when the last one closes. After that it is already open. */
let hasOpened = false;

export const Welcome = ({ isOpening, onOpen }: WelcomeProps) => {
  const [isOpeningBook] = useState(() => !hasOpened);
  useEffect(() => {
    hasOpened = true;
  }, []);

  return (
    <EmptyState
      className="reader-welcome reader-empty-enter h-full justify-center"
      headingLevel={1}
      icon={
        <div
          className="reader-welcome-book"
          data-opening={isOpeningBook || undefined}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: our own artwork, bundled at build time.
          dangerouslySetInnerHTML={{ __html: artwork }}
        />
      }
      title="mdreadr"
      description="Read closely. Answer in the margin."
      actions={
        <VStack gap={3} hAlign="center">
          <Button label="Open…" variant="primary" isLoading={isOpening} onClick={onOpen} />
          <ReaderDropHint />
        </VStack>
      }
    />
  );
};

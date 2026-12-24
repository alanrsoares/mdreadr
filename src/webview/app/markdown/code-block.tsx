import { CodeBlock, type CodeBlockProps, createCodeLanguage } from "@astryxdesign/core/CodeBlock";
import { syntaxTokenizer } from "./syntax-tokens.ts";

type ReaderCodeBlockProps = Omit<CodeBlockProps, "language"> & { language?: string };

/**
 * A fence's language as astryx takes it. CodeBlock compares these by name and
 * tokenizer, so a new one per render does not tokenize again.
 */
const readerLanguage = (name: string) =>
  createCodeLanguage({ name, identifiers: [name], tokenize: syntaxTokenizer });

/**
 * astryx's CodeBlock with refractor grammars in place of its built-in ones.
 * Every fence in the reader goes through here so one engine highlights them
 * all, in Preview and in Write.
 *
 * `highlightMode` is left on `auto` on purpose: the Highlight API path is
 * skipped on WebKit, which is exactly the engine the app's webview runs.
 */
export const ReaderCodeBlock = ({ language = "plaintext", ...props }: ReaderCodeBlockProps) => (
  <CodeBlock {...props} language={readerLanguage(language)} />
);

declare module 'word-extractor' {
  class WordExtractor {
    extract(filePath: string): Promise<Document>;
  }

  interface Document {
    getBody(): string;
    getFootnotes(): string;
    getEndnotes(): string;
    getHeaders(options?: { includeFooters?: boolean }): string;
    getAnnotations(): string;
    getTextboxes(options?: { includeHeadersAndFooters?: boolean; includeBody?: boolean }): string;
  }

  export = WordExtractor;
}

export class FaritanyEngine {
  static load(source: URL | string | Response | ArrayBuffer | ArrayBufferView): Promise<FaritanyEngine>;
  command(text: string): string;
  static replies(text: string): { ok: boolean; text: string }[];
}

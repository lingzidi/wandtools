export type WandIOType = 'text' | 'json' | 'bytes' | 'image' | 'file[]';

export interface WandEnvelope<T = unknown> {
  type: WandIOType;
  data: T;
  meta: Record<string, unknown>;
}

export interface WandBlockParam {
  label: string;
  def: string;
}

export interface WandBlock<TIn = string, TOut = string> {
  name: string;
  async?: boolean;
  outputType?: WandIOType;
  note?: string;
  param?: WandBlockParam;
  fn: (input: TIn, param?: string) => TOut | Promise<TOut>;
}

export interface WandPipelineStep {
  id: string;
  param?: string;
}

export interface WandControlDef {
  key: string;
  label: string;
  type: 'text' | 'number' | 'range' | 'select' | 'toggle';
  default?: string | number | boolean;
  min?: number;
  max?: number;
  options?: string[];
}

export interface WandManifest {
  manifestVersion: 1;
  name: string;
  author?: string;
  description?: string;
  tags?: string[];
  inputType: WandIOType;
  outputType: WandIOType;
  blocks?: WandPipelineStep[];
  code?: string;
  controls?: WandControlDef[];
  sampleInput?: string;
}

export interface WandSandboxOptions {
  timeoutMs?: number;
  maxOutputBytes?: number;
  params?: Record<string, unknown>;
}

export interface WandExifReport {
  format: 'jpeg' | 'non-jpeg';
  hasExif: boolean;
  hasGps: boolean;
  tags: Record<string, string | number>;
}

export interface WandSDK {
  version: string;
  io: {
    types: WandIOType[];
    create<T>(type: WandIOType, data: T, meta?: Record<string, unknown>): WandEnvelope<T>;
    coerce(env: WandEnvelope, targetType: WandIOType): WandEnvelope;
  };
  blocks: {
    text: Record<string, WandBlock<string, unknown>>;
    image: Record<string, WandBlock<HTMLCanvasElement, unknown>>;
  };
  pipeline: {
    run(chain: WandPipelineStep[], input: WandEnvelope | string, opts?: WandSandboxOptions): Promise<WandEnvelope>;
    runText(chain: WandPipelineStep[], input: string, opts?: WandSandboxOptions): Promise<string>;
    runImage(chain: WandPipelineStep[], canvas: HTMLCanvasElement): Promise<HTMLCanvasElement>;
  };
  manifest: {
    validate(manifest: unknown): string[];
    hasCustomCode(manifestOrRecipe: unknown): boolean;
    encodeRecipe(recipe: unknown): string;
    decodeRecipe<T = unknown>(encoded: string): T;
    encodeLink(payload: unknown): Promise<string>;
    decodeLink<T = unknown>(encoded: string): Promise<T>;
  };
  qr: {
    encodeMatrix(text: string): number[][];
    toSvg(text: string, size?: number, fg?: string, bg?: string): string;
    toCanvas(text: string, size?: number, fg?: string, bg?: string): HTMLCanvasElement;
  };
  yaml: {
    parse(yamlStr: string): unknown;
    stringify(val: unknown, indent?: number): string;
  };
  exif: {
    parseJpeg(arrayBuffer: ArrayBuffer): WandExifReport;
    stripJpeg(arrayBuffer: ArrayBuffer): { bytes: Uint8Array; removedBytes: number };
  };
  png: {
    quantizeRgba(rgba: Uint8ClampedArray, width: number, height: number, opts?: { maxColors?: number; dither?: boolean }): Promise<Uint8Array>;
    quantizeCanvas(canvas: HTMLCanvasElement, opts?: { maxColors?: number; dither?: boolean }): Promise<Blob>;
  };
  crypto: {
    gzipToBase64(text: string): Promise<string>;
    gunzipFromBase64(b64: string): Promise<string>;
    encryptAesGcm(plaintext: string, password: string): Promise<string>;
    decryptAesGcm(token: string, password: string): Promise<string>;
  };
  json: { query(obj: unknown, expr: string): unknown; };
  codegen: { fromJson(data: unknown, rootName?: string): { ts: string; zod: string; jsonSchema: string }; };
  sql: { format(sql: string): string; minify(sql: string): string; };
  x509: { parsePem(pem: string): Record<string, unknown>; };
  text: {
    inspectInvisible(str: string): Array<{ index: number; codepoint: string; name: string }>;
    stripInvisible(str: string): string;
    redactPii(str: string, opts?: Record<string, unknown>): { text: string; counts: Record<string, number>; total: number };
    htmlToMarkdown(html: string, opts?: { stripBoilerplate?: boolean; stripLinks?: boolean; stripImages?: boolean }): string;
    estimateTokens(text: string): {
      chars: number; words: number; lines: number; bytes: number; cjkChars: number;
      o200k: number; cl100k: number; claude: number; gemini: number;
      segments: Array<{ text: string; tokens: number }>;
    };
    cleanUrls(input: string): { text: string; items: Array<{ original: string; cleaned: string; removed: string[]; unwrapped: boolean }>; totalRemoved: number; totalUnwrapped: number };
    parseEmailHeaders(raw: string): Record<string, unknown>;
    auditEnv(raw: string): { entries: Array<{ key: string; value: string; line: number; isSecret: boolean }>; findings: Array<{ sev: string; line: number; msg: string }>; outputs: { example: string; compose: string; k8sSecret: string; ghActions: string; json: string } };
    convertSubtitles(raw: string, opts?: { target?: 'srt' | 'vtt' | 'ass' | 'txt'; shiftMs?: number; fromFps?: number; toFps?: number; stripTags?: boolean }): { detected: string; count: number; output: string };
  };
  barcode: {
    encode(value: string, format?: 'code128' | 'ean13' | 'upca' | 'code39' | 'itf'): { format: string; value: string; display: string; modules: string };
    toSvg(value: string, opts?: { format?: string; barWidth?: number; height?: number; quietZone?: number; showText?: boolean; fg?: string; bg?: string; title?: string; subtitle?: string }): string;
  };
  bank: {
    parseRows(rows: Array<{ page?: number; y?: number; cells: Array<{ x: number; text: string; w?: number }> }>, opts?: { profile?: 'auto' | 'hk' | 'us_uk' | 'eu'; year?: number }): {
      openingBalance: number | null;
      closingBalance: number | null;
      transactions: Array<{ date: string; description: string; debit: number; credit: number; balance: number | null; page: number; reconciled: boolean | null }>;
      summary: { count: number; totalDebit: number; totalCredit: number; net: number; mismatchCount: number };
    };
    toCsv(transactions: Array<{ date: string; description: string; debit: number; credit: number; balance: number | null }>, opts?: { format?: 'standard' | 'quickbooks'; bom?: boolean; safeExcel?: boolean }): string;
    parseInvoice(rawText: string, fileName?: string): { file: string; vendor: string; invoiceNumber: string; invoiceDate: string; dueDate: string; currency: string; subtotal: number | null; tax: number | null; total: number | null; mathOk: boolean | null };
    invoicesToCsv(invoices: Array<Record<string, unknown>>, opts?: { bom?: boolean; safeExcel?: boolean }): string;
  };
  export: {
    toStandaloneHtml(manifest: WandManifest, sdkSource: string): string;
  };
  util: {
    b64enc(s: string): string;
    b64dec(s: string): string;
    toBase64Url(b64: string): string;
    fromBase64Url(s: string): string;
  };
  sandbox: {
    runCode(code: string, input: string, optionsOrTimeout?: number | WandSandboxOptions): Promise<string>;
    model: string;
    defaultTimeoutMs: number;
    defaultMaxOutputBytes: number;
  };
}

declare const wand: WandSDK;
export default wand;

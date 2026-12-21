// SPDX-FileCopyrightText: 2026 Kazuyoshi Akiyama <akiyama.kazuyoshi.64w@kyoto-u.jp>
// SPDX-License-Identifier: Apache-2.0
declare module "pizzip" {
  export default class PizZip {
    constructor(data?: Buffer | Uint8Array | string);
    file(name: string): { asText(): string; asUint8Array(): Uint8Array } | null;
    file(name: string, data: Buffer | Uint8Array | string): this;
    generate(options: { type: "nodebuffer" }): Buffer;
  }
}

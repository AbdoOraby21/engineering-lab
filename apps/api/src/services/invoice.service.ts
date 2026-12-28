import type { OrderDto } from '@engineering-lab/shared';
import { formatEGP } from '@engineering-lab/shared';
import PDFDocument from 'pdfkit';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import { prisma } from '../lib/prisma.js';
import { loadLogoBuffer, resolveLogoUrl } from '../lib/brand.js';

// ---------------------------------------------------------------------------
// Arabic shaping (Unicode presentation forms). Arabic letters change shape
// depending on whether they connect to the letter on their right and/or left.
// This guarantees connected, RTL-correct Arabic without requiring headless
// Chromium. In production, an HTML + Cairo font via Playwright/Puppeteer is
// the recommended alternative (documented in README).
// ---------------------------------------------------------------------------

const ARABIC_LETTER = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

type LetterForms = {
  iso: number;   // isolated
  ini?: number;  // initial
  med?: number;  // medial
  fin: number;   // final
};

const FORM_TABLE: Record<string, LetterForms> = {
  '\u0627': { iso: 0xfe80, fin: 0xfe8e }, // Alef (right-joining only)
  '\u0628': { iso: 0xfe8f, ini: 0xfe90, med: 0xfe91, fin: 0xfe92 }, // Beh
  '\u0629': { iso: 0xfe93, fin: 0xfe94 }, // Teh Marbuta (right-joining only)
  '\u062a': { iso: 0xfe95, ini: 0xfe96, med: 0xfe97, fin: 0xfe98 }, // Teh
  '\u062b': { iso: 0xfe99, ini: 0xfe9a, med: 0xfe9b, fin: 0xfe9c }, // Theh
  '\u062c': { iso: 0xfe9d, ini: 0xfe9e, med: 0xfe9f, fin: 0xfea0 }, // Jeem
  '\u062d': { iso: 0xfea1, ini: 0xfea2, med: 0xfea3, fin: 0xfea4 }, // Hah
  '\u062e': { iso: 0xfea5, ini: 0xfea6, med: 0xfea7, fin: 0xfea8 }, // Khah
  '\u062f': { iso: 0xfeaa, fin: 0xfeab }, // Dal (right-joining only)
  '\u0630': { iso: 0xfeac, fin: 0xfead }, // Thal
  '\u0631': { iso: 0xfeae, fin: 0xfeaf }, // Reh
  '\u0632': { iso: 0xfb8c, fin: 0xfb8d }, // Zeh
  '\u0633': { iso: 0xfeb1, ini: 0xfeb2, med: 0xfeb3, fin: 0xfeb4 }, // Seen
  '\u0634': { iso: 0xfeb5, ini: 0xfeb6, med: 0xfeb7, fin: 0xfeb8 }, // Sheen
  '\u0635': { iso: 0xfeb9, ini: 0xfeba, med: 0xfebb, fin: 0xfebc }, // Sad
  '\u0636': { iso: 0xfebd, ini: 0xfebe, med: 0xfebf, fin: 0xfec0 }, // Dad
  '\u0637': { iso: 0xfec1, ini: 0xfec2, med: 0xfec3, fin: 0xfec4 }, // Tah
  '\u0638': { iso: 0xfec5, ini: 0xfec6, med: 0xfec7, fin: 0xfec8 }, // Zah
  '\u0639': { iso: 0xfec9, ini: 0xfeca, med: 0xfecb, fin: 0xfecc }, // Ain
  '\u063a': { iso: 0xfecd, ini: 0xfece, med: 0xfecf, fin: 0xfed0 }, // Ghain
  '\u0641': { iso: 0xfed1, ini: 0xfed2, med: 0xfed3, fin: 0xfed4 }, // Feh
  '\u0642': { iso: 0xfed5, ini: 0xfed6, med: 0xfed7, fin: 0xfed8 }, // Qaf
  '\u0643': { iso: 0xfed9, ini: 0xfeda, med: 0xfedb, fin: 0xfedc }, // Kaf
  '\u0644': { iso: 0xfedd, ini: 0xfede, med: 0xfedf, fin: 0xfee0 }, // Lam
  '\u0645': { iso: 0xfee1, ini: 0xfee2, med: 0xfee3, fin: 0xfee4 }, // Meem
  '\u0646': { iso: 0xfee5, ini: 0xfee6, med: 0xfee7, fin: 0xfee8 }, // Noon
  '\u0647': { iso: 0xfee9, ini: 0xfeea, med: 0xfeeb, fin: 0xfeec }, // Heh
  '\u0649': { iso: 0xfef0, fin: 0xfef3 }, // Alef Maksura (right-joining only)
  '\u064a': { iso: 0xfef1, ini: 0xfef2, med: 0xfef3, fin: 0xfef4 }, // Yeh
};

function rightJoining(ch: string): boolean {
  const f = FORM_TABLE[ch];
  return Boolean(f && (f.fin !== undefined || f.med !== undefined || f.ini !== undefined));
}

function leftJoining(ch: string): boolean {
  const f = FORM_TABLE[ch];
  return Boolean(f && (f.ini !== undefined || f.med !== undefined));
}

function isArabicLetter(ch: string): boolean {
  return ARABIC_LETTER.test(ch) && ch in FORM_TABLE;
}

export function shapeArabic(text: string): string {
  const chars = [...text];
  const out: string[] = [];
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i]!;
    if (!isArabicLetter(ch)) {
      out.push(ch);
      continue;
    }
    const prev = i > 0 ? chars[i - 1]! : '';
    const next = i < chars.length - 1 ? chars[i + 1]! : '';
    const connectsPrev = isArabicLetter(prev) && leftJoining(prev) && rightJoining(ch);
    const connectsNext = isArabicLetter(next) && leftJoining(ch) && rightJoining(next);
    const forms = FORM_TABLE[ch]!;
    let code: number | undefined;
    if (connectsPrev && connectsNext && forms.med) {
      code = forms.med;
    } else if (connectsPrev && forms.fin) {
      code = forms.fin;
    } else if (!connectsPrev && connectsNext && forms.ini) {
      code = forms.ini;
    } else if (forms.iso) {
      code = forms.iso;
    }
    out.push(code !== undefined ? String.fromCodePoint(code) : ch);
  }
  return out.join('');
}

function shapeSegments(text: string): string {
  // Shape only maximal Arabic runs so surrounding digits/Latin stay untouched.
  const result: string[] = [];
  let i = 0;
  while (i < text.length) {
    if (isArabicLetter(text[i]!)) {
      let j = i;
      while (j < text.length && (isArabicLetter(text[j]!) || text[j] === ' ')) {
        j += 1;
      }
      result.push(shapeArabic(text.slice(i, j)));
      i = j;
    } else {
      result.push(text[i]!);
      i += 1;
    }
  }
  return result.join('');
}

// ---------------------------------------------------------------------------
// Fonts: IBM Plex Sans Arabic (Arabic + Latin), embedded in the bundle
// so invoice generation works on read-only serverless filesystems.
// ---------------------------------------------------------------------------

let fontCache: { regular: Buffer; bold: Buffer } | null = null;
async function loadFonts(): Promise<{ regular: Buffer; bold: Buffer }> {
  if (!fontCache) {
    const [{ FONT_REGULAR_BASE64 }, { FONT_BOLD_BASE64 }] = await Promise.all([
      import('../assets/font-regular.js'),
      import('../assets/font-bold.js'),
    ]);
    fontCache = {
      regular: Buffer.from(FONT_REGULAR_BASE64, 'base64'),
      bold: Buffer.from(FONT_BOLD_BASE64, 'base64'),
    };
  }
  return fontCache;
}

async function settingString(key: string, fallback: string): Promise<string> {
  try {
    const row = await prisma.setting.findUnique({ where: { key } });
    const value = row?.value as string | undefined;
    if (typeof value === 'string' && value.trim()) {
      return value;
    }
  } catch {
    // fall back to default below
  }
  return fallback;
}

// ---------------------------------------------------------------------------
// Invoice PDF cache.
// ---------------------------------------------------------------------------

const invoiceCacheDir = join(env.UPLOAD_DIR, 'invoices');

function cachePath(orderNumber: string): string {
  return join(invoiceCacheDir, `${orderNumber}-v2.pdf`);
}

function cachedPdfBytes(orderNumber: string): Buffer | null {
  if (process.env.VERCEL) {
    return null;
  }
  try {
    const p = cachePath(orderNumber);
    if (existsSync(p)) {
      return readFileSync(p);
    }
  } catch {
    // ignore
  }
  return null;
}

function writeCache(orderNumber: string, pdf: Buffer): void {
  if (process.env.VERCEL) {
    return;
  }
  try {
    writeFileSyncSafe(cachePath(orderNumber), pdf);
  } catch (error) {
    logger.warn({ orderNumber, err: error }, 'Failed to cache invoice PDF');
  }
}

function writeFileSyncSafe(filePath: string, data: Buffer): void {
  const dir = join(filePath, '..');
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
  writeFileSync(filePath, data);
}

// ---------------------------------------------------------------------------
// PDF generation.
// ---------------------------------------------------------------------------

/** Shape Arabic and reverse into visual (LTR) order for PDFKit, which has no bidi support. */
export function visualArabic(text: string): string {
  const shaped = shapeSegments(text);
  const hasArabic = [...shaped].some((c) => /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(c));
  if (!hasArabic) {
    return text;
  }
  const tokens = shaped.split(/(\s+)/).filter((t) => t.length > 0);
  const out = tokens.map((t) =>
    /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(t) ? [...t].reverse().join('') : t,
  );
  return out.reverse().join('');
}

/** Greedy word wrap; words wider than the line are split by character. */
export function wrapLine(text: string, maxWidth: number, measure: (t: string) => number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const char of word) {
      if (line && measure(line + char) > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += char;
    }
  }
  if (line) lines.push(line);
  return lines;
}

const MIRRORED: Record<string, string> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '«': '»',
  '»': '«',
};

/** The first Arabic or Latin letter decides a paragraph's direction. */
function isRtlText(text: string): boolean {
  return /^[^A-Za-z\u0621-\u064A]*[\u0621-\u064A]/.test(text);
}

/**
 * PDFKit has no bidi support and reorders a whole string by one script, which mirrors digits and
 * Latin words inside Arabic. Split a line into single-direction runs, listed in drawing order
 * (from the paragraph's starting edge). Arabic is drawn word by word; neighbouring LTR words
 * stay together so "Arduino Uno" keeps its order.
 */
export function bidiRuns(line: string, rtl: boolean): { text: string; spaceAfter: boolean }[] {
  const atoms: { text: string; rtl: boolean; spaceAfter: boolean }[] = [];
  for (const word of line.split(/\s+/).filter(Boolean)) {
    const parts =
      word.match(/[\u0621-\u065F\u0670-\u06D3]+|[A-Za-z0-9\u0660-\u0669]+(?:[^\s\u0600-\u06FF]+[A-Za-z0-9\u0660-\u0669]+)*|./gu) ?? [];
    parts.forEach((text, index) => {
      const strongLtr = /[A-Za-z0-9\u0660-\u0669]/.test(text);
      const strongRtl = /[\u0621-\u065F\u0670-\u06D3]/.test(text);
      const atomRtl = strongRtl || (!strongLtr && rtl);
      atoms.push({
        text: atomRtl && !strongRtl ? (MIRRORED[text] ?? text) : text,
        rtl: atomRtl,
        spaceAfter: index === parts.length - 1,
      });
    });
  }

  // Group neighbours by direction, then order each group for drawing.
  const groups: (typeof atoms)[] = [];
  for (const atom of atoms) {
    const group = groups[groups.length - 1];
    if (group && group[0]!.rtl === atom.rtl) group.push(atom);
    else groups.push([atom]);
  }

  return groups.flatMap((group) => {
    const groupRtl = group[0]!.rtl;
    if (!groupRtl) {
      const text = group.map((a, i) => a.text + (a.spaceAfter && i < group.length - 1 ? ' ' : '')).join('');
      return [{ text, spaceAfter: group[group.length - 1]!.spaceAfter }];
    }
    if (rtl) return group;
    // Arabic quoted inside an English line: draw its words last-to-first.
    return [...group].reverse().map((a, i, all) => ({
      text: a.text,
      spaceAfter: i === all.length - 1 ? group[group.length - 1]!.spaceAfter : all[i + 1]!.spaceAfter,
    }));
  });
}

export async function generateInvoicePdf(order: OrderDto): Promise<Buffer> {
  const cached = cachedPdfBytes(order.orderNumber);
  if (cached) {
    return cached;
  }

  const storeName = await settingString('store.name', 'Engineering Lab');
  const storeNameAr = await settingString('store.nameAr', 'Engineering Lab');
  const storeAddressAr = await settingString('contact.addressAr', 'أسيوط، مصر');
  const storeAddressEn = await settingString('contact.addressEn', 'Assiut, Egypt');
  let logoBuffer: Buffer | null = null;
  try {
    logoBuffer = await loadLogoBuffer(await resolveLogoUrl());
  } catch {
    logoBuffer = null;
  }
  const fonts = await loadFonts();

  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        autoFirstPage: false,
        // Our embedded TTF is the default font, so PDFKit never loads its built-in Helvetica
        // (that module cannot be resolved inside the Vercel bundle).
        font: fonts.regular as unknown as string,
      });
      const chunks: Buffer[] = [];
      doc.on('data', (chunk: Buffer) => chunks.push(chunk));
      doc.on('end', () => {
        const pdf = Buffer.concat(chunks);
        writeCache(order.orderNumber, pdf);
        resolve(pdf);
      });
      doc.on('error', reject);

      doc.registerFont('EL-Regular', fonts.regular);
      doc.registerFont('EL-Bold', fonts.bold);
      doc.addPage();

      const W = doc.page.width;
      const M = 48;
      const L = M;
      const R = W - M;
      const BRAND = '#0F766E';
      const MUTED = '#64748B';

      // Every string goes through bidiRuns so Arabic, digits and Latin keep their order.
      const useFont = (opts: { bold?: boolean; size?: number }) =>
        doc.font(opts.bold ? 'EL-Bold' : 'EL-Regular').fontSize(opts.size ?? 9.5);
      const measure = (t: string) => doc.widthOfString(t);
      const layout = (text: string) => {
        const rtl = isRtlText(text);
        const runs = bidiRuns(text, rtl);
        const width = runs.reduce(
          (sum, run, i) => sum + measure(run.text) + (run.spaceAfter && i < runs.length - 1 ? measure(' ') : 0),
          0,
        );
        return { rtl, runs, width };
      };
      const drawAt = ({ rtl, runs, width }: ReturnType<typeof layout>, start: number, y: number) => {
        let x = rtl ? start + width : start;
        for (const run of runs) {
          const runWidth = measure(run.text);
          if (rtl) x -= runWidth;
          doc.text(run.text, x, y, { lineBreak: false });
          const gap = run.spaceAfter ? measure(' ') : 0;
          x = rtl ? x - gap : x + runWidth + gap;
        }
      };
      // One line (never wraps); " | " separates the English and Arabic halves of a label.
      const put = (
        text: string,
        x: number,
        y: number,
        opts: { w: number; align: 'left' | 'right' | 'center'; bold?: boolean; size?: number; color?: string },
      ) => {
        useFont(opts).fillColor(opts.color ?? '#0F172A');
        const pieces = text.split(' | ').map(layout);
        const gap = 8;
        const total = pieces.reduce((sum, p) => sum + p.width, 0) + gap * (pieces.length - 1);
        let cursor = opts.align === 'left' ? x : opts.align === 'right' ? x + opts.w - total : x + (opts.w - total) / 2;
        for (const piece of pieces) {
          drawAt(piece, cursor, y);
          cursor += piece.width + gap;
        }
      };
      const left = (t: string, y: number, o: { bold?: boolean; size?: number; color?: string; w?: number } = {}) =>
        put(t, L, y, { ...o, w: o.w ?? 240, align: 'left' });
      const right = (t: string, y: number, o: { bold?: boolean; size?: number; color?: string; w?: number } = {}) => {
        const w = o.w ?? 240;
        put(t, R - w, y, { ...o, w, align: 'right' });
      };

      // Header
      let y = M;
      if (logoBuffer) {
        try {
          doc.image(logoBuffer, W / 2 - 22, y, { width: 44, height: 44 });
        } catch (error) {
          logger.warn({ err: error }, 'Failed to render invoice logo');
        }
      }
      left(storeName, y + 4, { bold: true, size: 16, color: BRAND });
      left(storeAddressEn, y + 26, { size: 9, color: MUTED });
      right(storeNameAr, y + 4, { bold: true, size: 16, color: BRAND });
      right(storeAddressAr, y + 26, { size: 9, color: MUTED });

      y += 70;
      doc.moveTo(L, y).lineTo(R, y).lineWidth(1).strokeColor(BRAND).stroke();
      y += 14;
      put('INVOICE  |  فاتورة', L, y, { w: R - L, align: 'center', bold: true, size: 18 });
      y += 36;

      // Meta rows: English label (left) · value (centre) · Arabic label (right)
      const date = new Date(order.createdAt);
      const metaRow = (en: string, value: string, ar: string) => {
        left(en, y, { w: 140, color: MUTED });
        put(value, L + 140, y, { w: R - L - 280, align: 'center', bold: true });
        right(ar, y, { w: 140, color: MUTED });
        y += 18;
      };
      metaRow('Invoice #', order.orderNumber, 'رقم الفاتورة');
      metaRow('Date', date.toLocaleDateString('en-GB'), 'التاريخ');
      const payment = {
        VODAFONE_CASH: 'Vodafone Cash | فودافون كاش',
        INSTAPAY: 'InstaPay | إنستاباي',
        COD: 'Cash on delivery | الدفع عند الاستلام',
      }[order.paymentMethod];
      metaRow('Payment method', payment, 'طريقة الدفع');
      y += 10;

      // Bill to
      const snap = (order.addressSnapshot ?? {}) as Record<string, unknown>;
      const parts = [snap.building, snap.street, snap.city, snap.governorate].filter(Boolean).map(String);
      const addr = parts.join(parts.some((part) => isRtlText(part)) ? '، ' : ', ');
      left('Bill to', y, { bold: true, color: BRAND });
      right('العميل', y, { bold: true, color: BRAND });
      y += 16;
      put(order.contactName, L, y, { w: R - L, align: 'left' });
      y += 14;
      put(order.contactEmail, L, y, { w: R - L, align: 'left', color: MUTED });
      y += 14;
      put(order.contactPhone, L, y, { w: R - L, align: 'left', color: MUTED });
      y += 14;
      if (addr) {
        useFont({});
        for (const line of wrapLine(addr, R - L, measure)) {
          put(line, L, y, { w: R - L, align: 'left', color: MUTED });
          y += 15;
        }
      }
      y += 12;

      // Items table
      const col = { no: L, sku: L + 24, name: L + 100, qty: R - 210, unit: R - 150, total: R - 70 };
      const header = (yy: number) => {
        doc.rect(L, yy - 4, R - L, 20).fillColor('#F1F5F9').fill();
        put('#', col.no, yy, { w: 20, align: 'left', bold: true, size: 8.5 });
        put('SKU', col.sku, yy, { w: 70, align: 'left', bold: true, size: 8.5 });
        put('Item | الصنف', col.name, yy, { w: 200, align: 'left', bold: true, size: 8.5 });
        put('Qty | الكمية', col.qty, yy, { w: 56, align: 'right', bold: true, size: 8.5 });
        put('Price | السعر', col.unit, yy, { w: 76, align: 'right', bold: true, size: 8.5 });
        put('Total | المجموع', col.total, yy, { w: 70, align: 'right', bold: true, size: 8.5 });
      };
      header(y);
      y += 24;
      for (const [i, item] of order.items.entries()) {
        useFont({ size: 8.5 });
        const nameLines = wrapLine(item.nameAr || item.nameEn, col.qty - col.name - 8, measure);
        const skuLines = wrapLine(item.sku, col.name - col.sku - 6, measure);
        const extra = (Math.max(nameLines.length, skuLines.length, 1) - 1) * 13;
        if (y + extra > doc.page.height - 190) {
          doc.addPage();
          y = M;
          header(y);
          y += 24;
        }
        put(String(i + 1), col.no, y, { w: 20, align: 'left', size: 8.5 });
        skuLines.forEach((line, n) => put(line, col.sku, y + n * 13, { w: 70, align: 'left', size: 8.5 }));
        nameLines.forEach((line, n) => put(line, col.name, y + n * 13, { w: 200, align: 'left', size: 8.5 }));
        put(String(item.qty), col.qty, y, { w: 56, align: 'right', size: 8.5 });
        put(formatEGP(item.unitPrice), col.unit, y, { w: 76, align: 'right', size: 8.5 });
        put(formatEGP(item.lineTotal), col.total, y, { w: 70, align: 'right', size: 8.5 });
        y += 19 + extra;
        doc.moveTo(L, y - 4).lineTo(R, y - 4).lineWidth(0.4).strokeColor('#E2E8F0').stroke();
      }

      // Totals
      y += 10;
      const totalRow = (en: string, ar: string, value: number, strong = false) => {
        put(`${en} | ${ar}`, R - 280, y, { w: 190, align: 'right', bold: strong, size: strong ? 11 : 9.5 });
        put(formatEGP(value), R - 86, y, { w: 86, align: 'right', bold: strong, size: strong ? 11 : 9.5, color: strong ? BRAND : '#0F172A' });
        y += strong ? 22 : 17;
      };
      totalRow('Subtotal', 'المجموع الفرعي', order.subtotal);
      if (order.discountTotal > 0) {
        totalRow('Discount', 'الخصم', -order.discountTotal);
      }
      totalRow('Shipping', 'الشحن', order.shippingFee);
      doc.moveTo(R - 280, y - 2).lineTo(R, y - 2).lineWidth(0.8).strokeColor(BRAND).stroke();
      y += 6;
      totalRow('Total', 'الإجمالي', order.total, true);

      // Customer note: wrapped by hand so Arabic word order survives across lines.
      const note = order.customerNote?.trim();
      if (note) {
        const bottom = doc.page.height - 80;
        const ensureRoom = (needed: number) => {
          if (y + needed > bottom) {
            doc.addPage();
            y = M;
          }
        };
        y += 12;
        ensureRoom(32);
        left('Notes', y, { bold: true, color: BRAND });
        right('ملاحظات', y, { bold: true, color: BRAND });
        y += 18;
        for (const paragraph of note.split(/\r?\n/)) {
          const align = isRtlText(paragraph) ? right : left;
          useFont({});
          for (const line of wrapLine(paragraph, R - L, measure)) {
            ensureRoom(16);
            align(line, y, { w: R - L });
            y += 16;
          }
        }
      }

      // Footer
      put(`${storeName}  |  Thank you for your order  |  شكراً لتسوقكم معنا`, L, doc.page.height - 56, {
        w: R - L,
        align: 'center',
        size: 8,
        color: MUTED,
      });

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

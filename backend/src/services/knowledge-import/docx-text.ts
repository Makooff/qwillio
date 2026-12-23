import zlib from 'zlib';
import { decodeEntities } from './html-text';

/**
 * Le texte d'un .docx sans dépendance: un .docx est une archive ZIP dont le
 * corps vit dans `word/document.xml`. On lit le répertoire central, on
 * décompresse cette seule entrée, et on garde les runs `<w:t>` paragraphe par
 * paragraphe. Les tableaux (tarifs) sortent une cellule par segment.
 */
const MAX_UNCOMPRESSED = 20 * 1024 * 1024;

function readEntry(zip: Buffer, name: string): Buffer | null {
  const eocd = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0 || eocd + 22 > zip.length) return null;
  const count = zip.readUInt16LE(eocd + 10);
  let offset = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count && offset + 46 <= zip.length; i++) {
    if (zip.readUInt32LE(offset) !== 0x02014b50) return null;
    const method = zip.readUInt16LE(offset + 10);
    const compressed = zip.readUInt32LE(offset + 20);
    const size = zip.readUInt32LE(offset + 24);
    const nameLen = zip.readUInt16LE(offset + 28);
    const extraLen = zip.readUInt16LE(offset + 30);
    const commentLen = zip.readUInt16LE(offset + 32);
    const local = zip.readUInt32LE(offset + 42);
    const entryName = zip.toString('utf8', offset + 46, offset + 46 + nameLen);
    offset += 46 + nameLen + extraLen + commentLen;
    if (entryName !== name) continue;
    if (size > MAX_UNCOMPRESSED || local + 30 > zip.length || zip.readUInt32LE(local) !== 0x04034b50) return null;
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(dataStart, dataStart + compressed);
    if (method === 0) return Buffer.from(data);
    if (method === 8) return zlib.inflateRawSync(data, { maxOutputLength: MAX_UNCOMPRESSED });
    return null;
  }
  return null;
}

export function docxToText(file: Buffer): string {
  const xml = readEntry(file, 'word/document.xml');
  if (!xml) throw new Error('docx_unreadable');
  return xml.toString('utf8')
    .split(/<\/w:p>/)
    .map(paragraph => {
      const cells = paragraph.split(/<\/w:tc>/).map(cell =>
        decodeEntities((cell.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:tab\/>/g) || [])
          .map(run => (run === '<w:tab/>' ? ' ' : run.replace(/<[^>]+>/g, '')))
          .join('')).trim());
      return cells.filter(Boolean).join(' | ');
    })
    .filter(Boolean)
    .join('\n');
}

export interface AssetDownloadEntry {
  label: string;
  url: string;
  filename?: string;
}

interface ZipInputFile {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosDateTime(date = new Date()): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosTime, dosDate };
}

/**
 * Builds an uncompressed (STORE) ZIP archive in memory.
 * PNG sprites are already compressed, so STORE is fast, lossless, and needs no external libraries.
 */
function buildZipBlob(files: ZipInputFile[]): Blob {
  const encoder = new TextEncoder();
  const { dosTime, dosDate } = getDosDateTime();

  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;
  let centralSize = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const checksum = crc32(file.data);
    const size = file.data.byteLength;

    const localHeader = new Uint8Array(30 + nameBytes.byteLength);
    const localView = new DataView(localHeader.buffer);
    localView.setUint32(0, 0x04034b50, true); // Local file header signature
    localView.setUint16(4, 20, true); // Version needed to extract (2.0)
    localView.setUint16(6, 0x0800, true); // UTF-8 filename flag
    localView.setUint16(8, 0, true); // Compression method: STORE
    localView.setUint16(10, dosTime, true);
    localView.setUint16(12, dosDate, true);
    localView.setUint32(14, checksum, true);
    localView.setUint32(18, size, true);
    localView.setUint32(22, size, true);
    localView.setUint16(26, nameBytes.byteLength, true);
    localView.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, file.data);

    const centralHeader = new Uint8Array(46 + nameBytes.byteLength);
    const centralView = new DataView(centralHeader.buffer);
    centralView.setUint32(0, 0x02014b50, true); // Central directory signature
    centralView.setUint16(4, 20, true); // Version made by
    centralView.setUint16(6, 20, true); // Version needed to extract
    centralView.setUint16(8, 0x0800, true); // UTF-8 filename flag
    centralView.setUint16(10, 0, true); // Compression method: STORE
    centralView.setUint16(12, dosTime, true);
    centralView.setUint16(14, dosDate, true);
    centralView.setUint32(16, checksum, true);
    centralView.setUint32(20, size, true);
    centralView.setUint32(24, size, true);
    centralView.setUint16(28, nameBytes.byteLength, true);
    centralView.setUint16(30, 0, true);
    centralView.setUint16(32, 0, true);
    centralView.setUint16(34, 0, true);
    centralView.setUint16(36, 0, true);
    centralView.setUint32(38, 0, true);
    centralView.setUint32(42, localOffset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    localOffset += localHeader.byteLength + size;
    centralSize += centralHeader.byteLength;
  }

  const endRecord = new Uint8Array(22);
  const endView = new DataView(endRecord.buffer);
  endView.setUint32(0, 0x06054b50, true); // End of central directory signature
  endView.setUint16(4, 0, true);
  endView.setUint16(6, 0, true);
  endView.setUint16(8, files.length, true);
  endView.setUint16(10, files.length, true);
  endView.setUint32(12, centralSize, true);
  endView.setUint32(16, localOffset, true);
  endView.setUint16(20, 0, true);

  const blobParts: BlobPart[] = [...localParts, ...centralParts, endRecord].map((part) => {
    const copy = new Uint8Array(part.byteLength);
    copy.set(part);
    return copy;
  });

  return new Blob(blobParts, { type: 'application/zip' });
}

export function extractAssetFilename(url: string, fallbackLabel?: string): string {
  const cleanUrl = url.split('?')[0].split('#')[0];
  const base = cleanUrl.split('/').pop()?.trim();
  if (base) return base;
  const safeLabel = (fallbackLabel ?? 'sprite').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return `${safeLabel}.png`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

function assertImageContentType(response: Response): void {
  const ct = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!ct.startsWith('image/')) {
    throw new Error(`Ожидалось изображение, получен тип: ${ct || 'unknown'}`);
  }
}

export async function downloadSingleAsset(entry: AssetDownloadEntry): Promise<void> {
  const response = await fetch(entry.url);
  if (!response.ok) {
    throw new Error(`Не удалось загрузить файл (${response.status})`);
  }
  assertImageContentType(response);
  const blob = await response.blob();
  const filename = entry.filename ?? extractAssetFilename(entry.url, entry.label);
  triggerBlobDownload(blob, filename);
}

export async function downloadAssetsZip(options: {
  archiveName: string;
  entries: readonly AssetDownloadEntry[];
  manifest?: Record<string, unknown>;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<{ downloadedCount: number; failedLabels: string[] }> {
  const { archiveName, entries, manifest, onProgress } = options;

  // Deduplicate by resolved filename so the ZIP never contains duplicate entries.
  const seenNames = new Set<string>();
  const uniqueEntries: Array<{ label: string; url: string; filename: string }> = [];
  for (const entry of entries) {
    let filename = entry.filename ?? extractAssetFilename(entry.url, entry.label);
    if (seenNames.has(filename)) {
      const dot = filename.lastIndexOf('.');
      const stem = dot > 0 ? filename.slice(0, dot) : filename;
      const ext = dot > 0 ? filename.slice(dot) : '';
      let counter = 2;
      while (seenNames.has(`${stem}_${counter}${ext}`)) counter += 1;
      filename = `${stem}_${counter}${ext}`;
    }
    seenNames.add(filename);
    uniqueEntries.push({ label: entry.label, url: entry.url, filename });
  }

  const files: ZipInputFile[] = [];
  const failedLabels: string[] = [];
  const manifestFiles: Array<{ label: string; filename: string; url: string; status: 'ok' | 'error' }> = [];

  for (let i = 0; i < uniqueEntries.length; i += 1) {
    const item = uniqueEntries[i];
    try {
      const response = await fetch(item.url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      assertImageContentType(response);
      const buffer = await response.arrayBuffer();
      files.push({ name: item.filename, data: new Uint8Array(buffer) });
      manifestFiles.push({ label: item.label, filename: item.filename, url: item.url, status: 'ok' });
    } catch {
      failedLabels.push(item.label);
      manifestFiles.push({ label: item.label, filename: item.filename, url: item.url, status: 'error' });
    }
    onProgress?.(i + 1, uniqueEntries.length);
  }

  if (files.length === 0) {
    throw new Error('Не удалось загрузить ни одного файла исходников');
  }

  const encoder = new TextEncoder();
  const manifestPayload = {
    archive: archiveName,
    exported_at: new Date().toISOString(),
    ...manifest,
    files: manifestFiles,
  };
  files.push({
    name: 'manifest.json',
    data: encoder.encode(JSON.stringify(manifestPayload, null, 2)),
  });

  const zipBlob = buildZipBlob(files);
  const safeArchiveName = archiveName.endsWith('.zip') ? archiveName : `${archiveName}.zip`;
  triggerBlobDownload(zipBlob, safeArchiveName);

  return {
    downloadedCount: files.length - 1,
    failedLabels,
  };
}

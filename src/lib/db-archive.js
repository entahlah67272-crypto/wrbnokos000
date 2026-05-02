import zlib from "zlib";

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIRECTORY_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIRECTORY_SIGNATURE = 0x06054b50;
const ZIP_VERSION = 20;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      if ((value & 1) === 1) {
        value = 0xedb88320 ^ (value >>> 1);
      } else {
        value >>>= 1;
      }
    }
    table[index] = value >>> 0;
  }
  return table;
})();

function toDosDateTime(dateValue) {
  const date = dateValue instanceof Date ? dateValue : new Date();
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);

  return { dosTime, dosDate };
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    const tableIndex = (crc ^ byte) & 0xff;
    crc = CRC32_TABLE[tableIndex] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function createDbJsonZipBuffer(fileBuffer, options = {}) {
  const safeFileBuffer = Buffer.isBuffer(fileBuffer) ? fileBuffer : Buffer.from(fileBuffer || "");
  const fileName = String(options.fileName || "db.json");
  const fileNameBuffer = Buffer.from(fileName, "utf8");
  const modifiedAt = options.modifiedAt instanceof Date ? options.modifiedAt : new Date();

  const { dosDate, dosTime } = toDosDateTime(modifiedAt);
  const checksum = crc32(safeFileBuffer);
  const compressedSize = safeFileBuffer.length;
  const uncompressedSize = safeFileBuffer.length;

  const localHeader = Buffer.alloc(30);
  localHeader.writeUInt32LE(LOCAL_FILE_HEADER_SIGNATURE, 0);
  localHeader.writeUInt16LE(ZIP_VERSION, 4);
  localHeader.writeUInt16LE(0, 6); // general purpose bit flag
  localHeader.writeUInt16LE(0, 8); // compression method (store)
  localHeader.writeUInt16LE(dosTime, 10);
  localHeader.writeUInt16LE(dosDate, 12);
  localHeader.writeUInt32LE(checksum, 14);
  localHeader.writeUInt32LE(compressedSize, 18);
  localHeader.writeUInt32LE(uncompressedSize, 22);
  localHeader.writeUInt16LE(fileNameBuffer.length, 26);
  localHeader.writeUInt16LE(0, 28); // extra length

  const localFileOffset = 0;
  const fileRecord = Buffer.concat([localHeader, fileNameBuffer, safeFileBuffer]);

  const centralHeader = Buffer.alloc(46);
  centralHeader.writeUInt32LE(CENTRAL_DIRECTORY_SIGNATURE, 0);
  centralHeader.writeUInt16LE(ZIP_VERSION, 4); // version made by
  centralHeader.writeUInt16LE(ZIP_VERSION, 6); // version needed
  centralHeader.writeUInt16LE(0, 8); // general purpose bit flag
  centralHeader.writeUInt16LE(0, 10); // compression method
  centralHeader.writeUInt16LE(dosTime, 12);
  centralHeader.writeUInt16LE(dosDate, 14);
  centralHeader.writeUInt32LE(checksum, 16);
  centralHeader.writeUInt32LE(compressedSize, 20);
  centralHeader.writeUInt32LE(uncompressedSize, 24);
  centralHeader.writeUInt16LE(fileNameBuffer.length, 28);
  centralHeader.writeUInt16LE(0, 30); // extra length
  centralHeader.writeUInt16LE(0, 32); // comment length
  centralHeader.writeUInt16LE(0, 34); // disk number start
  centralHeader.writeUInt16LE(0, 36); // internal attrs
  centralHeader.writeUInt32LE(0, 38); // external attrs
  centralHeader.writeUInt32LE(localFileOffset, 42);

  const centralDirectory = Buffer.concat([centralHeader, fileNameBuffer]);
  const centralDirectoryOffset = fileRecord.length;
  const centralDirectorySize = centralDirectory.length;

  const endOfCentralDirectory = Buffer.alloc(22);
  endOfCentralDirectory.writeUInt32LE(END_OF_CENTRAL_DIRECTORY_SIGNATURE, 0);
  endOfCentralDirectory.writeUInt16LE(0, 4); // disk number
  endOfCentralDirectory.writeUInt16LE(0, 6); // start disk
  endOfCentralDirectory.writeUInt16LE(1, 8); // entries in disk
  endOfCentralDirectory.writeUInt16LE(1, 10); // entries total
  endOfCentralDirectory.writeUInt32LE(centralDirectorySize, 12);
  endOfCentralDirectory.writeUInt32LE(centralDirectoryOffset, 16);
  endOfCentralDirectory.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([fileRecord, centralDirectory, endOfCentralDirectory]);
}

export function extractDbJsonFromZipBuffer(zipBuffer) {
  const buffer = Buffer.isBuffer(zipBuffer) ? zipBuffer : Buffer.from(zipBuffer || []);
  if (buffer.length < 30) {
    throw new Error("File ZIP tidak valid.");
  }

  let offset = 0;
  while (offset + 30 <= buffer.length) {
    const signature = buffer.readUInt32LE(offset);
    if (signature === CENTRAL_DIRECTORY_SIGNATURE || signature === END_OF_CENTRAL_DIRECTORY_SIGNATURE) {
      break;
    }

    if (signature !== LOCAL_FILE_HEADER_SIGNATURE) {
      offset += 1;
      continue;
    }

    const flags = buffer.readUInt16LE(offset + 6);
    const compressionMethod = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const uncompressedSize = buffer.readUInt32LE(offset + 22);
    const fileNameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);

    if ((flags & 0x08) !== 0) {
      throw new Error("ZIP menggunakan data descriptor yang belum didukung.");
    }

    const fileNameStart = offset + 30;
    const fileNameEnd = fileNameStart + fileNameLength;
    const dataStart = fileNameEnd + extraLength;
    const dataEnd = dataStart + compressedSize;

    if (dataEnd > buffer.length || fileNameEnd > buffer.length) {
      throw new Error("Struktur ZIP rusak.");
    }

    const fileName = buffer.slice(fileNameStart, fileNameEnd).toString("utf8");
    const normalizedFileName = fileName.replaceAll("\\", "/").toLowerCase();
    const compressedData = buffer.slice(dataStart, dataEnd);

    let contentBuffer;
    if (compressionMethod === 0) {
      contentBuffer = compressedData;
    } else if (compressionMethod === 8) {
      contentBuffer = zlib.inflateRawSync(compressedData);
    } else {
      throw new Error("Metode kompresi ZIP tidak didukung.");
    }

    if (normalizedFileName.endsWith("/db.json") || normalizedFileName === "db.json") {
      if (uncompressedSize > 0 && contentBuffer.length !== uncompressedSize) {
        throw new Error("Ukuran file db.json pada ZIP tidak valid.");
      }
      return contentBuffer;
    }

    offset = dataEnd;
  }

  throw new Error("File db.json tidak ditemukan di dalam ZIP.");
}


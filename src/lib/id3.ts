// ===== Enfòmasyon andedan yon fichye MP3 (tag ID3v2.3) =====
// Lè yon moun telechaje yon chante li achte, telefòn li ak lojisyèl mizik yo wè tit la, atis la,
// album nan, ane a, jan an ak pochèt la. San pakè npm: nou ekri tag la nou menm.

export type Id3Info = {
  title: string;
  artist: string; // egz: "Atis feat. Lòt Atis"
  album?: string;
  albumArtist?: string;
  track?: number;
  year?: number;
  genre?: string;
  comment?: string;
  url?: string;
  cover?: { mime: "image/jpeg" | "image/png"; data: Uint8Array };
};

const enc = new TextEncoder();

function concat(parts: Uint8Array[]) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

// Tèks UTF-16 ak BOM (ID3v2.3 pa konprann UTF-8): aksan Kreyòl yo (è, ò) rete kòrèk
function utf16(text: string) {
  const out = new Uint8Array(2 + text.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    out[2 + i * 2] = c & 0xff;
    out[3 + i * 2] = c >> 8;
  }
  return out;
}

function frame(id: string, body: Uint8Array) {
  const head = new Uint8Array(10);
  head.set(enc.encode(id), 0);
  const n = body.length;
  head[4] = (n >>> 24) & 0xff;
  head[5] = (n >>> 16) & 0xff;
  head[6] = (n >>> 8) & 0xff;
  head[7] = n & 0xff;
  return concat([head, body]);
}

const textFrame = (id: string, value: string) => frame(id, concat([new Uint8Array([1]), utf16(value)]));

export function buildId3(info: Id3Info): Uint8Array {
  const frames: Uint8Array[] = [textFrame("TIT2", info.title), textFrame("TPE1", info.artist)];
  if (info.album) frames.push(textFrame("TALB", info.album));
  if (info.albumArtist) frames.push(textFrame("TPE2", info.albumArtist));
  if (info.track) frames.push(textFrame("TRCK", String(info.track)));
  if (info.year) frames.push(textFrame("TYER", String(info.year)));
  if (info.genre) frames.push(textFrame("TCON", info.genre));
  frames.push(textFrame("TPUB", "UpMizik"));
  if (info.comment) {
    // COMM: enkodaj, lang (3), deskripsyon vid, tèks
    frames.push(frame("COMM", concat([new Uint8Array([1]), enc.encode("eng"), utf16(""), new Uint8Array([0, 0]), utf16(info.comment)])));
  }
  if (info.url) frames.push(frame("WOAF", enc.encode(info.url)));
  if (info.cover) {
    // APIC: enkodaj, mime + 0, tip 3 (pochèt devan), deskripsyon vid, imaj la
    frames.push(frame("APIC", concat([new Uint8Array([0]), enc.encode(info.cover.mime), new Uint8Array([0, 3, 0]), info.cover.data])));
  }

  const body = concat(frames);
  const size = body.length;
  const header = new Uint8Array([
    0x49, 0x44, 0x33, 3, 0, 0, // "ID3", v2.3, san flag
    (size >>> 21) & 0x7f,
    (size >>> 14) & 0x7f,
    (size >>> 7) & 0x7f,
    size & 0x7f,
  ]);
  return concat([header, body]);
}

// Retire tag ID3v2 ki deja nan kòmansman fichye a (pou pa gen 2)
export function stripId3(audio: Uint8Array): Uint8Array {
  if (audio.length > 10 && audio[0] === 0x49 && audio[1] === 0x44 && audio[2] === 0x33) {
    const size = ((audio[6] & 0x7f) << 21) | ((audio[7] & 0x7f) << 14) | ((audio[8] & 0x7f) << 7) | (audio[9] & 0x7f);
    const footer = audio[5] & 0x10 ? 10 : 0;
    const end = 10 + size + footer;
    if (end < audio.length) return audio.subarray(end);
  }
  return audio;
}

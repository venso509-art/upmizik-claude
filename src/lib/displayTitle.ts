// Clean a song or album title for display: "On_Lòt_Mwen.mp3" → "On Lòt Mwen".
// Underscores become spaces, a leftover audio extension is dropped,
// and repeated spaces collapse into one.
export function displayTitle(title: string | null | undefined): string {
  if (!title) return "";
  return title
    .replace(/\.(mp3|wav|m4a|flac|ogg|aac)\s*$/i, "")
    .replace(/_+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

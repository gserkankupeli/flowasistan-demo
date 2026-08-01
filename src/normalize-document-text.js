/**
 * n8n Code node: "Normalize Document Text"
 *
 * Part of the knowledge-base ingestion path (Google Drive -> text extraction
 * -> here -> chunking -> embeddings -> Supabase pgvector).
 *
 * PDF text extraction leaks binary and hex artefacts into the output. Left in
 * place they get embedded as if they were content and pollute retrieval, so
 * chunks are cleaned and anything shorter than 50 characters is dropped.
 *
 * Input:  items with { data: string } from "Extract from File"
 * Output: cleaned items, short/empty ones removed
 */

// Strip binary/hex noise out of extracted document text
const items = [];

for (const item of $input.all()) {
  let text = item.json.data || '';
  
  // Make sure we are working with a string
  if (typeof text !== 'string') {
    text = JSON.stringify(text);
  }
  
  // Drop binary/hex artefacts left by PDF extraction
  text = text.replace(/f[0-9a-f]+\s*/gi, '')
             .replace(/0x[0-9a-f]+/gi, '')
             .replace(/\d{5,}/g, '') // drop 5+ digit numbers
             .replace(/[^\x20-\x7E\u00A0-\u00FF\u0100-\u017F\u0180-\u024F\u1E00-\u1EFF\u0400-\u04FF\u011E\u011F\u0130\u0131\u015E\u015F]/g, ' ') // keep Latin-1/Turkish letters
             .replace(/\s+/g, ' ')
             .trim();
  
  // Keep only chunks with real content
  if (text.length > 50) {
    items.push({
      json: {
        ...item.json,
        data: text
      }
    });
  }
}

return items;

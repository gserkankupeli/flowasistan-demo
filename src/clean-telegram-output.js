/**
 * n8n Code node: "Clean Output For Telegram"
 *
 * Runs between the LLM agent and the Telegram sendMessage call.
 *
 * Why it exists: the agent replies in markdown, but the reply is sent with
 * parse_mode=HTML. Unescaped '<', '>', '&' and stray markdown make Telegram
 * reject the message with 400 Bad Request, which silently drops the answer.
 * This node strips the characters Telegram's HTML parser chokes on and
 * re-flows the text into something that reads like a chat message rather
 * than a document.
 *
 * Input:  items with { output: string }  (agent result)
 * Output: same items with a rewritten `output`
 */

const items = [];

for (const item of $input.all()) {
  let output = item.json.output || '';
  
  if (typeof output !== 'string') {
    output = String(output);
  }
  
  // Remove characters Telegram's HTML parse mode chokes on
  output = output
    // Strip markdown emphasis, keep line breaks
    .replace(/\*\*/g, '') // Bold
    .replace(/\*/g, '') // Italic
    .replace(/`/g, '') // Code
    .replace(/~/g, '') // Strikethrough
    .replace(/\|/g, '') // Table
    // Brackets -> parentheses
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    // Strip HTML-significant characters
    .replace(/</g, '')
    .replace(/>/g, '')
    // Turkish-language output, "&" reads as "ve" in the rendered message
    .replace(/&/g, 've')
    // Normalise dashes
    .replace(/—/g, '-')
    .replace(/–/g, '-')
    // Normalise quotes
    .replace(/[""]/g, '"')
    .replace(/['']/g, "'")
    // Zero-width characters
    .replace(/[\u200B-\u200D\uFEFF]/g, '');
  
  // Re-flow the text for a chat bubble
  output = output
    // Normalise bullet markers
    .replace(/^[\s]*[-•*]\s/gm, '\n• ')
    // Normalise numbered lists
    .replace(/^[\s]*(\d+)\.[\s\n]*/gm, '\n$1. ')
    // Break after heading lines ending in a colon
    .replace(/([^\n]):[\s]*\n/g, '$1:\n\n')
    // Split paragraphs, but not on decimal points or abbreviations
    .replace(/(?<![A-ZÇĞİÖŞÜa-zçğışöü]{1,4})(?<!\d)\.\s+(?=[A-ZÇĞIÖŞÜ])/g, '.\n\n')
    // At most one blank line
    .replace(/\n{3,}/g, '\n\n')
    // Collapse spaces
    .replace(/[ \t]+/g, ' ')
    // Trim each line
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .trim();
  
  items.push({
    json: {
      ...item.json,
      output: output
    }
  });
}

return items;

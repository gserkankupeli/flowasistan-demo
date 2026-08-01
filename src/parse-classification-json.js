/**
 * n8n Code node: "Parse Classification JSON"
 *
 * The classifier model is asked to answer with a bare JSON object, but it
 * regularly wraps the answer in a ```json fence. Feeding that straight into
 * JSON.parse throws and kills the run, so the fence is stripped first.
 *
 * Input:  Gemini response, text in content.parts[0].text
 * Output: the parsed object -> { category_name, summary, has_appointment,
 *         doctor, appointment_date, treatment }, consumed by the CRM nodes.
 */

// Raw model output
const aiResponse = $input.item.json.content.parts[0].text;

// Strip the ```json fence the model sometimes adds
const cleanJson = aiResponse.replace(/```json/g, '').replace(/```/g, '').trim();

// Parse into real data
return JSON.parse(cleanJson);

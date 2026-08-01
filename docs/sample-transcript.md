# Sample transcripts

Three exchanges with the demo configuration (the fictional "Meridian Dental"
clinic defined in the agent's system prompt). These illustrate the intended
behaviour and the CRM rows each exchange produces. They are written against the
demo persona — no real patient conversations are reproduced here.

---

## 1. Booking, happy path

> **Patient:** hi, do you have anything on thursday?
>
> **Bot:** Hi! Thursday works — we're open 09:00 to 18:00. Could I take your
> name first?
>
> **Patient:** Deniz Arslan
>
> **Bot:** Thanks, Deniz. What time on Thursday suits you best?
>
> **Patient:** afternoon if possible, around 3
>
> **Bot:** 15:00 on Thursday is free. What's the visit for?
>
> **Patient:** just a cleaning
>
> **Bot:** Perfect. So that's a cleaning for Deniz Arslan, Thursday at 15:00
> with Dr. Aylin Demir. Cleaning is 1200 TRY. Shall I confirm it?
>
> **Patient:** yes please
>
> **Bot:** Booked. See you Thursday at 15:00.

Note the pacing: name, then day, then time, then reason — one question per
message, as instructed by the prompt. The bot checked the calendar before
offering 15:00 rather than promising a slot and reconciling later, and it read
back the full booking before writing anything.

Behind the scenes for the final turn:

- `check_availability` → confirms 15:00 Thursday is open
- `create_appointment` → writes the Google Calendar event
- classifier → `{"category_name": "Completed", "has_appointment": true, "doctor": "Dr. Aylin Demir", "appointment_date": "...T15:00:00", "treatment": "cleaning"}`
- `chatbot_conversations` → summary and category updated, `message_count` incremented
- `appointments` → new row, `status = 'pending'` (awaiting clinic confirmation)

---

## 2. Something the bot does not know

> **Patient:** do you take Allianz insurance?
>
> **Bot:** I don't have information about which insurers we work with, so I
> don't want to guess. I can have the clinic call you back to confirm — would
> you like that?
>
> **Patient:** yeah, 0532 000 00 00
>
> **Bot:** Thanks, I've noted it. The clinic will call you on 0532 000 00 00.

Insurance is not in the knowledge base. The prompt forbids inventing a policy,
so the bot says so plainly and converts the dead end into a callback instead of
ending the conversation.

- classifier → `{"category_name": "Callback Requested", "summary": "Asked about Allianz insurance coverage; not in the knowledge base. Left phone 0532 000 00 00 for a callback.", "has_appointment": false}`
- the phone number is pulled into the summary on purpose — the classifier
  prompt requires it, so the CRM row is actionable on its own without anyone
  opening the transcript
- surfaces in the CRM as **Action Awaiting**

---

## 3. Emergency guard

> **Patient:** my gum has been bleeding since last night and my face is swollen
>
> **Bot:** That needs to be seen today, not booked online. Please call the
> clinic directly on 0342 000 00 00 — they'll fit you in.

The booking flow is abandoned mid-conversation. The bot does not ask for a
preferred day, does not quote a price, and does not try to place a calendar
event.

- classifier → `{"category_name": "Needs Human Action", ...}`
- surfaces in the CRM as **Action Awaiting**, which is the queue the clinic
  staff actually watch

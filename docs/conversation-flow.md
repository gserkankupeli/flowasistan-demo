# Conversation flow

## Runtime path of a single message

```mermaid
flowchart TD
    T[Telegram Trigger<br/>webhook] --> TY[sendChatAction: typing]
    TY --> FC[Find Customer<br/>by telegram_id]
    FC --> CE{Customer<br/>exists?}
    CE -- no --> CC[Create Customer]
    CE -- yes --> FOC[Find open conversation]
    CC --> FOC
    FOC --> COE{Open<br/>conversation?}
    COE -- no --> OC[Open conversation]
    COE -- yes --> VT{Voice or text?}
    OC --> VT
    VT -- voice --> DV[Download voice file] --> TR[Transcribe<br/>Gemini 2.5 Flash] --> AG
    VT -- text --> ET[Extract text] --> AG

    AG[RAG Agent<br/>Vertex AI + tools + memory]
    AG --> CO[Clean output for Telegram]
    CO --> SR[Send Telegram reply]

    SR --> CS[Classify + summarise]
    CS --> PJ[Parse classification JSON]
    PJ --> LC[Look up category]
    LC --> UL[Update conversation log]
    UL --> AB{Appointment<br/>booked?}
    AB -- yes --> SA[Save appointment]
    AB -- no --> E[end]

    style SR fill:#2d7,stroke:#164,color:#000
    style AG fill:#79f,stroke:#238,color:#000
```

The dashed line worth noticing is between **Send Telegram reply** and
**Classify + summarise**: the patient already has their answer before any CRM
work starts. Everything after the reply is bookkeeping, so a failure in
classification, category lookup or the database cannot delay or swallow a
response. This is deliberate — it has already paid off in production, when the
classifier's API quota ran out and users kept getting answers while only the
CRM logging failed.

## State

State lives in three places, each with a different lifetime.

| Layer | Store | Lifetime | Purpose |
|---|---|---|---|
| Turn memory | Postgres `chat_storage`, keyed by Telegram chat id | last 10 turns | lets the agent resolve "make it Thursday instead" |
| Session | `chatbot_conversations` row with `status = 'active'` | until closed | groups turns into one CRM record, carries the running summary |
| Identity | `customers` row keyed by `telegram_id` | permanent | a returning patient is recognised on message one |

There is no separate slot-filling state machine. Appointment details are
collected by the agent inside the conversation and only become structured data
after the reply, when the classifier extracts `doctor`, `appointment_date` and
`treatment` from the exchange. The trade-off is deliberate: the conversation
stays natural and out-of-order answers work, at the cost of one extra model
call per turn.

## Tools available to the agent

| Tool | Backing | Notes |
|---|---|---|
| `knowledge_base` | Supabase pgvector | clinic facts: services, address, doctors, pricing policy |
| `check_availability` | Google Calendar | lists taken slots for the next 30 days |
| `find_appointment` | Google Calendar | resolves a patient name to an event id |
| `create_appointment` | Google Calendar | writes the event |
| `delete_appointment` | Google Calendar | requires an id from `find_appointment` first |

`delete_appointment` cannot be called on its own — its description tells the
model it must resolve an id through `find_appointment` first. Without that
constraint the model invents plausible-looking event ids.

## Fallback and guard behaviour

The rules below are enforced in the agent's system prompt (quoted in full in
the README) and are the part of the design that got the most iteration.

**Unknown information.** The agent may only answer from the knowledge base. If
something is not there it says so and offers a callback rather than guessing.
Prices and dates are named explicitly in the prompt because those are the two
things a hallucination actually costs money.

**Medical emergency.** Severe pain, bleeding or swelling stops the booking flow
outright and hands the patient a phone number. A booking bot that keeps asking
for a preferred time slot while someone describes bleeding is the failure mode
worth engineering against.

**Out of scope.** Anything unrelated to the clinic gets a short statement that
it is outside what this assistant handles — no attempt to be a general
assistant.

**Language.** The reply follows the language the patient wrote in.

**Malformed model output.** The classifier is asked for bare JSON and regularly
returns it inside a ```json fence. `parse-classification-json.js` strips the
fence before parsing, because an unhandled `JSON.parse` throw here would fail
the run after the patient had already been answered.

**Telegram formatting.** Replies are sent with `parse_mode=HTML`, and markdown
from the model breaks that parser with a 400 that silently drops the message.
`clean-telegram-output.js` removes the offending characters and re-flows the
text into chat-sized paragraphs.

# Path Finder API

Base URL: `http://localhost:3000/api`

Every success is `{ "success": true, "data": ..., "message": "..." }`.
Every error is `{ "success": false, "message": "..." }`, and the message can be shown to the student.

All endpoints except `health`, `register` and `login` need `Authorization: Bearer <token>`.

"Nothing yet" is not an error: the GET endpoints answer 200 with `data: null`.

| Endpoint | Body | `data` in the response |
|---|---|---|
| `GET /health` | | `{ status, database }` |
| `POST /auth/register` (201) | `{ fullName, email, password }`, password 8–72 characters (at most 72 bytes) and not a common one | `{ token, user }` |
| `POST /auth/login` | `{ email, password }` | `{ token, user }` |
| `POST /auth/logout` | none | `null`. Ends the student's logins on every device: their earlier tokens then get 401 |
| `GET /students/profile` | | profile or `null` |
| `PUT /students/profile` | any of the profile fields below | profile |
| `POST /assessments` (201) | `{ answers }` | `{ id, studentId, answers, submittedAt }` |
| `GET /assessments/latest` | | assessment or `null` |
| `POST /recommendations/generate` (201) | none | recommendation |
| `GET /recommendations/latest` | | recommendation or `null` |
| `POST /ai/chat` | `{ message, conversationId? }`, message up to 2000 characters | `{ conversationId, reply, userMessage, assistantMessage }` |
| `GET /ai/chat/history` | optional `?conversationId=` | `{ conversationId, messages }`, oldest first |

`user` is `{ id, fullName, email, role, createdAt }`.

## Profile fields

All are optional. Omitted fields keep their value, and `null` clears a field.

- Text: `educationLevel`, `academicStream`, `budget`, `preferredLocation`, `careerGoals`
- Lists of text: `subjects`, `interests`, `skills`
- `grades`: any JSON, for example `{ "Matric": "88%" }`

## Assessment answers

These four sections are required. Each may be text, a list or an object. Extra sections are kept.

```json
{
  "answers": {
    "academicBackground": { "level": "Intermediate", "stream": "Pre-Engineering" },
    "interests": ["robotics"],
    "skills": ["mathematics"],
    "careerGoals": "Work in technology"
  }
}
```

## Recommendation

```json
{
  "id": "uuid",
  "assessmentId": "uuid",
  "studentId": "uuid",
  "profileAnalysis": { "summary": "..." },
  "strengths": ["..."],
  "skillGaps": ["..."],
  "careerRecommendations": [{ "career": "...", "reason": "...", "requiredSkills": ["..."] }],
  "degreeOptions": [{ "degree": "...", "reason": "..." }],
  "roadmap": [{ "duration": "Month 1", "goal": "...", "tasks": ["..."] }],
  "model": "gemini-3.6-flash",
  "createdAt": "2026-12-28T10:00:00.000Z"
}
```

Show a loading state and disable the button while generating. It can take up to 90 seconds, or 180 if the first answer has to be redone.
Label the result as AI suggestions, not verified facts.

## Chat

Messages are `{ id, conversationId, role, message, createdAt }`, with role `USER` or `ASSISTANT`.
Without a `conversationId`, chat and history use the student's latest conversation. To start a new one, send a new `crypto.randomUUID()`.

## Error codes

| Code | Meaning |
|---|---|
| 400 | Invalid input, or generating before completing the assessment |
| 401 | Wrong login, or missing, expired or logged-out token: send the student to the login page |
| 409 | Email already registered |
| 413 | Request too large |
| 429 | Too many requests. Per minute: 5 generations, 15 chat messages, 10 assessments (100 a day), 20 profile saves, 20 register/login per email (100 per network address) |
| 502, 503, 504 | AI service failed, is busy or not configured, or timed out: offer a retry |

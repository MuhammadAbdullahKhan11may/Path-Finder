# Path Finder: student frontend

Plain HTML, CSS and JavaScript. There is nothing to install or build.

## Run

From this folder:

```
python serve.py
```

Open http://localhost:5510. `serve.py` tells browsers to check for newer files every time. Any static server works, but `python -m http.server` lets browsers show old pages for hours after a change.

The pages load their CSS and JavaScript with a version, such as `style.css?v=20261231c`. After changing any CSS or JavaScript file, change that number in all six HTML files. This protects anyone who uses another server.

## Demo mode and live mode

`js/api.js` starts with `USE_MOCK: true`. In this mode the site uses `js/mock.js`, keeps data in the browser and labels everything as demo content.

To use the backend, set `USE_MOCK: false`. To switch one browser without editing code, open any page with `?api=live` or `?api=mock`. The choice is remembered. This works only on `localhost`, `127.0.0.1` or pages opened from disk; on any other address the setting in `js/api.js` always applies.

## Backend contract

The contract is `Back_End/API.md`. Every request and response is documented at the top of `js/api.js`, which also converts between the backend's format and the pages' own format.

Live mode was checked against the running backend on 30 and 31 December 2026:

- Accounts: registration, login, and logout on the server. A token used after logout is refused.
- Saving: profile and assessment.
- Real AI replies with `gemini-3.6-flash`: one report (about 30 seconds) and one chat answer (about 60 seconds, which included an automatic retry). Both were still there after logging out and in.
- Error replies, including the AI service being busy.

That is one successful run, not proof that Gemini is always available. The earlier model, `gemini-3.8-flash`, failed in every live attempt with timeouts or 503 errors. For a demonstration, follow `DEMO.md`.

### Handled in the frontend

| Topic | Backend | Frontend |
| --- | --- | --- |
| Assessment | Nested under `answers`, returns `submittedAt` | Flat page format, converted both ways |
| Option values | Free text | Sent as readable words such as "Pre-Engineering", because the AI reads them |
| Student name | Kept away from the AI | Taken from the account, never sent in answers. The name field is read-only once logged in |
| Match percentage | Not returned | Hidden in live mode |
| Degrees | One list for the whole report | Shown in their own section |
| Required skill levels | Skill names only | Names shown without target levels |
| Next steps | Not returned | Fixed general advice, not from the AI |
| Report for earlier answers | `GET /recommendations/latest` returns the newest report, whichever assessment it came from | Hidden unless its `assessmentId` matches the latest assessment |
| Unreadable success reply | Never expected | Shown as an error with a retry |
| Limits | Password 8 to 72 characters (72 bytes), up to 50 subjects | Checked before sending, with a clear message |
| Common passwords | Refused at registration | The backend's message is shown |
| Number of careers | The output check allows up to 10 | First three shown |
| Message roles | `USER`, `ASSISTANT` | Converted to lower case |

### AI notice

In live mode, the registration form says that answers and chat messages may be sent to Google Gemini, that recommendations can be inaccurate, and that sensitive personal information should not be entered. It is hidden in demo mode, which sends nothing.

### Waiting for a report

The assessment page shows three stops (profile, assessment, report), the time so far and a message that changes with it. If the report fails, the answers stay saved and "Try again" is offered.

"Try again" first asks the backend whether a report for these answers has arrived. If the page was closed or the connection broke while the backend was still working, it keeps checking every 10 seconds, for up to about three minutes from the first request, before it asks for a new report. This avoids paying for the same report twice. The answers are not saved a second time unless they were changed.

Submitting again after a finished report always creates a new report.

### Logging out

In live mode, logging out calls `POST /auth/logout`, which ends the student's logins on every device. The browser is always logged out, even if the backend cannot be reached, but in that case the old token keeps working until it expires.

### Unfinished drafts

Drafts are kept in the browser, one per account, so students sharing a computer do not see each other's answers. Logging out deletes that student's draft. A draft started before login stays in its tab: it moves to the account when the student submits it and logs in, and is discarded if someone logs in any other way.

### Available but not used

- `GET /students/profile`: the pages read the latest assessment instead.
- `conversationId`: every student has one continuing conversation.
- `GET /health`: this is an addition to the agreed endpoint list.

### Open points

- If a student resubmits and generation fails, the pages hide the earlier report, but the backend still gives it to the AI assistant until a new one is generated.
- No endpoint changes the account name.

## Tests

```
node --test tests/*.test.mjs
```

Needs Node 22 or newer and Chrome or Edge; there is nothing to install. Set `BROWSER_PATH` if the browser is somewhere unusual. The live-mode tests use a stand-in backend inside the browser, so they never reach the real one, create accounts or call Gemini.

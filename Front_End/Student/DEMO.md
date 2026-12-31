# Path Finder: demonstration walkthrough

About 7 minutes. Part A uses demo mode and always works. Part B shows the real backend, database and saved AI report. Part C is optional and calls Gemini live.

## Before the judges arrive

1. Start the backend from `Back_End/` with `npm.cmd start` and leave the window open.
2. Open http://localhost:3000/api/health. It should show `"database":"up"`.
3. Start the site from `Front_End/Student/` with `python serve.py`.
4. Prepare two browser windows. Use a private window for the second one, so the two modes stay separate.
   - **Window 1, demo mode:** http://localhost:5510/index.html?api=mock
   - **Window 2, live mode:** http://localhost:5510/login.html?api=live
5. In window 1, open the dashboard. If it does not say "You are viewing a sample student", choose **Clear demo data**.
6. In window 2, log in once with the Test Student account to check the password, then log out.
7. Check that the internet connection works, if you plan to do part C.

Use fictional details only. Do not type real student information, and do not show the `.env` file or the backend window on the projector.

## Opening (30 seconds)

> "Many students in Pakistan choose a degree from marks, family advice or whatever their friends pick. Path Finder starts from their subjects, skills and budget, and gives them careers to explore, the reasons, and a plan to start."

Show the landing page in window 1. Choose **See an example report**, then scroll back up.

## Part A: the student's journey, demo mode (3 minutes)

1. Choose **Start the assessment**.
2. Choose **Next** with the form empty. Each missing answer gets its own message.
3. Fill in the four steps:

   | Step | Enter |
   | --- | --- |
   | Academics | Sara Ahmed, Intermediate / HSSC, Pre-Engineering, Mathematics and Physics, 82 percent |
   | Interests | Technology |
   | Skills | Mathematics Strong, Programming Basic, Communication Basic, Creativity Good, Problem-solving Good, Leadership Basic |
   | Goals | Technology, University degree, PKR 100,000 to 300,000, Punjab |

4. Submit, then choose **View my recommendations**.
5. On the report, point out:
   - three careers in order: Cybersecurity Analyst, Software Engineer, Data Analyst
   - **Why it fits you**, which refers to Sara's own answers
   - the skill gap: programming
   - the section bar: choose **Roadmap**
   - the official sources at the end, because the app does not claim to know admission rules
6. Open **AI Assistant** and choose "Which skills should I learn first?". It answers from this report.

> "This part runs in the browser with simple matching rules, and it is labelled as a demo. The next part is the real system."

## Part B: the real system (2 minutes)

1. In window 2, log in with the Test Student account.
2. The dashboard shows the career report that Gemini wrote earlier, read from PostgreSQL.
3. Open **Recommendations**. Point out the "AI-generated guidance" notice.
4. Open **AI Assistant**. The earlier question and answer are still there.
5. Choose **Log out**, then log in again. Everything is still there.

> "Passwords are stored only as bcrypt hashes. Each student can read only their own data. Logging out ends the session on the server, so an old token stops working."

## Part C: live Gemini (optional, 1 to 2 minutes)

Do this only if part B went well and there is time.

1. In **AI Assistant**, ask one question, such as "What degree should I pursue?".
2. While you wait, explain that the backend retries once if Gemini is busy, and that a failure never loses the student's work.

One question is safer than a new report. **Do not submit a new assessment on the Test Student account:** its saved report is hidden until a new one is finished, so a Gemini failure would leave you with nothing to show.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| "The AI service is busy" | Say that this is the designed error screen, then go back to the saved report |
| Backend or database is down | Finish in window 1. Demo mode needs neither |
| Old colours or layout | Check that the address starts with `localhost:5510` |
| "Port 5510 is already in use" | Run `python serve.py 5520` and use 5520 in the addresses |
| Window shows the wrong mode | Add `?api=mock` or `?api=live` to the address |
| "Too many requests" | Wait a minute, and use window 1 meanwhile |
| No internet | Parts A and B still work. Skip part C |

## Questions judges may ask

**Is the AI making the decision?** No. It suggests careers to explore and gives reasons. The report says that AI can make mistakes and points to official bodies.

**What does the AI receive?** The assessment answers and chat messages. The student's name and email are not added. Students are told this when they register.

**What if Gemini fails?** Each attempt has a 45-second limit, with one retry. The answers are already saved. "Try again" first checks whether a report has arrived, so it does not ask Gemini twice for the same one.

**What is the match percentage?** It appears only in demo mode and shows how closely the answers fit a career. It is not a chance of admission. The AI report has no percentage.

**What is it built with?** HTML, CSS and JavaScript, a NestJS API, PostgreSQL with Prisma, and Google Gemini.

**Is it ready for the public?** Not yet. It would need email verification, password reset, account deletion, a full privacy and consent process, and a review of Google's age rules for Gemini, because many of the students would be under 18.

## Afterwards

Choose **Clear demo data** in window 1, log out in window 2, and stop both programs with `Ctrl+C`.

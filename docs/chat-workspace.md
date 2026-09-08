# Chat workspace

The default workspace is now a research conversation. Create a project with a
name, then describe the research question in chat. No research brief is required
for ordinary Q&A. The header always shows the current Program and Project,
including on small screens. Changing Program updates the available Projects and
clears the previous conversation selection. The sidebar shows only
conversations belonging to the selected project. New conversations share project
files while keeping their message histories separate. Existing conversation
messages remain visible without opening a disclosure panel.
The former `/workflow` conversation route redirects to the main chat; Advanced
no longer offers a second Research Workspace chat entry.

The composer accepts PDF, PNG, JPEG, WebP, TXT, Markdown, CSV and TSV files through
the attachment button, drag and drop, or pasted images. Originals are retained;
image previews are decoded, normalized and resized before model use. PDFs reuse
the existing Program library with an explicit Project link. Files are available
in the Project files panel and can be attached again in later messages. Archive
hides a file from new selections while preserving earlier message references.
PDF citations open the exact page in the built-in PDF viewer.

Auto R answers general questions, interprets supported images, reads project
papers, analyzes supplied data and conducts bounded literature research. Web
search uses global English queries and existing configured scholarly providers.
Relevant openly licensed PDFs are selected for reading; metadata, abstract text,
page excerpts, model hypotheses and user-supplied observations remain distinct.
The Web checkbox controls search for the message. It does not disable the
configured language-model provider. Files selected for analysis are sent to that
provider as bounded text or images.

Research requests run in a PostgreSQL-backed queue, independently of the browser
connection. Progress and answers survive reloads. Two workers may run at once,
so a question can be answered while another research task is running. Tasks can
be stopped and retried; leases prevent stale workers from publishing answers.
The current task limits are 20 minutes, eight model calls, three search rounds,
and up to twelve acquired PDFs. Limits are implementation defaults, not a claim
of exhaustive literature coverage. Model requests and returned source labels
are validated. Chemistry correctness still requires substantive review.

Research notes and reports are saved automatically. Reports can be copied or
downloaded with their source list. They are Agent outputs, not researcher-signed
experimental records. Existing formal records, research runs and administration
remain under Advanced; the chat does not claim to perform physical experiments.

## API

- `GET/POST /api/projects/:projectId/chat`: read a conversation or enqueue a message.
  GET accepts `sessionId`; POST accepts `message`, `attachmentIds`, `sessionId`,
  `language`, `onlineAllowed`, and a stable `requestKey` for retries.
- `GET/POST /api/projects/:projectId/chat/sessions`: list or create conversations.
- `POST /api/projects/:projectId/chat/files?filename=...`: upload a binary file
  with its actual Content-Type (25 MB maximum; UTF-8 data files 1 MB maximum).
- `GET /api/projects/:projectId/chat/files/:fileId/content` or `/preview`:
  retrieve an authenticated project file or derived preview.
- `POST /api/projects/:projectId/chat/files/:fileId/archive`: hide from new selections.
- `POST /api/projects/:projectId/chat/jobs/:jobId/cancel` or `/retry`: control a task.

Migrations 118 and 119 add project files, durable chat jobs and conversations.
All file and session lookups bind the project. Existing data and old workflow
routes remain available. Restart the API after pulling changes to apply the
migrations; install dependencies and rebuild the web application.

Run `npm test`, `npm run build:web:clean` and `npm run test:chat-integration`.
The chat integration suite uses a unique disposable database and temporary files,
and exercises project creation, attachment scope, retry identity, cancellation,
lease recovery and conversation isolation.

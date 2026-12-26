# data/

- grn_snapshot.json: `{ "read": "YYYY-MM-DD", "text": "## Sheet: ...\n<tab-separated rows>" }`. This is the GRN tracker as last saved. It is the same text the Microsoft 365 connector returns for the workbook.
- lab_page.json: the Reliability Lab snapshot (projects `P`, material evaluations `M`, tests, files, read date).
- private/: written by the server. It holds the session key, encrypted passwords, encrypted Microsoft tokens and the sign-in log. Back it up, and never share or commit it.

When you replace a snapshot, refresh the tracker in the browser. The server rebuilds the page by itself.

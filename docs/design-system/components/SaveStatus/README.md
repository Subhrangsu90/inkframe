# SaveStatus

Tells people whether their words are stored.

| Status | Show it when |
| --- | --- |
| Saved | The server has confirmed the edit is in the database. Never earlier. |
| Saving… | An edit is waiting for that confirmation |
| Offline | The connection is lost. Pair it with the offline `Banner`. |
| Not saved | The server refused the edit or storage is full |
| View only | The person may read but not edit |

- Every status has an icon and a word, never color alone.
- Use `role="status"`, and announce only changes to Offline, Not saved and back to Saved.

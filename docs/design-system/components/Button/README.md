# Button

Starts an action, such as sharing or saving a setting.

**You provide** the label, and an icon only when it helps people find the button faster.

| Class | Use |
| --- | --- |
| `nib-button--main` | The one main action on a screen or in a dialog |
| `nib-button` | Other actions |
| `nib-button--quiet` | Actions inside bars and cards |
| `nib-button--danger` | Deleting for good |

- Start with a verb: "Import file", not "OK".
- A danger button names what it deletes, because mulberry and red can look alike.
- While work runs, keep the button's place, show the spinner and change the label. Set `aria-busy="true"`.
- A disabled button needs a tooltip that says why.

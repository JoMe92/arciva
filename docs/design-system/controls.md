# Choosing a control

Start with the sentence a person would say. “Show more” can mean three different things. **Show more commands** opens a menu, **show more file settings** expands the page and **choose another format** changes a value. Each needs its own control. The [gallery](README.md#seeing-it) lets you try all three under **Choose a control**.

## Decide from the result

| What should happen? | Use | Look for after acting | Rules |
| --- | --- | --- | --- |
| Run a frequent command | A [button](components.md#button) with a verb and an object | The effect or a busy label, then the result | BTN-1, BTN-4, BTN-5 |
| Enable a tool until pressed again | A secondary or plain button with `aria-pressed` | Same name and position, heavier edge while on | BTN-9, KEY-12 |
| Open a page | A link, also in a [list row](components.md#lists-and-data) | Destination heading and current place | NAV-2, NAV-5 |
| Offer occasional commands on one object | [OverflowMenu](components.md#menu) beside that object | A named menu with one target per entry | MENU-5, MENU-11, MENU-12 |
| Ask for input or confirmation | Close the menu, then open a [dialog](patterns.md#dialogs) or a form in the row | A named dialog or a labelled field, with a way back | MENU-3, DLG-7, DLG-8 |
| Choose a single value | [Segments](components.md#segments) for 2–4 short fixed values, a native select for a longer or changing list, [option cards](components.md#option-cards) for choices that need explanations | A checked radio or the selected option, including after reopening | FORM-4, FORM-5, FORM-9, FORM-20 |
| Reveal related details here | [Disclosure](components.md#panel) below the relevant text | The arrow turns and the details appear in place | LAY-16, LIST-3 |
| Inspect progress or adjust several filters | [Popover](components.md#popover) for status or a [dialog](patterns.md#dialogs) for controls | The named surface stays while the user works in it | DLG-7, MENU-12 |

An immediate setting on a page uses [SwitchRow](components.md#checkbox-and-switch). A setting submitted with a form uses a checkbox. A switch in an action menu has one command row and closes after activation. To change several values in succession, give the fields a form of their own.

## One frame per group

**LIST-3.** Trace the outline around the content. If another outline immediately inside it encloses the same group, keep the outer one. A standalone list or disclosure owns its edge. In a card, in a list row or under a disclosure, pass `bare` to the inner list or disclosure. This also applies while the list is empty or loading. Separate related rows with a single line and sections with the spacing from [Section](components.md#section).

- **Login** already has a frame. “Forgot your password?” uses an unframed disclosure.
- **Recent activity** stands on its own. Its disclosure keeps the frame. The list inside has only row dividers.
- **Keep distinct signals.** A field boundary shows where to type. A selected option, a keyboard focus ring and the current photo in a filmstrip answer different questions. Preserve each one, including when a chosen control has focus.

```tsx
<Disclosure title={t('Recent activity')}>
  <List bare label={t('Recent activity')} empty={t('Nothing in the last 180 days.')}>
    {rows}
  </List>
</Disclosure>
```

A section title inside a group is enough to introduce another set of controls. Keep the primary field, the active value and errors visible. Avoid a chain of collapsed “More” rows. If someone must open a fourth level to finish, move that work to a named view or dialog (LAY-18).

## One action per target

**BTN-1, BTN-2, BTN-7, BTN-11.** Choose emphasis independently of size. Start with `.btn` and one [role](components.md#button). Use `.btn--compact` for the whole mouse bar and `.wide-bar` around its round buttons. On touch, leave 44 px for each target.

| Place | Main action | Other actions |
| --- | --- | --- |
| Page or dialog | At most one filled action | Outlined alternative or Cancel, plain incidental action |
| Card or section | Outlined action | Plain helper or row menu |
| Row or tile | Tapping the content opens it if it leads somewhere | One quiet action or a plain ⋮ button for several, as a sibling |
| Menu | One full-width row per command | Icon, shortcut, hint and switch indicator belong to that same row |
| Permanent deletion | Only the final confirmation may use filled red | Quiet red for a destructive command, name what it affects |

A pressed button has a stable name and exposes `aria-pressed`. A trigger that reveals something exposes `aria-expanded` or the native open state. Keyboard focus can move without changing either state. Never add a decorative edge to simulate focus or remove the focus ring to fix a double frame.

## A flat menu

**MENU-1, MENU-2, MENU-5, MENU-12.** The trigger and its menu name the same target. Use the default dots in a header and `trigger="plain"` on a row or tile. A named trigger such as Share uses the same button role and height as its neighbours. Keep the frequent action visible.

```tsx
<OverflowMenu
  trigger="plain"
  label={t('Actions for {name}', { name })}
  items={[
    { key: 'rename', label: t('Rename…'), onSelect: startRename },
    { key: 'delete', label: t('Delete…'), icon: <TrashIcon />, danger: true, onSelect: askDelete },
  ]}
/>
```

- Supply data to `MenuEntries.tsx` through the menu. Use a stable key, translated label and one handler. A hint describes the entry. A shortcut only appears if it works here. Put no button, link, field, disclosure or nested menu in an icon, label or hint.
- Set `separated` on the first command in a new group. Unavailable entries drop out, and the next available command inherits the divider. `danger` gathers remove and delete commands at the end. Use the bin for deletion. Preserve the existing confirmation or Undo.
- A boolean `checked`, including `false`, makes a single `menuitemcheckbox`. The indicator is hidden from assistive technology. Clicking it activates the same row once. A photo context menu also has [rating rows](components.md#menu) of named, checked items.
- When a menu grows beyond about twelve commands, sort them by target. For example, put output in **Share**, changes to selected photos in **Actions**, page settings in **More actions**. Move a value to a visible field. Put a task with several inputs behind one named entry ending in “…”. Keep every existing action reachable. Never truncate a command list to meet a count.
- An overflow menu is anchored on desktop and a sheet on a phone. A right-click or the menu key inside it cannot add a second Arciva menu. Shift and right-click still give the browser its own menu. A right-click shortcut always has a visible route too.

## A value or details

**FORM-20, LAY-16.** Use a labelled `Field.tsx` and a native `select` for a stored choice such as a file format. Give each option a stable value. A list of cameras can have only two options today and grow tomorrow. Keep the same element as data changes. In a bar, `SortSelect.tsx` puts a native select over the current order, so the phone still supplies its picker.

A command like “Delete…” never belongs among values. An option like “New group…” may reveal a field for the value being edited. The user can change their mind before saving. For optional details, use one summary with a leading arrow, with the related fields immediately below. Closing it leaves the values intact. The summary itself contains no extra action.

## Check the path

Use the gallery's **Export preset** group. Start with **Summer**. Each step is also a check for an agent using the accessibility tree.

| Action | Evidence |
| --- | --- |
| Activate Pin twice | The same button reports pressed and released. Its size stays fixed |
| Focus Actions for Summer and press Down or Up | Expanded changes to true. The controlled menu has the same name. The first or last item has focus |
| Choose Include location | The menu closes, the status changes, and reopening reports the opposite checked state |
| Choose Rename… | The menu disappears. Rename preset is a dialog. Cancel preserves the name. Saving updates the heading and menu button name together |
| Expand File settings, choose TIFF, close and reopen | One frame, one arrow, a combobox named File format with TIFF selected |
| Press Escape inside the menu | The menu closes and focus returns to its trigger. The page and the preset stay as they were |

Check the failure path in the real feature too. A failed rename keeps the draft and explains how to retry. Check long translated names, keyboard focus, touch targets, light and dark themes and enlarged text using the [review sizes](reviewing.md#where-to-look).

## Sources and local decisions

Apple's [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons) informs the emphasis and consistent size of neighbouring controls. [Pull-down buttons](https://developer.apple.com/design/human-interface-guidelines/pull-down-buttons) and [Disclosure controls](https://developer.apple.com/design/human-interface-guidelines/disclosure-controls) distinguish commands from details revealed in place. Apple permits limited [submenus](https://developer.apple.com/design/human-interface-guidelines/menus). Arciva keeps menus flat across touch and keyboard use. One filled action per view and the single group frame are Arciva decisions. The [WAI menu button pattern](https://www.w3.org/WAI/ARIA/apg/patterns/menu-button/) informs the keyboard and accessible states.

# Design direction

Cohold should feel like a well-kept register: paper, ink and a seal. Calm, exact, and readable by
someone who has never owned a share. The interface earns trust by showing its work, not by looking
like a bank.

## Principles

1. **The charter is the product.** It reads as plain sentences, numbered, in a serif face. Every
   sentence is also a machine rule, and the page can show which one.
2. **Show consequences before signatures.** Before anyone signs, the page says what will change:
   who gains or loses shares, how voting power moves, which seat lapses. Then it shows the exact
   text and bytes the key will sign. Nothing is signed blind.
3. **Time is visible.** Vesting, terms and vote deadlines run on Bitcoin blocks. Clocks show
   blocks left and an estimated date, and say the date is an estimate.
4. **Time travel.** A slider (keys `[` and `]`, `{` and `}` for bigger steps, `n` for now) moves
   the venture page to any block height: cap table, seats, votes and charter as they were.
5. **Redlines for amendments.** A proposed charter change shows only the sentences that change,
   struck and inserted, with lint notes beside them.
6. **Every page checks itself.** The venture page folds the public records in the browser and says
   whether its state root matches the server's. A mismatch is shown loudly, never hidden.
7. **Keyboard first, accessible always.** Every action works from the keyboard with visible focus.
   WCAG 2.2 AA in light and dark, with no sideways scroll at 390 px.

## Type

| Use | Face |
|---|---|
| Headings, charter text, record summaries | Source Serif 4 |
| Interface, forms, tables | Inter |
| Ids, addresses, bytes, block heights in technical views | JetBrains Mono |

Body text is 16 px or more. Charter sentences get a generous line height (1.6) and a measure of
about 70 characters.

## Color

Tokens live in `web/app/globals.css`. Light and dark are both first class; the theme toggle offers
Auto, Light and Dark.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--paper` | #f7f5f0 | #121316 | Page |
| `--card` | #fffdf8 | #17191d | Raised surfaces |
| `--ink` | #17181b | #ece9e2 | Text |
| `--seal` | #a3361b | #f08a62 | The one action color: sign, start, primary buttons, the mark |
| `--ok` | #1d6b40 | #6cc690 | Verified, matches, passed |
| `--warn` | #8a5a00 | #e7b85a | Provisional, waiting, lint warnings |
| `--danger` | #a01f2c | #f2828c | Mismatch, refused, dangerous clauses |

The seal color is used sparingly, so a red-brown button always means "this signs or starts
something". Status colors always come with words, never color alone.

## The mark

Two overlapping rings with a dot where they meet: two parties held by one agreement. It works in
one color at 16 px.

## Voice

Short sentences. Plain words. Say what happens, then why. Numbers are exact (shares, blocks,
basis points shown as percentages), and estimates are labelled as estimates. No hype, no exclamation
marks, no dashes as punctuation.

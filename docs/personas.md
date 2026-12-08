# Personas and journeys

Who the site is for, what each person needs, and which phase serves them. Written for people and for AI
agents: each persona has an id, a goal, needs, and the phase that addresses it. Status is "done" only where
the feature is live; everything else is a plan.

## Personas

| Id        | Who                                                                  | Goal                           | Needs                                                     | Status                                                      |
| --------- | -------------------------------------------------------------------- | ------------------------------ | --------------------------------------------------------- | ----------------------------------------------------------- |
| P-kid     | A 12-year-old with a first cube, on a phone                          | Solve it without help          | Big targets, very short steps, plain words, encouragement | Partly: plain words and 3D moves live; levels planned (P9b) |
| P-gift    | An adult given a cube who has never solved one                       | Finally solve it               | Clear hold orientation, undo, a reason for each step      | Mostly live; scramble walkthrough planned (P9d)             |
| P-club    | A casual solver who knows the beginner method                        | Get faster                     | Notation, timer, challenges, no hand-holding              | Timer and challenges live; Pro wording planned (P9b)        |
| P-access  | Someone using a screen reader, keyboard, high zoom or reduced motion | Use everything                 | Labels, focus order, contrast, motion control             | Axe checks in CI; voice coaching planned (P10)              |
| P-elder   | A grandparent on a home-screen shortcut                              | Follow along with a grandchild | Large text, few choices, no jargon                        | Plain words live; Beginner level planned (P9b)              |
| P-coach   | A parent or teacher helping others                                   | Run a friendly race            | Same scramble for everyone, no sign-up                    | Planned (P11)                                               |
| P-private | A person who avoids tracking                                         | Use it safely                  | No accounts, camera stays on the device, works offline    | Live; stays a rule                                          |

## Journeys every persona walks

1. Arrive for the first time and understand what to do in one screen.
2. Enter the cube by tapping colours or by camera scan.
3. Get a step, understand why, and follow the moves.
4. Get stuck or make a mistake, then undo or re-enter.
5. Finish and feel it was worth it.
6. Play again: timer, challenge, or a friend's scramble.
7. Come back later and find progress where it was left.

## Rule for phases

A phase ships only when each journey above still works for P-kid, P-access and P-private, because those
fail first. The persona walkthrough is repeated on a real phone at each stage gate.

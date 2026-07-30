# MoleQL Usability Test — Phase 8 Moderator Script

## Purpose

This test validates the core hypothesis: **"A free-form molecular builder with hands-on 3D manipulation on commodity hardware will make molecular geometry tangible for chemistry learners and educators."**

**This usability test, not any automated suite, gates the project's progression.** A failure to meet the stated metrics is a successful outcome that unblocks the next research direction. Success means the hypothesis is supported and the MVP can scale.

---

## Test Gate and Success Criteria

| Metric | Target | Pass/Fail |
|--------|--------|-----------|
| Time to first rendered molecule (no instruction) | ≤ 5 min, 80% of testers (4 of 5+) | |
| Unprompted return rate | ≥ 1 return within one week, 60%+ of testers (3+ of 5+) | |
| Gesture fatigue threshold | No sustained fatigue complaints before 20 minutes of active use | |
| Confidence in understanding (post-session) | "I can now visualize this in 3D without the app" for ≥ 1 molecule per tester | |

**Gate rule:** Pass if ≥4 of 5 testers meet the "time to first molecule" target AND ≥3 return unprompted within a week. Otherwise, return to research phase.

---

## Session Setup

### Participants

- **n ≥ 5** (ideally 6–8 to account for no-shows)
- **Inclusion:** Students or visual thinkers; high-school or early-undergraduate chemistry context; no prior MoleQL experience
- **Exclusion:** Computational chemists or researchers with PyMOL experience (they are non-users by design)
- **Recruitment:** Local schools, university general-chemistry cohorts, or online research communities
- **Incentive:** £15–20 voucher or equivalent; mention this upfront

### Consent and Recording

- **Consent form:** "This session will be audio and/or video recorded for analysis. You can withdraw at any time, and you can see/approve the recording afterward."
- **Recording scope:** Screen recording + moderator notes; camera of the participant's hands (gesture quality); optional audio of thinking-aloud
- **Storage:** Local, encrypted, deleted after analysis; do not upload
- **Ethics:** If affiliated with a university, file a minimal-burden research protocol (does not require full IRB for usability testing in most jurisdictions)

### Environment

- **Location:** Quiet room; participant's own laptop preferred (or a laptop they will use the app on)
- **Hardware:** Laptop with webcam, ~15-inch screen; any recent MacBook or equivalent Windows/Linux laptop
- **Internet:** Stable (PubChem lookups need network; test beforehand)
- **Duration:** ~40 minutes per session (30 min task + 10 min debrief)

---

## Critical-Path Task

**"Build and explore a molecule you choose, using only what the app teaches you. No instructions outside the app itself."**

### Moderator Setup (Before Session)

1. Launch MoleQL on a clean slate (no previous compounds loaded)
2. Check camera permission prompt appears and is clearly worded
3. Verify PubChem is reachable (test one lookup)
4. Start screen recording + moderator notes
5. Have a stopwatch visible (do not show timer to participant)

### Participant Instructions (Read Aloud)

"You are going to build a molecule in this app without me giving you instructions. The app is designed to teach you how to use it as you explore. Your job is to:

1. Build a molecule you choose — could be water, ethanol, caffeine, anything you pick.
2. Get the app to show you its 3D shape.
3. Use the mouse or your hands to turn it around and see it from different angles.

There's no 'right' answer. We want to see how intuitive the app is. Feel free to talk through what you're doing, ask me questions if you get stuck, or just sit in silence if that's more natural.

We have 30 minutes. If you finish the molecule early, you can explore further or try a second one."

### Observation Points (Moderator Notes)

**First 2 minutes (discovery phase):**
- [ ] Do they recognize the periodic table palette?
- [ ] Do they attempt to drag an element?
- [ ] Emotional tone: curious, frustrated, confused, hesitant?

**Next 5–10 minutes (building phase):**
- [ ] Can they bond atoms together?
- [ ] Do they discover the valence warning?
- [ ] How many atoms do they place before realizing it's wrong? (error recovery metric)

**Around 5-minute mark:**
- [ ] Does the molecule render in 3D?
- [ ] Is there a visible "aha" moment? Note time and reaction
- [ ] Do they attempt to manipulate it with the mouse?

**10–20 minutes (exploration phase):**
- [ ] Do they use gestures (hands) without prompting?
- [ ] If gestures are attempted, is the experience fluid or frustrating?
- [ ] Do they toggle overlays (bond angles, VSEPR)?
- [ ] Do they check the property panel or compound name?

**20–30 minutes (extended use):**
- [ ] Do they try a second molecule?
- [ ] Is there visible fatigue (hand/wrist tension, loss of precision)?
- [ ] Are they still engaged or marking time?

---

## Fatigue Assessment (Critical Unknown)

The PRD flags gesture fatigue as unresolved. Use the **Borg Rating of Perceived Exertion (RPE)** scale, adapted for hand/arm fatigue:

**Before session:**
- "On a scale of 1–10, where 1 is no fatigue and 10 is complete exhaustion, how fatigued is your hand/arm right now?"
- Record: ____

**At 10 minutes (if using gestures):**
- Same question; record: ____

**At 20 minutes:**
- Same question; record: ____

**Post-session:**
- "During the session, did you feel your hand/arm tiring? If so, at what point?" [Open response]
- "Would you use gestures for a 60-minute study session, or would you switch to mouse?" [Open response]

**Interpretation:**
- RPE stays ≤ 2 → No fatigue concern
- RPE climbs to 4–5 → Noticeable but tolerable; note this for longer sessions
- RPE reaches 7+ → Fatigue barrier hit; indicates session length needs reduction

---

## Metrics Capture

### Automatic (In-App)

After the session, ask the participant: "Can you share the session metrics with me?"

The app exports a button (or CSV) with:
- Session duration
- Time to first molecule rendered
- Gesture activations by type (pinch, zoom, fist rotations)
- Compound identification success/failure
- Frame rate (min/avg/p95)

**Moderator:** Paste this into the row below for your participant.

### Manual Timing

**Moderator stopwatch:**

| Milestone | Time | Notes |
|-----------|------|-------|
| "Go" (task starts) | 0:00 | |
| First atom placed | ___  | |
| First bond attempted | ___  | |
| First 3D render | ___  | Color/surprise? |
| First compound name shown | ___  | Gesture or mouse? |
| First gesture attempt (if any) | ___  | Which gesture? Success? |
| End of task / molecule complete | ___  | Stopped voluntarily or timer? |

---

## Post-Session Debrief (10 minutes)

**Guided questions (not scripted — adapt to the conversation):**

1. "Walk me through what you tried first. What made sense to you?"
2. "Where did you get stuck, if at all?"
3. "Did the app communicate what it wanted you to do? How?"
4. "The building part vs. turning it around — which was easier?"
5. (If gestures attempted) "How did the hand gestures feel compared to the mouse?"
6. (If gestures not attempted) "Why didn't you try using your hands?"
7. "What would make this app useful for your studying?"
8. "Would you use this again? Why or why not?"
9. "On a scale of 1–5, how much do you feel you understand the 3D shape of the molecule you built now?"
   - 1 = Still just a formula to me
   - 5 = I can picture it in 3D without the app

**Open notes space:**
```
[Moderator: Record verbatim or paraphrased responses. Pay attention to:
 - Emotional language (excited, annoyed, bored, surprised)
 - Misconceptions (e.g., "I thought that button did X")
 - Feature requests (e.g., "I wish I could save it")]
```

---

## Data Aggregation

### Per-Participant Summary

**Participant ID:** ___
**Date:** ___
**Duration:** ___ minutes
**Compound built:** ___

| Metric | Result | Pass? |
|--------|--------|-------|
| Time to first molecule | ___ minutes | ✓ (≤ 5) or ✗ |
| Gesture attempts | Yes / No | (Note type) |
| Gesture success rate (if used) | ___ / ___ | |
| Fatigue rating at end | ___ (1–10) | Acceptable? |
| Self-reported 3D understanding | ___ (1–5) | ≥ 4 needed |
| Stated intent to return | Yes / No | |

**Qualitative summary (1–2 sentences):**
```
[Moderator: Brief summary of the session tone and any standout moments]
```

### Aggregate Report (After all n sessions)

**Headline metrics:**

| Metric | Result | Target | Pass? |
|--------|--------|--------|-------|
| Time to first molecule (≤ 5 min) | ___ / n testers | ≥ 80% (4+ of 5) | |
| Unprompted return (within 1 week) | ___ / n testers | ≥ 60% (3+ of 5) | |
| Avg fatigue rating (end of session) | ___ / 10 | ≤ 4 acceptable | |
| Avg self-reported understanding | ___ / 5 | ≥ 3.5 needed | |
| Gesture adoption rate | ___ / n | (Informational) | |

**Fatigue findings:**

| Cohort Segment | Avg RPE | Comments | Recommendation |
|---|---|---|---|
| Gesture users | ___ | | Session length: ___ min max |
| Mouse-only users | ___ | | Baseline for comparison |

**Qualitative themes (recurring feedback):**

1. [Most common compliment or feature request]
2. [Most common friction point]
3. [Most surprising finding]

---

## One-Week Follow-Up

**Email template (send ~5 days post-session):**

```
Hi [Name],

Thank you for trying MoleQL last week. We're looking at how students use
the app, and one quick question:

Have you launched MoleQL again since the session, even briefly?
- Yes
- No

If yes, what made you want to use it again?

(No need for a detailed answer — one sentence is great.)

Thanks,
[Moderator]
```

**Aggregate at 7-day mark:**
- [ ] Count "Yes" responses → "Unprompted return" metric
- [ ] Note patterns in reasons (e.g., "curious about benzene," "homework help," "just exploring")

---

## Pass/Fail Decision

**All criteria must be met:**

1. ✓ Time to first molecule: ≥ 80% of testers (4+ of 5+) under 5 minutes
2. ✓ Unprompted return: ≥ 60% of testers (3+ of 5+) within one week
3. ✓ No fatigue barrier: No tester reports RPE > 6 or declines to use gestures due to hand discomfort
4. ✓ Understanding gain: ≥ 60% of testers (3+ of 5+) report "I can visualize this in 3D" for their molecule

**Decision:**
- **PASS:** All four criteria met → Hypothesis supported. Proceed to feature scaling, return-rate optimization, and longer-session measurement (Phase 9+).
- **FAIL:** Any criterion missed → Return to research phase. Document the specific blocker and prioritize the next spike.

---

## Appendix: Camera & Privacy Notes

At the start of each session, show the participant:

- Camera permission prompt and what it says
- Statement in the UI: "Camera frames are processed entirely on your computer. No video is uploaded or stored."
- Optional: Show the app's network tab to verify only PubChem calls leave the device

This addresses a common concern and reinforces the data-privacy design.

---

## Session Checklist

- [ ] Consent form signed and copy provided to participant
- [ ] Recording (screen + optional audio/camera) started
- [ ] Stopwatch ready and visible to moderator only
- [ ] Internet connection tested
- [ ] PubChem connectivity confirmed
- [ ] App launched on a clean session
- [ ] All observation fields prepared in the template
- [ ] Moderator knows the 30-minute time limit
- [ ] Post-session debrief questions ready
- [ ] Follow-up email prepared for week 7


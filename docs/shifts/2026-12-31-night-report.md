<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
# Night report 2026-12-31 (lanes A, B and C, 2026-12-28 16:34 to 2026-12-31 22:57)

**Core list:** desktop CORE 83/83 (known 0, needs 0) at every pass that replied (371 to 388). **Device:** CORE DEVICE 82/82 (known 0, new none) after passes 371, 372, 375, 378 and 379; DEVICE SKIPPED at the other thirteen (`ANDROID_SERIAL` not set, or `HA24BZ2Y` not found). The last device run was 12-30 12:44 on 400873edd, so **no engine build since G934f1 has had a device run**.

**In short:** 44 package runs merged (40 packages and follow-ups of theirs). 8 runs ended NOT MERGED; a follow-up finished each. 18 Opus passes replied (371 to 388). **G940 was still running** when this report was written (lane A waited 5 h for lane B). phase-1 stands at 9f09a8ed2.

**Before a tag:** the local refs show `origin/master` and `origin/phase-1` at cebf8c5ad (G938f1). That state has the silent wrong answers pass 387 found (an integral of 10 instead of 29/2, marked exact). G938f2 fixes them and is not pushed, but it counts a constant that is zero without being written as 0 as true. G940 fixes that. Do not tag before G940 is merged.

## Merged into phase-1 ("fN" is a follow-up of the package)
- **Lane A** (17 runs): R1096 a7afc758d, R1098 cf80338f7, R1099 a10ed8654, R1101 8843d2237, R1103 b94d82f6f, R1097f1 f53918169, R1113 ef890dd3a, R1104 a4e9810f5, R1102 3cc3eb697, R1107f1 cd458f98d, R1108 148f9b848, R1109 f1f2b30cc, R1110f1 35e29c43d, R1110f2 029d1b26b, R1122 e7f6b5008, R1123 bc9894f38, R1124f1 e371bc506.
- **Lane B** (13 runs): G933 7a24a28fd, G929f1 370b14f1d, G930f1 338a9574f, G931 aa4e6e961, G932 cc681d43c, G934f1 578a4e2de, G939 6fa97fde8, G935 9d7a0c54e, G936 f1a0c76bb, G937 2b1dfb65e, G938 4d0d02863, G938f1 cebf8c5ad, G938f2 a5088b126.
- **Lane C** (14 runs): R1094f2 8b51bbae9 (carries R1094 and R1094f1), R1095 ea78b8b7e, R1100 e98dcfd0a, R1105 a5444786b, A324 20f4db21c, R1106 1680e58e5, A325 3b59114ab, R1111 1e686b931, R1114 0a99409e9, R1106f1 481617d26, R1115 b4784a669, R1116 ea336e3b7, A326 7bdbe802d, A328 dc0152c81.
- **Passes:** 371 cfeb1ffa4, 372 e0aadb7a7, 373 28ecf02aa, 374 f8010a18e, 375 82c77eff7, 376 390c9cdff, 377 b5ae1a9b4, 378 4541293e6, 379 400873edd, 380 a7821550a, 381 a0038a002, 382 08972fac5, 383 none (no change), 384 d34e45be0, 385 053c83f61, 386 a84eaf2ce, 387 c5e0bf2ed, 388 9f09a8ed2.

## Unmerged
- **G940** (run 2672, `p1/gorge-logiczero`, started 22:35): no result yet. Lane B's last pass follows it.
- **Finished by a follow-up, nothing left:** R1094f1 (audit passed, one e2e test race), R1097, G929 (two tests red under load), G930 (work cap of 6 h; one real regression, R918), R1107, G934, R1110, R1124.

## What went wrong
- **Usage limit** three times, about 6 h in all: 12-28 17:56 to 21:26, 12-29 00:45 to 02:31, 12-29 16:41 to 17:41. Pass 370 was cut off and ran again as 371.
- **Slow queue:** an engine or large run often held `integ` for about 50 minutes, and waits for `host-cpu` reached 3135 s. Nightly 377 lost its last three tools and 384 its last four to a busy `host-cpu`.
- **Load flakes:** 14 FLAKE lines, 8 of them `fmt.spec.ts` R871.
- **Deny rules:** some workers and passes reported blocked reads of run logs or `test-results`; they worked from commits, the log or the app's state instead.
- **Left in /tmp:** R1113's worker was denied its cleanup; `/tmp/r1113-*` can be deleted.

**Cost as logged:** about $283 (package runs $226, passes $57), plus henri $3.52 for lane C. Lanes A and B have no henri total in the log yet.

## Opus passes (NOTES, shortened; lane C's ran on Sonnet under the model cap)
- **371:** R1094 and R1094f1 to be finished as R1094f2; a test race, not a product bug.
- **372:** typed `x^2>=4` is now refused as an unexpected token (an error, not a wrong value).
- **373:** R1097f1 turns the bracket rule round after three failed audits; R1113 written to cut the start chunk.
- **374:** G929's engine work holds; G929f1. New G938: `unapply`, `evalc` and others dropped a cases point.
- **375:** R1106f1 (a sigma line cut through on 360 × 640). The start chunk was 0.21 kB under its limit.
- **376:** G930f1. Start chunk 61.3 of 63 kB after R1113.
- **377:** R1102 moved to lane A; a start-time measurement for R1113 is owed on a device.
- **378:** nightly 377's F687 (DEG, a wrong sign shown with ⚠) is filed after the tag; move it up if it counts against release bar 3.
- **379:** A328 ok.
- **380:** R1107f1. F688 and F689 filed.
- **381:** G934f1. New G939, a wrong value for a list in a distribution parameter's place.
- **382:** R1110f1. After a number, `i` stays the letter where the line itself names `i` (a default: the rule as given turned a right 20 into 8i).
- **383:** R1110f2 (same rule: template variable boxes, names right of the caret, subscripts).
- **384:** R1124f1. F692 filed, after the tag.
- **385:** G938f1, a silent wrong answer with AND, OR or not in a cases test.
- **386:** **F694:** a half-typed line kept from before a kill is lost when the start's reads take over 1 s. No wrong answer, so it waits; say if you want it before the tag.
- **387:** G938f2. F695 (`f(f(x))` of a cases function crashes the engine; older) waits.
- **388:** G940 queued. F696 filed, after the tag.

**Nightlies** (all known 0; findings filed by the passes, F687 above):

| Nightly | entry | sweep | casback | view | unit |
|---|---|---|---|---|---|
| 373 | 1 | 7 | 0 | 13 | 0 |
| 377 | 2 | 2 | skipped | skipped | skipped |
| 380 | 1 | 2 | 1 | 5 | 0 |
| 382 | 2 | 3 | 1 | 5 | 0 |
| 383 | 3 | 8 | 0 | 4 | 0 |
| 384 | 0 | skipped | skipped | skipped | skipped |
| 386 | 2 | 5 | 0 | 4 | 0 |

## What the owner must do
1. **Push** phase-1 and master once G940 is merged (see "Before a tag").
2. **Plug in the Tab One** for a core list run on the current engine before the tag.
3. **Answer** [decisions.md](../decisions.md) "Needs the user" (recommendations there):
   - R1123: keep a typed `!=` as factorial for the tag.
   - G936: read two lists of two in `angle` as vectors, after the tag.
   - G937: keep ▶ inside a half-typed matrix cell.
   - G932: Copy as Python writes `Q_(1, 'km')`, after the tag.
   - R1105: keep core case c45's ≈.
   - R1111: add the removal tests' counts to Export the counts.
   - A317: add the `/dev/kvm` boot line to win99's `/etc/wsl.conf`.
4. **Hand checks:** the core list's [hand check](../../tests/core/MORNING.md); A231 in Edge; R834, R706 and R779 on the phone; a real German board for R1122 (steps in the commit of its report, 5ba6e9d52); A325's live check with a real preview tag.
5. **Other open items** are in [backlog.md](../backlog.md) "Needs the user", among them the v0.1.0 UI look and the pre-push hook, installed in no clone.

## Queue left for the next run
- **Lane A and lane C:** no rows.
- **Lane B:** B138 (G940, running), then the lane's last pass.
- After the tables: the release candidate's day ([release-0.1.0.md](../release-0.1.0.md) "The days").

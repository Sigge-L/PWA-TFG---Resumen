# Task-based research version

Local preview: http://127.0.0.1:8081/task-based/

Created 20 November 2026 from the preserved `batch-production/` baseline (`9dfefe9`). Public user-test link: https://aleexjohanssonn.github.io/PWA_TFG/task-based/. Start a local server from the repository root with `python3 -m http.server 8081 --bind 127.0.0.1`.

## Basket stock limits — v2.18, 21 November 2026

Each basket quantity is capped at available stock. Plus at the cap leaves the quantity unchanged and shows a localized message in that product row. Typing above the cap clamps to the maximum with the same message. Adding an already-selected product reuses that check. Decreasing to a valid quantity clears the warning. The input also carries the matching HTML max attribute. The core still validates stock atomically at save.

When editing a sale, the limit includes that sale's original units, excludes units reserved by other sales and excludes production recorded after the original sale. Product choices and displayed available quantities follow the same rule, using the new pure `saleAvailability(state, productId, saleId)` helper. No new sale or inventory movement occurs while adjusting a draft.

Verification: 97 automated checks passed (93 previous + four stock-limit cases). Browser checks covered plus at the cap, direct input, adding the same product again, warning clearing, ES/EN and editing. The actual open app was refreshed and checked with its existing two available candle units: 2 remained 2 after another plus click. Draft discarded without saving. No business data changed.

## Current totals and time defaults — v2.17, 21 November 2026

The basket no longer offers a discount, an editable received total or a restore-total button. New sales always charge the sum of the entered quantities × unit prices. Change a row's price to change what is charged. The displayed total is read-only; the save command derives the payment from the product rows rather than trusting that display field. Receipts no longer show a discount section or discount-allocation wording. Shared selling time is still counted once and allocated by product value.

For production, legacy-sale edits, basket sales and their corrections: blank time means recorded **0 minutes** when the unrecorded-time checkbox is not selected. Empty/whitespace/omitted time is normalized to zero by the domain model. Blur also shows 0 in an empty enabled time input. Explicit unknown time remains unknown and suppresses hourly figures as before. Negative, non-numeric and boolean time values remain invalid. Form dirty checks treat blank and default zero consistently, so merely focusing/leaving an empty time input does not cause a false discard warning.

Earlier stored payments are preserved. If an earlier basket had a total below its original line sum, changing time alone preserves that payment. A note explains the historical total. Changing quantities/prices recalculates a full line-sum total, shown in the correction preview. Legacy discount fields/calculation support remain internally for reading and validating old data; there is no new discount entry in the interface. Existing unknown flags and older records are not rewritten on load.

Verification: 93 automatic checks passed, including seven new time-default cases. Browser tests on isolated port 8082 covered full-sum checkout with blank time, blank production time, time correction without changing a historic payment and recalculation after quantity change. Actual open tab 1 on port 8081 was refreshed, both languages checked, and its balance 5350 / finished stock 0 preserved. No transaction saved there. The basket and time-default sections below describe earlier iterations where superseded by this section.

## Basket sales — v2.16, 21 November 2026

Record a sale now opens one basket for one customer's purchase. Add products, change quantities with +/− or direct input, and review unit-price suggestions. The most recent active sale supplies the suggestion (a previous basket's entered unit price, or a legacy sale's average receipt per unit). Products with no previous price start blank. All prices remain editable.

The received total initially follows the sum of the product rows. Enter a smaller received total to record a discount; Use product total restores the calculated total. A received amount above the product total is rejected: correct unit prices first. The whole purchase has one selling-time field, or explicit unknown time. At least one row and a positive payment are required; a zero-price item can accompany paid items. This is not a credit sale, market work session or customer-return feature.

Saving validates and writes the entire purchase at once. A failure for any product saves nothing. FIFO runs separately for each product. A single sales record contains `items` and the shared payment/time, plus flat batch allocations. Each item stores product identity/name, quantity, entered unit price, gross value, attributed received amount and selling seconds. `subtotalCents` and `discountCents` preserve the receipt calculation. `saleLineTotals(sale,state)` exposes attributed per-product cost/time/net figures for later statistics. Legacy single-product sales remain readable and editable through their existing form; they are not silently rewritten into baskets.

Discount and shared selling time are allocated by pre-discount line value, using integer largest remainders with stable row-order tie breaking. All cents and seconds reconcile exactly to the purchase. Aggregate cash and hourly figures count the sale and its time once. The receipt shows gross line amounts and the total discount; attributed amounts are available under Allocation by product. A zero-value line receives no share of discount/payment/selling time under this documented rule.

New commands/helpers: `sellCart`, `editCart`, `cartQuote`, `priceSuggestion`, `saleLineTotals`. Basket editing preserves identity, original date and revisions. Unchanged quantities preserve exact historical allocations; decreases release the original quantities/cost/time and increases can use only currently available production recorded before the original sale. Adding a later-created product is rejected. Other sales keep their allocations. Void record reverses the whole purchase. Production corrections update affected basket allocations without changing its receipts.

Draft protection, ES/EN and offline resource caching cover the basket. The no-stock state gives a direct production shortcut. Latest interface was verified in the actual open 8081 tab; test transactions were confined to 8082. No business event was saved in the ordinary app.

Verification: 86 automated checks passed, including 12 new basket cases in `tests/task-cart.test.cjs`. To run all tests use `node --test tests/*.test.cjs`. Browser checks included two products, discount, shared time, draft protection, ES/EN, full-basket editing/annulment, persistence, legacy-sale editing, no-stock shortcut and 320 CSS-pixel layout. Updated participant tasks should be reviewed before the next user study because new sales now use a basket. No participant findings are claimed.

## Current production workflow — v2.12, 21 November 2026

The separate Material recipe editor and automatic scaling have been replaced by a simpler repeat-production workflow. Choose a product in Record production, or select Repeat production in inventory. The most recent active saved production for that product suggests finished units, material quantities and production time. All values remain editable. Changing the finished-unit count does not automatically change materials or time. No event, inventory movement or cost is saved until Save production is pressed.

Each newly saved production becomes the next suggestion for its product. Cancelled runs are ignored; corrected values of the most recent run are used. Material costs are calculated from current inventory when the new run is saved, rather than copied from the old event. Unknown time stays unknown. The form shows available material quantities and validates insufficient stock at save. Product changes protect unsaved edits.

Previously saved material templates are preserved in storage and used only as an initial suggestion if the product has no active saved production. Their time is unknown. The older template commands/helpers remain compatible with saved data and prior domain tests; they no longer have a separate UI. The v2.10 notes below describe the earlier iteration, superseded here for production reuse.

Verification: 74 automated checks passed, including seven new repeat-production scenarios in tests/task-repeat-production.test.cjs. Add this file to the test command below as well as tests/task-workflows.test.cjs. Browser checks covered product selection, repeated quantities/time/materials, manual changes, no automatic scaling, unsaved-edit protection, insufficient materials, a new saved event on an isolated test origin, persistence, ES/EN and 320 CSS-pixel layout. Ordinary app records were not changed.

## Scope of this iteration

- A home screen organised around recording a sale, production or material purchase.
- One inventory view with finished products and raw materials; a separate cash/history view with text search.
- Short first-use guidance, visible offline-readiness text, improved navigation contrast and missing-time presentation.
- Direct editing from history, prefilled forms, a before/after review and a final save. Existing cancellation remains a separate action for a record that should not exist.

The 21 November updates add repeat production, repeat purchases and explicit time completeness (see below). General expenses, capital injections, backup/restore, opening inventory and market-session sales remain proposals.

## Isolation

Its source is in `task-based/`. Records use `pwa_tfg_tasks_v1`; baseline `pwa_tfg_batch_v1` and legacy keys are never read or written. It starts empty and does not automatically copy or migrate prior data. Its worker uses a separate `pwa-tfg-tasks:` cache prefix and its own scope. The baseline and Alfonso's original repository/site remain unchanged. The domain module is intentionally copied for this experimental variant; future shared-core refactoring is a separate decision.

## Editing rules

All commands validate a deep copy before the complete new state is saved. An invalid edit leaves the original state unchanged. The UI computes a preview without saving and revalidates at confirmation. Ordinary stale-tab checks also apply to edits. Storage errors do not intentionally adopt unsaved state.

- **Sale:** edit quantity, total paid and additional selling minutes. Keep identity and creation date. Price/time-only edits preserve exact cost allocations. Decreasing quantity restores from the sale's most recent allocations; increasing it allocates from currently available batches that existed before that sale's recording sequence. Other sales retain their allocations. The UI keeps the product fixed; a wrong-product sale can still be annulled and recorded correctly.
- **Production:** edit quantity, material consumption and total time. The UI keeps the product fixed. Quantity cannot be less than the already-sold quantity. Revised cost/time is allocated across its active related sales in recording order, with rounding remainder conserved. Their receipts do not change. Other production events retain their costs.
- **Material valuation on production edits:** unchanged consumption keeps its original cost. Reduced consumption returns its proportional recorded value. Additional consumption uses the current remaining raw-material value; this is a correction-time valuation, not a full chronological reconstruction of all historical purchases. The review screen explains this. Full depletion consumes any remaining cent. Related sales' attributed figures can change, and the preview warns about them.
- **Purchase:** edit quantity and total paid only while no active production consumes the same material. Once used, the UI explains the restriction before offering an edit. The domain command independently rejects it. Purchase identity/name/unit are fixed. More general historic purchase correction requires a separate valuation design.
- **History:** changed records retain `editedAt` and a `revisions` array with the prior record and change timestamp. Snapshots omit earlier revision arrays to avoid recursive growth. Related sales also receive snapshots when their production allocations are recalculated. These snapshots are inspection history, not a full undo/restore interface.

Money, inventory, time, cash and FIFO definitions otherwise follow the baseline. Actual production time and production time allocated to sales must not be counted twice. Cancellation corrects a record; it does not represent a real return, waste or refund.

## Verification on 20 November 2026

55 automated checks pass across the baseline and new variant: 13 original domain scenarios per version, four worker scenarios per version, 14 new edit scenarios, and seven language scenarios. Run:

```sh
node --test tests/batch-core.test.cjs tests/batch-sw.test.cjs tests/task-core.test.cjs tests/task-sw.test.cjs tests/task-edits.test.cjs tests/task-i18n.test.cjs
```

Browser walkthrough with fictional data: buy 3 kg for 300; produce 30 units in 180 minutes; sell eight for 400. Edit the sale receipt to 450: cash becomes 150 and inventory stays at 22. Attempt to reduce production to seven: rejected. Change production to 40 units, 2 kg and 200 minutes: 32 finished units and 1 kg remain, and cash stays 150. Back from the review preserves entered fields. Reload preserves saved changes. Search and the used-purchase restriction were checked.

Home, cash/history and inventory had no document overflow at 320 CSS pixels. A home screenshot was saved at 360 pixels. Reload and navigation worked after stopping the local server, using cached assets; this is not disconnected installed-phone or update testing. No console errors/warnings were observed during the walkthrough. No participant usability findings are claimed. The local preview contains the clearly named fictional test product/material used in this walkthrough.

## Spanish and English

The header and modal dialogs offer flag + ES/EN buttons. Spanish is the default; the preference is saved separately under `pwa_tfg_tasks_language`. Both languages are in the local `i18n.js` resource and included in the offline precache. Switching languages updates labels, help, placeholders, validation messages, record details and dates without clearing form values or saving business operations. Product/material names, internal unit codes, currency and business records are not translated or migrated. Core errors carry translation keys and parameters while preserving their Spanish messages for the existing domain contract.

Literal UI markup is translated before interpolated user values are inserted, so names that happen to match a UI phrase are preserved. Static text is captured separately from editable values. If browser storage blocks preference saving, the chosen language still works for the current visit and a message explains the limit.

Measured precached resource size after language support: 156,599 bytes, up 31,420 bytes from 125,179 bytes (uncompressed files, excluding business records and browser overhead). Browser checks included language persistence, preserved production/sale drafts, unchanged unit codes, translated review dialogs and switching languages with the server stopped.

## Interface wording and icons — 21 November 2026

Release v2.8 replaces the abstract home symbols with inline receipt, factory and material-shopping-cart icons. Bottom navigation uses a house, inventory box and wallet. Text labels remain the primary explanation; SVGs are decorative to assistive technology and need no extra download.

Spanish and English copy was reviewed for consistent action labels, whole-run production time, additional selling time, recorded cash versus amounts after material costs, correction consequences and singular/plural units. These are wording/presentation changes; calculation rules and stored unit codes remain unchanged. All 55 automated checks passed after the revision. Home and selected forms were checked in both languages, with home at 320/360 CSS pixels and cash at 320 pixels. No participant usability finding is claimed.


## Lokala förbättringar 21 november 2026 — v2.10

- **Tid:** Tillverkning och försäljning skiljer uttryckligen okänd tid från registrerad nolltid. Ny försäljning kräver inmatad tid (0 är tillåtet) eller valet att tiden inte registrerats. När en aktiv försäljning har ofullständig tillverknings- eller försäljningstid döljs den samlade timsiffran och antalet berörda försäljningar visas. Även försäljningsdetaljer använder samma regel. Tidsrättelser uppdaterar beroende försäljningar utan ändrad betalning eller antal. Allt arbete med osålda produkter ingår fortfarande inte i timmåttet.
- **Äldre uppgifter:** Befintliga positiva tillverkningstider behålls som registrerade. Äldre tillverkning med noll minuter behandlas som okänd tills användaren bekräftar/rättar den. Äldre försäljningars extra minuter, inklusive den tidigare uttryckliga nollan, behålls som registrerade. Ingen automatisk omskrivning sker vid läsning. schemaVersion 1 har fått valfria tilläggsfält, och äldre poster utan dem stöds.
- **Osparade ändringar:** Stängning med kryss/Escape och navigering erbjuder fortsatt redigering eller uttryckligt kassering. Detta gäller även nya produkter, materialmallar och direkt redigering. Jämförelsen görs med värdena när formuläret öppnades, så orörd redigering ger ingen falsk varning. Lämna/omladdning använder webbläsarens före-lämna-varning. Det är inget löfte om återställning efter avslutad webbläsare; utkast lagras inte permanent och vissa mobila avslut kan ske utan varning.
- **Köp igen:** Varje material i inventory har en knapp. Namn och enhet väljs från befintligt material och senaste köpta mängd/belopp föreslås. Mängd och totalt betalt kan ändras innan en ny inköpshändelse sparas. Inköpsformuläret har även val mellan befintligt och nytt material. Detta ändrar inte den tidigare begränsningen för rättelse av redan använda inköp.
- **Produktmallar/recept:** Öppnas via produkten i inventory eller tillverkningsformuläret. Spara referensantal och materialmängder. ”Usar plantilla / Apply recipe” skalar till tillverkningens antal; faktisk förbrukning kan ändras. Om mängderna inte justerats manuellt skalar en efterföljande ändring av tillverkningsantal om förslaget. Efter manuella avvikelser behålls inmatningen och användaren uppmanas att kontrollera den. Att ersätta befintliga materialrader kräver bekräftelse. En malländring påverkar bara framtida förslag; sparade tillverkningar, lager och pengar ändras inte av mallen. Tid ingår inte i mallen och måste registreras eller markeras okänd för varje tillverkning. En mall kan finnas även när material är slut, men verklig tillverkning stoppas om material saknas.

Nya domänkommandon: `saveTemplate`, tillvalet `materialId` på `purchase`, `timeKnown` på tillverkning/försäljning. Nya läshjälpare: `hourlySummary`, `templateMaterials`, `productionTimeKnown`. Mallar finns som `product.template`; tidsfullständighet finns i händelser och nya FIFO-tilldelningar. Pengar, FIFO och separata lagringsnycklar bevaras. Offlineversionen uppdaterad till v2.10.

Verifiering och skärmbilder dokumenteras i projektets ändringslogg. Endast den lokala uppgiftsversionen är ändrad; ingen publicering på GitHub Pages ingår.

Final verification for v2.10: 67 automated checks passed (55 existing and 12 new workflow checks). Add `tests/task-workflows.test.cjs` to the command above. New browser checks used isolated fictional records on port 8082; the ordinary app on port 8081 retained its existing balance and quantities.


## 23 November 2026: contextual hourly help (v2.19)
The entire hourly statistic in Cash and history is now a keyboard-accessible button with a question mark. It opens an ES/EN dialog explaining the formula, a worked example, excluded costs/work, missing-time rules and how the figure may inform decisions. Existing calculation and storage rules are unchanged. No GitHub deployment is included.


## Public test release — v2.20, 23 November 2026
The Inventory actions are vertically centred with their adjacent headings in English and Spanish. The hourly help added in v2.19 remains included. Open the public task-based URL on each participant's device; business records remain in that browser. No local test records, backups or research documents are part of this release. Developer verification is not participant evaluation.

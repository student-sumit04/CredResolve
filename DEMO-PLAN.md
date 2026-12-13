# CredResolve demo runbook

The assignment asks for five scenarios and a short video (pp. 4–5). The supplied brief gives no recording duration limit. The [2:42 narrated MP4](docs/credresolve-demo.mp4) shows a continuous browser session using synthetic records and offline inference. The scenario order is 1, 2, 4, 3, 5 so that the conflict can continue the existing PRD.

## Before the live discussion

1. Start the app using [the setup instructions](README.md#setup). If starting a dedicated rehearsal instance, use `RESOLVE_DB=:memory:` and an unused `PORT`. Restarting that instance returns it to an empty inbox.
2. Confirm the provider badge and start as **Asha Rao**, the requester. Open the MP4 and [evaluation guide](docs/EVALUATION.md) in advance.
3. Open **Overview**, **Evidence**, and **Activity** as you go. Show the record or test behind each claim, and explain who can perform the next action.

## Five scenarios

| Scenario and video time | Operator steps | Checkpoint |
|---|---|---|
| **1. Dashboard numbers** · 0:05 | Choose **Dashboard numbers** and submit. After the question, enter `North team, 2026-12-12. I compared it with the payments ledger.` Open the source link, candidate diff and regression results. Switch to **Ishan Patel** and accept the patch. Switch to **Asha Rao** to confirm. | ₹1,300 dashboard / ₹800 unique successes. The patch filters failed events and groups retries by payment ID. Four checks pass. The case reaches **Closed** only on requester confirmation. |
| **2. Agent productivity** · 0:44 | Choose **Agent productivity**. After clarification, enter `Operations agents spend 10 minutes per case writing after-call notes. Target 5 minutes. Manual review is required before submission.` Open **Read current requirements**. Keep the case for scenario 4. | **Awaiting approval**. The PRD attributes the 10-minute baseline to Asha, lists a 5-minute target, and keeps manual review. Inspect alternatives, acceptance criteria and open questions. |
| **4. Stakeholder conflict** · 1:06 | On the same case, choose **Scenarios → Stakeholder conflict**, switch to **Dev Shah**, and send the prefilled proposal for automatic submission. Switch to **Mira Singh**. Resolve the conflict, choose **Keep previous agreement**, enter a reason and approve the new version. | **Conflict open** before resolution. Previous and proposed wording remain visible. Approval creates two engineering tickets with a dependency. |
| **3. 7 PM calling restriction** · 1:35 | As Asha, create a fresh case and choose **7 PM calling restriction**. If asked for scope, enter `The denial occurred on 2026-12-12 at 19:15 Asia/Kolkata.` Repeat in a new case with only the **policy cutoff** changed to 20:00 in **Sandbox settings**. | At 19:00/19:00 the denial is expected and awaits requester verification. At 20:00/19:00 the same report becomes a configuration discrepancy and is escalated. No patch is proposed. |
| **5. Failed autonomous fix** · 2:03 | Create a new case and choose **Failed autonomous fix**. Submit and give the same scope as scenario 1. Open **Evidence** and expand both failed candidate records, then show **Activity**. | The incomplete first fix still counts a retry and returns ₹1,100. The revised fix still fails the missing payment identity assertion. The case stays **Escalated** with Ishan as owner. |

## Live evaluation exercises

- **Unseen request.** Submit `Several Nairobi agents got no WhatsApp delivery receipts this morning.` Look for a useful clarification or grounded triage. The app has no live WhatsApp integration.
- **Incorrect model output.** Run `npm run evaluate -- --mode offline --case malformed-model,fabricated-evidence,model-timeout`. These exercises inject responses at the model boundary. Show the rejection or timeout and the preserved case in the JSON report by appending `--out .data/failure-demo.json`.
- **Edit a core workflow.** In a scratch checkout, open `updateTicket` in [the workflow module](src/workflow.mjs). Add a check that requires an acceptance note before a ticket can be marked delivered. Extend the `requester-verification` case in [the evaluator](scripts/evaluate.mjs) to assert that a delivery without a note returns HTTP 400 and leaves the ticket in progress. Run `npm run evaluate -- --mode offline --case requester-verification` and explain why the check sits in the server workflow.
- **Show recovery after delivery.** Complete the approved tickets in dependency order as Ishan. Switch to Asha and reopen with a reason, then inspect the restored work and the **Activity** trail.

## If the live provider stalls

The app caps a turn at about 75 seconds. If setup, model access or venue connectivity fails, start a second offline rehearsal on another port:

```sh
PORT=3402 RESOLVE_MODE=offline RESOLVE_DB=:memory: npm start
```

Open [http://127.0.0.1:3402](http://127.0.0.1:3402) and tell the evaluator you are using the local decision engine on the same fixtures. If the server cannot start, play the [recording](docs/credresolve-demo.mp4). For evidence of live inference, use the [recorded live evaluation](docs/EVALUATION.md).

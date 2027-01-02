// Both users stay on the original task page. Confirm every transition through
// the other user's controls before starting the next one.
import assert from "node:assert/strict";

export async function reviewDelivery(reviewer, member, taskUrl, capture = async () => {}) {
  const path = new URL(taskUrl);
  const id = path.hash.split("/").at(-1);
  const api = path.origin + "/api/v1/tasks/" + id;
  const read = async page => (await (await page.request.get(api)).json()).data;
  const first = await read(member);
  const btn = (parent,name) => parent.getByRole("button",{name,exact:true}).first();
  async function form(page,action,save,fields) {
    const dialog = page.getByRole("dialog").last();
    await btn(page,action).click({timeout:25000});
    await fields(dialog);
    await btn(dialog,save).click();
    await dialog.waitFor({state:"hidden",timeout:20000});
    return read(page);
  }
  const note = text => dialog => dialog.locator("textarea").last().fill(text);
  const date = offset => new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
  const due = date(10), proposed = date(12);
  await reviewer.goto(taskUrl);
  const base = await form(reviewer,"Edit task","Save changes",dialog =>
    dialog.getByLabel("Due date",{exact:true}).fill(due));
  assert.equal(base.due_date,due);
  const requested = await form(member,"Request extension","Send request",async dialog => {
    await dialog.getByLabel("New deadline").fill(proposed);
    await note("Allow time to check the cut.")(dialog);
  });
  assert.equal(requested.extension.proposed_due,proposed);
  await btn(reviewer,"Review extension").waitFor({timeout:25000});
  await capture(reviewer,"incoming-request");
  const approved = await form(reviewer,"Review extension","Approve extension",note("Approved for the timing pass."));
  assert.equal(approved.due_date,proposed);
  await member.locator("#deadline").getByText("Approved for the timing pass.",{exact:true}).waitFor({timeout:25000});
  await capture(member,"incoming-decision");
  const draft = await form(member,"Submit for review","Submit delivery",note("Opening take ready."));
  assert.equal(draft.delivery,"pending");
  const changes = await form(reviewer,"Request changes","Request changes",note("Hold the final pose two more frames."));
  assert.equal(changes.delivery,"returned");
  await btn(member,"Submit revision").waitFor({timeout:25000});
  await capture(member,"incoming-changes");
  const revised = await form(member,"Submit revision","Submit delivery",note("Held the final pose."));
  assert.equal(revised.delivery,"pending");
  assert.notEqual(revised.round_id,draft.round_id);
  const final = await form(reviewer,"Final approval","Approve delivery",note("Timing verified."));
  assert.equal(final.delivery,"approved");
  assert.equal(Number(final.version),Number(first.version)+7);
  await member.getByText("Approved for this delivery. Completion is tracked by phase.",{exact:true}).waitFor({timeout:25000});
  await capture(member,"incoming-approval");
  await member.reload();
  await member.locator("#deadline").getByText("Approved for the timing pass.",{exact:true}).waitFor();
  assert.equal((await read(member)).delivery,"approved");
}

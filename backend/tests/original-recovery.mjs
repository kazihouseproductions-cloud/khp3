// A fresh, test-only Chrome profile crosses the process boundary. The
// coordinator supplies synthetic credentials and owns profile cleanup.
import assert from "node:assert/strict";

export async function restartSheet(chromium, profile, url, user, password) {
  assert.match(url, /^https:\/\/127\.0\.0\.1:\d+\/#\//);
  let context, page;
  const saved = () => page.locator("#qbSave").filter({hasText:/Saved · \d+/});
  const cell = name => page.frameLocator("iframe[title=Cutroom]").getByLabel(name,{exact:true});
  async function launch() {
    context = await chromium.launchPersistentContext(profile,{
      channel:"chrome", ignoreHTTPSErrors:true, viewport:{width:1366,height:820},
    });
    page = context.pages()[0] || await context.newPage();
    page.setDefaultTimeout(22000);
    await page.goto(url);
    const login = page.getByLabel("Username");
    await login.or(page.locator("#qbSave")).first().waitFor();
    if (await login.isVisible()) {
      await login.fill(user);
      await page.locator("input[type=password]").fill(password);
      await page.getByRole("button",{name:"Sign in",exact:true}).click();
    }
    await page.locator("#qbSave").waitFor({state:"attached"});
  }
  try {
    await launch();
    let interrupted=false, channel;
    await page.routeWebSocket("**/*",socket=>{
      if (interrupted) return socket.close({code:1011,reason:"Interrupted test connection"});
      channel=socket;
      socket.connectToServer();
    });
    await page.reload();
    await saved().waitFor();
    await page.getByText("Offline editing available",{exact:true}).waitFor({state:"attached"});
    assert.equal(await cell("A1").inputValue(),"36");
    interrupted=true;
    await channel.close({code:1011,reason:"Disconnect before restarting Chrome"});
    await page.locator("#qbSave").filter({hasText:/Offline/}).waitFor();
    await cell("A1").fill("42");
    await cell("A1").blur();
    await page.locator("#qbSave").filter({hasText:/1 on this device/}).waitFor();
    await context.close();
    await launch();
    await page.getByRole("button",{name:"Recover sheet edits",exact:true}).click();
    await page.getByText(/All recovered edits/).waitFor({state:"attached"});
    await page.reload();
    await saved().waitFor();
    assert.equal(await cell("A1").inputValue(),"42");
    assert.equal(await cell("B1").inputValue(),"84");
    const previous=await saved().innerText();
    await cell("A1").fill("36");
    await cell("A1").blur();
    await saved().filter({hasNotText:previous}).waitFor();
    await page.reload();
    await saved().waitFor();
    assert.equal(await cell("A1").inputValue(),"36");
    assert.equal(await cell("B1").inputValue(),"72");
  } finally {
    await context?.close();
  }
}
